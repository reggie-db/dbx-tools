/**
 * Databricks Model Serving resolver for Mastra agents.
 *
 * Each agent step calls {@link buildModel} with the active
 * `RequestContext`. The user stamped by `MastraServer` carries an
 * AppKit `WorkspaceClient`; we ask it for the workspace host and a
 * fresh bearer header, then construct a request-scoped Vercel AI SDK provider
 * for the endpoint's native Databricks serving protocol.
 *
 * This module only adds the Mastra-specific glue. The actual model
 * selection - listing the workspace catalogue and resolving an
 * explicit name / model tier / fallback chain to a real endpoint id - lives
 * in `@dbx-tools/model` ({@link selection.resolveModel}) so non-Mastra consumers
 * (e.g. a job that just needs a model name) can reuse it. Here we
 * assemble the explicit ask from Mastra's request context (the
 * per-request override under {@link MASTRA_MODEL_OVERRIDE_KEY}, the
 * agent / plugin `modelId`, or `DATABRICKS_SERVING_ENDPOINT_NAME`),
 * pass the plugin's fuzzy / tier / fallback knobs through, and wrap
 * the resolved id in the ProviderV4 model Mastra accepts. Catalogue fetches fail loud: network / auth errors
 * propagate so callers see the real SDK message.
 *
 * @module
 */

import {
  createWorkspaceClient as createNativeWorkspaceClient,
  ServiceContext,
  type WorkspaceClient,
} from "@databricks/appkit";
import {
  type CallerAuth,
  callerPolicy,
  type CallerToolContext,
  createWorkspaceClient,
  type ExecutionContextLike,
  executionContextUserId,
  resolveCaller,
  type ResolvedCaller,
  withCaller,
  type WithCallerOptions,
} from "@dbx-tools/appkit";
import {
  aiDecideCandidates,
  AiDecideRouterService,
  aiDecideTiersFor,
  aiDecideVirtualEndpoint,
  routingSession,
  SMART_ROUTER_ENDPOINT,
  uiModelMessages,
  SmartRouterService,
  smartRouterCandidates,
} from "@dbx-tools/appkit-model-gateway";
import {
  createModelCatalogClient,
  TierSchema,
  type ModelCatalogClient,
  type Tier,
} from "@dbx-tools/dbx-model-catalog";
import {
  endpointCapabilities,
  image,
  modelCatalog,
  modelCatalogPolicyRecordFor,
  policy,
  selection,
} from "@dbx-tools/model";
import {
  createDatabricksImageModel,
  createDatabricksLanguageModel,
  gatewayDecode,
  type DatabricksImageModel,
  type DatabricksLanguageModel,
} from "@dbx-tools/model-protocol";
import { isRecord, log } from "@dbx-tools/shared-core";
import type { ModelOptimization, ServingEndpointSummary } from "@dbx-tools/shared-model";
import {
  aiDecideTierFromModelId,
  SMART_ROUTER_MODEL_ID,
  SmartRouterObservationSchema,
  isSmartRouterModelId,
  type AiDecideUpgrade,
  type AiDecideUpgradeInput,
} from "@dbx-tools/shared-model-gateway";
import { MASTRA_THREAD_ID_KEY, RequestContext } from "@mastra/core/request-context";
import { z } from "zod";

import { modelFetch } from "./_model-fetch.ts";
import { recordActiveTraceAuth, recordActiveTraceModel, withMastraSpan } from "./_telemetry.ts";
import type { MastraPluginConfig } from "./config.ts";
import { resolveIdentityMode } from "./identity.ts";
import {
  MASTRA_AI_DECIDE_REASONING_EFFORT_KEY,
  MASTRA_MODEL_OVERRIDE_KEY,
  MASTRA_MODEL_ROUTE_KEY,
  MASTRA_RESOLVED_MODEL_KEY,
  MASTRA_SMART_ROUTER_INPUT_KEY,
  type MastraModelRoute,
  resolveServingConfig,
} from "./serving.ts";

const parseModelTier = (value: unknown): Tier | null => {
  const parsed = TierSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
};
const smartRouter = new SmartRouterService();
const aiDecideRouter = new AiDecideRouterService();
const MASTRA_SMART_ROUTER_RESOLUTION_KEY = "mastra__smart_router_resolution";
const MASTRA_AI_DECIDE_RESOLUTION_KEY = "mastra__ai_decide_resolution";
/** One catalog per host and identity, refreshed with the newest caller's credentials. */
interface MemoizedModelCatalog {
  readonly catalog: Promise<ModelCatalogClient>;
  /** Client of the most recent call; a rotated token arrives as a new client. */
  client: WorkspaceClient;
  /** Client used by the last refresh attempt. */
  attempted?: WorkspaceClient;
}

