/**
 * Protocol-independent gateway service used by plugin and standalone routes.
 *
 * @module
 */

import { TierSchema, type Tier } from "@dbx-tools/dbx-model-catalog/browser";
import {
  AiDecideError,
  modelTemperatureSupportFor,
  type AiDecideCandidate,
  type AiDecideSelection,
  observeModelUsage,
  type ModelTranslationObservation,
  ModelEvents,
  type ModelEventListener,
} from "@dbx-tools/model";
import { gatewayDecode } from "@dbx-tools/model-protocol";
import { isRecord, log } from "@dbx-tools/shared-core";
import {
  AiDecideObjectiveSchema,
  type AiDecideObservation,
  toModelDisplayName,
  type ModelSource,
  type ServingEndpointSummary,
  type ClientProtocol,
  type ModelRequestTerminal,
  type ModelFailure,
} from "@dbx-tools/shared-model";
import type {
  GatewayRoute,
  ModelCapabilityOverride,
  ModelGatewayOptions as GatewayServerOptions,
  ModelListResponse,
  SmartRouterObservation,
  SmartRouterMode,
  RateLimitFallbackModel,
  RateLimitFallbackRules,
  RateLimitCooldownPolicy,
  ModelTarget,
  RequestedFeatures,
} from "@dbx-tools/shared-model-gateway";
import {
  AI_DECIDE_CONFIDENCE_HEADER,
  AI_DECIDE_MODEL_ID,
  AI_DECIDE_OBJECTIVE_HEADER,
  AI_DECIDE_SELECTED_MODEL_HEADER,
  ModelGatewayOptionsSchema,
  SMART_ROUTER_HARNESS_HEADER,
  SMART_ROUTER_MODEL_ID,
  SMART_ROUTER_PROFILER_STATUS_HEADER,
  SMART_ROUTER_ROUTE_MODEL_HEADER,
  SMART_ROUTER_SELECTED_MODEL_HEADER,
  SMART_ROUTER_SERVED_TIER_HEADER,
  SMART_ROUTER_SOURCE_HEADER,
  SMART_ROUTER_TASK_TIER_HEADER,
  isAiDecideModelId,
  isSmartRouterModelId,
  parseRateLimitFallbackModels,
  rateLimitFallbackModelAliases,
  RateLimitFallbackRulesSchema,
} from "@dbx-tools/shared-model-gateway";
import type { ModelMessage } from "ai";
import { z } from "zod";

import { aiDecideCandidates, AiDecideRouterService } from "./ai-decide.ts";
import { listModelsPayload } from "./models.ts";
import {
  ProfileFallback,
  observeProfileAttempt,
  type ModelGatewayProfile,
  type ProfileAvailableOptions,
} from "./profile-fallback.ts";
import { adaptInferenceReasoning, learnAndAdaptReasoningRetry } from "./reasoning-adapt.ts";
import {
  DatabricksModelRegistry,
  type ModelRegistry,
  type ModelRegistryOptions,
} from "./registry.ts";
import { requestedFeatures, resolveRoute, UnsupportedGatewayFeatureError } from "./router.ts";
import {
  SmartModelRouter,
  type SmartRouterService,
  type SmartRouterStore,
} from "./smart-router.ts";
import { translateGatewayRequest } from "./translation.ts";
import { fetchDatabricks, gatewayResponseHeaders, repairDatabricksResponse } from "./transport.ts";

const logger = log.logger("appkit/model-gateway");

const gatewayFields = ModelGatewayOptionsSchema.shape;

/** Serializable runtime settings whose defaults come from the shared gateway schema. */
const GatewayRuntimeSettingsSchema = z
  .object({
    smartRouter: gatewayFields.smartRouter,
    smartRouterContextTokenBudget: gatewayFields.smartRouterContextTokenBudget,
    smartRouterProbeRefreshIntervalMs: gatewayFields.smartRouterProbeRefreshIntervalMs,
    smartRouterProbeTtlMs: gatewayFields.smartRouterProbeTtlMs,
    smartRouterRouteTtlSeconds: gatewayFields.smartRouterRouteTtlSeconds,
    smartRouterTimeoutMs: gatewayFields.smartRouterTimeoutMs,
    preferSystemModels: gatewayFields.preferSystemModels,
    events: gatewayFields.events,
  })
  .describe("Model-gateway runtime settings resolved by the in-process gateway.");
const DATABRICKS_TEMPERATURE_MIN = 0;
const DATABRICKS_TEMPERATURE_MAX = 2;
const REQUEST_NORMALIZATION_HEADER = "x-dbx-tools-request-normalization";
const REQUEST_DUPLICATE_ITEMS_HEADER = "x-dbx-tools-request-duplicate-items";
const REQUEST_DUPLICATE_TOOLS_HEADER = "x-dbx-tools-request-duplicate-tools";

interface GatewayRequestStats {
  readonly duplicateItems: number;
  readonly duplicateTools: number;
}

interface GatewayEventRequest {
  readonly requestId: string;
  readonly startedAt: number;
  readonly selectionSource: "explicit" | "configured-default" | "model-tier" | "automatic";
  readonly requestedModelTier?: string;
  readonly rawRequestedModel?: string;
  requestedModel?: string;
  actualModel?: string;
  started: boolean;
  attempt: number;
  translation?: ModelTranslationObservation;
  bodyFailure?: ModelFailure;
}

/** Model gateway runtime configuration. */
export interface ModelGatewayOptions extends Readonly<
  Pick<
    GatewayServerOptions,
    | "smartRouter"
    | "smartRouterContextTokenBudget"
    | "smartRouterProbeRefreshIntervalMs"
    | "smartRouterProbeTtlMs"
    | "smartRouterRouteTtlSeconds"
    | "smartRouterTimeoutMs"
    | "model"
    | "preferSystemModels"
    | "rateLimitFallbackModel"
    | "rateLimitFallbackRules"
    | "events"
  >
> {
  readonly modelTier?: Tier;
  /** Age after which the current model catalogue is served while a refresh runs. */
  readonly cacheTtlMs?: number;
  /** Save the catalogue of the configured `profiles` on disk for the next process. */
  readonly persistCatalogue?: boolean;
  readonly smartRouterService?: SmartRouterService;
  readonly smartRouterStore?: SmartRouterStore;
  readonly aiDecideService?: AiDecideRouterService;
  readonly overrides?: readonly ModelCapabilityOverride[];
  readonly profiles?: readonly ModelGatewayProfile[];
}

/** Error carrying an HTTP status and protocol-safe message. */
export class ModelGatewayError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code: string | number = status,
    readonly headers: Readonly<Record<string, string>> = {},
  ) {
    super(message);
    this.name = "ModelGatewayError";
  }
}

