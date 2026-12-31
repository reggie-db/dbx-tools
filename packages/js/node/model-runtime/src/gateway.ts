/**
 * Protocol-independent gateway service used by in-process callers and optional standalone routes.
 *
 * Every request is decoded, turned into a route plan by one strategy
 * (concrete model, fallback chain, and AI Decide), and executed by
 * the shared failover executor.
 *
 * @module
 */

import type { Tier } from "@dbx-tools/dbx-model-catalog/browser";
import {
  AiDecideError,
  observeModelUsage,
  type ModelTranslationObservation,
  ModelEvents,
  type ModelEventListener,
  type AiDecideCandidate,
} from "@dbx-tools/model";
import { gatewayDecode, gatewayHistory } from "@dbx-tools/model-transport";
import type { DatabricksImageModel } from "@dbx-tools/model-transport";
import { closeCache, createCache } from "@dbx-tools/cache";
import { log, toError } from "@dbx-tools/shared-core";
import {
  AI_DECIDE_AUTO_TIER,
  sessionIdSha256,
  type AiDecideObservation,
  type AiDecideTier,
  type ModelEvent,
  type ModelEventSession,
  type ReasoningEffort,
  type ModelSource,
  type ServingEndpointSummary,
  type ClientProtocol,
  type ModelRequestTerminal,
  type ModelFailure,
  type ResolveModelInput,
} from "@dbx-tools/shared-model";
import {
  AI_DECIDE_CONFIDENCE_HEADER,
  AI_DECIDE_DECISION_HEADER,
  AI_DECIDE_MODEL_IDS,
  AI_DECIDE_SELECTED_MODEL_HEADER,
  aiDecideModelId,
  AI_DECIDE_SESSION_HEADER,
  AI_DECIDE_SOURCE_HEADER,
  aiDecideReportedHeaders,
  FallbackChainsSchema,
  MODEL_TIER_HEADER,
  ModelGatewayOptionsSchema,
  resolveRateLimitCooldownPolicy,
  type AiDecideSessionResponse,
  type AiDecideUpgrade,
  type AiDecideUpgradeInput,
  type FallbackChain,
  type GatewayRoute,
  type ModelCapabilityOverride,
  type ModelGatewayOptions as GatewayServerOptions,
  type ModelListResponse,
  type ModelTarget,
  type RequestedFeatures,
  RequestedFeaturesSchema,
  type ResolvedModelGatewayOptions,
  aIDecide,
} from "@dbx-tools/shared-model-gateway";
import type { ModelMessage } from "ai";

import type { RouterObserver } from "./_router-events.ts";
import { AiDecideRouterService } from "./ai-decide.ts";
import {
  FailoverExecutor,
  FailoverExhaustedError,
  finishRouteResponse,
  type FailoverObserver,
  type RouteCandidate,
  type RoutePlan,
  type RouteStrategy,
} from "./failover.ts";
import { estimateContextTokens } from "./model-context.ts";
import { listModelsPayload } from "./models.ts";
import { createNativeImageModels, NativeRoute } from "./native-execution.ts";
import {
  ProfileFallback,
  type ModelGatewayProfile,
  type ProfileAvailableOptions,
} from "./profile-fallback.ts";
import {
  DatabricksModelRegistry,
  type ModelRegistry,
  type ModelRegistryOptions,
} from "./registry.ts";
import { ENCRYPTED_AGENT_MESSAGE_PROBE_FILE } from "./_encrypted-agent-messages.ts";
import {
  clientSessionIdentity,
  promptCacheKey,
  routingSession,
  type RoutingSession,
} from "./route-affinity.ts";
import { requestedFeatures, resolveRoute, UnsupportedGatewayFeatureError } from "./router.ts";

import {
  aiDecideModels,
  aiDecideTierMembers,
  chainModel,
  gatewayModelSelection,
  selectGatewayModel,
  ModelSelectionError,
  type GatewayModelSelection,
  type VirtualModel,
} from "./virtual-models.ts";

const logger = log.logger("model-runtime");

const REQUEST_NORMALIZATION_HEADER = "x-dbx-tools-request-normalization";
const REQUEST_DUPLICATE_ITEMS_HEADER = "x-dbx-tools-request-duplicate-items";
const REQUEST_DUPLICATE_TOOLS_HEADER = "x-dbx-tools-request-duplicate-tools";
const FALLBACK_CHAIN_HEADER = "x-dbx-tools-fallback-chain";

interface GatewayRequestStats {
  readonly duplicateItems: number;
  readonly duplicateTools: number;
}

type RequestStartedEvent = Extract<ModelEvent, { type: "request.started" }>;
type RequestCompletedEvent = Extract<ModelEvent, { type: "request.completed" }>;
type RouteSelectedEvent = Extract<ModelEvent, { type: "route.selected" }>;

/** A selection remembered so the next one can say what it replaced. */
type SelectionMemory = NonNullable<RouteSelectedEvent["previous"]>;

/** The prompt-cache key field of a failover request, when the request names a conversation. */
function optionalPromptCacheKey(key: string | undefined): { readonly promptCacheKey?: string } {
  return key ? { promptCacheKey: key } : {};
}

/** Envelope fields every request-scoped event carries. */
function requestScope(request: GatewayEventRequest): {
  readonly requestId: string;
  readonly session?: ModelEventSession;
} {
  return { requestId: request.requestId, ...(request.session ? { session: request.session } : {}) };
}

interface GatewayEventRequest {
  readonly requestId: string;
  /** Hashed client session, when the request supplied an addressable one. */
  readonly session?: ModelEventSession;
  readonly startedAt: number;
  readonly selectionSource: RequestStartedEvent["selectionSource"];
  readonly requestedModelTier?: string;
  readonly rawRequestedModel?: string;
  requestedModel?: string;
  actualModel?: string;
  started: boolean;
  attempt: number;
  routerAttempt: number;
  /** Model and profile of the latest attempt, for the next attempt's `previous`. */
  lastAttempt?: { readonly model: string; readonly profileIndex: number };
  /** Latest selection in this request, for a replan's `previous`. */
  lastSelection?: SelectionMemory;
  translation?: ModelTranslationObservation;
  bodyFailure?: ModelFailure;
}

/** Inputs shared by every strategy's plan builder for one request. */
interface PlanRequest {
  readonly wire?: {
    readonly protocol: Exclude<ClientProtocol, "openai-embeddings">;
    readonly body: Readonly<Record<string, unknown>>;
    readonly headers: Headers;
  };
  readonly signal: AbortSignal;
  readonly features: RequestedFeatures;
  readonly profiles: readonly ModelGatewayProfile[];
  readonly messages: readonly ModelMessage[];
  readonly maxOutputTokens?: number;
  readonly eventRequest?: GatewayEventRequest;
  readonly session?: RoutingSession;
}

