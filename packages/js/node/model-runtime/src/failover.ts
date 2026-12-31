/**
 * One failover executor for every gateway routing strategy.
 *
 * A strategy (concrete model, fallback chain, AI Decide) turns a
 * request into an ordered {@link RoutePlan}. The executor sends it through the
 * profile pool, waits out short rate limits on the same model, moves to the
 * next candidate on availability failures, asks the strategy for one fresh
 * plan, and waits once when every candidate is cooling, all inside one retry
 * count and one time budget. Retries happen only before a response is
 * returned, so streamed output is never replayed.
 *
 * @module
 */

import {
  adaptInferenceReasoning,
  adaptInferenceTemperature,
  applyReasoningEffort,
  classifyRouteFailure,
  learnAndAdaptReasoningRetry,
  policy,
  retryAfterHeaderMs,
  type ModelTranslationObservation,
  type RouteFailure,
} from "@dbx-tools/model";
import {
  flattenNamespacedRequest,
  namespacedToolNames,
  restoreNamespacedResponse,
  sanitizeGeminiResponsesTools,
} from "@dbx-tools/model-transport";
import { log, sleep } from "@dbx-tools/shared-core";
import type {
  AiDecideObservation,
  ClientProtocol,
  ModelEvent,
  ReasoningEffort,
} from "@dbx-tools/shared-model";
import type {
  GatewayRoute,
  ModelTarget,
  RequestedFeatures,
  ResolvedModelGatewayOptions,
} from "@dbx-tools/shared-model-gateway";

import {
  isProfileUnavailableError,
  type ModelGatewayProfile,
  type ProfileAvailableOptions,
  type ProfileAvailableResult,
  type ProfileFallback,
  type ProfileWaitObservation,
  type ResolvedCooldownPolicy,
} from "./profile-fallback.ts";
import { resolveRoute, UnsupportedGatewayFeatureError } from "./router.ts";
import { translateGatewayRequest } from "./translation.ts";
import { fetchDatabricks, gatewayResponseHeaders, repairDatabricksResponse } from "./transport.ts";

const logger = log.logger("model-runtime/failover");
/** Cooldown scope for non-429 failures; explicit requests ignore it. */
const AVAILABILITY_SCOPE = "availability";

/** Routing strategy reported in headers and events. */
export type RouteStrategy = Extract<ModelEvent, { type: "route.moved" }>["strategy"];

/** One concrete model a plan may try. */
export interface RouteCandidate {
  readonly target: ModelTarget;
  /** Reasoning effort chosen by a router for this candidate. */
  readonly reasoningEffort?: ReasoningEffort;
  /** Upstream protocol a router validated; another resolved route skips the candidate. */
  readonly upstreamProtocol?: GatewayRoute["upstreamProtocol"];
  /** Chain member query, used for cooldown overrides keyed by the configured name. */
  readonly memberQuery?: string;
}

/** Ordered candidates produced by one routing strategy. */
export interface RoutePlan {
  readonly strategy: RouteStrategy;
  readonly candidates: readonly RouteCandidate[];
  /** Response headers describing the routing decision. */
  readonly headers?: Readonly<Record<string, string>>;
  /** Full AI Decide result shared with native consumers without parsing headers. */
  readonly aiDecide?: AiDecideObservation;
  /** One fresh plan that avoids `excluded` target ids; AI Decide only. */
  readonly replan?: (excluded: ReadonlySet<string>) => Promise<RoutePlan | undefined>;
  /** Called once with the candidate that produced the returned response. */
  readonly settled?: (candidate: RouteCandidate, index: number) => void | Promise<void>;
}

/** Retry, failover and cooldown settings the executor reads. */
export type FailoverSettings = Pick<
  ResolvedModelGatewayOptions,
  | "retryMax"
  | "retryBudgetMs"
  | "retrySameModelWaitMs"
  | "retrySameModelWaits"
  | "retryPoolWaits"
  | "aiDecideMaxDecisions"
  | "failureCooldownMs"
  | "failoverProfiles"
  | "failoverModels"
  | "skipCooling"
  | "preferSystemModels"
>;

