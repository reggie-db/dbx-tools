/** Browser Web Storage implementation of the portable filesystem contract. */

import { fnvHash } from "@dbx-tools/shared-core";
import { z } from "zod";
import {
  BaseFileSystem,
  FileSystemError,
  normalizeFileSystemRoot,
  type FileSystemErrorCode,
  type FileSystemRootInput,
} from "./base-fs.ts";
import type { FileEntry, FileStat, WriteFileOptions } from "./fs.ts";
import * as posixPath from "./posix-path.ts";

const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const WEB_STORAGE_FORMAT_VERSION = 1;

const webStorageTimestampSchema = z.iso
  .datetime()
  .describe("ISO timestamp retained with one Web Storage filesystem entry.");

const webStorageDirectoryEntrySchema = z
  .object({
    version: z.literal(WEB_STORAGE_FORMAT_VERSION).describe("Filesystem entry format version."),
    type: z.literal("directory").describe("Directory entry discriminator."),
    createdAt: webStorageTimestampSchema,
    modifiedAt: webStorageTimestampSchema,
  })
  .strict()
  .describe("Persisted Web Storage directory entry.");

const webStorageFileEntrySchema = z
  .object({
    version: z.literal(WEB_STORAGE_FORMAT_VERSION).describe("Filesystem entry format version."),
    type: z.literal("file").describe("File entry discriminator."),
    content: z
      .string()
      .regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/)
      .describe("File bytes encoded as standard base64."),
    createdAt: webStorageTimestampSchema,
    modifiedAt: webStorageTimestampSchema,
  })
  .strict()
  .describe("Persisted Web Storage file entry.");

/** Validated entry format stored by {@link WebStorageFileSystem}. */
export const WebStorageFileSystemEntrySchema = z
  .discriminatedUnion("type", [webStorageDirectoryEntrySchema, webStorageFileEntrySchema])
  .describe("Versioned file or directory record stored in Web Storage.");

/** Persisted Web Storage filesystem entry. */
export type WebStorageFileSystemEntry = z.infer<typeof WebStorageFileSystemEntrySchema>;

/** Minimal Web Storage contract required by {@link WebStorageFileSystem}. */
export interface WebStorageLike {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Options for {@link WebStorageFileSystem}. */
export interface WebStorageFileSystemOptions {
  /** Caller-owned local, session, or compatible Web Storage object. */
  storage: WebStorageLike;
  /** Unique identifier. Defaults to a stable hash of root and namespace. */
  id?: string;
  /** Virtual filesystem root. Defaults to `/browser`. */
  root?: FileSystemRootInput;
  /** Storage-key namespace. Defaults to `dbx-tools`. */
  namespace?: string;
  /** Block all write operations. Defaults to false. */
  readOnly?: boolean;
}

function encodeBase64(bytes: Uint8Array): string {
  let encoded = "";
  for (let offset = 0; offset < bytes.length; offset += 3) {
    const first = bytes[offset] ?? 0;
    const second = bytes[offset + 1];
    const third = bytes[offset + 2];
    const packed = (first << 16) | ((second ?? 0) << 8) | (third ?? 0);
    encoded += BASE64_ALPHABET[(packed >> 18) & 63];
    encoded += BASE64_ALPHABET[(packed >> 12) & 63];
    encoded += second === undefined ? "=" : BASE64_ALPHABET[(packed >> 6) & 63];
    encoded += third === undefined ? "=" : BASE64_ALPHABET[packed & 63];
  }
  return encoded;
}

function decodeBase64(encoded: string): Uint8Array {
  if (encoded.length === 0) return new Uint8Array();
  const padding = encoded.endsWith("==") ? 2 : encoded.endsWith("=") ? 1 : 0;
  const output = new Uint8Array((encoded.length / 4) * 3 - padding);
  let outputOffset = 0;
  for (let offset = 0; offset < encoded.length; offset += 4) {
    const first = BASE64_ALPHABET.indexOf(encoded[offset] ?? "");
    const second = BASE64_ALPHABET.indexOf(encoded[offset + 1] ?? "");
    const thirdCharacter = encoded[offset + 2] ?? "=";
    const fourthCharacter = encoded[offset + 3] ?? "=";
    const third = thirdCharacter === "=" ? 0 : BASE64_ALPHABET.indexOf(thirdCharacter);
    const fourth = fourthCharacter === "=" ? 0 : BASE64_ALPHABET.indexOf(fourthCharacter);
    const packed = (first << 18) | (second << 12) | (third << 6) | fourth;
    if (outputOffset < output.length) output[outputOffset++] = (packed >> 16) & 255;
    if (outputOffset < output.length) output[outputOffset++] = (packed >> 8) & 255;
    if (outputOffset < output.length) output[outputOffset++] = packed & 255;
  }
  return output;
}

function storageFailureCode(error: unknown): FileSystemErrorCode | undefined {
  const name =
    typeof error === "object" && error !== null && "name" in error
      ? String((error as { name?: unknown }).name)
      : "";
  if (name === "SecurityError" || name === "NotAllowedError") return "PERMISSION_DENIED";
  if (name === "QuotaExceededError" || name === "NS_ERROR_DOM_QUOTA_REACHED") return "IO_ERROR";
  return undefined;
}

/** Portable filesystem backed by caller-supplied browser Web Storage. */
export class WebStorageFileSystem extends BaseFileSystem<"web-storage"> {
  private readonly storage: WebStorageLike;
  private readonly keyPrefix: string;