/** Serializable settings plus programmatic integrations. */
export interface ModelGatewayOptions extends Readonly<
  Omit<GatewayServerOptions, "listen" | "allowLoopback" | "profile" | "bodyLimit" | "bearerToken">
> {
  /** Age after which the current model catalogue is served while a refresh runs. */
  readonly cacheTtlMs?: number;
  /** Save the catalogue of the configured `profiles` on disk for the next process. */
  readonly persistCatalogue?: boolean;
  readonly aiDecideService?: AiDecideRouterService;
  readonly overrides?: readonly ModelCapabilityOverride[];
  /**
   * Local probe record of routes that read Codex encrypted agent messages; see
   * `scripts/probe-encrypted-agent-messages.ts`. Defaults to
   * `~/.dbx-tools/model-gateway/encrypted-agent-messages.json`; false disables it.
   */
  readonly encryptedAgentMessageProbeFile?: string | false;
  readonly profiles?: readonly ModelGatewayProfile[];
}

/** Native generation inputs, before provider-sensitive prompt preparation. */
export interface ResolveNativeModelInput {
  /**
   * Models to use, best first. Later entries take over when an earlier one is
   * limited or fails; entries the workspace cannot serve are skipped.
   */
  readonly requestedModels?: readonly string[];
  /** Model a continued run already uses. It stays first while it is available. */
  readonly startWith?: string;
  readonly modelTier?: Tier;
  readonly resolveOptions?: Omit<ResolveModelInput, "explicit" | "modelTier">;
  readonly messages: readonly ModelMessage[];
  readonly session?: RoutingSession;
  readonly features?: RequestedFeatures;
  readonly promptCacheKey?: string;
  readonly signal?: AbortSignal;
  readonly providerName?: string;
}

/** Route and the selection that produced it for an in-process consumer. */
export interface ResolvedNativeModel {
  /** Holds the concrete model for each call and moves between models on failure. */
  readonly route: NativeRoute;
  /** How the preferred model was selected. */
  readonly selection: GatewayModelSelection;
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

/** In-process model gateway with dynamic model discovery and streaming inference. */
export class ModelGateway {
  private readonly settings: ResolvedModelGatewayOptions;
  private readonly registry: ModelRegistry;
  private readonly aiDecide: AiDecideRouterService;
  private readonly profiles: readonly ModelGatewayProfile[];
  private readonly profileFallback: ProfileFallback;
  private readonly executor: FailoverExecutor;
  private readonly ownsRegistry: boolean;
  private readonly ownsAiDecide: boolean;
  private readonly chains: readonly FallbackChain[];
  private readonly eventFeed: ModelEvents;
  private readonly counterObservation?: ProfileAvailableOptions;
  /**
   * Latest published selection per session, strategy, tier and subagent, so a
   * `route.selected` event can name the selection it replaces. Memory only.
   */
  private readonly selections: ReturnType<typeof createCache>;
  private closing?: Promise<void>;

  constructor(options: ModelGatewayOptions = {}, registry?: ModelRegistry) {
    this.settings = ModelGatewayOptionsSchema.parse(
      Object.fromEntries(
        Object.entries(options).filter(([key]) =>
          Object.hasOwn(ModelGatewayOptionsSchema.shape, key),
        ),
      ),
    );
    const settings = this.settings;
    this.ownsRegistry = registry === undefined;
    this.ownsAiDecide = options.aiDecideService === undefined;
    this.profiles = options.profiles ?? [];
    for (const profile of this.profiles) {
      if (!profile.identity?.trim()) {
        throw new TypeError("Model gateway profiles require a stable trusted identity");
      }
    }
    this.chains = FallbackChainsSchema.parse(settings.fallbackChain ?? []);
    this.eventFeed = new ModelEvents(settings.events);
    this.selections = createCache({
      ttl: settings.aiDecideSessionTtlMs,
      ...(settings.aiDecideSessionMaxEntries !== undefined
        ? { maxEntries: settings.aiDecideSessionMaxEntries }
        : {}),
      useClone: false,
    });
    if (this.eventFeed.enabled) {
      this.counterObservation = {
        onAttempt: ({ status }) => this.eventFeed.recordAttempt(status),
      };
    }
    const primary = this.profiles[0];
    const registryOptions: ModelRegistryOptions = {
      ...(options.cacheTtlMs !== undefined ? { ttlMs: options.cacheTtlMs } : {}),
      ...(options.overrides ? { overrides: options.overrides } : {}),
      encryptedAgentMessageProbeFile:
        options.encryptedAgentMessageProbeFile ?? ENCRYPTED_AGENT_MESSAGE_PROBE_FILE,
      preferSystemModels: settings.preferSystemModels,
      ...(primary
        ? {
            client: primary.client,
            fallbackClients: this.profiles.slice(1).map((profile) => profile.client),
            ...(options.persistCatalogue
              ? {
                  persistKey: JSON.stringify(
                    this.profiles.map(({ profile, workspace, identity }) => [
                      profile ?? null,
                      String(workspace),
                      identity,
                    ]),
                  ),
                }
              : {}),
          }
        : {}),
    };
    this.registry = registry ?? new DatabricksModelRegistry(registryOptions);
    this.profileFallback = new ProfileFallback(this.profiles, {
      cooldownPolicy: (model, profile) =>
        resolveRateLimitCooldownPolicy(settings, model, model, profile.profile),
      profileFailureCooldownMs: settings.profileFailureCooldownMs,
    });
    this.executor = new FailoverExecutor(settings, this.profileFallback, {
      cooldownPolicy: (model, memberQuery, profile) =>
        resolveRateLimitCooldownPolicy(settings, model, memberQuery, profile.profile),
      profilesFor: (modelId) => this.registry.profilesFor?.(modelId),
    });
    this.aiDecide = options.aiDecideService ?? new AiDecideRouterService(settings);
  }