/** Per-request hooks the gateway uses for events and activity. */
export interface FailoverObserver {
  /** Attempt, wait and rate-limit hooks for one candidate's profile attempts. */
  readonly attempts?: (candidate: RouteCandidate) => ProfileAvailableOptions | undefined;
  /** Usage observation for one translated attempt. */
  readonly translation?: (route: GatewayRoute) => ModelTranslationObservation | undefined;
  readonly selected?: (target: ModelTarget) => void;
  readonly moved?: (move: {
    readonly from: number;
    readonly to: number;
    readonly fromTarget: ModelTarget;
    readonly toTarget: ModelTarget;
    readonly reason: RouteFailure;
  }) => void;
  /** Wait that is not a profile cooldown wait: a same-model or pool wait. */
  readonly wait?: (observation: ProfileWaitObservation) => void;
  /** HTTP status of every upstream attempt, for AI Decide recent-activity evidence. */
  readonly outcome?: (target: ModelTarget, status: number) => void;
}

/** One request handed to the executor. */
export interface FailoverRequest {
  readonly protocol: ClientProtocol;
  readonly body: Readonly<Record<string, unknown>>;
  readonly headers: Headers;
  readonly signal: AbortSignal;
  readonly features: RequestedFeatures;
  /** Ordered profiles for this request; never empty. */
  readonly profiles: readonly ModelGatewayProfile[];
  /** Explicit model the client asked for; passed to route resolution for concrete requests. */
  readonly requestedModel?: string;
  /** Per-conversation prompt-cache key applied to every upstream body; see `promptCacheKey`. */
  readonly promptCacheKey?: string;
  readonly observer?: FailoverObserver;
}

/** The returned response and the candidate that produced it. */
export interface FailoverResult {
  readonly response: Response;
  readonly route: GatewayRoute;
  readonly candidate: RouteCandidate;
  readonly index: number;
  readonly plan: RoutePlan;
}

/** Error with an HTTP status, raised when no candidate can serve the request. */
export class FailoverExhaustedError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code: string,
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = "FailoverExhaustedError";
  }
}

/** Injectable time boundaries for executor tests. */
export interface FailoverDependencies {
  readonly now?: () => number;
  readonly sleep?: typeof sleep;
  /** Resolved cooldown policy for a model on a profile. */
  readonly cooldownPolicy: (
    model: string,
    memberQuery: string,
    profile: ModelGatewayProfile,
  ) => ResolvedCooldownPolicy;
  /** Profiles known to serve a model; undefined means try every profile. */
  readonly profilesFor?: (modelId: string) => readonly number[] | undefined;
}

interface Attempted {
  readonly response?: Response;
  readonly route?: GatewayRoute;
  readonly failure?: RouteFailure;
  /** Skipped without sending because every profile is cooling. */
  readonly cooling?: boolean;
  readonly retryAfterMs?: number;
  /** The upstream named `retryAfterMs`; otherwise it is the configured default cooldown. */
  readonly retryHinted?: boolean;
  readonly profile?: ModelGatewayProfile;
  /** Features the candidate cannot preserve, when that made it incompatible. */
  readonly unsupported?: readonly string[];
}

/** Policy context shared by HTTP and native SDK operations. */
export interface ExecutionRequest extends Pick<
  FailoverRequest,
  "signal" | "profiles" | "observer"
> {
  /**
   * True while the caller can move to a model outside this plan. The executor then
   * returns a failure to it instead of waiting for this plan's own models.
   */
  readonly alternative?: () => boolean;
}

/** One adapter attempt, retaining its native value even when it represents a failure. */
export interface ExecutionAttempt<T> extends Omit<Attempted, "response" | "route"> {
  readonly value?: T;
  readonly error?: unknown;
}

/** Native transport hooks; policy never converts their value to HTTP. */
export interface ExecutionAdapter<T> {
  readonly attempt: (candidate: RouteCandidate, plan: RoutePlan) => Promise<ExecutionAttempt<T>>;
  readonly dispose?: (value: T) => void | Promise<void>;
}

/** A native operation result plus the route that actually produced it. */
export interface ExecutionResult<T> {
  readonly value: T;
  readonly candidate: RouteCandidate;
  readonly index: number;
  readonly plan: RoutePlan;
}

/** Execute route plans with bounded retries, failover and cooldown waits. */
export class FailoverExecutor {
  private readonly now: () => number;
  private readonly sleep: typeof sleep;

  constructor(
    private readonly settings: FailoverSettings,
    private readonly profileFallback: ProfileFallback,
    private readonly dependencies: FailoverDependencies,
  ) {
    this.now = dependencies.now ?? Date.now;
    this.sleep = dependencies.sleep ?? sleep;
  }