const modelCatalogs = new Map<string, MemoizedModelCatalog>();
const workspaceClientIds = new WeakMap<object, string>();
let nextWorkspaceClientId = 0;
let defaultServiceClient: WorkspaceClient | undefined;

const ModelServiceSchema = z
  .object({
    name: z.string().describe("Unity Gateway model-service resource name."),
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
                      .passthrough()
                      .optional()
                      .describe("Pay-per-token destination configuration."),
                  })
                  .passthrough()
                  .describe("One model-service routing destination."),
              )
              .default([])
              .describe("Destinations routed by this model service."),
          })
          .passthrough()
          .describe("Model-service routing configuration."),
      })
      .passthrough()
      .optional()
      .describe("Full model-service configuration when requested."),
  })
  .passthrough()
  .describe("One Unity Gateway model service accessible to the current identity.");

const ModelServiceListResponseSchema = z
  .object({
    model_services: z
      .array(ModelServiceSchema)
      .default([])
      .describe("Accessible model services in the requested Unity Catalog parent."),
    next_page_token: z
      .string()
      .optional()
      .describe("Opaque token for the next model-service page."),
  })
  .passthrough()
  .describe("Paginated Unity Gateway model-service listing.");

interface SmartRouterModelResolution {
  readonly modelId: string;
  readonly source: MastraModelRoute["selection"];
  readonly route?: MastraModelRoute;
}

/** Default Responses options: stateless replay plus visible reasoning summaries. */
export const RESPONSES_PROVIDER_OPTIONS = {
  openai: {
    store: false,
    reasoningSummary: "auto",
  },
} as const;

/** Pick the native Databricks inference surface required by a resolved model. */
export function servingApi(modelId: string): "chat" | "responses" | "anthropic" {
  // Claude's Chat compatibility endpoint rejects image_url inside tool results.
  // Its native provider preserves multimodal tool content without translation.
  if (policy.modelFamily(modelId) === policy.ModelFamily.Claude) return "anthropic";
  return policy.modelServingApi(modelId);
}

/** Optional overrides accepted by {@link buildModel}. */
export interface BuildModelOverrides {
  /**
   * Static model id from the agent / plugin config (string sugar on
   * `def.model` or `config.defaultModel`). Loses to the per-request
   * override but wins over env / tier / fallback.
   */
  modelId?: string;
  /**
   * Catalog model tier for internal model work. When no model id is
   * supplied, this bypasses request and environment model overrides so
   * background tasks such as titles and follow-ups cannot inherit the
   * primary agent's Smart Router selection. The live catalog chooses
   * the top available model in the tier.
   */
  modelTier?: Tier;
  /** Profile dimension used to rank eligible automatic model candidates. */
  optimizeFor?: ModelOptimization;
  /** Require documented structured-output support for the selected endpoint. */
  requiresStructuredOutput?: boolean;
  /** Require published support for image inputs. */
  requiresImageInput?: boolean;
  /** Arbitrary request, messages, JSON, or text used to build Smart Router task context. */
  smartRouterInput?: unknown;
  /** Explicit workspace client for standalone callers such as CLIs. */
  workspaceClient?: WorkspaceClient;
  /**
   * Endpoint a run already selected. Rebuilds that model with the current
   * credential, ahead of every other selection input, and keeps the run's
   * recorded route.
   */
  continueModelId?: string;
}

/** Optional workspace override accepted by image-model discovery. */
export interface BuildImageModelOverrides {
  /** Explicit workspace client for standalone callers such as CLIs. */
  workspaceClient?: WorkspaceClient;
}

/** Resolved workspace client and the authentication mode backing it. */
interface ResolvedModelWorkspaceClient {
  client: WorkspaceClient;
  auth: CallerAuth;
  catalogIdentity: string;
}

function resolveModelCaller(
  requestContext?: RequestContext,
  config?: MastraPluginConfig,
): ResolvedCaller {
  return resolveCaller(requestContext, {
    policy: config ? callerPolicy(resolveIdentityMode(config.genieIdentity)) : "obo-preferred",
    serviceClient: serviceModelWorkspaceClient,
  });
}

/** Caller whose credential model calls use, or undefined with a configured model client. */
export function modelCaller(
  config: MastraPluginConfig,
  requestContext: RequestContext,
): ResolvedCaller | undefined {
  return config.modelWorkspaceClient ? undefined : resolveModelCaller(requestContext, config);
}

