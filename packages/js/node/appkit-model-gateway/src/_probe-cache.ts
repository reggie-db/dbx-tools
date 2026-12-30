/**
 * Identity-scoped capability probe cache shared by AI Decide and Smart Router.
 *
 * @module
 */

import type { WorkspaceClient } from "@databricks/appkit";
import { log, toError } from "@dbx-tools/shared-core";
import { z } from "zod";

import { RouteRecordCache, type RouteStore } from "./route-affinity.ts";

const logger = log.logger("appkit/model-gateway/probe-cache");

const PROBE_CACHE_NAMESPACE = "model-gateway-probe";
const PROBE_CACHE_VERSION = 1;
const NEGATIVE_PROBE_TTL_MS = 30_000;

const ProbeSchema = z
  .object({
    enabled: z.boolean().describe("Whether the live capability probe succeeded."),
  })
  .describe("Cached capability probe outcome for one workspace identity.");

/** Shared-level store for probe records; keys are logical probe names. */
export type ProbeStore = RouteStore;

interface ProbeCacheOptions {
  readonly cacheTtlMs: number;
  readonly maxEntries: number;
  readonly positiveTtlMs: number;
  readonly refreshIntervalMs: number;
  readonly negativeTtlMs?: number;
  readonly waitForLoadPersistence?: boolean;
}

/** Memoize capability probes per workspace identity, with a shorter negative lifetime. */
export class CapabilityProbeCache {
  private readonly records: RouteRecordCache<z.infer<typeof ProbeSchema>>;

  constructor(
    private readonly options: ProbeCacheOptions,
    store?: ProbeStore,
  ) {
    this.records = new RouteRecordCache({
      namespace: PROBE_CACHE_NAMESPACE,
      version: PROBE_CACHE_VERSION,
      schema: ProbeSchema,
      ttlMs: options.cacheTtlMs,
      maxEntries: options.maxEntries,
      shared: true,
      ...(store ? { store } : {}),
      ...(options.waitForLoadPersistence !== undefined
        ? { waitForLoadPersistence: options.waitForLoadPersistence }
        : {}),
    });
  }

  async get(key: string, client: WorkspaceClient, load: () => Promise<boolean>): Promise<boolean> {
    const probe = await this.records.getOrLoad(
      key,
      client,
      async () => ({ enabled: await load() }),
      {
        ttlMs: ({ enabled }) => this.probeTtl(enabled),
        refreshAfterMs: ({ enabled }) =>
          Math.min(this.options.refreshIntervalMs, this.probeTtl(enabled)),
      },
    );
    return probe.enabled;
  }

  set(key: string, client: WorkspaceClient, enabled: boolean): void {
    this.records
      .set(key, client, { enabled }, this.probeTtl(enabled))
      .catch((error: unknown) =>
        logger.debug("capability probe write failed", { key, error: toError(error) }),
      );
  }

  dispose(): void {
    this.records.dispose();
  }

  private probeTtl(enabled: boolean): number {
    return enabled
      ? this.options.positiveTtlMs
      : Math.min(this.options.positiveTtlMs, this.options.negativeTtlMs ?? NEGATIVE_PROBE_TTL_MS);
  }
}