  /** Milliseconds until `target` can be sent again for routed (non-explicit) requests. */
  coolingUntil(target: ModelTarget, profiles: readonly ModelGatewayProfile[]): number {
    const route = target.id;
    const options = { profiles, ...this.eligibility(target.id) };
    return Math.max(
      this.profileFallback.coolingUntil(route, options),
      this.profileFallback.coolingUntil(route, { ...options, scope: AVAILABILITY_SCOPE }),
    );
  }

  /** Milliseconds a routed plan skips `target` for after a recent failure other than HTTP 429. */
  unavailableFor(plan: RoutePlan, candidate: RouteCandidate, request: ExecutionRequest): number {
    if (plan.strategy === "explicit") return 0;
    return this.profileFallback.coolingUntil(candidate.target.id, {
      ...this.profileOptions(candidate, request),
      scope: AVAILABILITY_SCOPE,
    });
  }

  async execute(plan: RoutePlan, request: FailoverRequest): Promise<FailoverResult> {
    const result = await this.executePlan(plan, request, {
      attempt: async (candidate, current) => {
        const attempted = await this.attempt(candidate, current, request);
        const { response, route, ...details } = attempted;
        return {
          ...details,
          ...(response && route ? { value: { response, route } } : {}),
        };
      },
      dispose: ({ response }) => cancel(response),
    });
    return { ...result.value, candidate: result.candidate, index: result.index, plan: result.plan };
  }

  /** Apply the same profile eligibility, cooldown options and observation to each adapter. */
  profileOptions(candidate: RouteCandidate, request: ExecutionRequest): ProfileAvailableOptions {
    const id = candidate.target.id;
    return {
      profiles: this.settings.failoverProfiles ? request.profiles : request.profiles.slice(0, 1),
      ...this.eligibility(id),
      skipCooling: this.settings.skipCooling,
      cooldownPolicy: (profile) =>
        this.dependencies.cooldownPolicy(id, candidate.memberQuery ?? id, profile),
      ...request.observer?.attempts?.(candidate),
    };
  }

  /** Execute native SDK attempts under the same bounded candidate/replan policy. */
  executeNative<T>(
    plan: RoutePlan,
    request: ExecutionRequest,
    adapter: ExecutionAdapter<T>,
  ): Promise<ExecutionResult<T>> {
    return this.executePlan(plan, request, adapter);
  }

