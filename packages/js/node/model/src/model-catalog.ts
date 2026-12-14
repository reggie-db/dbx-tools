/**
 * dbx-tools model policy over the catalog-owned workspace-effective catalog.
 *
 * `@dbx-tools/dbx-model-catalog` owns endpoint listing, normalization, exact
 * public matching, provenance, refresh, persistence, stale fallback, and
 * eviction. This module converts its effective records into dbx-tools wire
 * summaries, adds local class and routing policy, and optionally probes
 * embedding dimensions.
 *
 * @module
 */

import { fetchWorkspace, type WorkspaceFetchClient } from "@dbx-tools/auth-fetch";
import {
  type CatalogModelRecord,
  type EffectiveModelCatalog,
  type ModelCatalogClient,
  type ModelServingClientOption,
  type ModelServingSdkClientLike,
  type WorkspaceClientLike as CatalogWorkspaceClient,
} from "@dbx-tools/dbx-model-catalog";
import { isRecord, log, toError } from "@dbx-tools/shared-core";
import {
  ReasoningEffortSchema,
  type ResolvedModel,
  type ResolveModelOptions,
  type ScoredEndpoint,
  type ServingEndpointSummary,
  ModelClass,
} from "@dbx-tools/shared-model";

import { classifyEndpointClasses, rankEndpoints } from "./_ranking.ts";
import { endpointCapabilities } from "./classify.ts";
import { modelServiceNames } from "./policy.ts";

const logger = log.logger("model/serving");

/** Legacy SDK model-serving seam retained for direct injected clients and tests. */
export interface LegacyModelServingClient {
  readonly servingEndpoints: {
    list(): AsyncIterable<unknown>;
    query(request: { name: string; input: string }): Promise<unknown>;
  };
}

/** Modular Model Serving SDK paired with or hosted by an authenticated invocation transport. */
export type ModularModelServingClient =
  | (WorkspaceFetchClient & {
      readonly modelServing: ModelServingSdkClientLike;
    })
  | {
      readonly modelServing: ModelServingSdkClientLike;
      readonly fetch: WorkspaceFetchClient;
    };

/** Authenticated workspace surface required for catalogue discovery. */
export type WorkspaceClientLike =
  | CatalogWorkspaceClient
  | WorkspaceFetchClient
  | LegacyModelServingClient
  | ModularModelServingClient;

/** Default refresh interval for the catalog-owned workspace overlay. */
export const DEFAULT_MODEL_CACHE_TTL_MS = 5 * 60 * 1000;

/** Default fuzzy distance threshold below which a match is accepted. */
export const DEFAULT_FUZZY_THRESHOLD = 0.4;

/** Options for reading summaries from a consumer-owned catalog client. */
export interface LoadServingEndpointSummariesOptions {
  /** Measure embedding vector dimensions after catalog discovery. */
  measureEmbeddingDimensions?: boolean;
  /** Force the catalog-owned workspace overlay to refresh before reading it. */
  refresh?: boolean;
}

/**
 * Read and adapt a consumer-owned effective catalog.
 *
 * This helper does not construct, cache, evict, or close the catalog client.
 * Those lifecycle operations remain with `@dbx-tools/dbx-model-catalog` and
 * the consumer that owns the workspace authentication boundary.
 */
export async function loadServingEndpointSummaries(
  catalog: ModelCatalogClient,
  workspaceClient?: WorkspaceClientLike,
  options: LoadServingEndpointSummariesOptions = {},
): Promise<ServingEndpointSummary[]> {
  if (options.refresh) await catalog.refreshWorkspace();
  const summaries = servingEndpointSummaries(await catalog.effectiveCatalog());
  return options.measureEmbeddingDimensions && workspaceClient
    ? enrichEmbeddingDimensions(workspaceClient, summaries)
    : summaries;
}