/** Select the credential for model discovery and inference: the configured client, then the caller. */
function resolveModelWorkspaceContext(
  requestContext?: RequestContext,
  config?: MastraPluginConfig,
  override?: WorkspaceClient,
): ResolvedModelWorkspaceClient {
  const configured = override ?? config?.modelWorkspaceClient;
  if (configured) {
    return {
      client: configured,
      auth: "service-principal",
      catalogIdentity: workspaceClientIdentity(configured),
    };
  }
  const caller = resolveModelCaller(requestContext, config);
  return {
    client: caller.client,
    auth: caller.auth,
    catalogIdentity: caller.userId ?? "default-service-principal",
  };
}

/**
 * Run a model-backed tool with the credential its model call uses. A configured
 * `modelWorkspaceClient` does not depend on the user's credential, so it skips
 * the lifetime check.
 */
export function withModelCaller<T>(
  config: MastraPluginConfig,
  context: CallerToolContext | undefined,
  options: Omit<WithCallerOptions, "policy">,
  fn: () => T | Promise<T>,
): Promise<T | undefined> {
  if (config.modelWorkspaceClient) return Promise.resolve(fn());
  return withCaller(
    context,
    {
      ...options,
      policy: callerPolicy(resolveIdentityMode(config.genieIdentity)),
      serviceClient: serviceModelWorkspaceClient,
    },
    fn,
  );
}

function workspaceClientIdentity(client: WorkspaceClient): string {
  const object = client as object;
  let identity = workspaceClientIds.get(object);
  if (!identity) {
    nextWorkspaceClientId += 1;
    identity = `workspace-client-${nextWorkspaceClientId}`;
    workspaceClientIds.set(object, identity);
  }
  return identity;
}