  private async executePlan<T>(
    plan: RoutePlan,
    request: ExecutionRequest,
    adapter: ExecutionAdapter<T>,
  ): Promise<ExecutionResult<T>> {
    const { settings } = this;
    const routed = plan.strategy !== "explicit";
    let current = plan;
    let index = 0;
    let retries = 0;
    let sameModelWaits = 0;
    let poolWaits = 0;
    let decisions = 1;
    let deadline: number | undefined;
    let earliestCooldown: number | undefined;
    let last: ExecutionResult<T> | undefined;
    let lastError: unknown;
    /** Hard failures in this request; never retried. */
    const failed = new Set<string>();
    /** Candidates that cannot serve this request, and the features they cannot preserve. */
    const incompatible = new Set<string>();
    const unsupported = new Set<string>();
    /** Rate-limited or cooling candidates; retried after a pool wait. */
    const cooling = new Set<string>();
    const skipped = (id: string) => failed.has(id) || cooling.has(id);
    /** Whether another model could take the request now, so waiting here would only delay it. */
    const alternative = () =>
      request.alternative?.() === true ||
      (routed &&
        settings.failoverModels &&
        current.candidates.some(
          ({ target }, position) =>
            position > index &&
            !skipped(target.id) &&
            this.coolingUntil(target, request.profiles) === 0,
        ));
    const canRetry = (delayMs = 0) => {
      deadline ??= this.now() + settings.retryBudgetMs;
      return retries < settings.retryMax && delayMs <= deadline - this.now();
    };
    const keep = async (attempt: NonNullable<typeof last> | undefined) => {
      if (last && last.value !== attempt?.value) await adapter.dispose?.(last.value);
      last = attempt;
    };

    for (;;) {
      while (index < current.candidates.length) {
        request.signal.throwIfAborted();
        const candidate = current.candidates[index]!;
        if (skipped(candidate.target.id)) {
          index += 1;
          continue;
        }
        request.observer?.selected?.(candidate.target);
        const attempted = await adapter.attempt(candidate, current);
        if (attempted.value !== undefined && !attempted.failure) {
          await keep(undefined);
          await current.settled?.(candidate, index);
          return {
            value: attempted.value,
            candidate,
            index,
            plan: current,
          };
        }
        if (attempted.value !== undefined) {
          await keep({ value: attempted.value, candidate, index, plan: current });
        }
        if (attempted.error !== undefined) lastError = attempted.error;
        if (attempted.retryAfterMs !== undefined) {
          earliestCooldown = Math.min(earliestCooldown ?? Infinity, attempted.retryAfterMs);
        }
        const hint = attempted.retryAfterMs ?? 0;
        if (
          (attempted.value !== undefined || attempted.error !== undefined) &&
          attempted.failure === "rate-limit" &&
          hint > 0 &&
          hint <= settings.retrySameModelWaitMs &&
          (attempted.retryHinted === true || !alternative()) &&
          sameModelWaits < settings.retrySameModelWaits &&
          canRetry(hint)
        ) {
          // Keep the prompt cache: wait out a short limit on the same model.
          retries += 1;
          sameModelWaits += 1;
          await keep(undefined);
          await this.wait(candidate.target, hint, request);
          continue;
        }
        if (!routed) break;
        if (attempted.failure === "incompatible") {
          incompatible.add(candidate.target.id);
          for (const feature of attempted.unsupported ?? []) unsupported.add(feature);
        }
        if (attempted.failure === "rate-limit" || attempted.cooling) {
          cooling.add(candidate.target.id);
        } else {
          failed.add(candidate.target.id);
          if (attempted.failure !== "incompatible" && attempted.profile) {
            this.profileFallback.cool(
              candidate.target.id,
              attempted.profile,
              settings.failureCooldownMs,
              AVAILABILITY_SCOPE,
            );
          }
        }
        const next = this.nextCandidate(current, index, skipped);
        if (next === undefined) break;
        // Skipping a model that cannot serve the request is not a retry.
        if (attempted.failure !== "incompatible") {
          if (!settings.failoverModels || !canRetry()) break;
          retries += 1;
        }
        const reason = attempted.failure ?? "rate-limit";
        request.observer?.moved?.({
          from: index,
          to: next,
          fromTarget: candidate.target,
          toTarget: current.candidates[next]!.target,
          reason,
        });
        logger.warn("model failover", {
          strategy: current.strategy,
          from: candidate.target.id,
          to: current.candidates[next]!.target.id,
          reason,
        });
        index = next;
      }
      if (
        current.replan &&
        settings.failoverModels &&
        decisions < settings.aiDecideMaxDecisions &&
        canRetry()
      ) {
        decisions += 1;
        retries += 1;
        const replanned = await current.replan(new Set([...failed, ...cooling]));
        if (replanned?.candidates.some(({ target }) => !skipped(target.id))) {
          current = replanned;
          index = 0;
          continue;
        }
      }
      if (
        earliestCooldown !== undefined &&
        earliestCooldown > 0 &&
        poolWaits < settings.retryPoolWaits &&
        request.alternative?.() !== true &&
        canRetry(earliestCooldown)
      ) {
        poolWaits += 1;
        retries += 1;
        await keep(undefined);
        await this.wait(current.candidates[0]!.target, earliestCooldown, request);
        earliestCooldown = undefined;
        cooling.clear();
        index = 0;
        continue;
      }
      if (last) return last;
      if (lastError !== undefined) throw lastError;
      if (current.candidates.every(({ target }) => incompatible.has(target.id))) {
        throw new FailoverExhaustedError(
          400,
          unsupported.size > 0
            ? `No candidate model can preserve requested features: ${[...unsupported].join(", ")}`
            : "No candidate model can serve this request",
          "no_compatible_model",
        );
      }
      const retryAfterMs = earliestCooldown ?? this.earliestCooldown(current, request.profiles);
      throw new FailoverExhaustedError(
        429,
        routed
          ? "Every candidate model is unavailable or rate limited"
          : `${current.candidates[0]?.target.id ?? "Model"} is rate limited on every profile`,
        "rate_limit_exhausted",
        retryAfterMs,
      );
    }
  }

  private nextCandidate(
    plan: RoutePlan,
    index: number,
    skipped: (id: string) => boolean,
  ): number | undefined {
    for (let next = index + 1; next < plan.candidates.length; next += 1) {
      if (!skipped(plan.candidates[next]!.target.id)) return next;
    }
    return undefined;
  }