/** AppKit-scoped model gateway with dynamic model discovery and streaming inference. */
export class ModelGateway {
  private readonly registry: ModelRegistry;
  private readonly smartRouter?: SmartModelRouter;
  private readonly aiDecide: AiDecideRouterService;
  private readonly smartRouterMode: SmartRouterMode;
  private readonly model?: string;
  private readonly modelTier?: Tier;
  private readonly preferSystemModels: boolean;
  private readonly profileFallback?: ProfileFallback;
  private readonly primaryProfile?: ModelGatewayProfile;
  private readonly ownsRegistry: boolean;
  private readonly ownsAiDecide: boolean;
  private readonly ownsSmartRouter: boolean;
  private readonly chains: readonly RateLimitFallbackModel[];
  private readonly eventFeed: ModelEvents;
  private readonly counterObservation?: ProfileAvailableOptions;
  private readonly rateLimitFallbackRules: RateLimitFallbackRules;
  private closing?: Promise<void>;

  constructor(options: ModelGatewayOptions = {}, registry?: ModelRegistry) {
    this.ownsRegistry = registry === undefined;
    this.ownsAiDecide = options.aiDecideService === undefined;
    this.ownsSmartRouter = options.smartRouterService === undefined;
    this.primaryProfile = options.profiles?.[0];
    this.profileFallback =
      options.profiles && options.profiles.length > 0
        ? new ProfileFallback(options.profiles)
        : undefined;
    this.chains = parseRateLimitFallbackModels(options.rateLimitFallbackModel);
    this.rateLimitFallbackRules = RateLimitFallbackRulesSchema.parse(
      options.rateLimitFallbackRules,
    );
    const settings = GatewayRuntimeSettingsSchema.parse(options);
    this.eventFeed = new ModelEvents(settings.events);
    if (this.eventFeed.enabled) {
      this.counterObservation = {
        onAttempt: ({ status }) => this.eventFeed.recordAttempt(status),
      };
    }
    const registryOptions: ModelRegistryOptions = {
      ...(options.cacheTtlMs !== undefined ? { ttlMs: options.cacheTtlMs } : {}),
      ...(options.overrides ? { overrides: options.overrides } : {}),
      preferSystemModels: settings.preferSystemModels,
      ...(this.primaryProfile
        ? {
            client: this.primaryProfile.client,
            fallbackClients: (options.profiles ?? []).slice(1).map((profile) => profile.client),
            ...(options.persistCatalogue
              ? {
                  persistKey: JSON.stringify(
                    (options.profiles ?? []).map(({ profile, workspace }) => [
                      profile ?? null,
                      String(workspace),
                    ]),
                  ),
                }
              : {}),
          }
        : {}),
    };
    this.registry = registry ?? new DatabricksModelRegistry(registryOptions);
    this.aiDecide = options.aiDecideService ?? new AiDecideRouterService();
    this.smartRouterMode = settings.smartRouter;
    if (this.smartRouterMode !== "false") {
      this.smartRouter = new SmartModelRouter(
        {
          contextTokenBudget: settings.smartRouterContextTokenBudget,
          probeRefreshIntervalMs: settings.smartRouterProbeRefreshIntervalMs,
          probeTtlMs: settings.smartRouterProbeTtlMs,
          routeTtlSeconds: settings.smartRouterRouteTtlSeconds,
          routerName: "task_v3",
          timeoutMs: settings.smartRouterTimeoutMs,
        },
        options.smartRouterService,
        options.smartRouterStore,
        this.primaryProfile?.client,
      );
    }
    this.model = options.model;
    this.modelTier = options.modelTier;
    this.preferSystemModels = settings.preferSystemModels;
  }

  /** Release owned catalog and probe caches without closing injected services. */
  close(): Promise<void> {
    this.closing ??= Promise.all([
      Promise.resolve().then(() => {
        if (this.ownsSmartRouter) this.smartRouter?.service.dispose();
      }),
      Promise.resolve().then(() => {
        if (this.ownsAiDecide) this.aiDecide.dispose();
      }),
      Promise.resolve().then(() => {
        return this.ownsRegistry ? this.registry.close?.() : undefined;
      }),
      Promise.resolve().then(() => this.eventFeed.close()),
    ]).then(() => undefined);
    return this.closing;
  }

  /** True when the memory-only event feed is enabled. */
  get eventsEnabled(): boolean {
    return this.eventFeed.enabled;
  }

  /** Observe privacy-bounded process-local gateway events. */
  subscribe(listener: ModelEventListener): () => void {
    return this.eventFeed.subscribe(listener);
  }

  /** Return the live OpenAI model list, including direct catalog records when requested. */
  async models(
    codex = false,
    search?: string,
    modelSource: ModelSource | "all" = "foundation",
    includeCatalog = false,
  ): Promise<ModelListResponse> {
    logger.debug("listing models", { codex, search });
    const query = search?.trim();
    const smartRouterSearch =
      query !== undefined && SMART_ROUTER_MODEL_ID.includes(query.toLowerCase());
    const aiDecideSearch = query !== undefined && AI_DECIDE_MODEL_ID.includes(query.toLowerCase());
    const discovered =
      query && !smartRouterSearch && !aiDecideSearch
        ? await this.registry.search(query)
        : await this.registry.list();
    const targets =
      modelSource === "all"
        ? discovered
        : discovered.filter((target) => target.endpoint?.modelSource === modelSource);
    const smartRouterTargets =
      this.smartRouterMode === "true" && query && !smartRouterSearch
        ? (await this.registry.list()).filter(
            (target) => modelSource === "all" || target.endpoint?.modelSource === modelSource,
          )
        : targets;
    const shouldProbeSmartRouter =
      Boolean(this.smartRouter) && (this.smartRouterMode === "true" || !query || smartRouterSearch);
    const smartRouterEnabled =
      shouldProbeSmartRouter && (await this.smartRouter!.isEnabled(smartRouterTargets));
    const aiDecideEnabled =
      (!query || aiDecideSearch) &&
      (await this.aiDecide.isEnabled(
        aiDecideCandidates(
          targets
            .map((target) => target.endpoint)
            .filter((endpoint): endpoint is ServingEndpointSummary => endpoint !== undefined),
          "gateway",
          "Model gateway route selected after the concrete endpoint is chosen.",
        ),
        this.primaryProfile?.client,
      ));
    if (this.smartRouterMode === "true" && !smartRouterEnabled) {
      throw new ModelGatewayError(
        503,
        "Databricks Smart Router is required but unavailable for the active workspace identity",
      );
    }
    logger.debug("listed models", { codex, count: targets.length });
    const chains = await this.chainTargets(targets);
    const payload = listModelsPayload(
      [...targets, ...chains.targets],
      codex,
      query !== undefined && query.length > 0,
      this.preferSystemModels,
      smartRouterEnabled && (!query || smartRouterSearch),
      aiDecideEnabled && (!query || aiDecideSearch),
      includeCatalog,
      chains.membersById,
    );
    return smartRouterSearch || aiDecideSearch
      ? onlyVirtualModel(payload, smartRouterSearch ? SMART_ROUTER_MODEL_ID : AI_DECIDE_MODEL_ID)
      : payload;
  }

