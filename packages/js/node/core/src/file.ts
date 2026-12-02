/**
 * Host filesystem utilities: lexical path containment, best-effort `fs.stat`,
 * and parsed-record caching.
 *
 * @module
 */
import { randomUUID } from "node:crypto";
import {
  Stats,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync as nodeStatSync,
  writeFileSync,
} from "node:fs";
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, sep } from "node:path";

const recordCache = new Map<string, Record<string, unknown> | undefined>();

/** Options for reading a JSON file asynchronously. */
export interface ReadJsonFileOptions {
  /** Abort the underlying file read. */
  readonly signal?: AbortSignal;
}

/** Options for writing formatted JSON to a host file. */
export interface WriteJsonFileOptions {
  /** Replace the destination through a temporary sibling file. Defaults to false. */
  readonly atomic?: boolean;
  /** Create the destination directory recursively. Defaults to false. */
  readonly createDirectory?: boolean;
  /** File mode applied when a new file is created. */
  readonly mode?: number;
}

/** Read and parse one JSON file. */
export async function readJsonFile(
  path: string,
  options: ReadJsonFileOptions = {},
): Promise<unknown> {
  return JSON.parse(await readFile(path, { encoding: "utf8", signal: options.signal }));
}

/** Read and parse one JSON file synchronously. */
export function readJsonFileSync(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8"));
}

/** Write one JSON value with two-space indentation and a trailing newline. */
export async function writeJsonFile(
  path: string,
  value: unknown,
  options: WriteJsonFileOptions = {},
): Promise<void> {
  if (options.createDirectory) await mkdir(dirname(path), { recursive: true });
  const temporary = options.atomic ? temporaryPath(path) : undefined;
  try {
    await writeFile(temporary ?? path, jsonFileText(value), {
      encoding: "utf8",
      ...(options.mode === undefined ? {} : { mode: options.mode }),
    });
    if (temporary) await rename(temporary, path);
  } finally {
    if (temporary) await rm(temporary, { force: true });
  }
}

/** Write one JSON value synchronously with two-space indentation and a trailing newline. */
export function writeJsonFileSync(
  path: string,
  value: unknown,
  options: WriteJsonFileOptions = {},
): void {
  if (options.createDirectory) mkdirSync(dirname(path), { recursive: true });
  const temporary = options.atomic ? temporaryPath(path) : undefined;
  try {
    writeFileSync(temporary ?? path, jsonFileText(value), {
      encoding: "utf8",
      ...(options.mode === undefined ? {} : { mode: options.mode }),
    });
    if (temporary) renameSync(temporary, path);
  } finally {
    if (temporary) rmSync(temporary, { force: true });
  }
}

/** Create an operating-system temporary directory with the supplied name prefix. */
export function temporaryDirectory(prefix = "dbx-tools-"): Promise<string> {
  return mkdtemp(join(tmpdir(), prefix));
}

/** Create an operating-system temporary directory synchronously. */
export function temporaryDirectorySync(prefix = "dbx-tools-"): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

/**
 * Return the host-relative path when `candidate` is `root` or a descendant,
 * otherwise `undefined`. Equality returns `""`; callers requiring a strict
 * descendant can reject that empty result.
 *
 * Uses native host path resolution, including `.` / `..` normalization and
 * Windows drive boundaries. A name beginning with `..` is not an escape unless
 * that entire path segment is `..`.
 *
 * This is a lexical check, not a symlink boundary. Resolve real paths first when
 * containment must account for symlinks.
 */
export function relativePathWithin(root: string, candidate: string): string | undefined {
  const path = relative(root, candidate);
  return path === ".." || path.startsWith(`..${sep}`) || isAbsolute(path) ? undefined : path;
}

/**
 * Best-effort `fs.stat` (sync). Returns `undefined` for a blank path or when the
 * path can't be stat'd (missing, permission denied, ...), so callers can treat
 * "not there" and "not accessible" the same and never handle an exception.
 */
export function statSync(path: string): Stats | undefined {
  if (path) {
    try {
      return nodeStatSync(path);
    } catch {}
  }
  return undefined;
}

/**
 * Load and cache a parsed record by caller-defined source identity.
 *
 * Every result is cached, including empty records and `undefined`. Include every
 * input that affects parsing in `key`, such as a file path plus a Databricks
 * profile.
 */
export function cachedRecord<T extends Record<string, unknown>>(
  key: string,
  loader: () => T | undefined,
): T | undefined {
  if (recordCache.has(key)) return recordCache.get(key) as T | undefined;
  const value = loader();
  recordCache.set(key, value);
  return value;
}

function jsonFileText(value: unknown): string {
  const serialized = JSON.stringify(value, null, 2);
  if (serialized === undefined) throw new TypeError("JSON file value is not serializable");
  return `${serialized}\n`;
}

function temporaryPath(path: string): string {
  return `${path}.${process.pid}.${randomUUID()}.tmp`;
}
