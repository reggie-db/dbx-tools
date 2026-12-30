/**
 * dbx-tools model policy over the catalog-owned workspace-effective catalog.
 *
 * `@dbx-tools/dbx-model-catalog` owns endpoint listing, normalization, exact
 * public matching, provenance, refresh, persistence, stale fallback, and
 * eviction. This module converts its effective records into dbx-tools wire
 * summaries, applies workspace-recomputed catalog tier membership, and
 * optionally probes embedding dimensions.
 *
 * @module
 */

import { fetchWorkspace, type WorkspaceFetchClient } from "@dbx-tools/auth-fetch";
import {
  CatalogIdentityIndex,
  catalogRecords,
  createModelCatalogIndex,
  endpointRoute,
  recordRoute,
  type CatalogModelRecord,
  type InvocationRoute,
  type EffectiveModelCatalog,
  type ModelCatalogClient,
  type ModelServingClientOption,
  type ModelServingSdkClientLike,
  type SelectionFeed,
  type WorkspaceClientLike as CatalogWorkspaceClient,
} from "@dbx-tools/dbx-model-catalog";
import {
  isRecord,
  log,
  parseDatabricksAddress,
  toError,
  type CloudProvider,
} from "@dbx-tools/shared-core";
import {
  ReasoningEffortSchema,
  type ResolvedModel,
  type ResolveModelOptions,
  type ScoredEndpoint,
  type ServingEndpointSummary,
} from "@dbx-tools/shared-model";

import { DEFAULT_FUZZY_THRESHOLD, rankEndpoints } from "./_ranking.ts";
import { endpointCapabilities } from "./classify.ts";
import { UNIFIED_RESPONSES_BASE_PATH } from "./invoke.ts";
import { listModelServices, type ListModelServicesOptions } from "./model-services.ts";
import { modelFamily, modelServiceName, modelServiceNames, unityGatewayRoute } from "./policy.ts";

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

// The ranker owns the value; it is published here because `_ranking.ts` has no barrel entry.
export { DEFAULT_FUZZY_THRESHOLD };

/** Options for reading summaries from a consumer-owned catalog client. */
export interface LoadServingEndpointSummariesOptions {
  /** Measure embedding vector dimensions after catalog discovery. */
  measureEmbeddingDimensions?: boolean;
  /** Force the catalog-owned workspace overlay to refresh before reading it. */
  refresh?: boolean;
  /**
   * Add Unity Gateway model services that have no Model Serving endpoint, such as
   * `system.ai.gpt-6-3-astra`. Requires an authenticated `workspaceClient`; defaults to true.
   */
  includeModelServices?: boolean;
  /** Freshness interval for the authenticated Unity Gateway inventory. */
  modelServiceTtlMs?: number;
  /** Time limit for an uncached Unity Gateway discovery request. */
  modelServiceTimeoutMs?: ListModelServicesOptions["timeoutMs"];
  /** Called for each inventory that could not be read, so its models are missing from the result. */
  onUnavailable?: (inventory: "endpoints" | "services") => void;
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
  const transport =
    options.includeModelServices === false || !workspaceClient
      ? undefined
      : fetchTransport(workspaceClient);
  const [effective, services] = await Promise.all([
    catalog.effectiveCatalog(),
    transport
      ? listModelServices(transport, {
          ...(options.refresh ? { refresh: true } : {}),
          ...(options.modelServiceTtlMs !== undefined ? { ttlMs: options.modelServiceTtlMs } : {}),
          ...(options.modelServiceTimeoutMs !== undefined
            ? { timeoutMs: options.modelServiceTimeoutMs }
            : {}),
        })
      : undefined,
  ]);
  if (effective.workspace.status === "unavailable") options.onUnavailable?.("endpoints");
  if (transport && !services) options.onUnavailable?.("services");
  const serviceSelection = services
    ? createModelCatalogIndex(effective.catalog, await catalog.searchIndex()).selection(
        {},
        accessibleCatalogIds(effective, services),
      )
    : await catalog.selection();
  const summaries = servingEndpointSummaries(
    effective,
    serviceSelection,
    services,
    await workspaceCloud(effective, workspaceClient),
  );
  return options.measureEmbeddingDimensions && workspaceClient
    ? enrichEmbeddingDimensions(workspaceClient, summaries)
    : summaries;
}

/** Map accessible effective record ids to their public ids, including resolved services. */
function accessibleCatalogIds(
  effective: EffectiveModelCatalog,
  services: ReadonlySet<string>,
): Map<string, string | null> {
  const index = new CatalogIdentityIndex(catalogRecords(effective.catalog));
  const accessible = new Map<string, string | null>(
    Object.values(effective.endpoints)
      .filter((endpoint) => endpoint.state !== "NOT_READY")
      .map((endpoint) => [endpoint.name, endpoint.match?.id ?? null]),
  );
  for (const service of services) {
    if (!service.startsWith("system.ai.")) continue;
    const id = index.resolve(service)?.record.id;
    if (id && !accessible.has(id)) accessible.set(id, id);
  }
  return accessible;
}