  /** Release owned catalog and probe caches without closing injected services. */
  close(): Promise<void> {
    this.closing ??= Promise.all([
      Promise.resolve().then(() => {
        if (this.ownsAiDecide) this.aiDecide.dispose();
      }),
      Promise.resolve().then(() => (this.ownsRegistry ? this.registry.close?.() : undefined)),
      Promise.resolve().then(() => this.eventFeed.close()),
      closeCache(this.selections),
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

  /** Return the live OpenAI or Codex model list, with virtual models first. */
  async models(
    codex = false,
    search?: string,
    modelSource: ModelSource | "all" = "foundation",
    includeCatalog = false,
  ): Promise<ModelListResponse> {
    logger.debug("listing models", { codex, search });
    const query = search?.trim().toLowerCase() || undefined;
    const virtualQuery =
      query !== undefined && AI_DECIDE_MODEL_IDS.some((id) => id.includes(query));
    const fromSource = (target: ModelTarget) =>
      modelSource === "all" || target.endpoint?.modelSource === modelSource;
    const all = (await this.registry.list()).filter(fromSource);
    const targets =
      query && !virtualQuery ? (await this.registry.search(query)).filter(fromSource) : all;
    const routable = all.filter((target) => target.capabilities.chat);
    const virtual: VirtualModel[] = [];
    if (this.settings.aiDecide !== "false" && (!query || virtualQuery)) {
      const enabled = await this.aiDecide.isEnabled(
        endpointCandidates(routable, "gateway", "Model gateway route chosen per request."),
        this.profiles[0]
          ? { client: this.profiles[0].client, identity: this.profiles[0].identity }
          : undefined,
      );
      if (!enabled && this.settings.aiDecide === "true") {
        throw new ModelGatewayError(
          503,
          "Databricks AI Decide is required but unavailable for the active workspace identity",
        );
      }
      // A failed probe does not stop ai-decide-* requests when fail-open routes them to the
      // tier default, so keep advertising them: clients such as Codex read context limits
      // from this list and fall back to small defaults for unlisted models.
      const servable = enabled || (this.settings.aiDecideFailOpen && routable.length > 0);
      if (servable) virtual.push(...aiDecideModels(routable));
    }
    const chains = await this.chainModels(all);
    const leading = virtualQuery
      ? virtual.filter(({ target }) => target.id.includes(query))
      : virtual;
    const members = new Map(
      [...leading, ...chains].map(({ target, members: values }) => [target.id, values] as const),
    );
    logger.debug("listed models", { codex, count: targets.length });
    return listModelsPayload(
      virtualQuery ? [] : [...targets, ...chains.map(({ target }) => target)],
      {
        codex,
        leading: leading.map(({ target }) => target),
        members,
        preserveOrder: query !== undefined,
        preferSystemModels: this.settings.preferSystemModels,
        includeCatalog,
      },
    );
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
      ? await this.createEventRequest(protocol, body, headers)
      : undefined;
    if (eventRequest && observeTerminal) this.observeTerminal(eventRequest, observeTerminal);
    try {
      const normalized = gatewayHistory.deduplicateGatewayRequest(
        protocol,
        sanitizeInferenceBody(body),
      );
      // Before feature detection: a readable subagent task must not restrict routing.
      const history = gatewayHistory.repairResponsesHistory(protocol, normalized.body);
      if (history.body !== normalized.body) {
        logger.debug("repaired responses history", {
          readableAgentMessages: history.readableAgentMessages,
          answeredCalls: history.answeredCalls,
          droppedReasoning: history.droppedReasoning,
        });
      }
      const namespaced = gatewayHistory.restoreFunctionCallNamespaces(protocol, history.body);
      if (namespaced.restored > 0) {
        logger.debug("restored function call namespaces", { restored: namespaced.restored });
      }
      const requestBody = namespaced.body;
      const selection = gatewayModelSelection(
        requestBody,
        headers,
        { ...(this.settings.model ? { model: this.settings.model } : {}), ...this.tierDefault() },
        this.chains,
      );
      logger.debug("resolving request", {
        selection: selection.kind,
        clientProtocol: protocol,
        originator: headers.get("originator") ?? undefined,
        stream: requestBody.stream === true,
      });
      if (eventRequest) {
        eventRequest.requestedModel = eventRequestedModel(
          selection,
          eventRequest.rawRequestedModel,
        );
      }
      const routed =
        selection.kind !== "model" && selection.kind !== "tier" && selection.kind !== "default";
      if (routed && protocol === "openai-embeddings") {
        throw new ModelGatewayError(400, "Virtual models are available only for chat requests");
      }
      // A router publishes its calls before any selection, so the lifecycle opens first.
      if (eventRequest && routed) this.startEventRequest(eventRequest);
      const features = requestedFeatures(requestBody);
      const profiles = await this.requestProfiles();
      const decoded =
        selection.kind === "ai-decide"
          ? gatewayDecode.decodeGatewayRequest(
              protocol as Exclude<ClientProtocol, "openai-embeddings">,
              requestBody,
            )
          : undefined;
      const plan = await this.plan(selection, protocol, {
        wire: {
          protocol: protocol as Exclude<ClientProtocol, "openai-embeddings">,
          body: requestBody,
          headers,
        },
        signal,
        features,
        profiles,
        messages: decoded?.messages ?? [],
        ...(decoded?.maxOutputTokens !== undefined
          ? { maxOutputTokens: decoded.maxOutputTokens }
          : {}),
        ...(eventRequest ? { eventRequest } : {}),
      });
      const result = await this.executor.execute(plan, {
        protocol,
        body: requestBody,
        headers,
        signal,
        features,
        profiles,
        ...(selection.kind === "model" ? { requestedModel: selection.model } : {}),
        ...optionalPromptCacheKey(promptCacheKey(protocol, requestBody, headers)),
        observer: this.failoverObserver(eventRequest, plan.strategy),
      });
      const response = await finishRouteResponse(
        result,
        protocol === "openai-embeddings" ? {} : requestStatsHeaders(normalized),
      );
      logResponse(result.route, response);
      this.completeEventRequest(eventRequest, response.status);
      return this.observeUsage(eventRequest, response, protocol, signal);
    } catch (error) {
      this.completeEventRequest(
        eventRequest,
        eventFailureStatus(error, signal),
        signal.aborted ? "aborted" : "error",
      );
      throw gatewayError(error);
    }
  }

  /**
   * Resolve the models an in-process caller may use, with a concrete AI SDK model
   * ready before the caller prepares a prompt. No client wire protocol is involved.
   */
  async resolveNativeModel(input: ResolveNativeModelInput): Promise<ResolvedNativeModel> {
    const profiles = await this.requestProfiles();
    const features = RequestedFeaturesSchema.parse(input.features ?? requestedFeatures({}));
    const request: PlanRequest = {
      signal: input.signal ?? new AbortController().signal,
      features,
      profiles,
      messages: input.messages,
      ...(input.session ? { session: input.session } : {}),
    };
    const names = (input.requestedModels ?? []).map((name) => name.trim()).filter(Boolean);
    // A caller holds the provider's model id, which can be an alias of the endpoint.
    const start = input.startWith ? await this.registry.resolve(input.startWith) : undefined;
    const planned = await this.nativePlans(
      names.length > 0 ? names : [undefined],
      input,
      request,
      start,
    );
    const [preferred] = planned;
    const seen = new Set<string>();
    const candidates = planned
      .flatMap(({ plan }) => plan.candidates)
      .filter(({ target }) => !seen.has(target.id) && seen.add(target.id));
    if (start && !seen.has(start.id) && nativeCompatible(start, features)) {
      candidates.unshift({ target: start });
    }
    const { strategy } = preferred!.plan;
    const plan: RoutePlan = {
      ...preferred!.plan,
      strategy: strategy === "explicit" && candidates.length > 1 ? "chain" : strategy,
      candidates,
    };
    const route = await NativeRoute.create({
      plan,
      profiles,
      executor: this.executor,
      profileFallback: this.profileFallback,
      settings: this.settings,
      observer: this.failoverObserver(undefined, plan.strategy),
      ...(start ? { startWith: start.id } : {}),
      ...(input.providerName ? { providerName: input.providerName } : {}),
      ...(input.promptCacheKey ? { promptCacheKey: input.promptCacheKey } : {}),
    });
    return { route, selection: preferred!.selection };
  }

  /** Image-generation models for this workspace, best first, with cooling models last. */
  async imageModels(
    options: { readonly providerName?: string } = {},
  ): Promise<DatabricksImageModel[]> {
    const profiles = await this.requestProfiles();
    return createNativeImageModels({
      ...options,
      targets: (await this.registry.imageModels?.()) ?? [],
      profiles,
      executor: this.executor,
      profileFallback: this.profileFallback,
    });
  }

  /** Plan each requested model, skipping those the workspace cannot serve natively. */
  private async nativePlans(
    names: readonly (string | undefined)[],
    input: ResolveNativeModelInput,
    request: PlanRequest,
    start: ModelTarget | undefined,
  ): Promise<{ readonly selection: GatewayModelSelection; readonly plan: RoutePlan }[]> {
    const planned: { selection: GatewayModelSelection; plan: RoutePlan }[] = [];
    let failure: unknown;
    for (const name of names) {
      try {
        const selection = this.nativeSelection(name, input);
        const plan = await this.nativePlan(selection, input, request, start);
        // Images in the conversation steer automatic picks but never veto a model the caller named.
        const features =
          selection.kind === "model" && !input.resolveOptions?.requiresImageInput
            ? { ...request.features, imageInput: false }
            : request.features;
        const candidates = plan.candidates.filter(({ target }) =>
          nativeCompatible(target, features),
        );
        if (candidates.length === 0) {
          throw new ModelGatewayError(
            400,
            "Selected model does not support the native request features",
          );
        }
        planned.push({ selection, plan: { ...plan, candidates } });
      } catch (error) {
        request.signal.throwIfAborted();
        failure ??= error;
        if (names.length > 1) {
          logger.warn("requested model skipped", { model: name, error: toError(error) });
        }
      }
    }
    if (planned.length === 0) throw failure;
    return planned;
  }

  private nativeSelection(
    name: string | undefined,
    { modelTier, messages }: ResolveNativeModelInput,
  ): GatewayModelSelection {
    const selection = selectGatewayModel(
      name,
      modelTier,
      { ...(this.settings.model ? { model: this.settings.model } : {}), ...this.tierDefault() },
      this.chains,
    );
    return selection.kind === "default" && messages.length > 0 && this.settings.aiDecide !== "false"
      ? { kind: "ai-decide", tier: AI_DECIDE_AUTO_TIER }
      : selection;
  }

  private async nativePlan(
    selection: GatewayModelSelection,
    { resolveOptions }: ResolveNativeModelInput,
    request: PlanRequest,
    start: ModelTarget | undefined,
  ): Promise<RoutePlan> {
    switch (selection.kind) {
      case "ai-decide": {
        const { tier } = selection;
        // A continued run already has its decision. Route again only if that model fails.
        return start && nativeCompatible(start, request.features)
          ? {
              strategy: "ai-decide",
              candidates: [{ target: start }],
              replan: (excluded) => this.aiDecidePlan(tier, request, excluded),
            }
          : this.aiDecidePlan(tier, request);
      }
      case "chain":
        return this.chainPlan(selection.chain);
      default:
        return this.explicitPlan(selection, undefined, request.features, resolveOptions);
    }
  }

  /** Refresh the active principal's model catalogue. */
  refresh(): Promise<void> {
    logger.debug("refreshing model catalogue");
    return this.registry.refresh();
  }

  /** One AI Decide decision record for the calling principal. */
  async aiDecideDecision(decisionId: string): Promise<AiDecideObservation | undefined> {
    return this.aiDecide.decision(await this.requestClients(), decisionId);
  }

  /** AI Decide affinity, upgrade floor and recent decisions for one session. */
  async aiDecideSession(
    sessionId: string,
    agent?: string,
  ): Promise<AiDecideSessionResponse | undefined> {
    return this.aiDecide.session(await this.requestClients(), sessionId, agent);
  }

  /** Reserve an upward-only model upgrade for the session's next routed request. */
  async requestAiDecideUpgrade(
    sessionId: string,
    input: AiDecideUpgradeInput,
    agent?: string,
  ): Promise<AiDecideUpgrade> {
    return this.aiDecide.requestUpgrade(await this.requestClients(), sessionId, input, agent);
  }

  private tierDefault(): { readonly modelTier?: Tier } {
    return this.settings.modelTier ? { modelTier: this.settings.modelTier } : {};
  }

  /** Configured profiles, or one profile for the explicit calling identity. */
  private async requestProfiles(): Promise<readonly ModelGatewayProfile[]> {
    if (this.profiles.length > 0) return this.profiles;
    throw new ModelGatewayError(401, "Model gateway requires an explicit workspace identity");
  }

  private async requestClients() {
    return (await this.requestProfiles()).map(({ client, identity }) => ({ client, identity }));
  }

  private plan(
    selection: GatewayModelSelection,
    protocol: ClientProtocol,
    request: PlanRequest,
  ): Promise<RoutePlan> {
    switch (selection.kind) {
      case "ai-decide":
        return this.aiDecidePlan(selection.tier, request);
      case "chain":
        return this.chainPlan(selection.chain);
      default:
        return this.explicitPlan(selection, protocol, request.features);
    }
  }

  private async explicitPlan(
    selection: Extract<GatewayModelSelection, { kind: "model" | "tier" | "default" }>,
    protocol: ClientProtocol | undefined,
    features: RequestedFeatures,
    resolveOptions: Omit<ResolveModelInput, "explicit" | "modelTier"> = {},
  ): Promise<RoutePlan> {
    const model = selection.kind === "model" ? selection.model : undefined;
    // A named model keeps its identity; route resolution rejects it with a 400 when it
    // cannot take a forced tool choice. A tier or default picks a model that can.
    const forced = features.forcedToolChoice === true && model === undefined;
    const target = await this.registry
      .resolve(model, {
        ...resolveOptions,
        ...(protocol === "openai-embeddings" ? { task: "llm/v1/embeddings" } : {}),
        ...(selection.kind === "tier" ? { modelTier: selection.modelTier } : {}),
        ...(features.tools ? { requiresTools: true } : {}),
        ...(features.imageInput && model === undefined ? { requiresImageInput: true } : {}),
        ...(forced ? { requiresForcedToolChoice: true } : {}),
      })
      .catch((error: unknown) => {
        // Selection throws when its fallback floor has no eligible model.
        if (forced) return undefined;
        throw error;
      });
    if (!target) {
      if (forced) {
        throw new UnsupportedGatewayFeatureError(
          ["tool_choice"],
          `No ${selection.kind === "tier" ? "model in the requested tier" : "default model"} accepts a forced tool choice; send tool_choice: "auto" instead`,
        );
      }
      throw new ModelGatewayError(
        404,
        model ? `Model not found: ${model}` : "No model matches the requested tier",
      );
    }
    if (model !== undefined) return { strategy: "explicit", candidates: [{ target }] };
    // A tier or default keeps its pick unless that model cannot read the request's
    // encrypted agent messages; route resolution rejects a named model with a 400.
    const readable = await this.encryptedAgentMessageTarget(
      target,
      features,
      selection.kind === "tier" ? { modelTier: selection.modelTier } : {},
    );
    if (!readable) {
      throw noEncryptedAgentMessageModel(selection.kind === "tier" ? "tier" : "default");
    }
    return { strategy: "explicit", candidates: [{ target: readable }] };
  }

  /**
   * `target`, or for a request with encrypted agent messages a model probed to
   * read them when `target` was not. Undefined when no listed model can.
   */
  private async encryptedAgentMessageTarget(
    target: ModelTarget,
    features: RequestedFeatures,
    scope: { readonly modelTier?: Tier } = {},
  ): Promise<ModelTarget | undefined> {
    if (!features.encryptedAgentMessages || readsEncryptedAgentMessages(target)) return target;
    return (await this.registry.list()).find(
      (candidate) =>
        readsEncryptedAgentMessages(candidate) &&
        (!features.tools || candidate.capabilities.tools) &&
        (candidate.capabilities.forcedToolChoice !== false || !features.forcedToolChoice) &&
        (scope.modelTier === undefined ||
          candidate.endpoint?.catalog?.tiers?.some(({ tier }) => tier === scope.modelTier)),
    );
  }

  private async chainPlan(chain: FallbackChain): Promise<RoutePlan> {
    const members = await this.resolveChainMembers(chain);
    return {
      strategy: "chain",
      candidates: members.map(({ target, query }) => ({ target, memberQuery: query })),
      headers: { [FALLBACK_CHAIN_HEADER]: chain.name },
    };
  }

  /** Default concrete model a router falls back to, within `tier` when it is a catalog tier. */
  private async fallbackTarget(
    features: RequestedFeatures,
    tier?: AiDecideTier,
  ): Promise<ModelTarget | undefined> {
    const modelTier = tier && tier !== AI_DECIDE_AUTO_TIER ? tier : this.settings.modelTier;
    const target = await this.registry
      .resolve(undefined, {
        ...(modelTier ? { modelTier } : {}),
        ...(features.tools ? { requiresTools: true } : {}),
        ...(features.imageInput ? { requiresImageInput: true } : {}),
        ...(features.forcedToolChoice ? { requiresForcedToolChoice: true } : {}),
      })
      .catch((error: unknown) => {
        // No forced-capable model leaves the router's own error in place.
        if (features.forcedToolChoice) return undefined;
        throw error;
      });
    return target
      ? this.encryptedAgentMessageTarget(target, features, modelTier ? { modelTier } : {})
      : undefined;
  }

  private async aiDecidePlan(
    tier: AiDecideTier,
    request: PlanRequest,
    excluded?: ReadonlySet<string>,
  ): Promise<RoutePlan> {
    if (this.settings.aiDecide === "false") {
      throw new ModelGatewayError(404, "Databricks AI Decide is disabled");
    }
    const targets = aiDecideTierMembers(tier, await this.registry.list());
    const wire = request.wire;
    const project = (models: readonly ModelTarget[]) =>
      wire
        ? routeCandidates(
            models,
            wire.protocol,
            wire.headers,
            request.features,
            this.settings.preferSystemModels,
          )
        : endpointCandidates(
            models.filter((target) => nativeCompatible(target, request.features)),
            "native",
            "Native AI SDK provider.",
          );
    const candidates = project(targets);
    if (request.features.encryptedAgentMessages && candidates.length === 0) {
      throw noEncryptedAgentMessageModel("tier");
    }
    const session = wire
      ? await routingSession(wire.protocol, wire.body, wire.headers)
      : request.session;
    const byEndpoint = new Map(
      targets.flatMap((target) =>
        target.endpoint ? [[target.endpoint.name, target] as const] : [],
      ),
    );
    const selectionFeed = await this.registry.selection?.();
    const tierDefinitions = selectionFeed?.selection?.definitions;
    const clients = request.profiles.map(({ client, identity }) => ({ client, identity }));
    const route = async (exclude?: ReadonlySet<string>): Promise<RoutePlan> => {
      const excludedEndpoints = [...(exclude ?? [])].flatMap((id) => {
        const endpoint = targets.find((target) => target.id === id)?.endpoint?.name;
        return endpoint ? [endpoint] : [];
      });
      const decision = await this.aiDecide.route({
        tier,
        clients,
        session,
        ...(request.features.encryptedAgentMessages ? { unreadableAgentMessages: true } : {}),
        messages: request.messages,
        ...(request.maxOutputTokens !== undefined
          ? { expectedOutputTokens: request.maxOutputTokens }
          : {}),
        candidates,
        ...(tierDefinitions ? { tierDefinitions } : {}),
        requirements: {
          ...(request.features.tools ? { requiresTools: true } : {}),
          ...(request.features.imageInput ? { requiresImageInput: true } : {}),
          ...(request.features.forcedToolChoice ? { requiresForcedToolChoice: true } : {}),
          ...(request.features.structuredOutput ? { requiresStructuredOutput: true } : {}),
        },
        available: (endpointName: string) => {
          const target = byEndpoint.get(endpointName);
          return !target || this.executor.coolingUntil(target, request.profiles) === 0;
        },
        contextTokens: estimateContextTokens(wire?.body ?? request.messages),
        ...(exclude ? { exclude: excludedEndpoints, replan: true } : {}),
        fallback: async () => {
          const target = await this.fallbackTarget(request.features, tier);
          if (!target) return undefined;
          const candidate = project([target])[0];
          if (candidate) byEndpoint.set(candidate.endpoint.name, target);
          return candidate;
        },
        signal: request.signal,
        ...this.routerObserverOption(request.eventRequest),
      });
      const ranked: RouteCandidate[] = decision.ranked.flatMap((choice) => {
        const target =
          byEndpoint.get(choice.endpoint.name) ??
          targets.find((value) => value.id === choice.endpoint.name);
        return target
          ? [
              {
                target,
                ...(choice.reasoningEffort ? { reasoningEffort: choice.reasoningEffort } : {}),
                ...(wire
                  ? { upstreamProtocol: choice.route.id as GatewayRoute["upstreamProtocol"] }
                  : {}),
              },
            ]
          : [];
      });
      if (ranked.length === 0) {
        throw new AiDecideError(409, "AI Decide selected no model available to the gateway");
      }
      await this.publishSelected(request.eventRequest, {
        strategy: "ai-decide",
        tier,
        target: ranked[0]!.target,
        ...(ranked[0]!.reasoningEffort ? { reasoningEffort: ranked[0]!.reasoningEffort } : {}),
        source: decision.observation.source ?? "router",
        candidates: candidates.length,
        ...(decision.observation.confidence !== undefined
          ? { confidence: decision.observation.confidence }
          : {}),
        ...(decision.observation.decisionId ? { decisionId: decision.observation.decisionId } : {}),
      });
      return {
        strategy: "ai-decide",
        candidates: ranked,
        aiDecide: decision.observation,
        ...(wire && session
          ? {
              headers: aiDecideHeaders(
                decision.observation,
                session,
                this.settings.aiDecideSubagentScope,
              ),
            }
          : {}),
        replan: (excluded) => route(excluded),
        settled: async (candidate, index) => {
          if (!session || (index === 0 && !exclude)) return;
          await this.aiDecide.commit({
            clients,
            session,
            tier,
            endpoint: candidate.target.endpoint ?? endpointFor(candidate.target),
            ...(candidate.reasoningEffort ? { reasoningEffort: candidate.reasoningEffort } : {}),
            observation: decision.observation,
          });
        },
      };
    };
    return route(excluded);
  }

  private async chainModels(targets: readonly ModelTarget[]): Promise<VirtualModel[]> {
    const result: VirtualModel[] = [];
    for (const chain of this.chains) {
      const virtual = chainModel(chain, []);
      if (
        targets.some((target) =>
          [target.id, ...target.aliases].some((name) =>
            virtual.target.aliases.some((alias) => alias.toLowerCase() === name.toLowerCase()),
          ),
        )
      ) {
        throw new ModelGatewayError(
          409,
          `Fallback chain collides with a concrete model: ${chain.name}`,
        );
      }
      result.push(
        chainModel(
          chain,
          (await this.resolveChainMembers(chain)).map(({ target }) => target),
        ),
      );
    }
    return result;
  }

  private async resolveChainMembers(
    chain: FallbackChain,
  ): Promise<{ readonly target: ModelTarget; readonly query: string }[]> {
    const members: { target: ModelTarget; query: string }[] = [];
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
      if (members.some((member) => member.target.id === target.id)) {
        throw new ModelGatewayError(
          400,
          `Chain ${chain.name} resolves duplicate member: ${target.id}`,
        );
      }
      members.push({ target, query });
    }
    if (members.length === 0) {
      throw new ModelGatewayError(
        404,
        `Model not found in chain ${chain.name}: ${missing.join(", ")}`,
      );
    }
    if (missing.length > 0) {
      logger.warn("fallback chain skipped unresolved members", {
        chain: chain.name,
        missing,
        members: members.map(({ target }) => target.id),
      });
    }
    return members;
  }

  private failoverObserver(
    eventRequest: GatewayEventRequest | undefined,
    strategy: RouteStrategy,
  ): FailoverObserver {
    return {
      attempts: (candidate) =>
        this.attemptObservation(
          eventRequest,
          safeModelLabel(candidate.target),
          candidate.reasoningEffort,
        ),
      translation: (route) => this.prepareUsage(eventRequest, route),
      selected: (target) => {
        if (!eventRequest) return;
        if (strategy === "explicit") {
          eventRequest.requestedModel = safeRequestedModel(eventRequest.rawRequestedModel, target);
        }
        eventRequest.actualModel = safeModelLabel(target);
        this.startEventRequest(eventRequest);
      },
      moved: ({ from, to, fromTarget, toTarget, reason }) => {
        if (!eventRequest) return;
        this.eventFeed.publish({
          type: "route.moved",
          ...requestScope(eventRequest),
          strategy,
          ...(eventRequest.requestedModel ? { requestedModel: eventRequest.requestedModel } : {}),
          from,
          to,
          fromModel: safeModelLabel(fromTarget),
          toModel: safeModelLabel(toTarget),
          reason,
        });
      },
      wait: (observation) =>
        this.attemptObservation(
          eventRequest,
          eventRequest?.actualModel ?? observation.model,
        )?.onWait?.(observation),
      outcome: (target, status) => this.aiDecide.record(target.endpoint?.name ?? target.id, status),
    };
  }

  private routerObserverOption(eventRequest: GatewayEventRequest | undefined): {
    readonly observer?: RouterObserver;
  } {
    if (!eventRequest) return {};
    return {
      observer: {
        started: (attempt) => {
          this.eventFeed.publish({
            type: "router.started",
            ...requestScope(eventRequest),
            ...attempt,
            attempt: ++eventRequest.routerAttempt,
          });
        },
        completed: (attempt) => {
          this.eventFeed.publish({
            type: "router.completed",
            ...requestScope(eventRequest),
            ...attempt,
            attempt: eventRequest.routerAttempt || attempt.attempt,
          });
        },
      },
    };
  }

  private async publishSelected(
    eventRequest: GatewayEventRequest | undefined,
    selected: {
      readonly strategy: RouteStrategy;
      readonly target: ModelTarget;
      readonly source: RouteSelectedEvent["source"];
      readonly candidates: number;
      readonly tier?: AiDecideTier;
      readonly reasoningEffort?: ReasoningEffort;
      readonly confidence?: number;
      readonly decisionId?: string;
    },
  ): Promise<void> {
    if (!eventRequest) return;
    this.startEventRequest(eventRequest);
    const current: SelectionMemory = {
      model: safeModelLabel(selected.target),
      ...(selected.reasoningEffort ? { reasoningEffort: selected.reasoningEffort } : {}),
    };
    // A replan in this request wins; otherwise the session's last selection.
    const key = eventRequest.session
      ? [
          selected.strategy,
          selected.tier ?? "",
          eventRequest.session.idSha256,
          eventRequest.session.agentIdSha256 ?? "",
        ].join("\u0000")
      : undefined;
    const prior =
      eventRequest.lastSelection ??
      (key ? await this.selections.get<SelectionMemory>(key) : undefined);
    const previous =
      prior && (prior.model !== current.model || prior.reasoningEffort !== current.reasoningEffort)
        ? prior
        : undefined;
    eventRequest.lastSelection = current;
    if (key) await this.selections.set(key, current);
    this.eventFeed.publish({
      type: "route.selected",
      ...requestScope(eventRequest),
      selectionSource: eventRequest.selectionSource,
      ...(eventRequest.requestedModel ? { requestedModel: eventRequest.requestedModel } : {}),
      ...(eventRequest.requestedModelTier
        ? { requestedModelTier: eventRequest.requestedModelTier }
        : {}),
      strategy: selected.strategy,
      ...(selected.tier ? { tier: selected.tier } : {}),
      actualModel: current.model,
      source: selected.source,
      candidates: selected.candidates,
      ...(current.reasoningEffort ? { reasoningEffort: current.reasoningEffort } : {}),
      ...(previous ? { previous } : {}),
      ...(selected.confidence !== undefined ? { confidence: selected.confidence } : {}),
      ...(selected.decisionId ? { decisionId: selected.decisionId } : {}),
    });
  }

  private observeTerminal(
    eventRequest: GatewayEventRequest,
    observeTerminal: (publish: (terminal: ModelRequestTerminal) => void) => void,
  ): void {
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
        ...requestScope(eventRequest),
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

  private async createEventRequest(
    protocol: ClientProtocol,
    body: Readonly<Record<string, unknown>>,
    headers: Headers,
  ): Promise<GatewayEventRequest> {
    const identity = clientSessionIdentity(protocol, body, headers);
    const session: ModelEventSession | undefined = identity && {
      idSha256: await sessionIdSha256(identity.key),
      client: identity.client,
      ...(identity.agent ? { agentIdSha256: await sessionIdSha256(identity.agent) } : {}),
    };
    const explicitRequestedModel =
      typeof body.model === "string" && body.model.trim() ? body.model.trim() : undefined;
    const headerModelTier = headers.get(MODEL_TIER_HEADER)?.trim() || undefined;
    const rawRequestedModel = explicitRequestedModel ?? this.settings.model;
    return {
      requestId: crypto.randomUUID(),
      ...(session ? { session } : {}),
      startedAt: performance.now(),
      selectionSource: explicitRequestedModel
        ? "explicit"
        : headerModelTier
          ? "model-tier"
          : this.settings.model
            ? "configured-default"
            : this.settings.modelTier
              ? "model-tier"
              : "automatic",
      ...((headerModelTier || this.settings.modelTier) &&
      !explicitRequestedModel &&
      !this.settings.model
        ? { requestedModelTier: headerModelTier ?? this.settings.modelTier }
        : {}),
      ...(rawRequestedModel ? { rawRequestedModel } : {}),
      attempt: 0,
      routerAttempt: 0,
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
    const identity = () => ({
      ...requestScope(request),
      selectionSource: request.selectionSource,
      ...(request.requestedModel ? { requestedModel: request.requestedModel } : {}),
      ...(request.requestedModelTier ? { requestedModelTier: request.requestedModelTier } : {}),
      ...(request.actualModel ? { actualModel: request.actualModel } : {}),
    });
    return observeModelUsage(
      response,
      protocol,
      signal,
      (report) => {
        if (report.reason === "body-error") {
          request.bodyFailure = { errorCategory: "generation", failureStage: "upstream-body" };
        }
        this.eventFeed.publish({ type: "request.usage", ...identity(), ...report });
      },
      request.translation,
      (report) => {
        if (report.type === "generation.finished" && report.finishReasons.includes("error")) {
          request.bodyFailure = { errorCategory: "generation", failureStage: "upstream-body" };
        }
        this.eventFeed.publish({
          ...report,
          ...identity(),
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
      ...requestScope(request),
      selectionSource: request.selectionSource,
      ...(request.requestedModel ? { requestedModel: request.requestedModel } : {}),
      ...(request.requestedModelTier ? { requestedModelTier: request.requestedModelTier } : {}),
    });
  }

  private completeEventRequest(
    request: GatewayEventRequest | undefined,
    status: number,
    outcome: RequestCompletedEvent["outcome"] = status >= 200 && status < 300 ? "success" : "error",
  ): void {
    if (!request) return;
    if (!request.started) {
      request.requestedModel ??= safeRequestedModel(request.rawRequestedModel);
      this.startEventRequest(request);
    }
    this.eventFeed.publish({
      type: "request.completed",
      ...requestScope(request),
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
    reasoningEffort?: ReasoningEffort,
  ): ProfileAvailableOptions | undefined {
    if (!this.eventFeed.enabled) return undefined;
    if (!request) return this.counterObservation;
    let currentAttempt = 0;
    const identity = () => ({
      ...requestScope(request),
      ...(request.requestedModel ? { requestedModel: request.requestedModel } : {}),
      actualModel: model,
    });
    return {
      onAttemptStarted: ({ profileIndex }) => {
        currentAttempt = ++request.attempt;
        const prior = request.lastAttempt;
        request.lastAttempt = { model, profileIndex };
        this.eventFeed.publish({
          type: "attempt.started",
          ...identity(),
          profileIndex,
          attempt: currentAttempt,
          ...(reasoningEffort ? { reasoningEffort } : {}),
          ...(prior && (prior.model !== model || prior.profileIndex !== profileIndex)
            ? { previous: prior }
            : {}),
        });
      },
      onAttempt: ({ profileIndex, status, durationMs, errorCategory }) => {
        this.eventFeed.recordAttempt(status);
        this.eventFeed.publish({
          type: "attempt.completed",
          ...identity(),
          profileIndex,
          ...(status !== undefined ? { status } : {}),
          attempt: currentAttempt || ++request.attempt,
          durationMs: durationMs ?? 0,
          ...(errorCategory ? { errorCategory, failureStage: "upstream-headers" as const } : {}),
        });
      },
      onWait: ({ model: _model, ...observation }) => {
        this.eventFeed.publish({ ...observation, ...identity() });
      },
      onRateLimit: (observation) => {
        this.eventFeed.publish(
          observation.state === "limited"
            ? {
                type: "rate-limit.activated",
                ...identity(),
                profileIndex: observation.profileIndex,
                effectiveRetryAfterMs: observation.retryAfterMs,
                retryAfterSource: observation.retryAfterSource,
              }
            : {
                type: "rate-limit.recovered",
                ...identity(),
                profileIndex: observation.profileIndex,
                status: observation.status,
              },
        );
      },
    };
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

/** Map routing and failover errors to protocol-safe gateway errors. */
function gatewayError(error: unknown): unknown {
  if (error instanceof FailoverExhaustedError) {
    // Only a rate-limit exhaustion is worth retrying; an incompatible chain is not.
    if (error.status !== 429) return new ModelGatewayError(error.status, error.message, error.code);
    return new ModelGatewayError(error.status, error.message, error.code, {
      "retry-after": String(Math.max(1, Math.ceil((error.retryAfterMs ?? 15_000) / 1_000))),
    });
  }
  if (error instanceof ModelSelectionError) {
    return new ModelGatewayError(error.status, error.message);
  }
  return error;
}

/** True when a probe showed `target` reads Codex encrypted agent messages on some route. */
function readsEncryptedAgentMessages(target: ModelTarget): boolean {
  return (target.capabilities.encryptedAgentMessages?.length ?? 0) > 0;
}

/** 400 for a request with encrypted agent messages when no candidate model can read them. */
function noEncryptedAgentMessageModel(
  scope: "tier" | "default" | "router",
): UnsupportedGatewayFeatureError {
  const where =
    scope === "tier"
      ? "model in the requested tier"
      : scope === "default"
        ? "default model"
        : "model available to the router";
  return new UnsupportedGatewayFeatureError(
    ["encrypted_agent_message"],
    `No ${where} is known to read Codex encrypted agent messages, such as a subagent task; probe the workspace's models with scripts/probe-encrypted-agent-messages.ts or choose a model that can`,
  );
}

/** AI Decide candidates: each endpoint with the gateway route that can serve this request. */
function routeCandidates(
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

function nativeCompatible(target: ModelTarget, features: RequestedFeatures): boolean {
  const caps = target.capabilities;
  return (
    (caps.chat || caps.responses || caps.anthropic) &&
    !caps.embeddings &&
    !features.encryptedAgentMessages &&
    (!features.tools || caps.tools) &&
    (!features.forcedToolChoice || caps.forcedToolChoice !== false) &&
    (!features.structuredOutput || caps.structuredOutput) &&
    (!features.imageInput || caps.imageInput)
  );
}

/** Availability-probe candidates: every endpoint with one caller-owned route. */
function endpointCandidates(
  targets: readonly ModelTarget[],
  routeId: string,
  description: string,
): AiDecideCandidate[] {
  return targets.flatMap((target) =>
    target.endpoint ? [{ endpoint: target.endpoint, route: { id: routeId, description } }] : [],
  );
}

function endpointFor(target: ModelTarget): ServingEndpointSummary {
  return {
    name: target.id,
    task: "llm/v1/chat",
    modelSource: "foundation",
  } as ServingEndpointSummary;
}

function aiDecideHeaders(
  observation: AiDecideObservation,
  session: RoutingSession,
  subagentScope: ResolvedModelGatewayOptions["aiDecideSubagentScope"],
): Record<string, string> {
  return {
    ...aiDecideReportedHeaders(observation),
    [AI_DECIDE_SELECTED_MODEL_HEADER]: observation.selectedModel,
    [AI_DECIDE_SOURCE_HEADER]: observation.source ?? "router",
    ...(observation.decisionId ? { [AI_DECIDE_DECISION_HEADER]: observation.decisionId } : {}),
    ...(observation.confidence !== undefined
      ? { [AI_DECIDE_CONFIDENCE_HEADER]: String(observation.confidence) }
      : {}),
    ...(session.addressable ? { [AI_DECIDE_SESSION_HEADER]: session.key } : {}),
    ...(session.addressable && session.agent && subagentScope === "agent"
      ? { [aIDecide.AI_DECIDE_AGENT_HEADER]: session.agent }
      : {}),
  };
}

function requestStatsHeaders(stats: GatewayRequestStats): Readonly<Record<string, string>> {
  return {
    [REQUEST_NORMALIZATION_HEADER]:
      stats.duplicateItems > 0 || stats.duplicateTools > 0 ? "deduplicated" : "unchanged",
    [REQUEST_DUPLICATE_ITEMS_HEADER]: String(stats.duplicateItems),
    [REQUEST_DUPLICATE_TOOLS_HEADER]: String(stats.duplicateTools),
  };
}

function safeModelLabel(target: ModelTarget): string {
  return target.endpoint?.modelSource === "custom" ? `custom-${shortHash(target.id)}` : target.id;
}

function eventRequestedModel(
  selection: GatewayModelSelection,
  rawRequestedModel?: string,
): string | undefined {
  switch (selection.kind) {
    case "chain":
      return rawRequestedModel ?? selection.chain.name;
    case "ai-decide":
      return rawRequestedModel ?? aiDecideModelId(selection.tier);
    default:
      return undefined;
  }
}

/** Requested model as published: verbatim once a non-custom target resolves, else hashed. */
function safeRequestedModel(raw: string | undefined, target?: ModelTarget): string | undefined {
  if (!raw) return undefined;
  return !target || target.endpoint?.modelSource === "custom" ? `requested-${shortHash(raw)}` : raw;
}

function eventFailureStatus(error: unknown, signal: AbortSignal): number {
  if (signal.aborted) return 499;
  if (error instanceof ModelGatewayError || error instanceof FailoverExhaustedError) {
    return error.status;
  }
  if (error instanceof ModelSelectionError) return error.status;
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

function logResponse(route: GatewayRoute, response: Response): void {
  const details = {
    contentType: response.headers.get("content-type"),
    model: route.target.id,
    status: response.status,
    upstreamProtocol: route.upstreamProtocol,
  };
  if (response.ok) logger.debug("upstream response", details);
  else logger.warn("upstream request failed", details);
}
