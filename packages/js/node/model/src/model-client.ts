/**
 * Authentication-aware Databricks Model Serving client.
 *
 * This is the portable entry point used by generated Python bindings. It keeps
 * authentication, endpoint discovery, caching, normalization, ranking, route
 * selection, route construction, and published metadata in Node while exposing
 * one small client.
 *
 * @module
 */
import { ModelServingClient } from "@databricks/sdk-modelserving/v1";
import { createAuthClient, type AuthClient, type DatabricksAuthOptions } from "@dbx-tools/auth";
import {
  createModelCatalogClient,
  createModelCatalogIndex,
  type ModelCatalogIndex,
  type CatalogModelRecord,
  type ModelCatalogClient,
  type SelectionFeed,
} from "@dbx-tools/dbx-model-catalog";
import { urlBuilder } from "@dbx-tools/shared-core";
import {
  type ModelQuery,
  type RankedModel,
  type ResolvedModelSelection,
  type ResolveModelInput,
  type ServingEndpointSummary,
} from "@dbx-tools/shared-model";

import {
  aiGatewayCodexResponsesUrl,
  chatCompletionsUrl,
  invocationsUrl,
  responsesUpstreamUrl,
  UNIFIED_RESPONSES_BASE_PATH,
  unifiedResponsesUrl,
} from "./invoke.ts";
import {
  DEFAULT_MODEL_CACHE_TTL_MS,
  loadServingEndpointSummaries,
  modelServingClientOption,
  type LoadServingEndpointSummariesOptions,
  type WorkspaceClientLike,
} from "./model-catalog.ts";
import {
  modelServingApi,
  prefersSystemModelService,
  systemModelService,
  unityGatewayRoute,
  type UnityGatewayRoute,
} from "./policy.ts";
import { lookupModels, resolveModel } from "./selection.ts";

/** Default lifetime for one live endpoint catalogue. */
export const DEFAULT_MODEL_CLIENT_CACHE_TTL_MS = DEFAULT_MODEL_CACHE_TTL_MS;

/** Authentication options exposed by the portable model client. */
export type ModelAuthOptions = DatabricksAuthOptions;

/** Construction options for {@link createModelClient}. */
export interface ModelClientOptions {
  /** Databricks authentication and profile selection options. */
  auth?: ModelAuthOptions;
  /** Existing authentication lifecycle to reuse for model discovery. */
  authClient?: AuthClient;
  /** In-memory endpoint catalogue TTL in milliseconds. */
  cacheTtlMs?: number;
  /** Prefer `system.ai.*` services over serving endpoints for non-exact model selection. */
  preferSystemModels?: boolean;
}

/** Secret-free runtime identity and cache configuration. */
export interface ModelClientStatus {
  readonly profile?: string;
  readonly host: string;
  readonly principal: string;
  readonly workspaceId?: string;
  readonly cacheTtlMs: number;
  readonly preferSystemModels: boolean;
}

/** Serving protocol selected for one resolved model. */
export type ModelProtocol = "chat" | "responses" | "embeddings";

/** Model selection plus route controls. */
export interface ModelRouteInput extends ResolveModelInput {
  /** Force a live endpoint catalogue refresh before selection. */
  refresh?: boolean;
  /** Requested upstream protocol. Defaults from endpoint task and model policy. */
  protocol?: ModelProtocol;
  /** Whether authentication may run an interactive login. */
  login?: boolean;
}

/** Fully resolved Databricks route for a model request. */
export interface ModelRoute {
  readonly modelId: string;
  readonly endpoint?: ServingEndpointSummary;
  readonly source: ResolvedModelSelection["source"];
  readonly protocol: ModelProtocol;
  readonly host: string;
  readonly apiBase: string;
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly catalog?: CatalogModelRecord;
}

/** Per-listing discovery controls. Omit to include gateway services and measure embedding dimensions. */
export type ModelListOptions = Pick<
  LoadServingEndpointSummariesOptions,
  "measureEmbeddingDimensions" | "includeModelServices" | "modelServiceTimeoutMs"
>;

/** Stable model facade shared by Node and generated language bindings. */
export interface ModelClient extends AsyncDisposable {
  listModels(refresh?: boolean, options?: ModelListOptions): Promise<ServingEndpointSummary[]>;
  /** Snapshot for catalog-owned classification of an explicitly allowed inventory. */
  catalogIndex(): Promise<ModelCatalogIndex>;
  selection(refresh?: boolean): Promise<SelectionFeed>;
  searchModels(query?: ModelQuery, refresh?: boolean): Promise<RankedModel[]>;
  route(input?: ModelRouteInput): Promise<ModelRoute>;
  catalog(model: string | ServingEndpointSummary): Promise<CatalogModelRecord | undefined>;
  evictCatalog(options?: { all?: boolean }): Promise<void>;
  close(): Promise<void>;
  status(): ModelClientStatus;
}