  private earliestCooldown(
    plan: RoutePlan,
    profiles: readonly ModelGatewayProfile[],
  ): number | undefined {
    const values = plan.candidates
      .map(({ target }) => this.coolingUntil(target, profiles))
      .filter((value) => value > 0);
    return values.length > 0 ? Math.min(...values) : undefined;
  }

  private async wait(target: ModelTarget, plannedWaitMs: number, request: ExecutionRequest) {
    const observe = request.observer?.wait;
    const startedAt = this.now();
    observe?.({ type: "cooldown.wait.started", model: target.id, profileIndex: 0, plannedWaitMs });
    let outcome: Extract<ProfileWaitObservation, { type: "cooldown.wait.ended" }>["outcome"] =
      "completed";
    try {
      await this.sleep(plannedWaitMs, request.signal);
    } catch (error) {
      outcome = request.signal.aborted ? "aborted" : "error";
      throw error;
    } finally {
      observe?.({
        type: "cooldown.wait.ended",
        model: target.id,
        profileIndex: 0,
        plannedWaitMs,
        durationMs: Math.max(0, this.now() - startedAt),
        outcome,
      });
    }
  }

  /** Send one candidate through its eligible profiles and classify the result. */
  private async attempt(
    candidate: RouteCandidate,
    plan: RoutePlan,
    request: FailoverRequest,
  ): Promise<Attempted> {
    const { target } = candidate;
    const features = candidate.reasoningEffort
      ? { ...request.features, reasoning: true }
      : request.features;
    let route: GatewayRoute;
    try {
      route = resolveRoute({
        clientProtocol: request.protocol,
        ...(plan.strategy === "explicit" && request.requestedModel
          ? { requestedModel: request.requestedModel }
          : plan.strategy === "chain"
            ? { requestedModel: target.id }
            : {}),
        originator: request.headers.get("originator") ?? undefined,
        preferSystemModels: this.settings.preferSystemModels,
        features,
        target,
      });
    } catch (error) {
      if (plan.strategy !== "explicit" && error instanceof UnsupportedGatewayFeatureError) {
        return { failure: "incompatible", unsupported: error.features };
      }
      throw error;
    }
    if (candidate.upstreamProtocol && route.upstreamProtocol !== candidate.upstreamProtocol) {
      return { failure: "incompatible" };
    }
    const base = applyReasoningEffort(request.body, candidate.reasoningEffort, request.protocol);
    const temperatureBody = adaptInferenceTemperature(
      target.endpoint ?? target.id,
      request.protocol === "anthropic-messages"
        ? policy.adaptAnthropicThinking(target.endpoint, base)
        : base,
    );
    const adapted = adaptInferenceReasoning(target.endpoint ?? target.id, temperatureBody);
    // A direct Responses route to a model without namespace support gets flat
    // tools, mapped back to their namespaces in the response; Gemini also gets
    // tool schemas it accepts.
    const directResponses =
      route.upstreamProtocol !== "ai-sdk" && request.protocol === "openai-responses";
    const names =
      directResponses && !supportsToolNamespaces(target) ? namespacedToolNames(base) : undefined;
    const gemini =
      directResponses && policy.modelFamily(target.modelServiceName ?? target.id) === "gemini";
    const wire = (body: Readonly<Record<string, unknown>>) => {
      const flat = names ? flattenNamespacedRequest(body, names) : body;
      return gemini ? sanitizeGeminiResponsesTools(flat) : flat;
    };
    const profileOptions = this.profileOptions(candidate, request);
    const unavailableMs = this.unavailableFor(plan, candidate, request);
    if (unavailableMs > 0) return { cooling: true, retryAfterMs: unavailableMs };
    let profile: ModelGatewayProfile | undefined;
    const send = async (selected: ModelGatewayProfile): Promise<Response> => {
      profile = selected;
      let response = await this.forward(route, wire(adapted.body), selected, request);
      request.observer?.outcome?.(target, response.status);
      const retryBody = await learnAndAdaptReasoningRetry({
        model: target.id,
        body: temperatureBody,
        response,
        previousWireEffort: adapted.wireEffort,
        allowChatToolNoneFallback:
          route.upstreamProtocol === "databricks-chat" && !target.capabilities.responses,
      });
      if (retryBody) {
        await cancel(response);
        response = await this.forward(route, wire(retryBody), selected, request);
        request.observer?.outcome?.(target, response.status);
      }
      return response;
    };
    let result;
    try {
      result = await this.profileFallback.requestAvailable(
        route.upstreamModel,
        request.signal,
        (selected) => send(selected),
        profileOptions,
      );
    } catch (error) {
      // Every eligible profile failed before reaching the model.
      if (
        plan.strategy !== "explicit" &&
        !request.signal.aborted &&
        isProfileUnavailableError(error)
      ) {
        return { failure: "unavailable" };
      }
      throw error;
    }
    if (!result.response) {
      return {
        cooling: true,
        ...(result.retryAfterMs !== undefined ? { retryAfterMs: result.retryAfterMs } : {}),
      };
    }
    const response = result.response;
    if (response.ok) {
      return {
        response: names ? await restoreNamespacedResponse(response, names) : response,
        route,
        ...(profile ? { profile } : {}),
      };
    }
    const failure = classifyRouteFailure(response.status, await failureText(response));
    const retryAfterMs =
      result.retryAfterMs ?? retryAfterHeaderMs(response.headers.get("retry-after")) ?? undefined;
    return {
      response,
      route,
      ...(failure ? { failure } : {}),
      ...(retryAfterMs !== undefined ? { retryAfterMs } : {}),
      retryHinted: upstreamHint(result.retryAfterSource),
      ...(profile ? { profile } : {}),
    };
  }

