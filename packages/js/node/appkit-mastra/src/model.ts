/**
 * Databricks models for Mastra agents.
 *
 * `@dbx-tools/model-runtime` owns selection, AI Decide routing, retries, cooldowns and
 * moving between models. This module supplies what only Mastra knows: whose credential
 * a request uses, which model it asked for, and the conversation it belongs to. An
 * agent run holds one {@link ModelRoute}; a single-turn helper uses {@link buildModel}.
 * Catalogue and authentication errors propagate, so callers see the SDK's message.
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
  ModelGateway,
  AiDecideRouterService,
  aiDecideTiersFor,
  aiDecideVirtualEndpoint,
  type NativeRoute,
  type ResolvedNativeModel,
  routingSession,
  type RoutingSession,
  requestedFeatures,
  uiModelMessages,
} from "@dbx-tools/model-runtime";
import {
  createModelCatalogClient,
  TierSchema,
  type ModelCatalogClient,
  type Tier,
} from "@dbx-tools/dbx-model-catalog";
import { modelCatalog, selection } from "@dbx-tools/model";
import {
  gatewayDecode,
  type DatabricksImageModel,
  type DatabricksLanguageModel,
} from "@dbx-tools/model-transport";
import { isRecord, log } from "@dbx-tools/shared-core";
import {
  AI_DECIDE_AUTO_TIER,
  type ModelOptimization,
  type ServingEndpointSummary,
} from "@dbx-tools/shared-model";
import {
  MODEL_GATEWAY_DEFAULTS,
  aiDecideModelId,
  aiDecideTierFromModelId,
  type AiDecideUpgrade,
  type AiDecideUpgradeInput,
  type ResolvedModelGatewayOptions,
} from "@dbx-tools/shared-model-gateway";
import { MASTRA_THREAD_ID_KEY, RequestContext } from "@mastra/core/request-context";
import type { ModelMessage } from "ai";
import { LRUCache } from "lru-cache";

import { recordActiveTraceAuth, recordActiveTraceModel, withMastraSpan } from "./_telemetry.ts";
import type { MastraPluginConfig } from "./config.ts";
import { resolveIdentityMode } from "./identity.ts";
import {
  MASTRA_AI_DECIDE_REASONING_EFFORT_KEY,
  MASTRA_AI_DECIDE_SESSION_KEY,
  MASTRA_AI_DECIDE_UPGRADE_KEY,
  MASTRA_MODEL_OVERRIDE_KEY,
  MASTRA_MODEL_ROUTE_KEY,
  MASTRA_RESOLVED_MODEL_KEY,
  MASTRA_MODEL_ROUTING_INPUT_KEY,
  type MastraModelRoute,
  type MastraRoutingSession,
  resolveServingConfig,
} from "./serving.ts";

const parseModelTier = (value: unknown): Tier | null => {
  const parsed = TierSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
};
type AiDecideConfig = Pick<
  ResolvedModelGatewayOptions,
  | "aiDecideAffinity"
  | "aiDecideSubagentScope"
  | "aiDecideProbabilityMargin"
  | "aiDecideConfidenceThreshold"
>;
/** AI Decide records shared by every caller's gateway, one service per routing policy. */
const aiDecideRouters = new Map<string, AiDecideRouterService>();

function aiDecideConfig(config: MastraPluginConfig): AiDecideConfig {
  const {
    aiDecideAffinity = MODEL_GATEWAY_DEFAULTS.aiDecideAffinity,
    aiDecideSubagentScope = MODEL_GATEWAY_DEFAULTS.aiDecideSubagentScope,
    aiDecideProbabilityMargin = MODEL_GATEWAY_DEFAULTS.aiDecideProbabilityMargin,
    aiDecideConfidenceThreshold = MODEL_GATEWAY_DEFAULTS.aiDecideConfidenceThreshold,
  } = config;
  return {
    aiDecideAffinity,
    aiDecideSubagentScope,
    aiDecideProbabilityMargin,
    aiDecideConfidenceThreshold,
  };
}