async function accessibleImageModelServices(
  client: WorkspaceClient,
): Promise<image.AvailableImageModelService[]> {
  const services: image.AvailableImageModelService[] = [];
  const seenTokens = new Set<string>();
  let pageToken: string | undefined;
  do {
    const response = await client.request({
      method: "GET",
      path: "/api/2.1/unity-catalog/model-services",
      query: {
        parent: "schemas/system.ai",
        page_size: "100",
        view: "FULL",
        ...(pageToken ? { page_token: pageToken } : {}),
      },
    });
    const page = ModelServiceListResponseSchema.parse(await response.json());
    services.push(
      ...page.model_services.map(({ name, config }) => ({
        modelId: name.replace(/^model-services\//, ""),
        identities: [
          name,
          ...(config?.routing.destinations.flatMap((destination) => [
            ...(destination.name ? [destination.name] : []),
            ...(destination.pay_per_token_config?.model
              ? [destination.pay_per_token_config.model]
              : []),
          ]) ?? []),
        ],
      })),
    );
    pageToken = page.next_page_token?.trim() || undefined;
    if (pageToken && seenTokens.has(pageToken)) break;
    if (pageToken) seenTokens.add(pageToken);
  } while (pageToken);
  return services;
}

async function modelCatalogClient(
  client: WorkspaceClient,
  host: URL | string,
  identity: string,
  refreshAfterMs: number,
): Promise<ModelCatalogClient> {
  const hostName = host.toString();
  const key = `${hostName}\u0000${identity}`;
  let entry = modelCatalogs.get(key);
  if (entry) {
    entry.client = client;
  } else {
    const option = modelCatalog.modelServingClientOption(client, hostName);
    const created: MemoizedModelCatalog = {
      client,
      catalog: createModelCatalogClient(undefined, {
        // AppKit clients resolve to a connection function, which the catalog calls
        // once per refresh. Other forms are injected clients without a token to rotate.
        modelServingClient:
          typeof option === "function"
            ? async () => {
                const current = created.client;
                created.attempted = current;
                const connect = modelCatalog.modelServingClientOption(current, hostName);
                if (typeof connect !== "function") {
                  throw new TypeError("Model catalog client does not expose authentication");
                }
                return connect();
              }
            : option,
        workspaceCache: { refreshAfterMs },
      }),
    };
    entry = created;
    modelCatalogs.set(key, created);
    void created.catalog.catch(() => {
      if (modelCatalogs.get(key) === created) modelCatalogs.delete(key);
    });
  }
  const catalog = await entry.catalog;
  // The catalog keeps a failed refresh for the whole refresh interval. Retry when
  // it came from another client, so an expired token does not outlive its rotation.
  const { status } = await catalog.workspaceStatus();
  if (
    (status === "unavailable" || status === "stale") &&
    entry.attempted !== undefined &&
    entry.attempted !== client
  ) {
    entry.client = client;
    await catalog.refreshWorkspace();
  }
  return catalog;
}

/** Client and catalog identity the model routes share with inference. */
function modelRouteContext(
  config: MastraPluginConfig,
  context: ExecutionContextLike,
): Pick<ResolvedModelWorkspaceClient, "client" | "catalogIdentity"> {
  return config.modelWorkspaceClient
    ? resolveModelWorkspaceContext(undefined, config)
    : { client: context.client, catalogIdentity: executionContextUserId(context) };
}

/**
 * List the serving endpoints inference can select: the configured model
 * workspace when there is one, otherwise the execution context's workspace.
 */
export async function listModelEndpoints(
  config: MastraPluginConfig,
  context: ExecutionContextLike,
): Promise<ServingEndpointSummary[]> {
  const { client, catalogIdentity } = modelRouteContext(config, context);
  const catalog = await modelCatalogClient(
    client,
    await client.getHost(),
    catalogIdentity,
    resolveServingConfig(config).ttlMs,
  );
  return modelCatalog.loadServingEndpointSummaries(catalog);
}

/** Evict the catalog overlay {@link listModelEndpoints} reads for an execution context. */
export async function evictModelEndpoints(
  config: MastraPluginConfig,
  context: ExecutionContextLike,
): Promise<void> {
  const { client, catalogIdentity } = modelRouteContext(config, context);
  const catalog = await modelCatalogClient(
    client,
    await client.getHost(),
    catalogIdentity,
    resolveServingConfig(config).ttlMs,
  );
  await catalog.evictWorkspace();
}

/** Close every catalog client owned by Mastra model selection. */
export async function closeModelCatalogs(): Promise<void> {
  const entries = [...modelCatalogs.values()];
  modelCatalogs.clear();
  await Promise.all(entries.map(async ({ catalog }) => (await catalog).close()));
}

/** Resolve the workspace client used for model discovery and inference. */
export function resolveModelWorkspaceClient(
  requestContext?: RequestContext,
  config?: MastraPluginConfig,
): WorkspaceClient {
  return resolveModelWorkspaceContext(requestContext, config).client;
}

/** Stable app-owned client for internal decisions, independent of caller/OBO context. */
export function serviceModelWorkspaceClient(): WorkspaceClient {
  if (ServiceContext.isInitialized()) return ServiceContext.get().client;
  return (defaultServiceClient ??= createWorkspaceClient(createNativeWorkspaceClient()));
}

/** Reuse the model router's identity-scoped ai_decide availability probe for a client. */
export async function aiDecideAvailable(
  config: MastraPluginConfig,
  client: WorkspaceClient,
): Promise<boolean> {
  const host = await client.getHost();
  const catalog = await modelCatalogClient(
    client,
    host,
    workspaceClientIdentity(client),
    resolveServingConfig(config).ttlMs,
  );
  const endpoints = await modelCatalog.loadServingEndpointSummaries(catalog, client);
  return aiDecideRouter.isEnabled(
    aiDecideCandidates(
      endpoints,
      "mastra-language-model",
      "Mastra language-model transport selected for the concrete endpoint.",
    ),
    client,
  );
}

/** Read a memoized route. A persisted context restores the promise as an empty object. */
function pendingResolution(
  context: RequestContext,
  key: string,
): Promise<SmartRouterModelResolution> | undefined {
  const value: unknown = context.get(key);
  return value instanceof Promise ? (value as Promise<SmartRouterModelResolution>) : undefined;
}

function selectionInput(
  config: MastraPluginConfig,
  requested: string | undefined,
  defaultTier: Tier | undefined,
  serving = resolveServingConfig(config),
  optimization?: Pick<BuildModelOverrides, "optimizeFor" | "requiresStructuredOutput">,
) {
  const requestedTier = requested !== undefined ? parseModelTier(requested) : null;
  const explicit = requestedTier === null ? requested : undefined;
  const modelTier = requestedTier ?? defaultTier;
  return {
    ...(explicit !== undefined ? { explicit } : {}),
    fuzzy: serving.fuzzy,
    threshold: serving.threshold,
    ...(modelTier !== undefined ? { modelTier } : {}),
    ...(optimization?.optimizeFor !== undefined ? { optimizeFor: optimization.optimizeFor } : {}),
    ...(optimization?.requiresStructuredOutput !== undefined
      ? { requiresStructuredOutput: optimization.requiresStructuredOutput }
      : {}),
    fallbacks: serving.fallbacks.slice(),
    liveOnly: requested === undefined,
  };
}

/**
 * Resolve an agent's unpinned default against an already-loaded live catalogue.
 *
 * With no configured id/tier/fallback, the generic model ranker selects the
 * highest-ranked currently available GPT, then falls back to the highest-ranked
 * live chat endpoint when the workspace has no GPT.
 */
export function resolveDefaultModelId(
  config: MastraPluginConfig,
  endpoints: readonly ServingEndpointSummary[],
  overrides: BuildModelOverrides = {},
): string {
  if (endpoints.some((endpoint) => endpoint.name === SMART_ROUTER_MODEL_ID)) {
    return SMART_ROUTER_MODEL_ID;
  }
  const requested = overrides.modelId ?? process.env.DATABRICKS_SERVING_ENDPOINT_NAME;
  return selection.resolveModel(
    endpoints,
    selectionInput(config, requested, overrides.modelTier, undefined, overrides),
  ).modelId;
}

/**
 * Resolve a Databricks ProviderV4 model for the current agent step. Runs
 * while `agent.stream` is inside the `asUser(req)` scope so tokens
 * are user-scoped; outside an active user context the workspace
 * client falls back to the service principal.
 *
 * Endpoint precedence: the per-request override
 * ({@link MASTRA_MODEL_OVERRIDE_KEY}, only when `config.modelOverride` allows
 * it), then {@link BuildModelOverrides.modelId} from the agent / plugin
 * config, then `DATABRICKS_SERVING_ENDPOINT_NAME`. With none of those set the
 * catalog tier and fallback ladder in `@dbx-tools/model` choose the
 * endpoint.
 */
export async function buildModel(
  config: MastraPluginConfig,
  requestContext?: RequestContext,
  overrides: BuildModelOverrides = {},
): Promise<DatabricksLanguageModel> {
  const context = requestContext ?? new RequestContext();
  // HTTP and MCP paths stamp the AppKit user on the request context via
  // `MastraServer`. Non-HTTP callers fall back to the ambient execution
  // context when no request context was supplied.
  const { client, auth, catalogIdentity } = resolveModelWorkspaceContext(
    context,
    config,
    overrides.workspaceClient,
  );
  recordActiveTraceAuth(auth);
  const host = await withMastraSpan("mastra.model.workspace_host", {}, () => client.getHost());
  const headers = new Headers();
  await withMastraSpan("mastra.model.authenticate", { "appkit.mastra.model.auth": auth }, () =>
    client.authenticate(headers),
  );
  const logger = log.logger(config);
  const serving = resolveServingConfig(config);
  const internalTierOnly = overrides.modelTier !== undefined && overrides.modelId === undefined;
  const override =
    serving.allowOverride && !internalTierOnly && overrides.continueModelId === undefined
      ? (context.get(MASTRA_MODEL_OVERRIDE_KEY) as string | undefined)
      : undefined;

  // The override / agent default / env value can be either a concrete
  // endpoint name or a catalog model-tier id. A tier id becomes a tier
  // intent (let the live catalog pick the best member); anything
  // else is an explicit name fuzzy-matched against the catalogue. An
  // internal `overrides.modelTier` (e.g. titles, follow-ups, or the chart
  // planner) is authoritative unless that caller also pins `modelId`. It must
  // not inherit the primary agent's request or environment selection.
  const requested =
    overrides.continueModelId ??
    override ??
    overrides.modelId ??
    (!internalTierOnly ? process.env.DATABRICKS_SERVING_ENDPOINT_NAME : undefined);
  const smartRouterInput = overrides.smartRouterInput ?? context.get(MASTRA_SMART_ROUTER_INPUT_KEY);
  const smartRouterRequested = isSmartRouterModelId(requested);
  const aiDecideTier = aiDecideTierFromModelId(requested);
  const aiDecideRequested = aiDecideTier !== undefined;
  if ((smartRouterRequested || aiDecideRequested) && smartRouterInput === undefined) {
    throw new Error(
      `${smartRouterRequested ? "Smart Router" : "ai_decide"} requires task input before selecting a concrete model`,
    );
  }
  let modelId: string;
  let source: MastraModelRoute["selection"];
  let route: MastraModelRoute | undefined;
  let endpointsPromise: Promise<ServingEndpointSummary[]> | undefined;
  const loadEndpoints = () => {
    endpointsPromise ??= withMastraSpan(
      "mastra.model.catalog.load",
      { "appkit.mastra.model.auth": auth },
      async () => {
        const catalog = await modelCatalogClient(client, host, catalogIdentity, serving.ttlMs);
        return modelCatalog.loadServingEndpointSummaries(catalog, client, {
          measureEmbeddingDimensions: false,
        });
      },
    );
    return endpointsPromise;
  };
  const loadEligibleEndpoints = async () => {
    const endpoints = await loadEndpoints();
    if (!overrides.requiresImageInput) return endpoints;
    return endpoints.filter((endpoint) =>
      modelCatalogPolicyRecordFor(endpoint)?.modalities.input.includes("image"),
    );
  };
  if (aiDecideRequested && overrides.modelTier === undefined && smartRouterInput !== undefined) {
    if (!isRecord(smartRouterInput)) {
      throw new Error("ai_decide requires an OpenAI Chat request body");
    }
    let pending = pendingResolution(context, MASTRA_AI_DECIDE_RESOLUTION_KEY);
    if (!pending) {
      pending = (async () => {
        const endpoints = await loadEligibleEndpoints();
        const messages =
          (await uiModelMessages(smartRouterInput)) ??
          gatewayDecode.decodeGatewayRequest("openai-chat", smartRouterInput).messages;
        const threadId = context.get(MASTRA_THREAD_ID_KEY);
        const session = await routingSession(
          "openai-chat",
          smartRouterInput,
          new Headers(typeof threadId === "string" ? { "x-mastra-thread-id": threadId } : {}),
        );
        const decision = await withMastraSpan(
          "mastra.model.ai_decide.select",
          { "appkit.mastra.model.candidate_count": endpoints.length },
          () =>
            aiDecideRouter.route({
              tier: aiDecideTier!,
              clients: [client],
              session,
              messages,
              candidates: aiDecideCandidates(
                endpoints,
                "mastra-language-model",
                "Mastra language-model transport selected for the concrete endpoint.",
              ),
            }),
        );
        const selected = decision.ranked[0];
        if (!selected) throw new Error("AI Decide selected no available model");
        return {
          modelId: selected.endpoint.name,
          source: "ai-decide" as const,
          route: {
            model: selected.endpoint.name,
            selection: "ai-decide" as const,
            aiDecide: decision.observation,
          },
        };
      })();
      context.set(MASTRA_AI_DECIDE_RESOLUTION_KEY, pending);
    }
    try {
      ({ modelId, source, route } = await pending);
    } catch (error) {
      if (context.get(MASTRA_AI_DECIDE_RESOLUTION_KEY) === pending) {
        context.set(MASTRA_AI_DECIDE_RESOLUTION_KEY, undefined);
      }
      throw error;
    }
  } else if (
    (requested === undefined || smartRouterRequested) &&
    overrides.modelTier === undefined &&
    smartRouterInput !== undefined
  ) {
    let pending = pendingResolution(context, MASTRA_SMART_ROUTER_RESOLUTION_KEY);
    if (!pending) {
      pending = (async () => {
        const endpoints = await loadEligibleEndpoints();
        const candidates = smartRouterCandidates(
          endpoints.filter((endpoint) => endpointCapabilities(endpoint).tools),
          "codex",
        );
        // An explicit Smart Router request does not need a synthetic preflight:
        // the real selection is the availability check. Auto mode still probes
        // so it can fall back to the configured model policy when unavailable.
        const enabled = smartRouterRequested || (await smartRouter.isEnabled(candidates, client));
        if (enabled) {
          const selected = await withMastraSpan(
            "mastra.model.smart_router.select",
            { "appkit.mastra.model.candidate_count": candidates.length },
            () => smartRouter.select(smartRouterInput, candidates, { client }),
          );
          const observation = SmartRouterObservationSchema.parse({
            selectedModel: selected.value.name,
            routeModel: selected.routeModel,
            harness: selected.harness,
            routerName: selected.routerName,
            source: "router",
            latencyMs: selected.latencyMs,
            ...(selected.rationale ? { rationale: selected.rationale } : {}),
            ...(selected.params ? { params: selected.params } : {}),
          });
          return {
            modelId: selected.value.name,
            source: SMART_ROUTER_MODEL_ID,
            route: {
              model: selected.value.name,
              selection: "smart-router",
              smartRouter: observation,
            },
          };
        }
        const fallback = selection.resolveModel(
          endpoints,
          selectionInput(config, requested, overrides.modelTier, serving, overrides),
        );
        return { modelId: fallback.modelId, source: fallback.source };
      })();
      context.set(MASTRA_SMART_ROUTER_RESOLUTION_KEY, pending);
    }
    try {
      ({ modelId, source, route } = await pending);
    } catch (error) {
      if (context.get(MASTRA_SMART_ROUTER_RESOLUTION_KEY) === pending) {
        context.set(MASTRA_SMART_ROUTER_RESOLUTION_KEY, undefined);
      }
      throw error;
    }
  } else {
    const endpoints = await loadEligibleEndpoints();
    const resolved = selection.resolveModel(
      endpoints,
      selectionInput(config, requested, overrides.modelTier, serving, overrides),
    );
    modelId = resolved.modelId;
    source = resolved.source;
    route = {
      model: modelId,
      selection: source,
    };
  }
  if (isSmartRouterModelId(modelId) || aiDecideTierFromModelId(modelId)) {
    throw new Error("Virtual model routing did not resolve to a concrete serving endpoint");
  }
  logger.debug("model selected", { modelId, source, requested });
  if (!route) {
    if (source === "smart-router" || source === "ai-decide") {
      throw new Error("Virtual model selection metadata is unavailable");
    }
    route = {
      model: modelId,
      selection: source,
    };
  }
  const continued = context.get(MASTRA_MODEL_ROUTE_KEY) as MastraModelRoute | undefined;
  if (overrides.continueModelId && continued?.model === modelId) route = continued;
  else if (requested) route = { ...route, requestedModel: requested };
  const endpoint = (await loadEndpoints()).find((candidate) => candidate.name === modelId);
  if (endpoint?.catalog) route = { ...route, catalog: endpoint.catalog };
  context.set(MASTRA_AI_DECIDE_REASONING_EFFORT_KEY, route.aiDecide?.reasoningEffort);
  context.set(MASTRA_RESOLVED_MODEL_KEY, modelId);
  context.set(MASTRA_MODEL_ROUTE_KEY, route);
  recordActiveTraceModel(modelId);

  // A Unity Gateway-only model has no invocable serving endpoint; its serving
  // endpoint, when listed, rejects inference. Call its model service with the
  // API its catalog route names (Unified Responses, else Chat Completions).
  const gatewayRoute = policy.unityGatewayRoute(endpoint);
  const gateway =
    gatewayRoute && gatewayRoute.protocol !== "embeddings"
      ? { service: gatewayRoute.service, protocol: gatewayRoute.protocol }
      : undefined;
  // The documented limit replaces an endpoint default (8,192 on Unity Gateway for Claude);
  // the thread id keeps each conversation's prompt prefix cached between steps.
  const maxOutputTokens = endpoint?.catalog?.limits?.output;
  const threadId = context.get(MASTRA_THREAD_ID_KEY);
  // Documented limits: a model that rejects a forced tool choice gets `auto` plus
  // a note, and an adaptive-only Claude gets adaptive thinking, as in the gateway.
  const limits = {
    ...(endpoint?.catalog?.capabilities.forced_tool_choice === false
      ? { forcedToolChoice: false }
      : {}),
    ...(policy.reasoningControl(endpoint) === "adaptive" ? { adaptiveThinkingOnly: true } : {}),
  };
  return createDatabricksLanguageModel({
    modelId: gateway?.service ?? modelId,
    protocol: gateway ? gateway.protocol : servingApi(modelId),
    host,
    ...(gateway ? { unityGateway: true } : {}),
    headers: Object.fromEntries(headers.entries()),
    providerName: config.providerId ?? "openai",
    fetch: modelFetch(client, host),
    ...(typeof maxOutputTokens === "number" && maxOutputTokens > 0 ? { maxOutputTokens } : {}),
    ...(typeof threadId === "string" && threadId ? { promptCacheKey: threadId } : {}),
    ...(Object.keys(limits).length > 0 ? { limits } : {}),
  });
}

/** Request values {@link buildModel} records about the endpoint it selected. */
const SELECTION_KEYS = [
  MASTRA_AI_DECIDE_REASONING_EFFORT_KEY,
  MASTRA_RESOLVED_MODEL_KEY,
  MASTRA_MODEL_ROUTE_KEY,
] as const;

/** One model of a fallback list with the request values that describe it. */
export interface SelectedModel {
  model: DatabricksLanguageModel;
  /** Mark this model as the one serving `requestContext`. */
  select(requestContext: RequestContext): void;
}

function selectedModel(model: DatabricksLanguageModel, built: RequestContext): SelectedModel {
  const values = SELECTION_KEYS.map((key) => [key, built.get(key)] as const);
  return {
    model,
    select: (target) => values.forEach(([key, value]) => target.set(key, value)),
  };
}

/** Rebuild the endpoint a run already uses with this request's credential. */
export async function continueModel(
  config: MastraPluginConfig,
  requestContext: RequestContext,
  modelId: string,
): Promise<SelectedModel> {
  const model = await buildModel(config, requestContext, { continueModelId: modelId });
  return selectedModel(model, requestContext);
}

/**
 * Build a primary model and the models Mastra may fall back to while a run is under way.
 * The primary is selected exactly like {@link buildModel}. A model the request chose
 * replaces the whole list, and fallbacks that resolve to an earlier endpoint are dropped.
 */
export async function buildModelList(
  config: MastraPluginConfig,
  requestContext: RequestContext,
  modelIds: readonly string[],
): Promise<SelectedModel[]> {
  const chosen =
    resolveServingConfig(config).allowOverride && requestContext.get(MASTRA_MODEL_OVERRIDE_KEY);
  const [primaryId, ...fallbackIds] = modelIds;
  const primary = selectedModel(
    await buildModel(config, requestContext, primaryId === undefined ? {} : { modelId: primaryId }),
    requestContext,
  );
  const fallbacks = await Promise.all(
    (chosen ? [] : fallbackIds).map(async (modelId) => {
      // Building a fallback must not describe the request as served by it.
      const context = new RequestContext(requestContext.entries());
      const model = await buildModel({ ...config, modelOverride: false }, context, { modelId });
      context.set(MASTRA_MODEL_ROUTE_KEY, {
        ...(context.get(MASTRA_MODEL_ROUTE_KEY) as MastraModelRoute),
        selection: "fallback",
        requestedModel: primary.model.modelId,
      } satisfies MastraModelRoute);
      return selectedModel(model, context);
    }),
  );
  const seen = new Set<string>();
  return [primary, ...fallbacks].filter(
    ({ model }) => !seen.has(model.modelId) && seen.add(model.modelId),
  );
}

/** Resolve every usable image-generation model, best-first, from the runtime catalog. */
export async function buildImageModels(
  config: MastraPluginConfig,
  requestContext?: RequestContext,
  overrides: BuildImageModelOverrides = {},
): Promise<DatabricksImageModel[]> {
  const context = requestContext ?? new RequestContext();
  const { client, auth, catalogIdentity } = resolveModelWorkspaceContext(
    context,
    config,
    overrides.workspaceClient,
  );
  recordActiveTraceAuth(auth);
  const host = await withMastraSpan("mastra.image_model.workspace_host", {}, () =>
    client.getHost(),
  );
  const headers = new Headers();
  await withMastraSpan(
    "mastra.image_model.authenticate",
    { "appkit.mastra.model.auth": auth },
    () => client.authenticate(headers),
  );
  const serving = resolveServingConfig(config);
  const catalog = await modelCatalogClient(client, host, catalogIdentity, serving.ttlMs);
  let modelServices: image.AvailableImageModelService[] = [];
  try {
    modelServices = await accessibleImageModelServices(client);
  } catch (error) {
    log.logger(config).warn("image model-service discovery failed", { error });
  }
  const candidates = image.imageGenerationModelCandidates(
    await catalog.effectiveCatalog(),
    modelServices,
  );
  log.logger(config).debug("image models selected", {
    models: candidates.map(({ modelId, source }) => ({ modelId, source })),
  });
  return candidates.map(({ modelId }) =>
    createDatabricksImageModel({
      modelId,
      host: host.toString(),
      headers: Object.fromEntries(headers.entries()),
      providerName: config.providerId ?? "databricks",
      fetch: modelFetch(client, host),
    }),
  );
}

/** Append virtual model routers only after their memoized live probes succeed. */
export async function withModelRouterEndpoints(
  endpoints: readonly ServingEndpointSummary[],
  client: WorkspaceClient,
): Promise<ServingEndpointSummary[]> {
  const candidates = smartRouterCandidates(
    endpoints.filter((endpoint) => endpointCapabilities(endpoint).tools),
    "codex",
  );
  const [smartRouterEnabled, aiDecideEnabled] = await Promise.all([
    smartRouter.isEnabled(candidates, client),
    aiDecideRouter.isEnabled(
      aiDecideCandidates(
        endpoints,
        "mastra-language-model",
        "Mastra language-model transport selected for the concrete endpoint.",
      ),
      client,
    ),
  ]);
  return [
    ...(smartRouterEnabled ? [SMART_ROUTER_ENDPOINT] : []),
    ...(aiDecideEnabled ? aiDecideTiersFor(endpoints).map(aiDecideVirtualEndpoint) : []),
    ...endpoints,
  ];
}

/**
 * Reserve a stronger model for the thread's next AI Decide step. The next
 * model step re-routes, so the upgrade applies without waiting for a new turn.
 */
export async function requestAiDecideUpgrade(
  context: RequestContext,
  config: MastraPluginConfig,
  input: AiDecideUpgradeInput,
): Promise<AiDecideUpgrade> {
  const threadId = context.get(MASTRA_THREAD_ID_KEY);
  if (typeof threadId !== "string" || !threadId) {
    throw new Error("A model upgrade requires a chat thread.");
  }
  const upgrade = await aiDecideRouter.requestUpgrade(
    [resolveModelWorkspaceClient(context, config)],
    threadId,
    input,
  );
  context.set(MASTRA_AI_DECIDE_RESOLUTION_KEY, undefined);
  return upgrade;
}