interface DatabricksModelClient {
  readonly auth: AuthClient;
  host(): string;
  principal(): string;
  workspaceId(): string | undefined;
  workspace(): Promise<WorkspaceClientLike>;
}

class AuthenticatedModelClient implements DatabricksModelClient {
  private readonly workspaceClient: Promise<WorkspaceClientLike>;

  constructor(readonly auth: AuthClient) {
    this.workspaceClient = Promise.resolve({
      fetch: auth,
      modelServing: new ModelServingClient({
        host: auth.host,
        ...(auth.workspaceId ? { workspaceId: auth.workspaceId } : {}),
        credentials: {
          name: () => auth.authType,
          authHeaders: async () =>
            Object.entries(await auth.headers()).map(([key, value]) => ({ key, value })),
        },
        profileOptions: {
          noProfile: true,
          disableEnv: true,
        },
      }),
    });
  }

  host(): string {
    return this.auth.host;
  }

  principal(): string {
    return this.auth.principal;
  }

  workspaceId(): string | undefined {
    return this.auth.workspaceId;
  }

  workspace(): Promise<WorkspaceClientLike> {
    return this.workspaceClient;
  }
}

class DefaultModelClient implements ModelClient {
  private readonly workspaceClient: Promise<WorkspaceClientLike>;
  private readonly catalogClient: Promise<ModelCatalogClient>;

  constructor(
    private readonly client: DatabricksModelClient,
    private readonly cacheTtlMs: number,
    private readonly preferSystemModels: boolean,
  ) {
    this.workspaceClient = client.workspace();
    this.catalogClient = this.workspaceClient.then((workspace) =>
      createModelCatalogClient(undefined, {
        modelServingClient: modelServingClientOption(workspace, client.host()),
        workspaceCache: { refreshAfterMs: cacheTtlMs },
      }),
    );
  }

  async listModels(refresh = false, options?: ModelListOptions): Promise<ServingEndpointSummary[]> {
    return cloneEndpoints(await this.catalogue(refresh, options));
  }

  async catalogIndex(): Promise<ModelCatalogIndex> {
    const catalog = await this.catalogClient;
    return createModelCatalogIndex(await catalog.catalog(), await catalog.searchIndex());
  }

  async selection(refresh = false): Promise<SelectionFeed> {
    const catalog = await this.catalogClient;
    if (refresh) await catalog.refreshWorkspace();
    return structuredClone(await catalog.selection());
  }

  async searchModels(query: ModelQuery = {}, refresh = false): Promise<RankedModel[]> {
    return lookupModels(await this.catalogue(refresh), query, {
      preferSystemModels: this.preferSystemModels,
    }).map(({ endpoint, ...ranked }) => ({
      ...ranked,
      endpoint: cloneEndpoint(endpoint),
    }));
  }

  async route(input: ModelRouteInput = {}): Promise<ModelRoute> {
    const { refresh = false, protocol: requestedProtocol, login, ...selection } = input;
    const effectiveSelection =
      requestedProtocol === "embeddings" && selection.task === undefined
        ? { ...selection, task: "llm/v1/embeddings" }
        : selection;
    const catalogue = await this.catalogue(refresh);
    let resolved = resolveModel(catalogue, effectiveSelection, {
      preferSystemModels: this.preferSystemModels,
    });
    if (resolved.source === "unmatched") {
      resolved = resolveModel(await this.catalogue(true), effectiveSelection, {
        preferSystemModels: this.preferSystemModels,
      });
    }
    const endpoint = (await this.catalogue(false)).find(
      (candidate) => candidate.name === resolved.modelId,
    );
    const protocol = requestedProtocol ?? inferProtocol(endpoint, resolved.modelId);
    const host = this.client.host();
    const service = protocol === "responses" && endpoint ? systemModelService(endpoint) : undefined;
    const system =
      service !== undefined &&
      prefersSystemModelService(
        selection.explicit,
        resolved.modelId,
        service,
        this.preferSystemModels,
      );
    // Keep the caller's protocol when the service supports it; Anthropic Messages
    // is not a route protocol, so Claude falls back to Unified Responses here.
    const preferred = unityGatewayRoute(
      endpoint,
      protocol === "embeddings" ? ["embeddings"] : [protocol, "responses", "chat"],
    );
    const gateway =
      preferred && preferred.protocol !== "anthropic"
        ? { service: preferred.service, protocol: preferred.protocol }
        : undefined;
    const url = gateway
      ? gatewayUrl(host, gateway)
      : system
        ? aiGatewayCodexResponsesUrl(host)
        : routeUrl(host, resolved.modelId, protocol);
    const headers = await this.client.auth.headers({ login });
    const catalog = endpoint?.catalog ?? (await this.catalog(resolved.modelId));
    return {
      modelId: gateway?.service ?? (system ? service : resolved.modelId),
      ...(endpoint ? { endpoint: cloneEndpoint(endpoint) } : {}),
      source: resolved.source,
      protocol: gateway?.protocol ?? protocol,
      host,
      apiBase: urlBuilder(host)!.withPathReplace("serving-endpoints").toString(),
      url,
      headers,
      ...(catalog ? { catalog } : {}),
    };
  }