  constructor(options: WebStorageFileSystemOptions) {
    const root = options.root ?? "/browser";
    const namespace = options.namespace?.trim() || "dbx-tools";
    super({
      id: options.id ?? `web-storage-${fnvHash(namespace, normalizeFileSystemRoot(root))}`,
      backend: "web-storage",
      root,
      readOnly: options.readOnly,
      createRoot: true,
    });
    this.storage = options.storage;
    this.keyPrefix = `dbx-tools:fs:v${WEB_STORAGE_FORMAT_VERSION}:${encodeURIComponent(namespace)}:`;
  }

  protected override async createRootDirectory(): Promise<void> {
    if (this.readEntry(this.root) !== undefined) return;
    this.writeEntry(this.root, this.directoryEntry());
  }

  protected override async readBytesAt(resolvedPath: string): Promise<Uint8Array> {
    const entry = this.requireEntry(resolvedPath);
    if (entry.type === "directory") {
      throw new FileSystemError("IS_DIRECTORY", `Is directory: ${resolvedPath}`, resolvedPath);
    }
    return decodeBase64(entry.content);
  }

  protected override async writeBytesAt(
    resolvedPath: string,
    content: Uint8Array,
    options: Required<WriteFileOptions>,
  ): Promise<void> {
    const existing = this.readEntry(resolvedPath);
    if (!options.overwrite && existing) {
      throw new FileSystemError("ALREADY_EXISTS", `Exists: ${resolvedPath}`, resolvedPath);
    }
    if (existing?.type === "directory") {
      throw new FileSystemError("IS_DIRECTORY", `Is directory: ${resolvedPath}`, resolvedPath);
    }
    const now = new Date().toISOString();
    this.writeEntry(resolvedPath, {
      version: WEB_STORAGE_FORMAT_VERSION,
      type: "file",
      content: encodeBase64(content),
      createdAt: existing?.createdAt ?? now,
      modifiedAt: now,
    });
  }

  protected override async deleteFileAt(resolvedPath: string): Promise<void> {
    const entry = this.requireEntry(resolvedPath);
    if (entry.type === "directory") {
      throw new FileSystemError("IS_DIRECTORY", `Is directory: ${resolvedPath}`, resolvedPath);
    }
    this.storage.removeItem(this.storageKey(resolvedPath));
  }

  protected override async createDirectoryAt(resolvedPath: string): Promise<void> {
    if (this.readEntry(resolvedPath)) {
      throw new FileSystemError("ALREADY_EXISTS", `Exists: ${resolvedPath}`, resolvedPath);
    }
    this.writeEntry(resolvedPath, this.directoryEntry());
  }

  protected override async removeDirectoryAt(resolvedPath: string): Promise<void> {
    const entry = this.requireEntry(resolvedPath);
    if (entry.type !== "directory") {
      throw new FileSystemError("NOT_DIRECTORY", `Not a directory: ${resolvedPath}`, resolvedPath);
    }
    if (resolvedPath === this.root) {
      throw new FileSystemError(
        "PERMISSION_DENIED",
        `Cannot remove filesystem root: ${resolvedPath}`,
        resolvedPath,
      );
    }
    if (this.directChildren(resolvedPath).length > 0) {
      throw new FileSystemError("DIRECTORY_NOT_EMPTY", `Not empty: ${resolvedPath}`, resolvedPath);
    }
    this.storage.removeItem(this.storageKey(resolvedPath));
  }