  private forward(
    route: GatewayRoute,
    body: Readonly<Record<string, unknown>>,
    profile: ModelGatewayProfile,
    request: FailoverRequest,
  ): Promise<Response> {
    if (route.upstreamProtocol === "ai-sdk") {
      const observation = request.observer?.translation?.(route);
      return translateGatewayRequest(route, body, request.signal, {
        client: profile.client,
        fetch: this.profileFallback.fetchFor(profile),
        ...(request.promptCacheKey ? { promptCacheKey: request.promptCacheKey } : {}),
        ...(observation ? { observation } : {}),
      });
    }
    return fetchDatabricks({
      route,
      body,
      headers: request.headers,
      signal: request.signal,
      client: profile.client,
      ...(request.promptCacheKey ? { promptCacheKey: request.promptCacheKey } : {}),
    });
  }

  private eligibility(modelId: string): Pick<ProfileAvailableOptions, "eligible"> {
    const indexes = this.dependencies.profilesFor?.(modelId);
    if (!indexes) return {};
    return { eligible: (_profile, index) => indexes.includes(index) };
  }
}

/** Whether the upstream itself said how long to wait. */
export function upstreamHint(source: ProfileAvailableResult["retryAfterSource"]): boolean {
  return source === "header" || source === "body";
}

/**
 * True when the model's own Responses API keeps Codex namespace tools: GPT
 * models on OpenAI-backed services. Open-weight GPT and other families get
 * flat functions instead.
 */
function supportsToolNamespaces(target: ModelTarget): boolean {
  const name = target.modelServiceName ?? target.id;
  return policy.modelFamily(name) === "gpt" && !policy.isOpenWeightsGpt(name);
}

/** Finish a returned response: repair its stream and attach routing headers. */
export async function finishRouteResponse(
  result: FailoverResult,
  headers: Readonly<Record<string, string>>,
): Promise<Response> {
  const repaired = await repairDatabricksResponse(result.route, result.response);
  const forwarded = gatewayResponseHeaders(repaired.headers);
  forwarded.set("x-dbx-tools-upstream", result.route.upstreamProtocol);
  forwarded.set("x-dbx-tools-route-strategy", result.plan.strategy);
  if (result.plan.strategy !== "explicit") {
    forwarded.set("x-dbx-tools-selected-model", result.candidate.target.id);
    forwarded.set("x-dbx-tools-route-candidate", String(result.index));
  }
  for (const [name, value] of Object.entries({ ...result.plan.headers, ...headers })) {
    forwarded.set(name, value);
  }
  return new Response(repaired.body, {
    status: repaired.status,
    statusText: repaired.statusText,
    headers: forwarded,
  });
}

async function failureText(response: Response): Promise<string> {
  if (response.status !== 400 && response.status !== 403) return "";
  return response
    .clone()
    .text()
    .then((text) => text.slice(0, 4_096))
    .catch(() => "");
}

async function cancel(response: Response): Promise<void> {
  await response.body?.cancel().catch(() => undefined);
}
