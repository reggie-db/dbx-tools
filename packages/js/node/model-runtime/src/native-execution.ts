/**
 * Native AI SDK execution for callers that already have model messages.
 *
 * A {@link NativeRoute} holds the ordered models one run may use. It picks a
 * concrete model before the caller prepares a prompt, because the prompt depends on
 * the model's provider, and it moves to another model only between calls. The
 * shared executor owns waits, cooldowns and profile fallback for every call.
 *
 * @module
 */

import { fetchWorkspace, workspace } from "@dbx-tools/auth-fetch";
import { classifyRouteFailure, type RouteFailure } from "@dbx-tools/model";
import {
  createDatabricksImageModel,
  type DatabricksImageModel,
  type DatabricksLanguageModel,
} from "@dbx-tools/model-transport";
import { log, parseRecord, toError } from "@dbx-tools/shared-core";
import type { AiDecideObservation } from "@dbx-tools/shared-model";
import type { ModelTarget, ResolvedModelGatewayOptions } from "@dbx-tools/shared-model-gateway";
import { APICallError } from "ai";

import {
  type ExecutionRequest,
  type FailoverExecutor,
  FailoverExhaustedError,
  type FailoverObserver,
  type RouteCandidate,
  type RoutePlan,
  upstreamHint,
} from "./failover.ts";
import {
  isProfileUnavailableError,
  profileRateLimit,
  type ModelGatewayProfile,
  type ProfileDispatch,
  type ProfileFallback,
} from "./profile-fallback.ts";
import { createGatewayLanguageModel } from "./translation.ts";

const logger = log.logger("model-runtime/native");

type ModelParams = Parameters<DatabricksLanguageModel["doGenerate"]>[0];
type NativeOutcome<T> =
  | { readonly kind: "success"; readonly value: T }
  | {
      readonly kind: "failure";
      readonly error: unknown;
      readonly failure: RouteFailure;
    };

/** Shared runtime state every native call uses. */
export interface NativeExecutionOptions {
  /** Ordered Databricks identities explicitly allowed for this request. */
  readonly profiles: readonly ModelGatewayProfile[];
  /** Shared gateway executor. */
  readonly executor: FailoverExecutor;
  /** Shared gateway profile state. */
  readonly profileFallback: ProfileFallback;
  /** Receives upstream outcomes, for AI Decide recent-activity evidence. */
  readonly observer?: FailoverObserver;
}

/** Dependencies for one native route. */
export interface NativeRouteOptions extends NativeExecutionOptions {
  /** Ordered models, resolved before provider-dependent prompt preparation. */
  readonly plan: RoutePlan;
  /** Limits on moving between models within one step. */
  readonly settings: Pick<
    ResolvedModelGatewayOptions,
    "failoverModels" | "retryMax" | "aiDecideMaxDecisions"
  >;
  /** Model a continued run already uses; the route starts there when it can. */
  readonly startWith?: string;
  /** Optional provider name used when constructing provider options. */
  readonly providerName?: string;
  /** Per-conversation key for prompt-cache directives. */
  readonly promptCacheKey?: string;
}

/** The model a route uses for the next call. */
export interface NativeSelection {
  /** Concrete provider model. It never changes to another model on its own. */
  readonly model: DatabricksLanguageModel;
  readonly target: ModelTarget;
  readonly candidate: RouteCandidate;
  /** Position in the plan; zero is the preferred model. */
  readonly index: number;
  readonly aiDecide?: AiDecideObservation;
}

/**
 * Ordered models for one run, used by one caller at a time.
 *
 * Call {@link prepare} before building each prompt. When a call fails before it
 * returned a stream, {@link advance} says whether another model can take over;
 * then prepare again and rebuild the prompt. A returned stream is never replayed.
 */
export class NativeRoute {
  private plan: RoutePlan;
  private selection!: NativeSelection;
  /** Failure of the latest call, set only when nothing was handed to the caller. */
  private failure: RouteFailure | undefined;
  /** Models that failed since the last successful call. */
  private readonly failed = new Set<string>();
  private moves = 0;
  private decisions = 1;

  private constructor(private readonly options: NativeRouteOptions) {
    this.plan = options.plan;
  }

