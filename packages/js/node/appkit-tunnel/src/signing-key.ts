/**
 * AppKit cache-backed signing keys for the tunnel plugin.
 *
 * Persistent caches preserve sessions across process restarts. A configured
 * TUNNEL_AUTH_JWT_SECRET provides deterministic keys across multiple replicas;
 * cache writes are not conditional and cannot guarantee cross-process convergence.
 */
import { randomBytes } from "node:crypto";
import { CacheManager } from "@databricks/appkit";
import { configUtils, text } from "@dbx-tools/core";
import { log, toError } from "@dbx-tools/shared-core";
import {
  KEY_TTL_SECONDS,
  resolveSessionCutoff,
  SIGNING_KEY_BYTES,
  SigningKeyRecordSchema,
  TUNNEL_CONFIG,
  type SigningKey,
} from "@dbx-tools/tunnel";
import { z } from "zod";

const logger = log.logger("tunnel:signing-key");
const KEY_PREFIX = "tunnel:auth:signing-key:";

const StoredKeySchema = SigningKeyRecordSchema.extend({
  createdAt: z.iso.datetime().describe("Signing-key creation time as an ISO-8601 instant."),
}).describe("Cached tunnel signing key and creation time.");

/** The cache key for one cutoff, so moving the cutoff orphans every earlier key. */
function cacheKey(cutoffMs: number): string {
  return `${KEY_PREFIX}${cutoffMs}`;
}

function decode(stored: z.infer<typeof StoredKeySchema>): Uint8Array {
  return new Uint8Array(Buffer.from(stored.secret, "base64url"));
}

/**
 * Load the signing key for `cutoffMs` from the cache, minting and storing one
 * when absent. See the module docs for why the write is followed by a re-read.
 */
async function loadFromCache(cutoffMs: number): Promise<Uint8Array> {
  const cache = CacheManager.getInstanceSync();
  const key = cacheKey(cutoffMs);

  const existing = StoredKeySchema.safeParse(await cache.get<unknown>(key)).data;
  if (existing) {
    logger.info("reusing cached signing key", { createdAt: existing.createdAt });
    return decode(existing);
  }

  const minted = {
    secret: Buffer.from(randomBytes(SIGNING_KEY_BYTES)).toString("base64url"),
    createdAt: new Date().toISOString(),
  };
  await cache.set(key, minted, { ttl: KEY_TTL_SECONDS });

  const settled = StoredKeySchema.safeParse(await cache.get<unknown>(key)).data ?? minted;
  logger.info("stored a new signing key", {
    createdAt: settled.createdAt,
    ttlSeconds: KEY_TTL_SECONDS,
    adopted: settled.createdAt === minted.createdAt ? "own" : "concurrent-instance",
  });
  return decode(settled);
}

let pending: Promise<SigningKey> | undefined;

/**
 * The signing key for this gate, resolved once per process.
 *
 * Resolved ONCE, so `configuredCutoff` is honoured only on the first call - the
 * plugin's `setup()` passes its resolved value there, before any request can
 * reach the lazy path.
 *
 * `TUNNEL_AUTH_JWT_SECRET` when set, else the cache-backed secret. A cache that is
 * unavailable degrades to an ephemeral per-process key (the previous behaviour)
 * rather than refusing to sign: the key only validates an ALREADY-issued session,
 * so losing it costs sessions, never admission - a caller still needs a code
 * delivered to an allow-listed address.
 */
export function signingKey(configuredCutoff?: string | number | Date): Promise<SigningKey> {
  pending ??= (async () => {
    const cutoffMs = resolveSessionCutoff(configuredCutoff);
    const configured = text("TUNNEL_AUTH_JWT_SECRET", TUNNEL_CONFIG);
    if (configured) {
      return { key: new TextEncoder().encode(configured), cutoffMs };
    }
    try {
      return { key: await loadFromCache(cutoffMs), cutoffMs };
    } catch (error) {
      logger.warn(
        `no ${configUtils.name("TUNNEL_AUTH_JWT_SECRET", TUNNEL_CONFIG)} and the cache is unavailable - using an ephemeral per-process key; sessions will not survive a restart`,
        { error: toError(error) },
      );
      return { key: new Uint8Array(randomBytes(SIGNING_KEY_BYTES)), cutoffMs };
    }
  })();
  return pending;
}

/** Reset the per-process key (tests, or after changing the env in-process). */
export function resetSigningKey(): void {
  pending = undefined;
}
