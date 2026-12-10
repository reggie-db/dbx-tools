/**
 * Persistent bearer-token files for authenticated listeners.
 *
 * @module
 */

import { randomBytes, randomUUID } from "node:crypto";
import { chmod, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { withFileLock } from "@dbx-tools/core";

const TOKEN_FILE_MODE = 0o600;
const TOKEN_DIRECTORY_MODE = 0o700;

type TokenFileState =
  | { readonly kind: "missing" }
  | { readonly kind: "empty" }
  | { readonly kind: "value"; readonly token: string };

/** Create a cryptographically random bearer token. */
export function createBearerToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Controls whether token-file notices disclose the local file path. */
export interface BearerTokenFileOptions {
  /** Include the absolute path in stderr notices. Defaults to true. */
  includePathInNotice?: boolean;
}

/**
 * Read a bearer-token file, creating it through check-lock-check publication
 * when the file or its parent path is missing, or replacing it when empty.
 */
export async function loadOrCreateBearerTokenFile(
  path: string,
  options: BearerTokenFileOptions = {},
): Promise<string> {
  const absolutePath = resolve(path);
  const initial = await tokenFileState(absolutePath);
  if (initial.kind === "value") {
    await chmod(absolutePath, TOKEN_FILE_MODE);
    return initial.token;
  }

  // Preserve the lock identity used by older CLI versions.
  return withFileLock(["model-gateway-bearer-token", absolutePath], async () => {
    const rechecked = await tokenFileState(absolutePath);
    if (rechecked.kind === "value") {
      await chmod(absolutePath, TOKEN_FILE_MODE);
      return rechecked.token;
    }

    await mkdir(dirname(absolutePath), { recursive: true, mode: TOKEN_DIRECTORY_MODE });
    const token = createBearerToken();
    const staged = `${absolutePath}.${process.pid}-${randomUUID()}.tmp`;
    try {
      await writeFile(staged, `${token}\n`, {
        encoding: "utf8",
        flag: "wx",
        mode: TOKEN_FILE_MODE,
      });
      await chmod(staged, TOKEN_FILE_MODE);
      await rename(staged, absolutePath);
      await chmod(absolutePath, TOKEN_FILE_MODE);
    } finally {
      await rm(staged, { force: true });
    }

    process.stderr.write(
      `bearer token file ${rechecked.kind === "missing" ? "created" : "updated"}${options.includePathInNotice === false ? "" : `: ${absolutePath}`}\n`,
    );
    return token;
  });
}

/** Bearer-token sources in precedence order: literal token, then token file. */
export interface BearerTokenSources {
  readonly bearerToken?: string;
  readonly bearerTokenFile?: string;
}

/**
 * Resolve a listener bearer token: a literal token wins, then a token file
 * (created when missing or empty), then `create` when supplied.
 */
export async function resolveBearerToken(
  sources: BearerTokenSources,
  create?: () => string,
): Promise<string | undefined> {
  if (sources.bearerToken) return sources.bearerToken;
  if (sources.bearerTokenFile) return loadOrCreateBearerTokenFile(sources.bearerTokenFile);
  return create?.();
}

async function tokenFileState(path: string): Promise<TokenFileState> {
  try {
    const token = (await readFile(path, "utf8")).trim();
    return token ? { kind: "value", token } : { kind: "empty" };
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return { kind: "missing" };
    }
    throw error;
  }
}