  /** Build the route and its first model. */
  static async create(options: NativeRouteOptions): Promise<NativeRoute> {
    if (options.plan.candidates.length === 0 || options.profiles.length === 0) {
      throw new Error("A native route requires a candidate and a profile");
    }
    const route = new NativeRoute(options);
    const start = options.plan.candidates.findIndex(
      ({ target }) => target.id === options.startWith,
    );
    await route.select(Math.max(0, start));
    await route.prepare();
    return route;
  }

  /** The model this route tries first. */
  get preferred(): ModelTarget {
    return this.plan.candidates[0]!.target;
  }

  /** The model chosen most recently. */
  get current(): NativeSelection {
    return this.selection;
  }

  /**
   * Choose the model for the next call. A run stays on its model to keep the prompt
   * cache, unless that model is cooling and another is free. When every model is
   * cooling the current one stays and the call waits within the retry budget.
   */
  async prepare(): Promise<NativeSelection> {
    if (!this.usable(this.selection.candidate)) {
      const next = this.nextIndex();
      if (next !== undefined) await this.select(next);
    }
    return this.selection;
  }

  /**
   * Move past the latest failed call. Returns false when that call reached the
   * caller, the failure is not one another model can fix, or no model is left.
   */
  async advance(): Promise<boolean> {
    const reason = this.failure;
    const { failoverModels, retryMax, aiDecideMaxDecisions } = this.options.settings;
    if (!reason || !failoverModels || this.moves >= retryMax) return false;
    this.failure = undefined;
    const from = this.selection.target.id;
    this.failed.add(from);
    let next = this.nextIndex();
    if (next === undefined && this.plan.replan && this.decisions < aiDecideMaxDecisions) {
      this.decisions += 1;
      const replanned = await this.plan.replan(this.failed).catch((error: unknown) => {
        logger.warn("AI Decide could not choose another model", { error: toError(error) });
        return undefined;
      });
      if (replanned) {
        this.plan = replanned;
        next = this.nextIndex();
      }
    }
    if (next === undefined) {
      // A later retry of this step may use any model whose cooldown has ended.
      this.failed.clear();
      return false;
    }
    this.moves += 1;
    await this.select(next);
    logger.warn("model failover", {
      strategy: this.plan.strategy,
      from,
      to: this.selection.target.id,
      reason,
    });
    return true;
  }

  /**
   * One model that may move between models inside a call. Use it only for a fresh
   * request without earlier assistant turns, whose prompt suits every candidate.
   */
  callModel(): DatabricksLanguageModel {
    const { model } = this.selection;
    const { plan } = this;
    if (plan.candidates.length < 2 && !plan.replan) return model;
    const run = <T>(params: ModelParams, perform: Perform<T>) =>
      executeNative(this.options, plan, params, perform);
    return {
      specificationVersion: "v4",
      provider: model.provider,
      modelId: model.modelId,
      // Files are inlined, because candidates accept different URLs.
      supportedUrls: {},
      doGenerate: (params) => run(params, (native, input) => native.doGenerate(input)),
      doStream: (params) => run(params, (native, input) => native.doStream(input)),
    };
  }

  private usable({ target }: RouteCandidate): boolean {
    if (this.failed.has(target.id)) return false;
    // A model the caller named is used even while it cools; the call waits for it.
    if (this.plan.strategy === "explicit") return true;
    return this.options.executor.coolingUntil(target, this.options.profiles) === 0;
  }

  private nextIndex(): number | undefined {
    if (!this.options.settings.failoverModels) return undefined;
    const index = this.plan.candidates.findIndex((candidate) => this.usable(candidate));
    return index < 0 ? undefined : index;
  }

  private async select(index: number): Promise<void> {
    const plan = this.plan;
    const candidate = plan.candidates[index]!;
    const native = await nativeModel(candidate.target, this.options.profiles[0]!, this.options);
    const run = <T>(params: ModelParams, perform: Perform<T>) =>
      this.call(plan, index, params, perform);
    this.selection = {
      model: {
        specificationVersion: "v4",
        provider: native.provider,
        modelId: native.modelId,
        supportedUrls: native.supportedUrls,
        doGenerate: (params) => run(params, (model, input) => model.doGenerate(input)),
        doStream: (params) => run(params, (model, input) => model.doStream(input)),
      },
      target: candidate.target,
      candidate,
      index,
      ...(plan.aiDecide ? { aiDecide: plan.aiDecide } : {}),
    };
  }