  /** Resolve and execute one inference request. */
  async inference(
    protocol: ClientProtocol,
    body: Readonly<Record<string, unknown>>,
    headers: Headers,
    signal: AbortSignal,
    observeTerminal?: (publish: (terminal: ModelRequestTerminal) => void) => void,
  ): Promise<Response> {
    this.eventFeed.recordRequest();
    const eventRequest = this.eventFeed.hasSubscribers
      ? this.createEventRequest(body, headers)
      : undefined;
    if (eventRequest && observeTerminal) {
      let terminalPublished = false;
      observeTerminal((terminal) => {
        if (terminalPublished) return;
        terminalPublished = true;
        if (!eventRequest.started) {
          eventRequest.requestedModel = safeRequestedModel(eventRequest.rawRequestedModel);
          this.startEventRequest(eventRequest);
        }
        this.eventFeed.publish({
          type: "request.terminal",
          requestId: eventRequest.requestId,
          selectionSource: eventRequest.selectionSource,
          ...(eventRequest.requestedModel ? { requestedModel: eventRequest.requestedModel } : {}),
          ...(eventRequest.requestedModelTier
            ? { requestedModelTier: eventRequest.requestedModelTier }
            : {}),
          ...(eventRequest.actualModel ? { actualModel: eventRequest.actualModel } : {}),
          ...terminal,
          ...(eventRequest.bodyFailure && terminal.outcome === "completed"
            ? { outcome: "error" as const, ...eventRequest.bodyFailure }
            : {}),
        });
      });
    }
    try {
      const sanitizedBody = sanitizeInferenceBody(body);
      const normalized = gatewayDecode.deduplicateGatewayRequest(protocol, sanitizedBody);
      const requestBody = normalized.body;
      const selection = gatewayModelSelection(
        requestBody,
        headers,
        {
          model: this.model,
          modelTier: this.modelTier,
        },
        protocol,
      );
      logger.debug("resolving request", {
        smartRouter: selection.smartRouter === true,
        aiDecide: selection.aiDecide === true,
        clientProtocol: protocol,
        model: selection.model,
        modelTier: selection.modelTier,
        originator: headers.get("originator") ?? undefined,
        stream: requestBody.stream === true,
      });
      const chain = selection.model ? this.chain(selection.model) : undefined;
      if (eventRequest) {
        eventRequest.requestedModel = eventRequestedModel(
          selection,
          chain,
          eventRequest.rawRequestedModel,
        );
        if (eventRequest.requestedModel || !selection.model) this.startEventRequest(eventRequest);
      }
      const features = requestedFeatures(requestBody);
      if (chain && protocol === "openai-embeddings") {
        throw new ModelGatewayError(
          400,
          "Rate-limit fallback models are available only for chat requests",
        );
      }
      if (chain) {
        const response = await this.inferChain(
          chain,
          protocol,
          requestBody,
          headers,
          signal,
          normalized,
          eventRequest,
        );
        this.completeEventRequest(eventRequest, response.status);
        return this.observeUsage(eventRequest, response, protocol, signal);
      }
      if ((selection.smartRouter || selection.aiDecide) && protocol === "openai-embeddings") {
        throw new ModelGatewayError(
          400,
          "Virtual model routers are available only for chat requests",
        );
      }
      const smartRouter =
        selection.smartRouter && this.smartRouter
          ? await this.smartRouter.resolve({
              protocol: protocol as Exclude<ClientProtocol, "openai-embeddings">,
              body: requestBody,
              headers,
              features,
              targets: await this.registry.list(),
              preferSystemModels: this.preferSystemModels,
              signal,
            })
          : undefined;
      if (selection.smartRouter && !smartRouter) {
        throw new ModelGatewayError(404, "Databricks Smart Router is disabled");
      }
      const aiDecideTargets =
        !smartRouter && selection.aiDecide ? await this.registry.list() : undefined;
      const aiDecideDecoded =
        aiDecideTargets === undefined
          ? undefined
          : gatewayDecode.decodeGatewayRequest(
              protocol as Exclude<ClientProtocol, "openai-embeddings">,
              requestBody,
            );
      const aiDecideCandidatesForRequest =
        aiDecideTargets === undefined
          ? []
          : gatewayAiDecideCandidates(
              aiDecideTargets,
              protocol as Exclude<ClientProtocol, "openai-embeddings">,
              headers,
              features,
              this.preferSystemModels,
            );
      const objective = selection.aiDecide ? aiDecideObjective(headers) : "automatic";
      const selectionFeed = selection.aiDecide ? await this.registry.selection?.() : undefined;
      const modelTierDefinitions = selectionFeed?.selection?.definitions;
      const aiDecide = selection.aiDecide
        ? await this.aiDecide.select(
            {
              source: "messages",
              messages: aiDecideDecoded!.messages,
              ...(aiDecideDecoded!.maxOutputTokens !== undefined
                ? { expectedOutputTokens: aiDecideDecoded!.maxOutputTokens }
                : {}),
            },
            aiDecideCandidatesForRequest,
            this.primaryProfile?.client,
            {
              objective,
              ...(modelTierDefinitions ? { modelTierDefinitions } : {}),
              requirements: {
                ...(features.tools ? { requiresTools: true } : {}),
                ...(features.structuredOutput ? { requiresStructuredOutput: true } : {}),
              },
              signal,
              validateSelection: (candidate) =>
                this.validateAiDecideSelection(
                  candidate,
                  protocol as Exclude<ClientProtocol, "openai-embeddings">,
                  headers,
                  features,
                  objective,
                ),
            },
          )
        : undefined;
      const target =
        smartRouter?.target ??
        (aiDecide
          ? await this.registry.resolve(aiDecide.endpoint.name, {
              ...(features.tools ? { requiresTools: true } : {}),
              ...(features.structuredOutput ? { requiresStructuredOutput: true } : {}),
            })
          : undefined) ??
        (await this.registry.resolve(selection.model, {
          ...(protocol === "openai-embeddings" ? { task: "llm/v1/embeddings" } : {}),
          ...(selection.modelTier ? { modelTier: selection.modelTier } : {}),
          ...(features.tools ? { requiresTools: true } : {}),
        }));
      if (!target) {
        throw new ModelGatewayError(
          404,
          selection.model
            ? `Model not found: ${selection.model}`
            : "No model matches the requested tier",
        );
      }
      if (eventRequest) {
        eventRequest.requestedModel = safeRequestedModel(eventRequest.rawRequestedModel, target);
        eventRequest.actualModel = safeModelLabel(target);
        this.startEventRequest(eventRequest);
      }
      const route = resolveRoute({
        clientProtocol: protocol,
        ...(!smartRouter && !aiDecide && selection.model
          ? { requestedModel: selection.model }
          : {}),
        originator: headers.get("originator") ?? undefined,
        preferSystemModels: this.preferSystemModels,
        features: aiDecide?.reasoningEffort ? { ...features, reasoning: true } : features,
        target,
      });
      if (aiDecide && route.upstreamProtocol !== aiDecide.route.id) {
        throw new AiDecideError(
          409,
          `AI Decide route ${aiDecide.route.id} is no longer available for ${target.id}`,
        );
      }
      logger.debug("routed", {
        clientProtocol: protocol,
        model: target.id,
        upstreamProtocol: route.upstreamProtocol,
      });

      const decisionBody = applyAiDecideReasoning(requestBody, aiDecide);
      const temperatureBody = adaptInferenceTemperature(
        target.endpoint ?? target.id,
        smartRouter?.body ?? decisionBody,
      );
      const adapted = adaptInferenceReasoning(target.endpoint ?? target.id, temperatureBody);
      const requestStats: GatewayRequestStats | undefined =
        protocol === "openai-embeddings"
          ? undefined
          : {
              duplicateItems: normalized.duplicateItems,
              duplicateTools: normalized.duplicateTools,
            };
      if (requestStats && (requestStats.duplicateItems > 0 || requestStats.duplicateTools > 0)) {
        logger.debug("normalized request", {
          duplicateItems: requestStats.duplicateItems,
          duplicateTools: requestStats.duplicateTools,
          model: target.id,
        });
      }
      const observation = this.attemptObservation(eventRequest, safeModelLabel(target));
      let response = await this.forward(
        route,
        adapted.body,
        headers,
        signal,
        observation,
        eventRequest,
        aiDecideDecoded?.messages,
      );
      const retryBody = await learnAndAdaptReasoningRetry({
        model: target.id,
        body: temperatureBody,
        response,
        previousWireEffort: adapted.wireEffort,
        allowChatToolNoneFallback:
          route.upstreamProtocol === "databricks-chat" && !target.capabilities.responses,
      });
      if (retryBody) {
        await response.body?.cancel().catch(() => undefined);
        response = await this.forward(
          route,
          retryBody,
          headers,
          signal,
          observation,
          eventRequest,
          aiDecideDecoded?.messages,
        );
      }

      logResponse(route.upstreamProtocol, target.id, response);
      if (route.upstreamProtocol === "ai-sdk") {
        response.headers.set("x-dbx-tools-upstream", route.upstreamProtocol);
        if (requestStats) applyRequestStatsHeaders(response.headers, requestStats);
        if (smartRouter) {
          applySmartRouterObservationHeaders(response.headers, smartRouter.observation);
        }
        if (aiDecide) applyAiDecideObservationHeaders(response.headers, aiDecide.observation);
        this.completeEventRequest(eventRequest, response.status);
        return this.observeUsage(eventRequest, response, protocol, signal);
      }
      response = await repairDatabricksResponse(route, response);
      const forwarded = gatewayResponseHeaders(response.headers);
      forwarded.set("x-dbx-tools-upstream", route.upstreamProtocol);
      if (requestStats) applyRequestStatsHeaders(forwarded, requestStats);
      if (smartRouter) applySmartRouterObservationHeaders(forwarded, smartRouter.observation);
      if (aiDecide) applyAiDecideObservationHeaders(forwarded, aiDecide.observation);
      const result = new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: forwarded,
      });
      this.completeEventRequest(eventRequest, result.status);
      return this.observeUsage(eventRequest, result, protocol, signal);
    } catch (error) {
      this.completeEventRequest(
        eventRequest,
        eventFailureStatus(error, signal),
        signal.aborted ? "aborted" : "error",
      );
      throw error;
    }
  }

  /** Refresh the active principal's model catalogue. */
  refresh(): Promise<void> {
    logger.debug("refreshing model catalogue");
    return this.registry.refresh();
  }

  private async validateAiDecideSelection(
    selection: AiDecideSelection,
    protocol: Exclude<ClientProtocol, "openai-embeddings">,
    headers: Headers,
    features: RequestedFeatures,
    objective: ReturnType<typeof aiDecideObjective>,
  ): Promise<boolean> {
    const target = await this.registry.resolve(selection.endpoint.name, {
      ...(objective !== "automatic" ? { modelTier: objective } : {}),
      ...(features.tools ? { requiresTools: true } : {}),
      ...(features.structuredOutput ? { requiresStructuredOutput: true } : {}),
    });
    if (!target || target.id !== selection.endpoint.name) return false;
    const [candidate] = gatewayAiDecideCandidates(
      [target],
      protocol,
      headers,
      features,
      this.preferSystemModels,
    );
    return candidate?.route.id === selection.route.id;
  }

  /** Skip profiles that the registry knows do not serve `modelId`; unknown models try every profile. */
  private eligibility(modelId: string): Pick<ProfileAvailableOptions, "eligible"> {
    const indexes = this.registry.profilesFor?.(modelId);
    if (!indexes) return {};
    return { eligible: (_profile, index) => indexes.includes(index) };
  }

  private async forward(
    route: GatewayRoute,
    body: Readonly<Record<string, unknown>>,
    headers: Headers,
    signal: AbortSignal,
    observations?: ProfileAvailableOptions,
    eventRequest?: GatewayEventRequest,
    messages?: readonly ModelMessage[],
  ): Promise<Response> {
    const translation = this.prepareUsage(eventRequest, route);
    if (route.upstreamProtocol === "ai-sdk") {
      if (!this.profileFallback) {
        return observeProfileAttempt(
          route.upstreamModel,
          0,
          signal,
          () =>
            translateGatewayRequest(route, body, signal, {
              ...(translation ? { observation: translation } : {}),
              ...(this.primaryProfile ? { client: this.primaryProfile.client } : {}),
              ...(messages ? { messages } : {}),
            }),
          observations,
        );
      }
      const response = await translateGatewayRequest(route, body, signal, {
        ...(translation ? { observation: translation } : {}),
        ...(this.primaryProfile ? { client: this.primaryProfile.client } : {}),
        ...(messages ? { messages } : {}),
        ...(this.profileFallback
          ? {
              fetch: this.profileFallback.createFetch(route.upstreamModel, {
                ...observations,
                ...this.eligibility(route.target.id),
              }),
            }
          : {}),
      });
      return response;
    }
    if (this.profileFallback) {
      return this.profileFallback.request(
        route.upstreamModel,
        signal,
        ({ client }) => fetchDatabricks({ route, body, headers, signal, client }),
        { ...observations, ...this.eligibility(route.target.id) },
      );
    }
    return observeProfileAttempt(
      route.upstreamModel,
      0,
      signal,
      () =>
        fetchDatabricks({
          route,
          body,
          headers,
          signal,
          ...(this.primaryProfile ? { client: this.primaryProfile.client } : {}),
        }),
      observations,
    );
  }

  private createEventRequest(
    body: Readonly<Record<string, unknown>>,
    headers: Headers,
  ): GatewayEventRequest {
    const explicitRequestedModel =
      typeof body.model === "string" && body.model.trim() ? body.model.trim() : undefined;
    const headerModelTier = headers.get("x-dbx-tools-model-tier")?.trim() || undefined;
    const rawRequestedModel = explicitRequestedModel ?? this.model;
    return {
      requestId: crypto.randomUUID(),
      startedAt: performance.now(),
      selectionSource: explicitRequestedModel
        ? "explicit"
        : headerModelTier
          ? "model-tier"
          : this.model
            ? "configured-default"
            : this.modelTier
              ? "model-tier"
              : "automatic",
      ...((headerModelTier || this.modelTier) && !explicitRequestedModel && !this.model
        ? { requestedModelTier: headerModelTier ?? this.modelTier }
        : {}),
      ...(rawRequestedModel ? { rawRequestedModel } : {}),
      attempt: 0,
      started: false,
    };
  }

  private prepareUsage(
    request: GatewayEventRequest | undefined,
    route: GatewayRoute,
  ): ModelTranslationObservation | undefined {
    if (!request) return undefined;
    request.translation = route.upstreamProtocol === "ai-sdk" ? {} : undefined;
    return request.translation;
  }

  private observeUsage(
    request: GatewayEventRequest | undefined,
    response: Response,
    protocol: ClientProtocol,
    signal: AbortSignal,
  ): Response {
    if (!request) return response;
    return observeModelUsage(
      response,
      protocol,
      signal,
      (report) => {
        if (report.reason === "body-error") {
          request.bodyFailure = { errorCategory: "generation", failureStage: "upstream-body" };
        }
        this.eventFeed.publish({
          type: "request.usage",
          requestId: request.requestId,
          selectionSource: request.selectionSource,
          ...(request.requestedModel ? { requestedModel: request.requestedModel } : {}),
          ...(request.requestedModelTier ? { requestedModelTier: request.requestedModelTier } : {}),
          ...(request.actualModel ? { actualModel: request.actualModel } : {}),
          ...report,
        });
      },
      request.translation,
      (report) => {
        if (report.type === "generation.finished" && report.finishReasons.includes("error")) {
          request.bodyFailure = { errorCategory: "generation", failureStage: "upstream-body" };
        }
        this.eventFeed.publish({
          ...report,
          requestId: request.requestId,
          selectionSource: request.selectionSource,
          ...(request.requestedModel ? { requestedModel: request.requestedModel } : {}),
          ...(request.requestedModelTier ? { requestedModelTier: request.requestedModelTier } : {}),
          ...(request.actualModel ? { actualModel: request.actualModel } : {}),
          durationMs: Math.max(0, performance.now() - request.startedAt),
        });
      },
    );
  }

  private startEventRequest(request: GatewayEventRequest): void {
    if (request.started) return;
    request.started = true;
    this.eventFeed.publish({
      type: "request.started",
      requestId: request.requestId,
      selectionSource: request.selectionSource,
      ...(request.requestedModel ? { requestedModel: request.requestedModel } : {}),
      ...(request.requestedModelTier ? { requestedModelTier: request.requestedModelTier } : {}),
    });
  }

  private completeEventRequest(
    request: GatewayEventRequest | undefined,
    status: number,
    outcome: "success" | "error" | "aborted" = status >= 200 && status < 300 ? "success" : "error",
  ): void {
    if (!request) return;
    if (!request.started) {
      request.requestedModel = safeRequestedModel(request.rawRequestedModel);
      this.startEventRequest(request);
    }
    this.eventFeed.publish({
      type: "request.completed",
      requestId: request.requestId,
      selectionSource: request.selectionSource,
      ...(request.requestedModel ? { requestedModel: request.requestedModel } : {}),
      ...(request.requestedModelTier ? { requestedModelTier: request.requestedModelTier } : {}),
      ...(request.actualModel ? { actualModel: request.actualModel } : {}),
      status,
      outcome,
      durationMs: performance.now() - request.startedAt,
    });
  }

  private attemptObservation(
    request: GatewayEventRequest | undefined,
    model: string,
  ): ProfileAvailableOptions | undefined {
    if (!this.eventFeed.enabled) return undefined;
    if (!request) return this.counterObservation;
    let currentAttempt = 0;
    return {
      onAttemptStarted: ({ profileIndex }) => {
        currentAttempt = ++request.attempt;
        this.eventFeed.publish({
          type: "attempt.started",
          requestId: request.requestId,
          ...(request.requestedModel ? { requestedModel: request.requestedModel } : {}),
          actualModel: model,
          profileIndex,
          attempt: currentAttempt,
        });
      },
      onAttempt: ({ profileIndex, status, durationMs, errorCategory }) => {
        this.eventFeed.recordAttempt(status);
        this.eventFeed.publish({
          type: "attempt.completed",
          requestId: request.requestId,
          ...(request.requestedModel ? { requestedModel: request.requestedModel } : {}),
          actualModel: model,
          profileIndex,
          ...(status !== undefined ? { status } : {}),
          attempt: currentAttempt || ++request.attempt,
          durationMs: durationMs ?? 0,
          ...(errorCategory ? { errorCategory, failureStage: "upstream-headers" as const } : {}),
        });
      },
      onWait: ({ model: _model, ...observation }) => {
        this.eventFeed.publish({
          ...observation,
          requestId: request.requestId,
          ...(request.requestedModel ? { requestedModel: request.requestedModel } : {}),
          actualModel: model,
        });
      },
      onRateLimit: (observation) => {
        this.eventFeed.publish(
          observation.state === "limited"
            ? {
                type: "rate-limit.activated",
                requestId: request.requestId,
                ...(request.requestedModel ? { requestedModel: request.requestedModel } : {}),
                actualModel: model,
                profileIndex: observation.profileIndex,
                effectiveRetryAfterMs: observation.retryAfterMs,
                retryAfterSource: observation.retryAfterSource,
              }
            : {
                type: "rate-limit.recovered",
                requestId: request.requestId,
                ...(request.requestedModel ? { requestedModel: request.requestedModel } : {}),
                actualModel: model,
                profileIndex: observation.profileIndex,
                status: observation.status,
              },
        );
      },
    };
  }

  private chain(model: string): RateLimitFallbackModel | undefined {
    const normalized = model.trim().toLowerCase();
    return this.chains.find((chain) =>
      rateLimitFallbackModelAliases(chain.name).some((alias) => alias.toLowerCase() === normalized),
    );
  }

  private async chainTargets(targets: readonly ModelTarget[]): Promise<{
    targets: ModelTarget[];
    membersById: ReadonlyMap<ModelTarget["id"], readonly ModelTarget[]>;
  }> {
    const result: ModelTarget[] = [];
    const membersById = new Map<ModelTarget["id"], readonly ModelTarget[]>();
    for (const chain of this.chains) {
      const aliases = rateLimitFallbackModelAliases(chain.name);
      if (
        targets.some((target) =>
          [target.id, ...target.aliases].some((name) =>
            aliases.some((alias) => alias.toLowerCase() === name.toLowerCase()),
          ),
        )
      ) {
        throw new ModelGatewayError(
          409,
          `Rate-limit fallback model collides with a concrete model: ${chain.name}`,
        );
      }
      const members = await this.resolveChainMembers(chain);
      const capabilities = members.map((member) => member.capabilities);
      const reasoningEfforts = capabilities.every((value) => value.reasoning)
        ? members[0]!.reasoningEfforts.filter((effort) =>
            members.every((member) => member.reasoningEfforts.includes(effort)),
          )
        : [];
      const defaultReasoningEffort = members[0]!.defaultReasoningEffort;
      membersById.set(chain.name, members);
      result.push({
        id: chain.name,
        aliases,
        displayName: toModelDisplayName(chain.name),
        capabilities: {
          responses: capabilities.every((value) => value.responses),
          openResponses: capabilities.every((value) => value.openResponses),
          chat: true,
          anthropic: capabilities.every((value) => value.anthropic),
          embeddings: false,
          aiGatewayCodex: capabilities.every((value) => value.aiGatewayCodex),
          tools: capabilities.every((value) => value.tools),
          reasoning: reasoningEfforts.length > 0,
          streaming: capabilities.every((value) => value.streaming),
          parallelTools: capabilities.every((value) => value.parallelTools),
          customTools: capabilities.every((value) => value.customTools),
          structuredOutput: capabilities.every((value) => value.structuredOutput),
          webSearch: capabilities.every((value) => value.webSearch),
          imageInput: capabilities.every((value) => value.imageInput),
          applyPatch: capabilities.every((value) => value.applyPatch),
        },
        reasoningEfforts,
        ...(defaultReasoningEffort &&
        reasoningEfforts.includes(defaultReasoningEffort) &&
        members.every((member) => member.defaultReasoningEffort === defaultReasoningEffort)
          ? { defaultReasoningEffort }
          : {}),
      });
    }
    return { targets: result, membersById };
  }

  private async resolveChainMembers(chain: RateLimitFallbackModel): Promise<ModelTarget[]> {
    const members: ModelTarget[] = [];
    const ids = new Set<string>();
    const missing: string[] = [];
    for (const query of chain.members) {
      const target = await this.registry.resolve(query);
      if (!target) {
        // A member can drop out of discovery temporarily (for example while its workspace is
        // unreachable); route through the members that remain instead of failing the chain.
        missing.push(query);
        continue;
      }
      if (!target.capabilities.chat || target.capabilities.embeddings) {
        throw new ModelGatewayError(
          400,
          `Chain ${chain.name} member is not a chat model: ${query}`,
        );
      }
      if (ids.has(target.id)) {
        throw new ModelGatewayError(
          400,
          `Chain ${chain.name} resolves duplicate member: ${target.id}`,
        );
      }
      ids.add(target.id);
      members.push(target);
    }
    if (members.length === 0) {
      throw new ModelGatewayError(
        404,
        `Model not found in chain ${chain.name}: ${missing.join(", ")}`,
      );
    }
    if (missing.length > 0) {
      logger.warn("rate-limit fallback chain skipped unresolved members", {
        chain: chain.name,
        missing,
        members: members.map((member) => member.id),
      });
    }
    return members;
  }

  private async inferChain(
    chain: RateLimitFallbackModel,
    protocol: ClientProtocol,
    requestBody: Readonly<Record<string, unknown>>,
    headers: Headers,
    signal: AbortSignal,
    normalized: { readonly duplicateItems: number; readonly duplicateTools: number },
    eventRequest?: GatewayEventRequest,
  ): Promise<Response> {
    const requestId = eventRequest?.requestId;
    const members = await this.resolveChainMembers(chain);
    const features = requestedFeatures(requestBody);
    let earliest: number | undefined;
    for (let rung = 0; rung < members.length; rung += 1) {
      if (rung > 0 && !this.rateLimitFallbackRules.flow.fallbackModels) break;
      if (signal.aborted) throw signal.reason ?? new Error("Model request aborted");
      const target = members[rung]!;
      let route: GatewayRoute;
      try {
        route = resolveRoute({
          clientProtocol: protocol,
          requestedModel: target.id,
          originator: headers.get("originator") ?? undefined,
          preferSystemModels: this.preferSystemModels,
          features,
          target,
        });
      } catch (error) {
        if (error instanceof UnsupportedGatewayFeatureError) continue;
        throw error;
      }
      const temperatureBody = adaptInferenceTemperature(target.endpoint ?? target.id, requestBody);
      const adapted = adaptInferenceReasoning(target.endpoint ?? target.id, temperatureBody);
      const eventModel = requestId ? safeModelLabel(target) : undefined;
      if (eventRequest && eventModel) eventRequest.actualModel = eventModel;
      const observations = this.attemptObservation(eventRequest, eventModel ?? "");
      const send = async (profile?: ModelGatewayProfile, profileIndex = 0): Promise<Response> => {
        const sendAttempt = (payload: Readonly<Record<string, unknown>>) =>
          observeProfileAttempt(
            route.upstreamModel,
            profileIndex,
            signal,
            () => this.forwardChainAttempt(route, payload, headers, signal, profile, eventRequest),
            observations,
          );
        let response = await sendAttempt(adapted.body);
        const retryBody = await learnAndAdaptReasoningRetry({
          model: target.id,
          body: temperatureBody,
          response,
          previousWireEffort: adapted.wireEffort,
          allowChatToolNoneFallback:
            route.upstreamProtocol === "databricks-chat" && !target.capabilities.responses,
        });
        if (retryBody) {
          await response.body?.cancel().catch(() => undefined);
          response = await sendAttempt(retryBody);
        }
        return response;
      };
      const result = this.profileFallback
        ? await this.profileFallback.requestAvailable(
            route.upstreamModel,
            signal,
            (profile, index) => send(profile, index),
            {
              profiles: this.rateLimitFallbackRules.flow.fallbackProfiles
                ? this.profileFallback.profiles
                : this.profileFallback.profiles.slice(0, 1),
              ...this.eligibility(target.id),
              skipCooling: this.rateLimitFallbackRules.flow.skipCooling,
              cooldownPolicy: (profile) =>
                this.cooldownPolicy(target.id, chain.members[rung]!, profile),
              ...(observations?.onRateLimit ? { onRateLimit: observations.onRateLimit } : {}),
              ...(observations?.onWait ? { onWait: observations.onWait } : {}),
            },
          )
        : { response: await send(), profileIndex: 0, exhausted: false };
      if (result.response && result.response.status !== 429) {
        const response = await this.finishChainResponse(
          result.response,
          route,
          chain.name,
          target.id,
          rung,
          normalized,
        );
        return response;
      }
      if (result.retryAfterMs !== undefined) {
        earliest =
          earliest === undefined ? result.retryAfterMs : Math.min(earliest, result.retryAfterMs);
      }
      await result.response?.body?.cancel().catch(() => undefined);
      if (rung + 1 < members.length && this.rateLimitFallbackRules.flow.fallbackModels) {
        logger.warn("rate-limit fallback model moved", {
          chain: chain.name,
          from: target.id,
          to: members[rung + 1]!.id,
        });
        if (requestId) {
          this.eventFeed.publish({
            type: "chain.moved",
            requestId,
            chain: chain.name,
            from: rung,
            to: rung + 1,
            reason: "rate-limit",
          });
        }
      }
    }
    const retryAfter = Math.max(1, Math.ceil((earliest ?? 15_000) / 1_000));
    throw new ModelGatewayError(
      429,
      `Every member of ${chain.name} is rate limited`,
      "rate_limit_exhausted",
      { "retry-after": String(retryAfter) },
    );
  }

  private cooldownPolicy(
    resolvedModel: string,
    memberQuery: string,
    profile: ModelGatewayProfile,
  ): RateLimitCooldownPolicy {
    return resolveRateLimitCooldownPolicy(
      this.rateLimitFallbackRules,
      resolvedModel,
      memberQuery,
      profile.profile,
    );
  }

  private forwardChainAttempt(
    route: GatewayRoute,
    body: Readonly<Record<string, unknown>>,
    headers: Headers,
    signal: AbortSignal,
    profile?: ModelGatewayProfile,
    eventRequest?: GatewayEventRequest,
  ): Promise<Response> {
    const translation = this.prepareUsage(eventRequest, route);
    if (route.upstreamProtocol === "ai-sdk") {
      return translateGatewayRequest(route, body, signal, {
        ...(translation ? { observation: translation } : {}),
        ...(profile ? { client: profile.client } : {}),
        ...(profile && this.profileFallback
          ? { fetch: this.profileFallback.fetchFor(profile) }
          : {}),
      });
    }
    return fetchDatabricks({
      route,
      body,
      headers,
      signal,
      ...(profile ? { client: profile.client } : {}),
    });
  }

  private async finishChainResponse(
    response: Response,
    route: GatewayRoute,
    chain: string,
    selected: string,
    rung: number,
    normalized: { readonly duplicateItems: number; readonly duplicateTools: number },
  ): Promise<Response> {
    const repaired =
      route.upstreamProtocol === "ai-sdk"
        ? response
        : await repairDatabricksResponse(route, response);
    const forwarded =
      route.upstreamProtocol === "ai-sdk"
        ? new Headers(repaired.headers)
        : gatewayResponseHeaders(repaired.headers);
    forwarded.set("x-dbx-tools-upstream", route.upstreamProtocol);
    forwarded.set("x-dbx-tools-rate-limit-chain", chain);
    forwarded.set("x-dbx-tools-selected-model", selected);
    forwarded.set("x-dbx-tools-chain-rung", String(rung));
    applyRequestStatsHeaders(forwarded, normalized);
    return new Response(repaired.body, {
      status: repaired.status,
      statusText: repaired.statusText,
      headers: forwarded,
    });
  }
}