function aiDecideRouter(config: MastraPluginConfig): AiDecideRouterService {
  const options = aiDecideConfig(config);
  const key = JSON.stringify(options);
  let router = aiDecideRouters.get(key);
  if (!router) {
    router = new AiDecideRouterService(options);
    aiDecideRouters.set(key, router);
  }
  return router;
}
/** One catalog per host and identity, refreshed with the newest caller's credentials. */
interface MemoizedModelCatalog {
  readonly catalog: Promise<ModelCatalogClient>;
  /** Client of the most recent call; a rotated token arrives as a new client. */
  client: WorkspaceClient;
  /** Client used by the last refresh attempt. */
  attempted?: WorkspaceClient;
}

const modelCatalogs = new Map<string, MemoizedModelCatalog>();

/** A stable host-scoped gateway whose client tracks renewed credentials for the same principal. */
interface ModelGatewayEntry {
  readonly gateway: ModelGateway;
  client: WorkspaceClient;
}
const pendingGatewayClosures = new Set<Promise<void>>();
const modelGateways = new LRUCache<string, ModelGatewayEntry>({
  max: 128,
  ttl: 30 * 60_000,
  ttlAutopurge: true,
  updateAgeOnGet: true,
  disposeAfter: ({ gateway }) => {
    const closing = gateway.close();
    pendingGatewayClosures.add(closing);
    void closing
      .catch((error: unknown) => log.logger("mastra/model").warn("gateway close failed", { error }))
      .finally(() => pendingGatewayClosures.delete(closing));
  },
});
const workspaceClientIds = new WeakMap<object, string>();
let nextWorkspaceClientId = 0;
let defaultServiceClient: WorkspaceClient | undefined;

/** Default Responses options: stateless replay plus visible reasoning summaries. */
export const RESPONSES_PROVIDER_OPTIONS = {
  openai: {
    store: false,
    reasoningSummary: "auto",
  },
} as const;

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
   * primary agent's AI Decide selection. The live catalog chooses
   * the top available model in the tier.
   */
  modelTier?: Tier;
  /** Profile dimension used to rank eligible automatic model candidates. */
  optimizeFor?: ModelOptimization;
  /** Require documented structured-output support for the selected endpoint. */
  requiresStructuredOutput?: boolean;
  /** Require published support for image inputs. */
  requiresImageInput?: boolean;
  /** Arbitrary request, messages, JSON, or text used to build AI Decide task context. */
  routingInput?: unknown;
  /** Explicit workspace client for standalone callers such as CLIs. */
  workspaceClient?: WorkspaceClient;
  /**
   * Models to use, best first, in place of {@link modelId}. The engine moves to a
   * later one when an earlier one is limited or fails. A model the request chose
   * replaces the whole list.
   */
  modelIds?: readonly string[];
  /** Endpoint a run already uses. Its route starts there and its recorded selection is kept. */
  startWith?: string;
  /** Pick only tool-capable models when the engine chooses; a named model is used as is. */
  requiresTools?: boolean;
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
    catalogIdentity: caller.auth === "obo" ? `obo:${caller.userId}` : "service-principal",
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
  modelGateways.clear();
  await Promise.all([
    ...entries.map(async ({ catalog }) => (await catalog).close()),
    ...pendingGatewayClosures,
  ]);
  for (const router of aiDecideRouters.values()) router.dispose();
  aiDecideRouters.clear();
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
  return aiDecideRouter(config).isEnabled(
    aiDecideCandidates(
      endpoints,
      "mastra-language-model",
      "Mastra language-model transport selected for the concrete endpoint.",
    ),
    { client, identity: workspaceClientIdentity(client) },
  );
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
  const requested = overrides.modelId ?? process.env.DATABRICKS_SERVING_ENDPOINT_NAME;
  if (requested === undefined && overrides.modelTier === undefined) {
    const automatic = aiDecideModelId(AI_DECIDE_AUTO_TIER);
    if (endpoints.some((endpoint) => endpoint.name === automatic)) return automatic;
  }
  return selection.resolveModel(
    endpoints,
    selectionInput(config, requested, overrides.modelTier, undefined, overrides),
  ).modelId;
}

