/** Authenticated Unity Gateway inventory for models absent from Model Serving. */

import {
  fetchWorkspace,
  type WorkspaceFetchClient,
  type WorkspaceFetchOptions,
} from "@dbx-tools/auth-fetch";
import { createCache, getOrSet } from "@dbx-tools/cache";
import { log, toError } from "@dbx-tools/shared-core";
import { z } from "zod";

import type { AvailableImageModelService } from "./image.ts";
import { MODEL_SERVICES_PATH } from "./invoke.ts";

const logger = log.logger("model/model-services");
const INVENTORY_KEY = "services";
const DESTINATIONS_KEY = "destinations";
/** Full Unity Catalog listing; the OpenAI-compatible one omits destination identities. */
const CATALOG_MODEL_SERVICES_PATH = "/api/2.1/unity-catalog/model-services";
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

const UnityModelServiceSchema = z
  .object({
    name: z.string().min(1).describe("Unity Gateway model-service resource name."),
    config: z
      .object({
        routing: z
          .object({
            destinations: z
              .array(
                z
                  .object({
                    name: z
                      .string()
                      .optional()
                      .describe("Destination identity exposed by the model service."),
                    pay_per_token_config: z
                      .object({
                        model: z.string().describe("Backing pay-per-token model resource name."),
                      })
                      .optional()
                      .describe("Pay-per-token destination configuration."),
                  })
                  .describe("One model-service routing destination."),
              )
              .default([])
              .describe("Destinations routed by this model service."),
          })
          .optional()
          .describe("Model-service routing configuration."),
      })
      .optional()
      .describe("Full model-service configuration when requested."),
  })
  .describe("One Unity Gateway model service accessible to the current identity.");

const UnityModelServiceListSchema = z
  .object({
    model_services: z
      .array(UnityModelServiceSchema)
      .default([])
      .describe("Accessible model services in the requested Unity Catalog parent."),
    next_page_token: z.string().optional().describe("Opaque token for the next page."),
  })
  .describe("One page of the Unity Catalog model-service listing.");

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
  const ids = await cachedInventory(client, INVENTORY_KEY, options, async () =>
    ModelServiceListSchema.parse(
      await readInventory(client, `/${MODEL_SERVICES_PATH}`, options),
    ).data.map(({ id }) => id),
  );
  return ids && new Set(ids);
}

/** Cache one inventory per authenticated client, keeping it through later failures. */
async function cachedInventory<T>(
  client: WorkspaceFetchClient,
  key: string,
  options: ListModelServicesOptions,
  load: () => Promise<T>,
): Promise<T | undefined> {
  let cache = inventories.get(client);
  if (!cache) {
    cache = createCache({ maxEntries: 2 });
    inventories.set(client, cache);
  }
  if (options.refresh) await cache.delete(key);
  return getOrSet(
    cache,
    key,
    async () => {
      try {
        return await load();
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
}

async function readInventory(
  client: WorkspaceFetchClient,
  path: string,
  options: ListModelServicesOptions,
): Promise<unknown> {
  const response = await fetchWorkspace(
    client,
    path,
    {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(options.timeoutMs ?? 15_000),
    },
    options.fetcher ? { fetcher: options.fetcher } : {},
  );
  if (!response.ok) {
    throw new Error(`Model service listing failed with HTTP ${response.status}`);
  }
  return response.json();
}

/**
 * Return `system.ai` model services with the backing model identities they route to,
 * or undefined if no listing has loaded successfully. Image generators are matched
 * to the public catalog by those identities.
 */
export async function listImageModelServices(
  client: WorkspaceFetchClient,
  options: ListModelServicesOptions = {},
): Promise<readonly AvailableImageModelService[] | undefined> {
  return cachedInventory(client, DESTINATIONS_KEY, options, async () => {
    const services: AvailableImageModelService[] = [];
    const seenTokens = new Set<string>();
    let pageToken: string | undefined;
    do {
      const query = new URLSearchParams({
        parent: "schemas/system.ai",
        page_size: "100",
        view: "FULL",
        ...(pageToken ? { page_token: pageToken } : {}),
      });
      const page = UnityModelServiceListSchema.parse(
        await readInventory(client, `${CATALOG_MODEL_SERVICES_PATH}?${query}`, options),
      );
      services.push(
        ...page.model_services.map(({ name, config }) => ({
          modelId: name.replace(/^model-services\//, ""),
          identities: [
            name,
            ...(config?.routing?.destinations.flatMap((destination) =>
              [destination.name, destination.pay_per_token_config?.model].filter(
                (identity): identity is string => Boolean(identity),
              ),
            ) ?? []),
          ],
        })),
      );
      pageToken = page.next_page_token?.trim() || undefined;
      if (pageToken && seenTokens.has(pageToken)) break;
      if (pageToken) seenTokens.add(pageToken);
    } while (pageToken);
    return services;
  });
}

/** Expire the fresh inventory while retaining its bounded stale-on-error fallback. */
export async function expireModelServices(client: WorkspaceFetchClient): Promise<void> {
  const cache = inventories.get(client);
  await Promise.all([cache?.delete(INVENTORY_KEY), cache?.delete(DESTINATIONS_KEY)]);
}