/** Convert catalog-owned effective endpoints into dbx-tools selection summaries. */
export function servingEndpointSummaries(
  effective: EffectiveModelCatalog,
): ServingEndpointSummary[] {
  const summaries = Object.values(effective.endpoints).flatMap((endpoint) => {
    const model = effective.catalog.models[endpoint.name];
    if (!model) return [];
    const catalog: CatalogModelRecord = { ...model, id: endpoint.name };
    const identities = endpoint.identities.map(({ value }) => value);
    const modelServiceName =
      endpoint.identities.find(({ kind }) => kind === "model_service")?.value ??
      endpoint.identities.find(
        ({ kind }) => kind === "foundation_model" || kind === "served_entity",
      )?.value;
    const reasoning = catalog.capabilities.reasoning;
    const reasoningEfforts =
      reasoning?.supported === true
        ? (reasoning.effort ?? []).flatMap((value) => {
            const parsed = ReasoningEffortSchema.safeParse(value);
            return parsed.success ? [parsed.data] : [];
          })
        : [];
    const defaultReasoningEffort = ReasoningEffortSchema.safeParse(
      reasoning?.supported === true ? reasoning.default_effort : undefined,
    );
    const summary: ServingEndpointSummary = {
      name: endpoint.name,
      displayName: catalog.name,
      ...(endpoint.family ? { family: endpoint.family } : {}),
      ...(endpoint.task ? { task: endpoint.task } : {}),
      ...(endpoint.state ? { state: endpoint.state } : {}),
      ...(catalog.description ? { description: catalog.description } : {}),
      ...(catalog.capabilities.tools == null ? {} : { supportsTools: catalog.capabilities.tools }),
      ...(catalog.capabilities.structured_output == null
        ? {}
        : { supportsStructuredOutput: catalog.capabilities.structured_output }),
      ...(endpoint.profile
        ? {
            profile: Object.fromEntries(
              Object.entries(endpoint.profile).filter(([, value]) => value != null),
            ),
          }
        : {}),
      modelSource: endpoint.source === "foundation" ? "foundation" : "custom",
      serviceNames: Object.assign(
        {},
        ...[endpoint.name, ...identities, ...catalog.aliases].map(modelServiceNames),
      ),
      ...(modelServiceName ? { modelServiceName } : {}),
      ...(reasoningEfforts.length ? { reasoningEfforts } : {}),
      ...(defaultReasoningEffort.success
        ? { defaultReasoningEffort: defaultReasoningEffort.data }
        : {}),
      catalog,
    };
    return [summary];
  });
  // Catalog summaries expose only evidence-backed bands. Legacy picker policy
  // may infer unscored families separately, but those guesses are not catalog data.
  const classOf = classifyEndpointClasses(
    summaries.filter(
      (summary) =>
        Number.isFinite(summary.profile?.quality) || endpointCapabilities(summary).embedding,
    ),
  );
  return summaries.map((summary) => {
    const cls = classOf.get(summary.name);
    return cls === undefined ? summary : { ...summary, class: cls };
  });
}

/**
 * Measure the embedding vector dimension of every {@link ModelClass.Embedding}
 * endpoint by pinging it once, all in parallel. Per-endpoint failures are
 * swallowed (logged at warn) so one
 * unreachable embedding model never fails the listing.
 */
export async function enrichEmbeddingDimensions(
  client: WorkspaceClientLike,
  summaries: readonly ServingEndpointSummary[],
): Promise<ServingEndpointSummary[]> {
  return Promise.all(
    summaries.map(async (summary) => {
      if (summary.class !== ModelClass.Embedding) return summary;
      const dimension = await pingEmbeddingDimension(client, summary.name);
      return dimension === undefined ? summary : { ...summary, dimension };
    }),
  );
}

/**
 * Best-effort embedding dimension probe: query `name` with a tiny `"ping"`
 * input and return the length of the returned vector. Returns `undefined` (and
 * logs at warn) when the endpoint can't be queried or returns no vector - the
 * dimension is informational, never required.
 */
async function pingEmbeddingDimension(
  client: WorkspaceClientLike,
  name: string,
): Promise<number | undefined> {
  try {
    if ("modelServing" in client) {
      const transport = "fetch" in client ? client.fetch : client;
      return await pingEmbeddingDimensionWithFetch(transport, name);
    }
    if ("servingEndpoints" in client) {
      const body = await client.servingEndpoints.query({ name, input: "ping" });
      const data = isRecord(body) && Array.isArray(body.data) ? body.data : [];
      const first = data[0];
      const dimension =
        isRecord(first) && Array.isArray(first.embedding) ? first.embedding.length : undefined;
      if (typeof dimension === "number" && dimension > 0) return dimension;
      logger.warn("embedding ping returned no vector", { name });
      return undefined;
    }
    return await pingEmbeddingDimensionWithFetch(client, name);
  } catch (err) {
    logger.warn("embedding ping failed", { name, error: toError(err) });
    return undefined;
  }
}

async function pingEmbeddingDimensionWithFetch(
  client: WorkspaceFetchClient,
  name: string,
): Promise<number | undefined> {
  const response = await fetchWorkspace(
    client,
    `/serving-endpoints/${encodeURIComponent(name)}/invocations`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ input: "ping" }),
    },
  );
  const body: unknown = await response.json();
  const data = isRecord(body) && Array.isArray(body.data) ? body.data : [];
  const first = data[0];
  const dimension =
    isRecord(first) && Array.isArray(first.embedding) ? first.embedding.length : undefined;
  if (typeof dimension === "number" && dimension > 0) return dimension;
  logger.warn("embedding ping returned no vector", { name });
  return undefined;
}