/** Reuse one bounded gateway per trusted identity and workspace, replacing only that identity's credential. */
function modelGateway(
  client: WorkspaceClient,
  identity: string,
  host: URL | string,
  config: MastraPluginConfig,
): ModelGateway {
  const workspace = new URL(host.toString()).origin;
  const aiDecideService = aiDecideRouter(config);
  const { ttlMs } = resolveServingConfig(config);
  const aiDecideOptions = aiDecideConfig(config);
  const key = JSON.stringify([workspace, identity, ttlMs, aiDecideOptions]);
  const existing = modelGateways.get(key);
  if (existing) {
    existing.client = client;
    return existing.gateway;
  }
  let entry: ModelGatewayEntry;
  const forwardingClient = {
    getHost: () => entry.client.getHost(),
    authenticate: (headers: Headers) => entry.client.authenticate(headers),
  };
  // Keep discovery on the SDK's serving API when the caller's client has one.
  if ("servingEndpoints" in client) {
    Object.defineProperty(forwardingClient, "servingEndpoints", {
      enumerable: true,
      get: (): unknown => Reflect.get(entry.client, "servingEndpoints"),
    });
  }
  const gateway = new ModelGateway({
    profiles: [{ client: forwardingClient, identity, workspace }],
    cacheTtlMs: ttlMs,
    aiDecideService,
    ...aiDecideOptions,
  });
  entry = { gateway, client };
  modelGateways.set(key, entry);
  return gateway;
}

/** Conversation AI Decide keeps a model for: the delegating session, then the chat thread. */
export function aiDecideSessionOf(context: RequestContext): MastraRoutingSession | undefined {
  const delegated = context.get(MASTRA_AI_DECIDE_SESSION_KEY) as MastraRoutingSession | undefined;
  if (delegated) return delegated;
  const threadId = context.get(MASTRA_THREAD_ID_KEY);
  return typeof threadId === "string" && threadId ? { key: threadId } : undefined;
}

async function modelSession(
  context: RequestContext,
  body: Readonly<Record<string, unknown>>,
  messages: readonly ModelMessage[],
): Promise<RoutingSession> {
  const known = aiDecideSessionOf(context);
  const session = await routingSession(
    "openai-chat",
    body,
    new Headers(known ? { "x-mastra-thread-id": known.key } : {}),
    messages,
  );
  return known?.agent ? { ...session, agent: known.agent } : session;
}

/** An engine route and how to describe its current model on a request. */
export interface ModelRoute {
  readonly native: NativeRoute;
  /** How the preferred model was selected. */
  readonly selection: ResolvedNativeModel["selection"];
  /** Record the route's current model as the one serving `requestContext`. */
  record(requestContext: RequestContext): void;
}

/**
 * Resolve the models one run may use. The engine owns selection, waits, cooldowns and
 * moving between models; this only turns Mastra's request context into its input.
 *
 * Precedence: the per-request override ({@link MASTRA_MODEL_OVERRIDE_KEY}, only when
 * `config.modelOverride` allows it), then the ids from the agent / plugin config, then
 * `DATABRICKS_SERVING_ENDPOINT_NAME`. With none of those the engine chooses.
 */