/**
 * Cloud of the workspace an effective catalog describes, from its host identity
 * or the client's host. Undefined when neither names a Databricks workspace.
 */
async function workspaceCloud(
  effective: EffectiveModelCatalog,
  client: WorkspaceClientLike | undefined,
): Promise<CloudProvider | undefined> {
  const cloudOf = (host: unknown): CloudProvider | undefined => {
    if (typeof host !== "string" && !(host instanceof URL)) return undefined;
    const text = String(host);
    return parseDatabricksAddress(/^https?:\/\//i.test(text) ? text : `https://${text}`)?.cloud;
  };
  const identity = effective.workspace.workspace;
  const fromIdentity = identity?.startsWith("host:") ? cloudOf(identity.slice(5)) : undefined;
  if (fromIdentity || !client) return fromIdentity;
  try {
    const value = client as {
      readonly getHost?: () => unknown;
      readonly host?: unknown;
      readonly config?: { readonly host?: unknown };
    };
    return cloudOf(
      typeof value.getHost === "function"
        ? await value.getHost()
        : (value.host ?? value.config?.host),
    );
  } catch {
    return undefined;
  }
}

/** Authenticated transport for Unity Gateway requests, when the client exposes one. */
function fetchTransport(client: WorkspaceClientLike): WorkspaceFetchClient | undefined {
  if ("modelServing" in client) return "fetch" in client ? client.fetch : client;
  if (
    "config" in client ||
    ("getHost" in client && "authenticate" in client) ||
    "headers" in client
  ) {
    return client;
  }
  return undefined;
}

/**
 * Convert catalog-owned effective endpoints into dbx-tools selection summaries.
 *
 * `services` is the caller's Unity Gateway model-service inventory. Each chat
 * `system.ai.*` service that no endpoint already represents becomes a summary
 * named `databricks-<service>` and marked `unityGatewayOnly`, so requests use
 * Unity Gateway rather than a nonexistent legacy serving endpoint.
 */
export function servingEndpointSummaries(
  effective: EffectiveModelCatalog,
  selection?: SelectionFeed,
  services?: ReadonlySet<string>,
  cloud?: CloudProvider,
): ServingEndpointSummary[] {
  // Unity Gateway's name for each matched record. A serving endpoint's own
  // model-service identity can be a legacy name (`system.ai.llama_v3_3_70b_instruct`)
  // that Unity Gateway does not list.
  const listedServices = new Map(
    Object.values(effective.endpoints).flatMap((endpoint) =>
      endpoint.kind === "model_service" && endpoint.match?.id
        ? [[endpoint.match.id, endpoint.name] as const]
        : [],
    ),
  );
  const summaries = Object.values(effective.endpoints).flatMap((endpoint) => {
    const model = effective.catalog.models[endpoint.name];
    if (!model) return [];
    const selected = selection?.models[endpoint.name];
    const catalog: CatalogModelRecord = {
      ...model,
      id: endpoint.name,
      ...(selected?.tiers ? { tiers: structuredClone(selected.tiers) } : {}),
      ...(selected?.evidence ? { evidence: structuredClone(selected.evidence) } : {}),
    };
    const identities = endpoint.identities.map(({ value }) => value);
    // Foundation identities such as `system.ai.databricks-gpt-6-luna` name the
    // Unity Gateway service `system.ai.gpt-6-luna`; Smart Router and Unified
    // Responses accept only the normalized service name.
    const serviceName = modelServiceName(
      (endpoint.match?.id ? listedServices.get(endpoint.match.id) : undefined) ??
        endpoint.identities.find(({ kind }) => kind === "model_service")?.value ??
        endpoint.identities.find(
          ({ kind }) => kind === "foundation_model" || kind === "served_entity",
        )?.value,
    );
    // A model service is reachable only through Unity Gateway, and so is a listed
    // endpoint whose model this cloud publishes with a service name but no endpoint name.
    const published = cloud ? catalog.availability[cloud] : undefined;
    const route =
      endpoint.kind === "model_service"
        ? // A requested API the service lacks yields no route, so fall back to the type default.
          (endpointRoute(endpoint, { apiType: UNITY_GATEWAY_PREFERRED_API }) ??
          endpointRoute(endpoint))
        : published?.service_name && !published.endpoint_name
          ? recordRoute(catalog, { apiType: UNITY_GATEWAY_PREFERRED_API, cloud })
          : undefined;
    const gatewayService =
      endpoint.kind === "model_service"
        ? (serviceName ?? modelServiceName(endpoint.name) ?? endpoint.name)
        : route
          ? (modelServiceName(route.name) ?? route.name)
          : undefined;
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
      ...(gatewayService
        ? { modelServiceName: gatewayService, unityGatewayOnly: true, ...unityGatewayApi(route) }
        : serviceName
          ? { modelServiceName: serviceName }
          : {}),
      ...(reasoningEfforts.length ? { reasoningEfforts } : {}),
      ...(defaultReasoningEffort.success
        ? { defaultReasoningEffort: defaultReasoningEffort.data }
        : {}),
      catalog,
    };
    return [summary];
  });
  // The overlay also lists the model service behind each serving endpoint; keep a
  // service only when no serving endpoint already reaches that model.
  const endpointServices = new Set(
    Object.values(effective.endpoints)
      .filter((endpoint) => endpoint.kind !== "model_service")
      .flatMap(
        (endpoint) => summaries.find(({ name }) => name === endpoint.name)?.modelServiceName ?? [],
      ),
  );
  const reachable = summaries.filter(
    (summary) =>
      effective.endpoints[summary.name]?.kind !== "model_service" ||
      !endpointServices.has(summary.modelServiceName ?? summary.name),
  );
  return services
    ? [...reachable, ...gatewayOnlySummaries(effective, selection, services, reachable)]
    : reachable;
}

