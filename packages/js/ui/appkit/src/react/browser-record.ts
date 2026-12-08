/** Schema-owned structured browser records backed by the portable filesystem. */

import { FileSystemError, type FileSystem } from "@dbx-tools/shared-fs";
import type { z } from "zod";
import { readStoredItem, removeStoredItem, type StorageLike } from "./storage.ts";

/** Options for reading one structured browser record. */
export interface ReadBrowserRecordOptions<T> {
  filesystem?: FileSystem;
  path: string;
  schema: z.ZodType<T>;
  legacyKey?: string;
  legacyStorage?: StorageLike;
}

/** Options for writing one structured browser record. */
export interface WriteBrowserRecordOptions<T> {
  filesystem?: FileSystem;
  path: string;
  schema: z.ZodType<T>;
  value: T | undefined;
}

/** Stable filesystem path derived from an existing browser storage key. */
export function browserRecordPath(key: string): string {
  return `/records/${encodeURIComponent(key)}.json`;
}

async function removeInvalidFile(filesystem: FileSystem, path: string): Promise<void> {
  try {
    await filesystem.deleteFile(path, { force: true });
  } catch {
    // Structured browser persistence is best effort.
  }
}

/** Read, validate, and one-time migrate one structured browser record. */
export async function readBrowserRecord<T>(
  options: ReadBrowserRecordOptions<T>,
): Promise<T | undefined> {
  const { filesystem, path, schema, legacyKey, legacyStorage } = options;
  if (filesystem) {
    let serialized: string | undefined;
    try {
      serialized = await filesystem.readFile(path, { encoding: "utf8" });
    } catch (error) {
      if (!(error instanceof FileSystemError) || error.code !== "NOT_FOUND") {
        return undefined;
      }
    }
    if (serialized !== undefined) {
      try {
        const parsed = schema.safeParse(JSON.parse(serialized));
        if (parsed.success) return parsed.data;
      } catch {
        // Remove malformed structured records below.
      }
      await removeInvalidFile(filesystem, path);
      return undefined;
    }
  }

  if (!legacyKey) return undefined;
  const serialized = readStoredItem(legacyKey, legacyStorage);
  if (serialized === undefined) return undefined;
  let parsed: ReturnType<typeof schema.safeParse>;
  try {
    parsed = schema.safeParse(JSON.parse(serialized));
  } catch {
    removeStoredItem(legacyKey, legacyStorage);
    return undefined;
  }
  if (!parsed.success) {
    removeStoredItem(legacyKey, legacyStorage);
    return undefined;
  }
  if (!filesystem) return parsed.data;
  try {
    await filesystem.writeFile(path, JSON.stringify(parsed.data));
    removeStoredItem(legacyKey, legacyStorage);
  } catch {
    // Keep the legacy value so a later read can retry migration.
  }
  return parsed.data;
}

/** Validate and write or remove one structured browser record. */
export async function writeBrowserRecord<T>(
  options: WriteBrowserRecordOptions<T>,
): Promise<boolean> {
  const { filesystem, path, schema, value } = options;
  if (!filesystem) return false;
  try {
    if (value === undefined) {
      await filesystem.deleteFile(path, { force: true });
      return true;
    }
    const parsed = schema.safeParse(value);
    if (!parsed.success) return false;
    await filesystem.writeFile(path, JSON.stringify(parsed.data));
    return true;
  } catch {
    return false;
  }
}