/** Resolve global, profile, model, and exact-target cooldown fields in precedence order. */
export function resolveRateLimitCooldownPolicy(
  rules: RateLimitFallbackRules,
  resolvedModel: string,
  memberQuery: string,
  profile?: string,
): RateLimitCooldownPolicy {
  const profileName = profile ?? "default";
  const modelPolicy = rules.models[resolvedModel] ?? rules.models[memberQuery] ?? {};
  const target = [...rules.targets]
    .reverse()
    .find(
      (candidate) =>
        candidate.profile === profileName &&
        (candidate.model === resolvedModel || candidate.model === memberQuery),
    );
  const resolved = {
    ...rules.cooldown,
    ...(rules.profiles[profileName] ?? {}),
    ...modelPolicy,
    ...(target?.cooldown ?? {}),
  };
  if (resolved.minimumMs > resolved.maximumMs) {
    throw new RangeError(
      `Resolved cooldown minimumMs exceeds maximumMs for ${resolvedModel} on ${profileName}`,
    );
  }
  return resolved;
}

function safeModelLabel(target: ModelTarget): string {
  return target.endpoint?.modelSource === "custom" ? `custom-${shortHash(target.id)}` : target.id;
}

function eventRequestedModel(
  selection: ReturnType<typeof gatewayModelSelection>,
  chain?: RateLimitFallbackModel,
  rawRequestedModel?: string,
): string | undefined {
  if (chain) return rawRequestedModel ?? chain.name;
  if (selection.smartRouter) return rawRequestedModel ?? SMART_ROUTER_MODEL_ID;
  if (selection.aiDecide) return rawRequestedModel ?? AI_DECIDE_MODEL_ID;
  return undefined;
}