/** Adapt a supported dbx-tools workspace client to the catalog-owned connection option. */
export function modelServingClientOption(
  client: WorkspaceClientLike,
  host: string,
): ModelServingClientOption {
  if (isCatalogWorkspaceClient(client)) return client;
  if ("modelServing" in client) {
    const transport = "fetch" in client ? client.fetch : client;
    if ("getHost" in transport && "authenticate" in transport) {
      return async () => {
        const headers = new Headers();
        await transport.authenticate(headers);
        return { host: String(await transport.getHost()), headers };
      };
    }
    if ("host" in transport && "headers" in transport) {
      return async () => ({ host: transport.host, headers: await transport.headers() });
    }
    return client.modelServing;
  }
  if ("servingEndpoints" in client) {
    return {
      listInferenceEndpoints: async () => {
        const endpoints: object[] = [];
        for await (const endpoint of client.servingEndpoints.list()) {
          if (typeof endpoint === "object" && endpoint !== null) endpoints.push(endpoint);
        }
        return { endpoints };
      },
    };
  }
  if ("config" in client) {
    return async () => {
      const headers = new Headers();
      await client.config.authenticate(headers);
      return { host: String(await client.config.getHost()), headers };
    };
  }
  if ("getHost" in client && "authenticate" in client) {
    return async () => {
      const headers = new Headers();
      await client.authenticate(headers);
      return { host: String(await client.getHost()), headers };
    };
  }
  return async () => ({ host: client.host || host, headers: await client.headers() });
}

/** Whether a client is a full SDK `WorkspaceClient` that the catalog can use directly. */
function isCatalogWorkspaceClient(client: WorkspaceClientLike): client is CatalogWorkspaceClient {
  return "config" in client && "apiClient" in client;
}

/**
 * Result of fuzzy-resolving a user-supplied model name against the live
 * endpoint list. `score` is the ranker's distance (`0` is exact, `1` is no match);
 * `matched` is `false` when the score exceeds the configured threshold so
 * callers can fall back to the original input (Databricks will then return a
 * clean 404).
 */
/**
 * Fuzzy-rank endpoints by how closely their `name` matches `input`, best
 * (lowest score) first, keeping only those within `threshold`:
 *
 * 1. An exact name match short-circuits to a single `score: 0` result.
 * 2. Otherwise the shared TypeScript policy tokenizes and scores every endpoint through the
 *    same fuzzy-distance policy used by {@link lookupModels}.
 *
 * Returns `[]` for an empty endpoint list or when `input` tokenizes to nothing,
 * so callers fall back to the raw input and let Databricks surface a clean 404.
 * This multi-result core is shared by {@link resolveModelId} (single best) and
 * the ranked `lookupModels` selector.
 */
export function searchServingEndpoints(
  input: string,
  endpoints: readonly ServingEndpointSummary[],
  options: ResolveModelOptions = {},
): ScoredEndpoint[] {
  if (endpoints.length === 0 || !input.trim()) return [];
  return rankEndpoints(
    endpoints,
    {
      search: input,
      ...(options.requiresTools !== undefined ? { requiresTools: options.requiresTools } : {}),
      ...(options.modelSource !== undefined ? { modelSource: options.modelSource } : {}),
      threshold: options.threshold ?? DEFAULT_FUZZY_THRESHOLD,
    },
    {
      includeDeprecated: true,
      task: "llm/v1/chat",
    },
  ).map((ranked) => ({ endpoint: ranked.endpoint, score: ranked.score ?? 0 }));
}

/**
 * Snap a user-supplied model name to the single closest configured serving
 * endpoint via {@link searchServingEndpoints}. Returns the input unchanged with
 * `matched: false` when nothing scores within the threshold (or the catalogue
 * is empty), so a deliberate model id is never silently rewritten to a
 * similar-looking neighbour and the upstream call surfaces the canonical 404.
 */
export function resolveModelId(
  input: string,
  endpoints: readonly ServingEndpointSummary[],
  options: ResolveModelOptions = {},
): ResolvedModel {
  const [best] = searchServingEndpoints(input, endpoints, options);
  if (best) {
    return { modelId: best.endpoint.name, matched: true, score: best.score };
  }
  return { modelId: input, matched: false };
}