  async catalog(model: string | ServingEndpointSummary): Promise<CatalogModelRecord | undefined> {
    if (typeof model !== "string" && model.catalog) return model.catalog;
    const catalog = await this.catalogClient;
    const identities =
      typeof model === "string"
        ? [model]
        : [model.name, model.modelServiceName, ...Object.values(model.serviceNames ?? {})].filter(
            (identity): identity is string => Boolean(identity),
          );
    for (const identity of identities) {
      const record = await catalog.get(identity);
      if (record) return record;
    }
    return undefined;
  }

  async evictCatalog(options?: { all?: boolean }): Promise<void> {
    await (await this.catalogClient).evictWorkspace(options);
  }

  async close(): Promise<void> {
    await (await this.catalogClient).close();
  }

  async [Symbol.asyncDispose](): Promise<void> {
    await this.close();
  }

  status(): ModelClientStatus {
    return {
      ...(this.client.auth.profile ? { profile: this.client.auth.profile } : {}),
      host: this.client.host(),
      principal: this.client.principal(),
      ...(this.client.workspaceId() ? { workspaceId: this.client.workspaceId() } : {}),
      cacheTtlMs: this.cacheTtlMs,
      preferSystemModels: this.preferSystemModels,
    };
  }

  private async catalogue(
    refresh: boolean,
    options: ModelListOptions = {},
  ): Promise<readonly ServingEndpointSummary[]> {
    return loadServingEndpointSummaries(await this.catalogClient, await this.workspaceClient, {
      ...options,
      measureEmbeddingDimensions: options.measureEmbeddingDimensions ?? true,
      refresh,
      modelServiceTtlMs: this.cacheTtlMs,
    });
  }
}

/** Create an authentication-aware Databricks model client. */
export async function createModelClient(options: ModelClientOptions = {}): Promise<ModelClient> {
  const cacheTtlMs = validateCacheTtl(options.cacheTtlMs);
  return new DefaultModelClient(
    new AuthenticatedModelClient(options.authClient ?? (await createAuthClient(options.auth))),
    cacheTtlMs,
    options.preferSystemModels ?? false,
  );
}

/** @internal Construct a model client around a test or host-owned Databricks client. */
export function createModelClientWithDatabricksClient(
  client: DatabricksModelClient,
  cacheTtlMs = DEFAULT_MODEL_CLIENT_CACHE_TTL_MS,
  preferSystemModels = false,
): ModelClient {
  return new DefaultModelClient(client, validateCacheTtl(cacheTtlMs), preferSystemModels);
}

function validateCacheTtl(value = DEFAULT_MODEL_CLIENT_CACHE_TTL_MS): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error("Model client cacheTtlMs must be a positive finite number");
  }
  return value;
}

function inferProtocol(
  endpoint: ServingEndpointSummary | undefined,
  modelId: string,
): ModelProtocol {
  if (endpoint?.task === "llm/v1/embeddings") return "embeddings";
  return modelServingApi(modelId);
}

/** Unity Gateway request URL for a gateway-only model's catalog route. */
function gatewayUrl(
  host: string,
  gateway: Omit<UnityGatewayRoute, "protocol"> & { readonly protocol: ModelProtocol },
): string {
  switch (gateway.protocol) {
    case "responses":
      return unifiedResponsesUrl(host);
    case "chat":
      return new URL(`${UNIFIED_RESPONSES_BASE_PATH}/chat/completions`, host).toString();
    case "embeddings":
      return new URL(`${UNIFIED_RESPONSES_BASE_PATH}/embeddings`, host).toString();
  }
}

function routeUrl(host: string, modelId: string, protocol: ModelProtocol): string {
  if (protocol === "responses") return responsesUpstreamUrl(host, modelId);
  if (protocol === "chat" && modelServingApi(modelId) === "responses") {
    return chatCompletionsUrl(host);
  }
  return invocationsUrl(host, modelId);
}

function cloneEndpoints(endpoints: readonly ServingEndpointSummary[]): ServingEndpointSummary[] {
  return endpoints.map(cloneEndpoint);
}

function cloneEndpoint(endpoint: ServingEndpointSummary): ServingEndpointSummary {
  return {
    ...endpoint,
    ...(endpoint.profile ? { profile: { ...endpoint.profile } } : {}),
    ...(endpoint.serviceNames ? { serviceNames: { ...endpoint.serviceNames } } : {}),
    ...(endpoint.reasoningEfforts ? { reasoningEfforts: [...endpoint.reasoningEfforts] } : {}),
    ...(endpoint.catalog ? { catalog: structuredClone(endpoint.catalog) } : {}),
  };
}