function safeRequestedModel(raw: string | undefined, target?: ModelTarget): string | undefined {
  if (!raw) return undefined;
  return target?.endpoint?.modelSource === "custom" || !target
    ? `requested-${shortHash(raw)}`
    : raw;
}

function eventFailureStatus(error: unknown, signal: AbortSignal): number {
  if (signal.aborted) return 499;
  if (error instanceof ModelGatewayError) return error.status;
  return 500;
}

function shortHash(value: string): string {
  let hash = 2166136261;
  for (const code of new TextEncoder().encode(value)) {
    hash ^= code;
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function requestStatsHeaders(stats: GatewayRequestStats): Readonly<Record<string, string>> {
  return {
    [REQUEST_NORMALIZATION_HEADER]:
      stats.duplicateItems > 0 || stats.duplicateTools > 0 ? "deduplicated" : "unchanged",
    [REQUEST_DUPLICATE_ITEMS_HEADER]: String(stats.duplicateItems),
    [REQUEST_DUPLICATE_TOOLS_HEADER]: String(stats.duplicateTools),
  };
}

function applyRequestStatsHeaders(headers: Headers, stats: GatewayRequestStats): void {
  for (const [name, value] of Object.entries(requestStatsHeaders(stats))) {
    headers.set(name, value);
  }
}

/** Remove null temperature and reject explicit nonnumeric values. */
export function sanitizeInferenceBody(
  body: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  if (!Object.hasOwn(body, "temperature")) return body;
  if (body.temperature !== null) {
    if (typeof body.temperature !== "number" || !Number.isFinite(body.temperature)) {
      throw new ModelGatewayError(400, "temperature must be a finite number, null, or omitted");
    }
    return body;
  }
  const sanitized = { ...body };
  delete sanitized.temperature;
  return sanitized;
}

/** Apply published Databricks temperature support and range policy. */
export function adaptInferenceTemperature(
  model: string | ServingEndpointSummary,
  body: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  if (!Object.hasOwn(body, "temperature") || typeof body.temperature !== "number") return body;
  const supported = modelTemperatureSupportFor(model);
  if (supported === undefined) return body;
  if (!supported) {
    const adapted = { ...body };
    delete adapted.temperature;
    return adapted;
  }
  const temperature = Math.min(
    DATABRICKS_TEMPERATURE_MAX,
    Math.max(DATABRICKS_TEMPERATURE_MIN, body.temperature),
  );
  return temperature === body.temperature ? body : { ...body, temperature };
}

/** Resolve request, header, configured, and protocol model-selection inputs. */
export function gatewayModelSelection(
  body: Readonly<Record<string, unknown>>,
  headers: Headers,
  defaults: { readonly model?: string; readonly modelTier?: Tier } = {},
  _protocol?: ClientProtocol,
): {
  readonly smartRouter?: boolean;
  readonly aiDecide?: boolean;
  readonly model?: string;
  readonly modelTier?: Tier;
} {
  const model = typeof body.model === "string" && body.model.trim() ? body.model.trim() : undefined;
  const header = headers.get("x-dbx-tools-model-tier")?.trim();
  const parsedTier = header ? TierSchema.safeParse(header) : undefined;
  if (parsedTier && !parsedTier.success) {
    throw new ModelGatewayError(400, `Invalid model tier: ${header}`);
  }
  if (model && parsedTier?.data) {
    throw new ModelGatewayError(400, "Model and model tier are mutually exclusive");
  }
  if (model) {
    if (isSmartRouterModelId(model)) return { smartRouter: true };
    if (isAiDecideModelId(model)) return { aiDecide: true };
    return { model };
  }
  if (parsedTier?.data) return { modelTier: parsedTier.data };
  if (defaults.model) {
    if (isSmartRouterModelId(defaults.model)) return { smartRouter: true };
    if (isAiDecideModelId(defaults.model)) return { aiDecide: true };
    return { model: defaults.model };
  }
  if (defaults.modelTier) return { modelTier: defaults.modelTier };
  return {};
}

function applySmartRouterObservationHeaders(
  headers: Headers,
  observation: SmartRouterObservation,
): void {
  headers.set(SMART_ROUTER_SELECTED_MODEL_HEADER, observation.selectedModel);
  headers.set(SMART_ROUTER_ROUTE_MODEL_HEADER, observation.routeModel);
  headers.set(SMART_ROUTER_HARNESS_HEADER, observation.harness);
  headers.set(SMART_ROUTER_SOURCE_HEADER, observation.source);
  const taskTier = stringParam(observation.params, "task_tier");
  const servedTier = stringParam(observation.params, "served_tier");
  const profilerStatus = stringParam(observation.params, "profiler_status");
  if (taskTier) headers.set(SMART_ROUTER_TASK_TIER_HEADER, taskTier);
  if (servedTier) headers.set(SMART_ROUTER_SERVED_TIER_HEADER, servedTier);
  if (profilerStatus) headers.set(SMART_ROUTER_PROFILER_STATUS_HEADER, profilerStatus);
}

function applyAiDecideObservationHeaders(headers: Headers, observation: AiDecideObservation): void {
  headers.set(AI_DECIDE_SELECTED_MODEL_HEADER, observation.selectedModel);
  headers.set(AI_DECIDE_OBJECTIVE_HEADER, observation.objective);
  if (observation.confidence !== undefined) {
    headers.set(AI_DECIDE_CONFIDENCE_HEADER, String(observation.confidence));
  }
}

function aiDecideObjective(headers: Headers) {
  const value = headers.get(AI_DECIDE_OBJECTIVE_HEADER)?.trim().toLowerCase();
  return value ? AiDecideObjectiveSchema.parse(value) : "automatic";
}

function gatewayAiDecideCandidates(
  targets: readonly ModelTarget[],
  protocol: Exclude<ClientProtocol, "openai-embeddings">,
  headers: Headers,
  features: RequestedFeatures,
  preferSystemModels: boolean,
): AiDecideCandidate[] {
  return targets.flatMap((target) => {
    if (!target.endpoint) return [];
    const routeFeatures =
      target.reasoningEfforts.length > 0 ? { ...features, reasoning: true } : features;
    try {
      const route = resolveRoute({
        clientProtocol: protocol,
        originator: headers.get("originator") ?? undefined,
        preferSystemModels,
        features: routeFeatures,
        target,
      });
      return [
        {
          endpoint: target.endpoint,
          route: {
            id: route.upstreamProtocol,
            description: route.translateRequest
              ? "Gateway AI SDK translation that preserves the client protocol."
              : `Direct Databricks ${route.upstreamProtocol} transport.`,
          },
        },
      ];
    } catch (error) {
      if (error instanceof UnsupportedGatewayFeatureError) return [];
      throw error;
    }
  });
}

function applyAiDecideReasoning(
  body: Readonly<Record<string, unknown>>,
  selection: AiDecideSelection | undefined,
): Readonly<Record<string, unknown>> {
  if (!selection?.reasoningEffort) return body;
  const next: Record<string, unknown> = {
    ...body,
    reasoning_effort: selection.reasoningEffort,
  };
  delete next.reasoning;
  delete next.thinking;
  if (isRecord(next.output_config)) {
    const outputConfig = { ...next.output_config };
    delete outputConfig.effort;
    if (Object.keys(outputConfig).length > 0) next.output_config = outputConfig;
    else delete next.output_config;
  }
  return next;
}

function stringParam(
  params: Readonly<Record<string, unknown>> | undefined,
  key: string,
): string | undefined {
  const value = params?.[key];
  return typeof value === "string" && value ? value : undefined;
}

function onlyVirtualModel(payload: ModelListResponse, modelId: string): ModelListResponse {
  if ("models" in payload) {
    return {
      models: payload.models.filter((model) => model.slug.toLowerCase().endsWith(`/${modelId}`)),
    };
  }
  return {
    object: "list",
    data: payload.data.filter((model) => model.id === modelId),
  };
}

function logResponse(upstreamProtocol: string, model: string, response: Response): void {
  const details = {
    contentType: response.headers.get("content-type"),
    model,
    status: response.status,
    upstreamProtocol,
  };
  if (response.ok) logger.debug("upstream response", details);
  else logger.warn("upstream request failed", details);
}