/**
 * Unity Gateway API a gateway-only model is invoked with when it supports it.
 * Unified Responses carries every client protocol through one translation path.
 */
const UNITY_GATEWAY_PREFERRED_API = "mlflow/v1/responses";

function unityGatewayApi(
  route: InvocationRoute | undefined,
): Pick<ServingEndpointSummary, "unityGatewayApi"> {
  return route?.via === "unity_gateway" && route.api_type
    ? { unityGatewayApi: route.api_type }
    : {};
}

function gatewayOnlySummaries(
  effective: EffectiveModelCatalog,
  selection: SelectionFeed | undefined,
  services: ReadonlySet<string>,
  existing: readonly ServingEndpointSummary[],
): ServingEndpointSummary[] {
  const represented = new Set(
    existing.flatMap((summary) => [summary.name, summary.modelServiceName]).filter(Boolean),
  );
  const index = new CatalogIdentityIndex(catalogRecords(effective.catalog));
  return [...services].sort().flatMap((service) => {
    if (!service.startsWith("system.ai.") || represented.has(service)) return [];
    const model = index.resolve(service)?.record;
    if (model?.type !== "chat") return [];
    const family = modelFamily(service);
    const name = `databricks-${service.slice("system.ai.".length)}`;
    if (represented.has(name)) return [];
    const selected =
      selection?.models[model.id] ?? selection?.models[service] ?? selection?.models[name];
    const catalog: CatalogModelRecord = {
      ...model,
      id: service,
      ...(selected?.tiers ? { tiers: structuredClone(selected.tiers) } : {}),
      ...(selected?.evidence ? { evidence: structuredClone(selected.evidence) } : {}),
    };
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
    return [
      {
        name,
        displayName: catalog.name,
        ...(family ? { family } : {}),
        task: "llm/v1/chat",
        state: "READY",
        ...(catalog.description ? { description: catalog.description } : {}),
        ...(catalog.capabilities.tools == null
          ? {}
          : { supportsTools: catalog.capabilities.tools }),
        ...(catalog.capabilities.structured_output == null
          ? {}
          : { supportsStructuredOutput: catalog.capabilities.structured_output }),
        modelSource: "foundation",
        serviceNames: Object.assign(
          {},
          ...[name, service, ...catalog.aliases].map(modelServiceNames),
        ),
        modelServiceName: modelServiceName(service) ?? service,
        unityGatewayOnly: true,
        ...unityGatewayApi(recordRoute(catalog, { apiType: UNITY_GATEWAY_PREFERRED_API })),
        ...(reasoningEfforts.length ? { reasoningEfforts } : {}),
        ...(defaultReasoningEffort.success
          ? { defaultReasoningEffort: defaultReasoningEffort.data }
          : {}),
        catalog,
      } satisfies ServingEndpointSummary,
    ];
  });
}

/**
 * Measure the embedding vector dimension of every catalog-identified embedding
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
      if (!endpointCapabilities(summary).embedding) return summary;
      const gateway = unityGatewayRoute(summary);
      const dimension =
        gateway?.protocol === "embeddings"
          ? await pingGatewayEmbeddingDimension(client, gateway.service)
          : await pingEmbeddingDimension(client, summary.name);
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

/** Embedding dimension of a gateway-only model service, queried through Unity Gateway. */
async function pingGatewayEmbeddingDimension(
  client: WorkspaceClientLike,
  service: string,
): Promise<number | undefined> {
  const transport = fetchTransport(client);
  if (!transport) return undefined;
  try {
    return await pingEmbeddingDimensionWithFetch(
      transport,
      service,
      `/${UNIFIED_RESPONSES_BASE_PATH}/embeddings`,
      { model: service },
    );
  } catch (err) {
    logger.warn("embedding ping failed", { name: service, error: toError(err) });
    return undefined;
  }
}

async function pingEmbeddingDimensionWithFetch(
  client: WorkspaceFetchClient,
  name: string,
  path = `/serving-endpoints/${encodeURIComponent(name)}/invocations`,
  body: Readonly<Record<string, unknown>> = {},
): Promise<number | undefined> {
  const response = await fetchWorkspace(client, path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...body, input: "ping" }),
  });
  const result: unknown = await response.json();
  const data = isRecord(result) && Array.isArray(result.data) ? result.data : [];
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
      ...(options.threshold !== undefined ? { threshold: options.threshold } : {}),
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
