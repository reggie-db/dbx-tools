import { createHash } from "node:crypto";
import { CacheManager, type WorkspaceClient } from "@databricks/appkit";
import { closeCache, createCache, getOrSet } from "@dbx-tools/cache";
import { log, toError } from "@dbx-tools/shared-core";
import { z } from "zod";

const PROBE_CACHE_NAMESPACE = "model-gateway-probe";
const PROBE_CACHE_VERSION = 1;
const NEGATIVE_PROBE_TTL_MS = 30_000;
const logger = log.logger("appkit/model-gateway/probe-cache");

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
      cache.generateKey(
        [PROBE_CACHE_NAMESPACE, PROBE_CACHE_VERSION],
        await storedKey(key, client),
      ),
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
      cache.generateKey(
        [PROBE_CACHE_NAMESPACE, PROBE_CACHE_VERSION],
        await storedKey(key, client),
      ),
      value,
      { ttl: ttlSeconds },
    );
  }
}

export class CapabilityProbeCache {
  private readonly caches = new Set<ProcessProbeCache>();
  private readonly probes = new WeakMap<object, ProcessProbeCache>();

  constructor(
    private readonly options: ProbeCacheOptions,
    private readonly store: ProbeStore = new AppKitProbeStore(),
  ) {}

  async get(
    key: string,
    client: WorkspaceClient,
    load: () => Promise<boolean>,
  ): Promise<boolean> {
    const probe = await getOrSet(
      this.processCache(client),
      key,
      () => this.load(key, client, load),
      {
        ttl: this.options.cacheTtlMs,
        refreshAfterWrite: (value) =>
          Math.min(this.options.refreshIntervalMs, this.probeTtl(value.enabled)),
      },
    );
    return probe?.enabled ?? false;
  }

  set(key: string, client: WorkspaceClient, enabled: boolean): void {
    const probe = this.probeRecord(enabled);
    void this.writeProcess(key, probe, client);
    void this.writeStored(key, probe, client);
  }

  dispose(): void {
    for (const cache of this.caches) void closeCache(cache);
    this.caches.clear();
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

  private async readStored(
    key: string,
    client: WorkspaceClient,
  ): Promise<ProbeRecord | undefined> {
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
      await this.processCache(client).set(key, probe, { ttl: this.options.cacheTtlMs });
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

  private processCache(client: WorkspaceClient): ProcessProbeCache {
    const owner =
      client.config && typeof client.config === "object" ? (client.config as object) : client;
    let cache = this.probes.get(owner);
    if (!cache) {
      cache = createCache({ maxEntries: this.options.maxEntries, useClone: false });
      this.probes.set(owner, cache);
      this.caches.add(cache);
    }
    return cache;
  }
}

function appKitCacheManager(): CacheManager | undefined {
  try {
    return CacheManager.getInstanceSync();
  } catch {
    return undefined;
  }
}

async function storedKey(key: string, client: WorkspaceClient): Promise<string> {
  const headers = new Headers();
  const host = (await client.config.getHost()).toString();
  await client.config.authenticate(headers);
  const identity = createHash("sha256")
    .update(host)
    .update("\0")
    .update(headers.get("authorization") ?? "")
    .update("\0")
    .update(headers.get("x-databricks-workspace-id") ?? "")
    .digest("hex");
  return `${identity}:${key}`;
}