export async function resolveModelRoute(
  config: MastraPluginConfig,
  requestContext?: RequestContext,
  overrides: BuildModelOverrides = {},
): Promise<ModelRoute> {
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
  const serving = resolveServingConfig(config);
  const configured = overrides.modelIds ?? (overrides.modelId ? [overrides.modelId] : []);
  // An internal tier (titles, follow-ups, reviews) must not inherit the primary
  // agent's request or environment selection.
  const internalTierOnly = overrides.modelTier !== undefined && configured.length === 0;
  const override =
    serving.allowOverride && !internalTierOnly
      ? (context.get(MASTRA_MODEL_OVERRIDE_KEY) as string | undefined)
      : undefined;
  const environment = internalTierOnly ? undefined : process.env.DATABRICKS_SERVING_ENDPOINT_NAME;
  const requested = override
    ? [override]
    : configured.length > 0
      ? configured
      : environment
        ? [environment]
        : [];

  const routingInput = overrides.routingInput ?? context.get(MASTRA_MODEL_ROUTING_INPUT_KEY);
  if (
    !overrides.startWith &&
    requested.some((name) => aiDecideTierFromModelId(name)) &&
    !isRecord(routingInput)
  ) {
    throw new Error("AI Decide requires task input before selecting a concrete model");
  }
  const body = isRecord(routingInput) ? routingInput : {};
  const messages =
    (await uiModelMessages(body)) ?? gatewayDecode.decodeGatewayMessages("openai-chat", body);
  // A catalog tier id asks for the best member of that tier.
  const requestedModels = requested.map((name) => {
    const tier = parseModelTier(name);
    return tier ? aiDecideModelId(tier) : name;
  });
  const {
    explicit: _explicit,
    modelTier: _modelTier,
    ...resolveOptions
  } = selectionInput(config, requested[0], overrides.modelTier, serving, overrides);
  const features = requestedFeatures(body);
  const engineChooses = requestedModels.every((name) => aiDecideTierFromModelId(name));
  const threadId = context.get(MASTRA_THREAD_ID_KEY);
  const { route: native, selection: selected } = await withMastraSpan(
    "mastra.model.route",
    { "appkit.mastra.model.auth": auth },
    async () =>
      modelGateway(client, catalogIdentity, host, config).resolveNativeModel({
        ...(requestedModels.length > 0 ? { requestedModels } : {}),
        ...(requestedModels.length === 0 && overrides.modelTier
          ? { modelTier: overrides.modelTier }
          : {}),
        ...(overrides.startWith ? { startWith: overrides.startWith } : {}),
        resolveOptions: {
          ...resolveOptions,
          ...(overrides.requiresImageInput ? { requiresImageInput: true } : {}),
        },
        messages,
        session: await modelSession(context, body, messages),
        features: {
          ...features,
          imageInput:
            overrides.requiresImageInput === true ||
            features.imageInput ||
            messages.some(hasImageInput),
          ...(overrides.requiresTools && engineChooses ? { tools: true } : {}),
          ...(overrides.requiresStructuredOutput ? { structuredOutput: true } : {}),
        },
        ...(typeof threadId === "string" && threadId ? { promptCacheKey: threadId } : {}),
        providerName: config.providerId ?? "openai",
      }),
  );

  const describe = (target: RequestContext): MastraModelRoute => {
    const { current } = native;
    const model = current.target.id;
    const recorded = target.get(MASTRA_MODEL_ROUTE_KEY) as MastraModelRoute | undefined;
    if (overrides.startWith && recorded?.model === model) return recorded;
    const catalog = current.target.endpoint?.catalog;
    if (selected.kind !== "ai-decide" && current.index > 0) {
      return {
        model,
        selection: "fallback",
        ...(catalog ? { catalog } : {}),
        requestedModel: native.preferred.id,
      };
    }
    return {
      model,
      selection:
        selected.kind === "ai-decide" || selected.kind === "tier"
          ? selected.kind
          : selected.kind === "model"
            ? "explicit"
            : "fallback",
      ...(catalog ? { catalog } : {}),
      ...(current.aiDecide ? { aiDecide: current.aiDecide } : {}),
      ...(requested[0] ? { requestedModel: requested[0] } : {}),
    };
  };
  return {
    native,
    selection: selected,
    record(target) {
      const { current } = native;
      const route = describe(target);
      target.set(
        MASTRA_AI_DECIDE_REASONING_EFFORT_KEY,
        current.candidate.reasoningEffort ?? current.aiDecide?.reasoningEffort,
      );
      target.set(MASTRA_RESOLVED_MODEL_KEY, route.model);
      target.set(MASTRA_MODEL_ROUTE_KEY, route);
      recordActiveTraceModel(route.model);
    },
  };
}

