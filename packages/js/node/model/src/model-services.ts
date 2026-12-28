/** Authenticated Unity Gateway inventory for models absent from Model Serving. */

import {
  fetchWorkspace,
  type WorkspaceFetchClient,
  type WorkspaceFetchOptions,
} from "@dbx-tools/auth-fetch";
import { createCache, getOrSet } from "@dbx-tools/cache";
import { log, toError } from "@dbx-tools/shared-core";
import { z } from "zod";

import { MODEL_SERVICES_PATH } from "./invoke.ts";

const logger = log.logger("model/model-services");
const INVENTORY_KEY = "services";
const DEFAULT_TTL_MS = 5 * 60 * 1000;
const STALE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Unity Gateway's OpenAI-compatible listing; unrelated response fields are ignored. */
export const ModelServiceListSchema = z
  .object({
    data: z
      .array(
        z
          .object({
            id: z.string().min(1).describe("Model service name accepted by Unity Gateway."),
          })
          .describe("One callable model service."),
      )
      .describe("Services visible to the authenticated principal."),
  })
  .describe("Unity Gateway model listing response.");

/** Options for one authenticated inventory read. */
export interface ListModelServicesOptions {
  /**
   * Age after which the retained inventory is returned while one background request replaces it.
   * Defaults to five minutes.
   */
  readonly ttlMs?: number;
  /** Time limit for the upstream inventory request, in milliseconds. Defaults to 15 seconds. */
  readonly timeoutMs?: number;
  /** Reload before returning, retaining stale data if the request fails. */
  readonly refresh?: boolean;
  /** Workspace request transport. */
  readonly fetcher?: WorkspaceFetchOptions["fetcher"];
}

// Identity is the authenticated client, never just its host: two principals on
// the same workspace must not share an inventory. The cache owns background
// refresh, coalescing, expiration, and bounded stale-on-error retention.
const inventories = new WeakMap<WorkspaceFetchClient, ReturnType<typeof createCache>>();

/** Return callable service names, or undefined if no inventory has loaded successfully. */
export async function listModelServices(
  client: WorkspaceFetchClient,
  options: ListModelServicesOptions = {},
): Promise<ReadonlySet<string> | undefined> {
  let cache = inventories.get(client);
  if (!cache) {
    cache = createCache({ maxEntries: 2 });
    inventories.set(client, cache);
  }
  if (options.refresh) await cache.delete(INVENTORY_KEY);
  const ids = await getOrSet(
    cache,
    INVENTORY_KEY,
    async () => {
      try {
        const response = await fetchWorkspace(
          client,
          `/${MODEL_SERVICES_PATH}`,
          {
            headers: { accept: "application/json" },
            signal: AbortSignal.timeout(options.timeoutMs ?? 15_000),
          },
          options.fetcher ? { fetcher: options.fetcher } : {},
        );
        if (!response.ok) {
          throw new Error(`Model service listing failed with HTTP ${response.status}`);
        }
        return ModelServiceListSchema.parse(await response.json()).data.map(({ id }) => id);
      } catch (error) {
        logger.warn("model service discovery failed", { error: toError(error) });
        throw error;
      }
    },
    {
      ttl: STALE_TTL_MS,
      refreshAfterWrite: options.ttlMs ?? DEFAULT_TTL_MS,
      returnCachedOnError: true,
      cachedOnErrorTtl: STALE_TTL_MS,
    },
  );
  return ids && new Set(ids);
}

/** Expire the fresh inventory while retaining its bounded stale-on-error fallback. */
export async function expireModelServices(client: WorkspaceFetchClient): Promise<void> {
  await inventories.get(client)?.delete(INVENTORY_KEY);
}