  /** Run one call on one model; the prompt was prepared for that model only. */
  private async call<T>(
    plan: RoutePlan,
    index: number,
    params: ModelParams,
    perform: Perform<T>,
  ): Promise<T> {
    this.failure = undefined;
    const candidate = plan.candidates[index]!;
    const pinned: RoutePlan = {
      ...plan,
      candidates: [candidate],
      replan: undefined,
      settled: () => plan.settled?.(candidate, index),
    };
    try {
      const value = await executeNative(this.options, pinned, params, perform, {
        alternative: () => this.canMoveFrom(candidate),
        failed: (failure) => {
          this.failure = failure;
        },
      });
      this.failure = undefined;
      this.failed.clear();
      this.moves = 0;
      this.decisions = 1;
      return value;
    } catch (error) {
      if (params.abortSignal?.aborted) this.failure = undefined;
      // Every profile was already cooling, so no attempt reported a failure.
      else if (error instanceof FailoverExhaustedError) this.failure ??= "rate-limit";
      throw error;
    }
  }

  private canMoveFrom(candidate: RouteCandidate): boolean {
    return (
      this.options.settings.failoverModels &&
      this.moves < this.options.settings.retryMax &&
      this.plan.candidates.some(
        (other) => other.target.id !== candidate.target.id && this.usable(other),
      )
    );
  }
}

/** Provider call made for one attempt. */
type Perform<T> = (model: DatabricksLanguageModel, params: ModelParams) => PromiseLike<T>;

/** Extra coordination for a call pinned to one model of a larger route. */
interface NativeCallHooks {
  readonly alternative?: ExecutionRequest["alternative"];
  readonly failed?: (failure: RouteFailure) => void;
}

async function executeNative<T>(
  options: NativeRouteOptions,
  plan: RoutePlan,
  params: ModelParams,
  perform: Perform<T>,
  hooks: NativeCallHooks = {},
): Promise<T> {
  return dispatchNative(options, plan, params.abortSignal, hooks, async (candidate, profile) => {
    const model = await nativeModel(candidate.target, profile, options);
    return perform(model, {
      ...params,
      ...(candidate.reasoningEffort && params.reasoning === undefined
        ? { reasoning: candidate.reasoningEffort }
        : {}),
    });
  });
}

/** Send native calls through the shared executor, keeping provider errors intact. */
async function dispatchNative<T>(
  options: NativeExecutionOptions,
  plan: RoutePlan,
  abortSignal: AbortSignal | undefined,
  hooks: NativeCallHooks,
  send: (candidate: RouteCandidate, profile: ModelGatewayProfile) => Promise<T>,
): Promise<T> {
  const request: ExecutionRequest = {
    profiles: options.profiles,
    signal: abortSignal ?? new AbortController().signal,
    ...(options.observer ? { observer: options.observer } : {}),
    ...(hooks.alternative ? { alternative: hooks.alternative } : {}),
  };
  const execution = options.executor.executeNative<T>(plan, request, {
    attempt: async (candidate) => {
      const { target } = candidate;
      const unavailableMs = options.executor.unavailableFor(plan, candidate, request);
      if (unavailableMs > 0) return { cooling: true, retryAfterMs: unavailableMs };
      try {
        const dispatched = await options.profileFallback.dispatchAvailable(
          target.id,
          request.signal,
          async (profile): Promise<ProfileDispatch<NativeOutcome<T>>> => {
            try {
              const value = await send(candidate, profile);
              request.observer?.outcome?.(target, 200);
              return { value: { kind: "success", value }, status: 200 };
            } catch (error) {
              request.signal.throwIfAborted();
              const upstream = APICallError.isInstance(error) ? error : undefined;
              const status = upstream?.statusCode;
              if (status !== undefined) request.observer?.outcome?.(target, status);
              const failure =
                status === undefined
                  ? undefined
                  : classifyRouteFailure(status, upstream?.responseBody);
              if (!failure) throw error;
              return {
                value: { kind: "failure", error, failure },
                status,
                rateLimit: (now, policy) =>
                  profileRateLimit(
                    new Headers(upstream?.responseHeaders).get("retry-after"),
                    parseRecord(upstream?.responseBody),
                    now,
                    policy,
                  ),
              };
            }
          },
          options.executor.profileOptions(candidate, request),
        );
        const { value: outcome, retryAfterMs, profileIndex } = dispatched;
        if (outcome?.kind === "success") return { value: outcome.value };
        const retry = {
          ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
          retryHinted: upstreamHint(dispatched.retryAfterSource),
        };
        if (!outcome) return { cooling: true, ...retry };
        hooks.failed?.(outcome.failure);
        const profile = profileIndex === undefined ? undefined : request.profiles[profileIndex];
        return {
          error: outcome.error,
          failure: outcome.failure,
          ...retry,
          ...(profile ? { profile } : {}),
        };
      } catch (error) {
        request.signal.throwIfAborted();
        if (!isProfileUnavailableError(error)) throw error;
        hooks.failed?.("unavailable");
        return { error, failure: "unavailable" };
      }
    },
  });
  try {
    // Handoff: never observe, buffer or replay a stream returned by the provider.
    return (await execution).value;
  } catch (error) {
    throw retriesSpent(error);
  }
}