function hasImageInput({ content }: ModelMessage): boolean {
  return (
    Array.isArray(content) &&
    content.some(
      (part) =>
        part.type === "image" ||
        (part.type === "file" && part.mediaType?.startsWith("image") === true),
    )
  );
}

/**
 * Resolve one model for a fresh, single-turn call such as a title or a chart plan.
 * It may move to another model inside the call, because the prompt suits every one.
 *
 * A helper called during a run leaves that run's recorded route alone, and shares its
 * AI Decide model instead of asking for another decision.
 */
export async function buildModel(
  config: MastraPluginConfig,
  requestContext?: RequestContext,
  overrides: BuildModelOverrides = {},
): Promise<DatabricksLanguageModel> {
  const context = requestContext ?? new RequestContext();
  const running = context.get(MASTRA_MODEL_ROUTE_KEY) as MastraModelRoute | undefined;
  const pinned = overrides.modelId ?? overrides.modelIds?.[0] ?? overrides.modelTier;
  const route = await resolveModelRoute(config, context, {
    ...overrides,
    ...(running?.selection === "ai-decide" && pinned === undefined
      ? { startWith: running.model }
      : {}),
  });
  if (running) recordActiveTraceModel(route.native.current.target.id);
  else route.record(context);
  return route.native.callModel();
}

/** Resolve every usable image-generation model, best first, with cooling models last. */
export async function buildImageModels(
  config: MastraPluginConfig,
  requestContext?: RequestContext,
  overrides: BuildImageModelOverrides = {},
): Promise<DatabricksImageModel[]> {
  const { client, auth, catalogIdentity } = resolveModelWorkspaceContext(
    requestContext ?? new RequestContext(),
    config,
    overrides.workspaceClient,
  );
  recordActiveTraceAuth(auth);
  const host = await withMastraSpan("mastra.image_model.workspace_host", {}, () =>
    client.getHost(),
  );
  return modelGateway(client, catalogIdentity, host, config).imageModels({
    providerName: config.providerId ?? "databricks",
  });
}

/** Append virtual model routers only after their memoized live probes succeed. */
export async function withModelEndpoints(
  endpoints: readonly ServingEndpointSummary[],
  client: WorkspaceClient,
  config: MastraPluginConfig = {},
): Promise<ServingEndpointSummary[]> {
  const aiDecideEnabled = await aiDecideRouter(config).isEnabled(
    aiDecideCandidates(
      endpoints,
      "mastra-language-model",
      "Mastra language-model transport selected for the concrete endpoint.",
    ),
    { client, identity: workspaceClientIdentity(client) },
  );
  return [
    ...(aiDecideEnabled ? aiDecideTiersFor(endpoints).map(aiDecideVirtualEndpoint) : []),
    ...endpoints,
  ];
}

/**
 * Reserve a stronger model for the conversation's next AI Decide step. The next
 * model step re-routes, so the upgrade applies without waiting for a new turn.
 */
export async function requestAiDecideUpgrade(
  context: RequestContext,
  config: MastraPluginConfig,
  input: AiDecideUpgradeInput,
): Promise<AiDecideUpgrade> {
  const session = aiDecideSessionOf(context);
  if (!session) throw new Error("A model upgrade requires a chat thread.");
  const { client, catalogIdentity } = resolveModelWorkspaceContext(context, config);
  const upgrade = await aiDecideRouter(config).requestUpgrade(
    [{ client, identity: catalogIdentity }],
    session.key,
    input,
    session.agent,
  );
  context.set(MASTRA_AI_DECIDE_UPGRADE_KEY, upgrade.requestedAt);
  return upgrade;
}
