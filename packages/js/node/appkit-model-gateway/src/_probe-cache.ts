import { createHash } from "node:crypto";
import { CacheManager, type WorkspaceClient } from "@databricks/appkit";
import { closeCache, createCache, getOrSet } from "@dbx-tools/cache";
import { log, toError } from "@dbx-tools/shared-core";
import { z } from "zod";

const PROBE_CACHE_NAMESPACE = "model-gateway-probe";
const PROBE_CACHE_VERSION = 1;
const NEGATIVE_PROBE_TTL_MS = 30_000;
const logger = log.logger("appkit/model-gateway/probe-cache");
const unresolvedClientIds = new WeakMap<object, string>();
let nextUnresolvedClientId = 0;

const ProbeRecordSchema = z.object({
  enabled: z.boolean().describe("Whether the live capability probe succeeded."),
  expiresAt: z.number().int().describe("Epoch milliseconds when this probe becomes stale."),
});

type ProbeRecord = z.infer<typeof ProbeRecordSchema>;
type ProcessProbeCache = ReturnType<typeof createCache>;

export interface ProbeStore {
  get(key: string, client: WorkspaceClient): Promise<unknown>;
  set(key: string, value: ProbeRecord, ttlSeconds: number, client: WorkspaceClient): Promise<void>;
}

interface ProbeCacheOptions {
  readonly cacheTtlMs: number;
  readonly maxEntries: number;
  readonly positiveTtlMs: number;
  readonly refreshIntervalMs: number;
  readonly waitForLoadPersistence?: boolean;
}

export class AppKitProbeStore implements ProbeStore {
  async get(key: string, client: WorkspaceClient): Promise<unknown> {
    const cache = appKitCacheManager();
    if (!cache) return undefined;
    return cache.get(
      cache.generateKey([PROBE_CACHE_NAMESPACE, PROBE_CACHE_VERSION], await storedKey(key, client)),
    );
  }

  async set(
    key: string,
    value: ProbeRecord,
    ttlSeconds: number,
    client: WorkspaceClient,
  ): Promise<void> {
    const cache = appKitCacheManager();
    if (!cache) return;
    await cache.set(
      cache.generateKey([PROBE_CACHE_NAMESPACE, PROBE_CACHE_VERSION], await storedKey(key, client)),
      value,
      { ttl: ttlSeconds },
    );
  }
}

export class CapabilityProbeCache {
  private readonly process: ProcessProbeCache;

  constructor(
    private readonly options: ProbeCacheOptions,
    private readonly store: ProbeStore = new AppKitProbeStore(),
  ) {
    this.process = createCache({ maxEntries: options.maxEntries, useClone: false });
  }

  async get(key: string, client: WorkspaceClient, load: () => Promise<boolean>): Promise<boolean> {
    const processKey = await processCacheKey(key, client);
    const probe = await getOrSet(this.process, processKey, () => this.load(key, client, load), {
      ttl: this.options.cacheTtlMs,
      refreshAfterWrite: (value) =>
        Math.min(this.options.refreshIntervalMs, this.probeTtl(value.enabled)),
    });
    return probe?.enabled ?? false;
  }

  set(key: string, client: WorkspaceClient, enabled: boolean): void {
    const probe = this.probeRecord(enabled);
    void this.writeProcess(key, probe, client);
    void this.writeStored(key, probe, client);
  }

  dispose(): void {
    void closeCache(this.process);
  }

  private async load(
    key: string,
    client: WorkspaceClient,
    load: () => Promise<boolean>,
  ): Promise<ProbeRecord> {
    const stored = await this.readStored(key, client);
    if (stored && stored.expiresAt > Date.now()) return stored;
    const probe = this.probeRecord(await load());
    const write = this.writeStored(key, probe, client);
    if (this.options.waitForLoadPersistence) await write;
    else void write;
    return probe;
  }

  private probeRecord(enabled: boolean): ProbeRecord {
    return { enabled, expiresAt: Date.now() + this.probeTtl(enabled) };
  }

  private probeTtl(enabled: boolean): number {
    return enabled
      ? this.options.positiveTtlMs
      : Math.min(this.options.positiveTtlMs, NEGATIVE_PROBE_TTL_MS);
  }

  private async readStored(key: string, client: WorkspaceClient): Promise<ProbeRecord | undefined> {
    try {
      const parsed = ProbeRecordSchema.safeParse(await this.store.get(key, client));
      return parsed.success ? parsed.data : undefined;
    } catch (error) {
      logger.debug("capability probe cache read failed", { key, error: toError(error) });
      return undefined;
    }
  }

  private async writeProcess(
    key: string,
    probe: ProbeRecord,
    client: WorkspaceClient,
  ): Promise<void> {
    try {
      await this.process.set(await processCacheKey(key, client), probe, {
        ttl: this.options.cacheTtlMs,
      });
    } catch (error) {
      logger.debug("capability process probe cache write failed", {
        key,
        error: toError(error),
      });
    }
  }

  private async writeStored(
    key: string,
    probe: ProbeRecord,
    client: WorkspaceClient,
  ): Promise<void> {
    try {
      await this.store.set(
        key,
        probe,
        Math.max(1, Math.ceil(this.options.cacheTtlMs / 1_000)),
        client,
      );
    } catch (error) {
      logger.debug("capability probe cache write failed", { key, error: toError(error) });
    }
  }
}

function appKitCacheManager(): CacheManager | undefined {
  try {
    return CacheManager.getInstanceSync();
  } catch {
    return undefined;
  }
}

async function processCacheKey(key: string, client: WorkspaceClient): Promise<string> {
  return `${await capabilityIdentity(client)}:${key}`;
}

async function capabilityIdentity(client: WorkspaceClient): Promise<string> {
  try {
    return (await storedKey("", client)).slice(0, -1);
  } catch {
    // Deterministic test doubles and non-AppKit clients may not expose auth
    // methods. Isolate each client instance so unrelated callers never share
    // one fallback entry.
    const object = client as object;
    let id = unresolvedClientIds.get(object);
    if (!id) {
      nextUnresolvedClientId += 1;
      id = `unresolved-client-${nextUnresolvedClientId}`;
      unresolvedClientIds.set(object, id);
    }
    return id;
  }
}

async function storedKey(key: string, client: WorkspaceClient): Promise<string> {
  const headers = new Headers();
  const host = String(await client.getHost());
  await client.authenticate(headers);
  const identity = createHash("sha256")
    .update(host)
    .update("\0")
    .update(headers.get("authorization") ?? "")
    .update("\0")
    .update(headers.get("x-databricks-workspace-id") ?? "")
    .digest("hex");
  return `${identity}:${key}`;
}