/**
 * Mark a provider error the executor already retried as final. The AI SDK and agent
 * frameworks retry errors flagged retryable, which would repeat the whole budget.
 */
function retriesSpent(error: unknown): unknown {
  if (
    APICallError.isInstance(error) &&
    error.statusCode !== undefined &&
    classifyRouteFailure(error.statusCode, error.responseBody)
  ) {
    Object.assign(error, { isRetryable: false });
  }
  return error;
}

/** Inputs for the image models of one request. */
export interface NativeImageModelOptions extends NativeExecutionOptions {
  /** Image models in preference order. */
  readonly targets: readonly ModelTarget[];
  /** Provider name reported by the models. */
  readonly providerName?: string;
}

/**
 * Build one image model per target, best first, with cooling models last. The
 * caller moves on, because only it can tell whether a generated image is usable.
 */
export async function createNativeImageModels(
  options: NativeImageModelOptions,
): Promise<DatabricksImageModel[]> {
  const { executor, profiles, targets } = options;
  const primary = profiles[0];
  if (!primary) throw new Error("Native image models require a profile");
  const free = (target: ModelTarget) => executor.coolingUntil(target, profiles) === 0;
  const ordered = [...targets.filter(free), ...targets.filter((target) => !free(target))];
  const hosts = new Map<ModelGatewayProfile, string>();
  const native = async (target: ModelTarget, profile: ModelGatewayProfile) => {
    let host = hosts.get(profile);
    if (!host) hosts.set(profile, (host = await workspace.workspaceHost(profile.client)));
    return createDatabricksImageModel({
      modelId: target.id,
      host,
      headers: {},
      providerName: options.providerName ?? "databricks",
      fetch: profileFetch(profile),
    });
  };
  return Promise.all(
    ordered.map(async (target): Promise<DatabricksImageModel> => {
      const plan: RoutePlan = { strategy: "chain", candidates: [{ target }] };
      return {
        ...(await native(target, primary)),
        doGenerate: (params) =>
          dispatchNative(
            options,
            plan,
            params.abortSignal,
            { alternative: () => targets.some((other) => other !== target && free(other)) },
            async (_candidate, profile) => (await native(target, profile)).doGenerate(params),
          ),
      };
    }),
  );
}

/** Send workspace requests with the profile's current credential, and others without it. */
function profileFetch(profile: ModelGatewayProfile): typeof globalThis.fetch {
  const send = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const request = new Request(input as string, init);
    const host = await workspace.workspaceHost(profile.client);
    if (new URL(request.url).origin !== new URL(host).origin) return globalThis.fetch(request);
    return fetchWorkspace(profile.client, request.url, {
      method: request.method,
      headers: request.headers,
      ...(request.method === "GET" || request.method === "HEAD"
        ? {}
        : { body: await request.arrayBuffer() }),
      signal: request.signal,
    });
  };
  return send as typeof globalThis.fetch;
}

async function nativeModel(
  target: ModelTarget,
  profile: ModelGatewayProfile,
  options: Pick<NativeRouteOptions, "promptCacheKey" | "providerName">,
): Promise<DatabricksLanguageModel> {
  const { model } = await createGatewayLanguageModel(target, {
    client: profile.client,
    fetch: profileFetch(profile),
    ...(options.promptCacheKey ? { promptCacheKey: options.promptCacheKey } : {}),
    ...(options.providerName ? { providerName: options.providerName } : {}),
  });
  return model;
}