  protected override async listDirectoryAt(resolvedPath: string): Promise<FileEntry[]> {
    const entry = this.requireEntry(resolvedPath);
    if (entry.type !== "directory") {
      throw new FileSystemError("NOT_DIRECTORY", `Not a directory: ${resolvedPath}`, resolvedPath);
    }
    return this.directChildren(resolvedPath).map(({ path, entry: child }) => ({
      name: posixPath.basename(path),
      type: child.type,
      ...(child.type === "file" ? { size: decodeBase64(child.content).byteLength } : {}),
    }));
  }

  protected override async statAt(resolvedPath: string): Promise<Omit<FileStat, "path">> {
    const entry = this.requireEntry(resolvedPath);
    return {
      name: posixPath.basename(resolvedPath) || posixPath.basename(this.root),
      type: entry.type,
      ...(entry.type === "file" ? { size: decodeBase64(entry.content).byteLength } : {}),
      createdAt: new Date(entry.createdAt),
      modifiedAt: new Date(entry.modifiedAt),
    };
  }

  protected override mapError(error: unknown, filePath: string): FileSystemError {
    if (error instanceof FileSystemError) return error;
    const code = storageFailureCode(error);
    if (code) {
      return new FileSystemError(code, `Web Storage operation failed: ${filePath}`, filePath, {
        cause: error,
      });
    }
    return super.mapError(error, filePath);
  }

  private directoryEntry(): WebStorageFileSystemEntry {
    const now = new Date().toISOString();
    return {
      version: WEB_STORAGE_FORMAT_VERSION,
      type: "directory",
      createdAt: now,
      modifiedAt: now,
    };
  }

  private storageKey(resolvedPath: string): string {
    return `${this.keyPrefix}${encodeURIComponent(resolvedPath)}`;
  }

  private pathFromStorageKey(key: string): string | undefined {
    if (!key.startsWith(this.keyPrefix)) return undefined;
    try {
      return decodeURIComponent(key.slice(this.keyPrefix.length));
    } catch (error) {
      throw new FileSystemError("IO_ERROR", `Malformed Web Storage filesystem key: ${key}`, key, {
        cause: error,
      });
    }
  }

  private readEntry(resolvedPath: string): WebStorageFileSystemEntry | undefined {
    const serialized = this.storage.getItem(this.storageKey(resolvedPath));
    if (serialized === null) return undefined;
    try {
      return WebStorageFileSystemEntrySchema.parse(JSON.parse(serialized));
    } catch (error) {
      throw new FileSystemError(
        "IO_ERROR",
        `Malformed Web Storage filesystem entry: ${resolvedPath}`,
        resolvedPath,
        { cause: error },
      );
    }
  }

  private requireEntry(resolvedPath: string): WebStorageFileSystemEntry {
    const entry = this.readEntry(resolvedPath);
    if (!entry) {
      throw new FileSystemError("NOT_FOUND", `Not found: ${resolvedPath}`, resolvedPath);
    }
    return entry;
  }

  private writeEntry(resolvedPath: string, entry: WebStorageFileSystemEntry): void {
    this.storage.setItem(this.storageKey(resolvedPath), JSON.stringify(entry));
  }

  private entries(): Array<{ path: string; entry: WebStorageFileSystemEntry }> {
    const entries: Array<{ path: string; entry: WebStorageFileSystemEntry }> = [];
    for (let index = 0; index < this.storage.length; index += 1) {
      const key = this.storage.key(index);
      if (!key) continue;
      const path = this.pathFromStorageKey(key);
      if (!path) continue;
      const entry = this.readEntry(path);
      if (entry) entries.push({ path, entry });
    }
    return entries;
  }

  private directChildren(
    resolvedPath: string,
  ): Array<{ path: string; entry: WebStorageFileSystemEntry }> {
    const prefix = resolvedPath === "/" ? "/" : `${resolvedPath}/`;
    return this.entries()
      .filter(({ path }) => {
        if (!path.startsWith(prefix)) return false;
        const relative = path.slice(prefix.length);
        return relative.length > 0 && !relative.includes("/");
      })
      .sort((left, right) => left.path.localeCompare(right.path));
  }
}
