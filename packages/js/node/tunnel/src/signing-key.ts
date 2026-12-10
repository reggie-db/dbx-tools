/** Private standalone signing keys and shared session invalidation policy. */
import { randomBytes } from "node:crypto";
import { lstat } from "node:fs/promises";
import { resolve } from "node:path";
import { configUtils, text, withFileLock, readJsonFile, writeJsonFile } from "@dbx-tools/core";
import { log, toDate, toError } from "@dbx-tools/shared-core";
import { z } from "zod";
import { TUNNEL_CONFIG } from "./config.ts";

const logger = log.logger("tunnel:signing-key");

/** Default signing-key and session lifetime in seconds. */
export const KEY_TTL_SECONDS = 30 * 24 * 60 * 60;

/** Bytes of entropy in a generated Better Auth secret. */
export const SIGNING_KEY_BYTES = 32;

/** Shared persisted secret encoding used by standalone files and framework caches. */
export const SigningKeyRecordSchema = z
  .object({
    secret: z
      .base64url()
      .length(Math.ceil((SIGNING_KEY_BYTES * 4) / 3))
      .describe("Base64url signing key."),
  })
  .strict()
  .describe("Persisted tunnel signing key.");

/** Persisted signing-key fields shared by storage adapters. */
export type SigningKeyRecord = z.infer<typeof SigningKeyRecordSchema>;

const StandaloneKeySchema = SigningKeyRecordSchema.extend({
  cutoffMs: z
    .number()
    .finite()
    .nonnegative()
    .describe("Session invalidation cutoff in milliseconds."),
}).describe("Persisted standalone tunnel signing key.");

/**
 * Resolve the force-clear cutoff as epoch MILLISECONDS, or `0` when unset.
 *
 * Accepts whatever `object.toDate` accepts - a `Date`, `2026-08-02`, an ISO
 * instant, epoch seconds or millis from `date +%s`, or a relative duration
 * (`-30d`, `7 days ago`), which is the spelling an operator reaching for this
 * usually wants: sign out everyone who signed in more than a month ago.
 *
 * An UNPARSEABLE value is ignored with a warning rather than throwing: this is
 * the switch that logs a fleet back in, and failing to boot over a typo is worse
 * than not rotating.
 */
export function resolveSessionCutoff(configured?: string | number | Date): number {
  const raw = configured ?? text("TUNNEL_AUTH_SESSION_CUTOFF", TUNNEL_CONFIG);
  if (raw === undefined || raw === null || raw === "") return 0;

  const date = toDate(raw);
  if (!date) {
    logger.warn(
      `ignoring unparseable ${configUtils.name("TUNNEL_AUTH_SESSION_CUTOFF", TUNNEL_CONFIG)}`,
      {
        value: String(raw),
      },
    );
    return 0;
  }
  return clampToPast(date.getTime());
}

/**
 * Hold the cutoff at "now", because a FUTURE cutoff would refuse the sessions it
 * is about to mint as well as the old ones - an app nobody can sign in to, from a
 * mistyped year, with the fix hidden behind understanding this flag. Clamped, a
 * future date means what an operator setting it always meant: clear everything
 * outstanding, then carry on.
 */
function clampToPast(cutoffMs: number): number {
  const now = Date.now();
  if (cutoffMs <= now) return cutoffMs;
  logger.warn(
    `${configUtils.name("TUNNEL_AUTH_SESSION_CUTOFF", TUNNEL_CONFIG)} is in the future - clamping to now`,
    {
      configured: new Date(cutoffMs).toISOString(),
    },
  );
  return now;
}

/** A resolved key plus the cutoff it is scoped to. */
export interface SigningKey {
  key: Uint8Array;
  /** Force-clear cutoff in ms; `0` when unset. Tokens older than this are refused. */
  cutoffMs: number;
}

/** Storage policy for {@link resolveSigningKey}. */
export interface SigningKeyStore {
  /** Load or mint the key scoped to `cutoffMs`. */
  load(cutoffMs: number): Promise<Uint8Array>;
  /** Fall back to an ephemeral per-process key, with a warning, when `load` fails. */
  ephemeralOnError?: boolean;
}

const JWT_SECRET_ENV = "TUNNEL_AUTH_JWT_SECRET";

/**
 * Resolve the session cutoff, then use `TUNNEL_AUTH_JWT_SECRET` when set or the
 * caller's key store otherwise. A configured secret gives every replica the same
 * deterministic key.
 */
export async function resolveSigningKey(
  configuredCutoff: string | number | Date | undefined,
  store: SigningKeyStore,
): Promise<SigningKey> {
  const cutoffMs = resolveSessionCutoff(configuredCutoff);
  const configured = text(JWT_SECRET_ENV, TUNNEL_CONFIG);
  if (configured) return { key: new TextEncoder().encode(configured), cutoffMs };
  try {
    return { key: await store.load(cutoffMs), cutoffMs };
  } catch (error) {
    if (!store.ephemeralOnError) throw error;
    logger.warn(
      `no ${configUtils.name(JWT_SECRET_ENV, TUNNEL_CONFIG)} and the key store is unavailable - using an ephemeral per-process key; sessions will not survive a restart`,
      { error: toError(error) },
    );
    return { key: new Uint8Array(randomBytes(SIGNING_KEY_BYTES)), cutoffMs };
  }
}

/** Persist the standalone proxy's signing key beside its SQLite auth database. */
export function standaloneSigningKey(
  sqlitePath: string,
  configuredCutoff?: string | number | Date,
): Promise<SigningKey> {
  const path = `${resolve(sqlitePath)}.signing-key`;
  return resolveSigningKey(configuredCutoff, {
    load: (cutoffMs) => loadStandaloneKey(path, cutoffMs),
  });
}

function loadStandaloneKey(path: string, cutoffMs: number): Promise<Uint8Array> {
  return withFileLock(["tunnel", "signing-key", path], async () => {
    let stored: z.infer<typeof StandaloneKeySchema> | undefined;
    try {
      const file = await lstat(path);
      if (!file.isFile() || (file.mode & 0o077) !== 0) {
        throw new Error(`Tunnel signing key must be a private regular file (mode 0600): ${path}`);
      }
      stored = StandaloneKeySchema.parse(await readJsonFile(path));
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) {
        throw error;
      }
    }
    if (stored?.cutoffMs === cutoffMs) {
      const key = Buffer.from(stored.secret, "base64url");
      if (key.length !== SIGNING_KEY_BYTES) {
        throw new Error(`invalid tunnel signing key at ${path}`);
      }
      return key;
    }

    const key = randomBytes(SIGNING_KEY_BYTES);
    await writeJsonFile(
      path,
      { secret: key.toString("base64url"), cutoffMs },
      {
        atomic: true,
        createDirectory: true,
        mode: 0o600,
      },
    );
    return key;
  });
}
