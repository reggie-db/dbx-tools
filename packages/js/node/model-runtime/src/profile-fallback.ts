/**
 * Ordered Databricks profile fallback for rate-limited model requests.
 *
 * @module
 */

import { createDatabricksFetch, type WorkspaceFetchOptions } from "@dbx-tools/auth-fetch";
import { retryAfterHeaderMs, classifyModelFailure } from "@dbx-tools/model";
import { errorUtils, isRecord, log, sleep, trimToUndefined } from "@dbx-tools/shared-core";
import type { ModelEvent, ModelFailure } from "@dbx-tools/shared-model";
import {
  MODEL_GATEWAY_DEFAULTS,
  resolveRateLimitCooldownPolicy,
  type RateLimitCooldownPolicy,
} from "@dbx-tools/shared-model-gateway";

import type { GatewayIdentity } from "./route-affinity.ts";

const logger = log.logger("model-runtime/profile-fallback");

/** Fully resolved cooldown policy for one model and profile. */
export type ResolvedCooldownPolicy = Required<RateLimitCooldownPolicy>;

/** Identity that keys cooldowns and failures for one profile in fallback order. */
export interface FallbackProfile {
  readonly profile?: string;
  readonly workspace: string;
}

/** One configured workspace identity in fallback order, with its SDK client. */
export interface ModelGatewayProfile extends FallbackProfile, GatewayIdentity {}

/** Parsed upstream rate-limit timing and diagnostic fields. */
export interface ModelGatewayRateLimit {
  readonly retryAfterMs: number;
  readonly source: "header" | "body" | "workspace-token-window" | "default";
  readonly errorCode?: string;
  readonly message?: string;
}

/** Policy plus injectable time and transport boundaries for profile fallback. */
export interface ProfileFallbackDependencies<P extends FallbackProfile = ModelGatewayProfile> {
  readonly now?: typeof Date.now;
  readonly monotonicNow?: typeof performance.now;
  readonly sleep?: typeof sleep;
  readonly fetch?: WorkspaceFetchOptions["fetcher"];
  /** Resolved cooldown policy for a model on a profile; defaults to the option defaults. */
  readonly cooldownPolicy?: (model: string, profile: P) => ResolvedCooldownPolicy;
  /**
   * How long a profile is skipped after its credential or connection failed
   * before any response, so a dead credential is not renewed per request.
   */
  readonly profileFailureCooldownMs?: number;
}

/** Metadata for one completed upstream attempt. */
export interface ProfileAttemptObservation {
  readonly model: string;
  readonly profileIndex: number;
  readonly status?: number;
  readonly durationMs?: number;
  readonly errorCategory?: ModelFailure["errorCategory"];
}

/** One actual cooldown wait, distinct from skipping a cooling profile. */
export type ProfileWaitObservation = { readonly model: string; readonly profileIndex: number } & (
  | Pick<Extract<ModelEvent, { type: "cooldown.wait.started" }>, "type" | "plannedWaitMs">
  | Pick<
      Extract<ModelEvent, { type: "cooldown.wait.ended" }>,
      "type" | "plannedWaitMs" | "durationMs" | "outcome"
    >
);

/** One observed change to a model/profile rate-limit state. */
export type ProfileRateLimitObservation =
  | (ProfileAttemptObservation & {
      readonly status: number;
      readonly state: "limited";
      readonly retryAfterMs: number;
      readonly retryAfterSource: ModelGatewayRateLimit["source"];
    })
  | (ProfileAttemptObservation & {
      readonly status: number;
      readonly state: "recovered";
    });

/** Optional identity and observation inputs for a nonblocking chain attempt. */
export interface ProfileAvailableOptions<P extends FallbackProfile = ModelGatewayProfile> {
  readonly profiles?: readonly P[];
  /** Profiles that do not serve the model are skipped without an attempt; indexes are unchanged. */
  readonly eligible?: (profile: P, profileIndex: number) => boolean;
  readonly scope?: string;
  readonly skipCooling?: boolean;
  /** Per-call policy override, for example to match a chain member query. */
  readonly cooldownPolicy?: (profile: P, profileIndex: number) => ResolvedCooldownPolicy;
  readonly onAttempt?: (observation: ProfileAttemptObservation) => void;
  readonly onAttemptStarted?: (
    observation: Pick<ProfileAttemptObservation, "model" | "profileIndex">,
  ) => void;
  readonly onWait?: (observation: ProfileWaitObservation) => void;
  readonly onRateLimit?: (observation: ProfileRateLimitObservation) => void;
}

/** Result of attempting profiles without waiting for an existing cooldown. */
export interface ProfileAvailableResult {
  readonly response?: Response;
  readonly profileIndex?: number;
  readonly retryAfterMs?: number;
  /** Where `retryAfterMs` came from, when this call received the 429 that set it. */
  readonly retryAfterSource?: ModelGatewayRateLimit["source"];
  readonly exhausted: boolean;
}

/** Transport result tagged with upstream status and optional rate-limit hints. */
export interface ProfileDispatch<T> {
  readonly value: T;
  readonly status?: number;
  readonly rateLimit?: (
    now: number,
    policy: ResolvedCooldownPolicy,
  ) => Promise<ModelGatewayRateLimit> | ModelGatewayRateLimit;
}

/** A dispatch value and the profile that produced it, or a pool cooldown. */
export type ProfileDispatchResult<T> = Omit<ProfileAvailableResult, "response"> & {
  readonly value?: T;
};

/**
 * Process-local ordered profile cooldowns keyed by workspace, principal, and model.
 *
 * Callers that send through their own transport use any {@link FallbackProfile};
 * the fetch helpers require the SDK-client form.
 */
export class ProfileFallback<P extends FallbackProfile = ModelGatewayProfile> {
  private readonly cooldowns = new Map<string, number>();
  private readonly probes = new Set<string>();
  /** Profiles whose credential or connection failed, keyed by profile identity. */
  private readonly failures = new Map<
    string,
    { readonly until: number; readonly error: unknown }
  >();
  private readonly now: NonNullable<ProfileFallbackDependencies["now"]>;
  private readonly monotonicNow: NonNullable<ProfileFallbackDependencies["monotonicNow"]>;
  private readonly sleep: NonNullable<ProfileFallbackDependencies["sleep"]>;
  private readonly fetcher: NonNullable<ProfileFallbackDependencies["fetch"]>;
  private readonly policy: NonNullable<ProfileFallbackDependencies<P>["cooldownPolicy"]>;
  private readonly profileFailureCooldownMs: number;
  private readonly profileFetches = new WeakMap<
    ModelGatewayProfile,
    ReturnType<typeof createDatabricksFetch>
  >();

  constructor(
    readonly profiles: readonly P[],
    dependencies: ProfileFallbackDependencies<P> = {},
  ) {
    this.now = dependencies.now ?? Date.now;
    this.monotonicNow = dependencies.monotonicNow ?? (() => performance.now());
    this.sleep = dependencies.sleep ?? sleep;
    this.fetcher = dependencies.fetch ?? globalThis.fetch.bind(globalThis);
    this.policy =
      dependencies.cooldownPolicy ??
      ((model, profile) =>
        resolveRateLimitCooldownPolicy(MODEL_GATEWAY_DEFAULTS, model, model, profile.profile));
    this.profileFailureCooldownMs =
      dependencies.profileFailureCooldownMs ?? MODEL_GATEWAY_DEFAULTS.profileFailureCooldownMs;
  }

  /**
   * Milliseconds until `model` can be sent on some eligible profile: zero when
   * one is available now. Profiles whose credential failed count as unavailable.
   */
  coolingUntil(model: string, options: ProfileAvailableOptions<P> = {}): number {
    const profiles = options.profiles ?? this.profiles;
    const now = this.now();
    let earliest = Number.POSITIVE_INFINITY;
    for (let index = 0; index < profiles.length; index += 1) {
      const profile = profiles[index]!;
      if (options.eligible && !options.eligible(profile, index)) continue;
      const failure = this.activeFailure(profile);
      const until = Math.max(
        this.cooldowns.get(this.key(profile, model, options.scope)) ?? 0,
        failure?.until ?? 0,
      );
      if (until <= now) return 0;
      earliest = Math.min(earliest, until - now);
    }
    return Number.isFinite(earliest) ? earliest : 0;
  }

  /** Skip `model` on one profile for `durationMs`, for failures other than HTTP 429. */
  cool(model: string, profile: P, durationMs: number, scope?: string): void {
    const key = this.key(profile, model, scope);
    this.cooldowns.set(key, Math.max(this.cooldowns.get(key) ?? 0, this.now() + durationMs));
  }

  /** Primary profile used for discovery and workspace-scoped routing. */
  get primary(): P {
    return this.profiles[0]!;
  }

  /** Preserve concrete-model behavior: wait once when every profile is already cooling. */
  async request(
    model: string,
    signal: AbortSignal,
    send: (profile: P) => Promise<Response>,
    options: ProfileAvailableOptions<P> = {},
  ): Promise<Response> {
    for (let waited = false; ; waited = true) {
      const result = await this.requestAvailable(model, signal, send, options);
      if (result.response) return result.response;
      if (waited || result.retryAfterMs === undefined) {
        throw new Error("Profile fallback has no available profile");
      }
      await this.wait(model, result.profileIndex ?? 0, result.retryAfterMs, signal, options);
    }
  }

  /** Try eligible profiles immediately; callers may continue to another model on exhaustion. */
  async requestAvailable(
    model: string,
    signal: AbortSignal,
    send: (profile: P, index: number) => Promise<Response>,
    options: ProfileAvailableOptions<P> = {},
  ): Promise<ProfileAvailableResult> {
    const { value, ...result } = await this.dispatchAvailable(
      model,
      signal,
      async (profile, index) => {
        const response = await send(profile, index);
        return {
          value: response,
          status: response.status,
          rateLimit: (now, policy) => modelGatewayRateLimit(response, now, policy),
        };
      },
      options,
      async (response) => response.body?.cancel().catch(() => undefined),
    );
    return { ...result, ...(value ? { response: value } : {}) };
  }

  /** Try ordered profiles with a transport-independent result and cooldown hints. */
  async dispatchAvailable<T>(
    model: string,
    signal: AbortSignal,
    send: (profile: P, index: number) => Promise<ProfileDispatch<T>>,
    options: ProfileAvailableOptions<P> = {},
    dispose?: (value: T) => void | Promise<void>,
  ): Promise<ProfileDispatchResult<T>> {
    const profiles = options.profiles ?? this.profiles;
    let lastDispatch: ProfileDispatch<T> | undefined;
    let lastIndex: number | undefined;
    let lastFailure: unknown;
    let failed = false;
    const sources = new Map<number, ModelGatewayRateLimit["source"]>();
    for (let index = 0; index < profiles.length; index += 1) {
      if (signal.aborted) throw signal.reason ?? new Error("Model request aborted");
      const profile = profiles[index]!;
      if (options.eligible && !options.eligible(profile, index)) continue;
      const failure = this.activeFailure(profile);
      if (failure) {
        failed = true;
        lastFailure = failure.error;
        continue;
      }
      const key = this.key(profile, model, options.scope);
      const until = this.cooldowns.get(key);
      const now = this.now();
      if (until !== undefined && until > now) {
        if (options.skipCooling !== false) continue;
        await this.wait(model, index, until - now, signal, options);
      }
      if (this.probes.has(key)) continue;
      // Once a cooling identity recovers, exactly one request tests its capacity.
      const probe = until !== undefined;
      if (probe) this.probes.add(key);
      try {
        let dispatched: ProfileDispatch<T>;
        try {
          dispatched = await observeDispatch(
            model,
            index,
            signal,
            () => send(profile, index),
            options,
            this.monotonicNow,
          );
        } catch (error) {
          if (signal.aborted || !isProfileUnavailableError(error)) throw error;
          // Nothing reached the model, so the next profile can take the request.
          this.failures.set(this.profileKey(profile), {
            until: this.now() + this.profileFailureCooldownMs,
            error,
          });
          failed = true;
          lastFailure = error;
          logger.warn("model profile unavailable; trying next profile", {
            model,
            profile: profile.profile ?? "default",
            profileIndex: index,
            cooldownMs: this.profileFailureCooldownMs,
            error: errorUtils.toError(error),
          });
          continue;
        }
        if (lastDispatch) await dispose?.(lastDispatch.value);
        lastDispatch = dispatched;
        lastIndex = index;
        if (dispatched.status !== 429) {
          this.cooldowns.delete(key);
          this.failures.delete(this.profileKey(profile));
          if (until !== undefined && dispatched.status !== undefined) {
            options.onRateLimit?.({
              model,
              profileIndex: index,
              status: dispatched.status,
              state: "recovered",
            });
          }
          if (index > 0) {
            logger.info("model request completed through fallback profile", {
              model,
              profile: profile.profile ?? "default",
              profileIndex: index,
            });
          }
          return { value: dispatched.value, profileIndex: index, exhausted: false };
        }
        const cooldownPolicy =
          options.cooldownPolicy?.(profile, index) ?? this.policy(model, profile);
        const rateLimit = await (dispatched.rateLimit?.(this.now(), cooldownPolicy) ??
          profileRateLimit(null, undefined, this.now(), cooldownPolicy));
        this.cooldowns.set(key, this.now() + rateLimit.retryAfterMs);
        sources.set(index, rateLimit.source);
        options.onRateLimit?.({
          model,
          profileIndex: index,
          status: 429,
          state: "limited",
          retryAfterMs: rateLimit.retryAfterMs,
          retryAfterSource: rateLimit.source,
        });
        logger.warn("model profile rate limited", {
          errorCode: rateLimit.errorCode,
          upstreamMessage: rateLimit.message,
          model,
          profile: profile.profile ?? "default",
          profileIndex: index,
          retryAfterMs: rateLimit.retryAfterMs,
          retryAfterSource: rateLimit.source,
          workspace: profile.workspace,
        });
      } finally {
        if (probe) this.probes.delete(key);
      }
    }
    // Preserve the last real 429 when attempts were made; callers can cancel it
    // before switching models. A fully cooled member returns no response.
    const cooldown = this.nextCooldown(model, profiles, options.scope, options.eligible);
    // With no 429 to return and no cooldown to wait for, every eligible profile
    // failed before reaching the model: surface that failure, not "rate limited".
    if (failed && !lastDispatch && !cooldown) throw lastFailure;
    const retryAfterSource = cooldown && sources.get(cooldown.profileIndex);
    return {
      ...(lastDispatch ? { value: lastDispatch.value } : {}),
      ...(lastIndex !== undefined
        ? { profileIndex: lastIndex }
        : cooldown
          ? { profileIndex: cooldown.profileIndex }
          : {}),
      ...(cooldown ? { retryAfterMs: cooldown.retryAfterMs } : {}),
      ...(retryAfterSource ? { retryAfterSource } : {}),
      exhausted: true,
    };
  }

  private async wait(
    model: string,
    profileIndex: number,
    plannedWaitMs: number,
    signal: AbortSignal,
    options: ProfileAvailableOptions<P>,
  ): Promise<void> {
    if (!options.onWait) return this.sleep(plannedWaitMs, signal);
    const startedAt = this.monotonicNow();
    options.onWait({ type: "cooldown.wait.started", model, profileIndex, plannedWaitMs });
    let outcome: Extract<ProfileWaitObservation, { type: "cooldown.wait.ended" }>["outcome"] =
      "completed";
    try {
      await this.sleep(plannedWaitMs, signal);
    } catch (error) {
      outcome = signal.aborted ? "aborted" : "error";
      throw error;
    } finally {
      options.onWait({
        type: "cooldown.wait.ended",
        model,
        profileIndex,
        plannedWaitMs,
        durationMs: Math.max(0, this.monotonicNow() - startedAt),
        outcome,
      });
    }
  }

  /** Build an AI SDK fetch that replays a request through the ordered profile pool. */
  createFetch(
    this: ProfileFallback<ModelGatewayProfile>,
    model: string,
    options: ProfileAvailableOptions<ModelGatewayProfile> = {},
  ): typeof globalThis.fetch {
    return new Proxy(globalThis.fetch, {
      apply: async (_target, _receiver, [input, init]: Parameters<typeof globalThis.fetch>) => {
        const request =
          input instanceof Request
            ? new Request(input, init)
            : new Request(input instanceof URL ? input.href : input, init);
        const body =
          request.method === "GET" || request.method === "HEAD"
            ? undefined
            : await request.arrayBuffer();
        const originalUrl = new URL(request.url);
        const originalHeaders = new Headers(request.headers);
        return this.request(
          model,
          request.signal,
          async (profile) =>
            this.profileFetch(profile)(`${originalUrl.pathname}${originalUrl.search}`, {
              method: request.method,
              headers: originalHeaders,
              ...(body !== undefined ? { body } : {}),
              signal: request.signal,
            }),
          options,
        );
      },
    });
  }

  /** Auth fetch bound to one profile's workspace and client, created once. */
  private profileFetch(
    this: ProfileFallback<ModelGatewayProfile>,
    profile: ModelGatewayProfile,
  ): ReturnType<typeof createDatabricksFetch> {
    const existing = this.profileFetches.get(profile);
    if (existing) return existing;
    const name = profile.profile ?? "default";
    const created = createDatabricksFetch(
      { upstream: new URL(profile.workspace).origin, profile: name, policy: "replace" },
      {
        credentials: { client: async () => profile.client },
        profiles: () => [],
        fetcher: this.fetcher,
      },
    );
    this.profileFetches.set(profile, created);
    return created;
  }

  /** Nonblocking per-profile fetch for a translated chain request. */
  fetchFor(
    this: ProfileFallback<ModelGatewayProfile>,
    profile: ModelGatewayProfile,
  ): ReturnType<typeof createDatabricksFetch> {
    return this.profileFetch(profile);
  }

  private nextCooldown(
    model: string,
    profiles: readonly P[],
    scope?: string,
    eligible?: ProfileAvailableOptions<P>["eligible"],
  ): { readonly retryAfterMs: number; readonly profileIndex: number } | undefined {
    const now = this.now();
    const remaining = profiles
      .map((profile, profileIndex) => {
        if (eligible && !eligible(profile, profileIndex)) return undefined;
        const key = this.key(profile, model, scope);
        const until = this.cooldowns.get(key);
        if (until === undefined) return undefined;
        return {
          profileIndex,
          retryAfterMs: this.probes.has(key)
            ? Math.max(1_000, until - now)
            : Math.max(0, until - now),
        };
      })
      .filter(
        (value): value is NonNullable<typeof value> =>
          value !== undefined && value.retryAfterMs > 0,
      );
    return remaining.reduce<(typeof remaining)[number] | undefined>(
      (earliest, value) =>
        !earliest || value.retryAfterMs < earliest.retryAfterMs ? value : earliest,
      undefined,
    );
  }

  private key(profile: FallbackProfile, model: string, scope = ""): string {
    const identity =
      "identity" in profile && typeof profile.identity === "string" ? profile.identity : "";
    return `${scope}\0${normalizeWorkspace(profile.workspace)}\0${identity}\0${model}`;
  }

  private profileKey(profile: FallbackProfile): string {
    const identity =
      "identity" in profile && typeof profile.identity === "string" ? profile.identity : "";
    return `${normalizeWorkspace(profile.workspace)}\0${profile.profile ?? ""}\0${identity}`;
  }

  private activeFailure(
    profile: FallbackProfile,
  ): { readonly until: number; readonly error: unknown } | undefined {
    const key = this.profileKey(profile);
    const failure = this.failures.get(key);
    if (!failure) return undefined;
    if (failure.until > this.now()) return failure;
    this.failures.delete(key);
    return undefined;
  }
}

/** Options for {@link rotateProfiles}. */
export interface RotateProfilesOptions {
  /** Profile index tried first, usually the last one that succeeded. */
  readonly start?: number;
  /** Total milliseconds across every profile tried. */
  readonly timeoutMs: number;
  readonly signal?: AbortSignal;
  /** Whether a failure may move to the next profile; others are rethrown at once. */
  readonly retryable: (error: unknown) => boolean;
  readonly now?: () => number;
}

/**
 * Call `call` on each profile in rotation from `start` under one deadline,
 * moving on only for retryable failures. Used for router calls, which happen
 * before inference and can safely switch identity.
 */
export async function rotateProfiles<P, T>(
  profiles: readonly P[],
  call: (profile: P, index: number, signal: AbortSignal, remainingMs: number) => Promise<T>,
  options: RotateProfilesOptions,
): Promise<{ readonly value: T; readonly index: number }> {
  if (profiles.length === 0) throw new Error("No profile is available for this router call.");
  const now = options.now ?? Date.now;
  const deadline = now() + options.timeoutMs;
  const signal = AbortSignal.any([
    ...(options.signal ? [options.signal] : []),
    AbortSignal.timeout(Math.max(1, options.timeoutMs)),
  ]);
  const start = options.start ?? 0;
  let lastError: unknown;
  for (let offset = 0; offset < profiles.length; offset += 1) {
    signal.throwIfAborted();
    const remainingMs = deadline - now();
    if (remainingMs <= 0) throw new DOMException("Router deadline exhausted", "TimeoutError");
    const index = (start + offset) % profiles.length;
    try {
      return { value: await call(profiles[index]!, index, signal, remainingMs), index };
    } catch (error) {
      lastError = error;
      if (options.signal?.aborted || !options.retryable(error)) throw error;
    }
  }
  throw lastError;
}

/**
 * Whether an attempt failed before any upstream response for a reason tied to
 * the profile (credential acquisition, connection, or timeout) rather than to
 * the request, so another profile may serve it.
 */
export function isProfileUnavailableError(error: unknown): boolean {
  for (let current = error, depth = 0; current && depth < 5; depth += 1) {
    if (!(current instanceof Error)) return false;
    if (current.name === "AuthError" || current.name === "TimeoutError") return true;
    if (errorUtils.isNetworkError(current)) return true;
    current = current.cause as Error | undefined;
  }
  return false;
}

/** Observe a single upstream dispatch without timing work for counter-only consumers. */
export async function observeProfileAttempt(
  model: string,
  profileIndex: number,
  signal: AbortSignal,
  send: () => Promise<Response>,
  options: Pick<ProfileAvailableOptions, "onAttempt" | "onAttemptStarted"> = {},
  now: typeof performance.now = () => performance.now(),
): Promise<Response> {
  const result = await observeDispatch(
    model,
    profileIndex,
    signal,
    async () => {
      const response = await send();
      return { value: response, status: response.status };
    },
    options,
    now,
  );
  return result.value;
}

async function observeDispatch<T>(
  model: string,
  profileIndex: number,
  signal: AbortSignal,
  send: () => Promise<ProfileDispatch<T>>,
  options: Pick<ProfileAvailableOptions, "onAttempt" | "onAttemptStarted">,
  now: typeof performance.now,
): Promise<ProfileDispatch<T>> {
  const startedAt = options.onAttemptStarted ? now() : undefined;
  options.onAttemptStarted?.({ model, profileIndex });
  let dispatched: ProfileDispatch<T>;
  try {
    dispatched = await send();
  } catch (error) {
    options.onAttempt?.({
      model,
      profileIndex,
      ...(startedAt !== undefined ? { durationMs: Math.max(0, now() - startedAt) } : {}),
      errorCategory: signal.aborted ? "cancelled" : classifyModelFailure(undefined, error),
    });
    throw error;
  }
  options.onAttempt?.({
    model,
    profileIndex,
    ...(dispatched.status !== undefined ? { status: dispatched.status } : {}),
    ...(startedAt !== undefined ? { durationMs: Math.max(0, now() - startedAt) } : {}),
    ...(dispatched.status !== undefined && dispatched.status >= 400
      ? { errorCategory: classifyModelFailure(dispatched.status) }
      : {}),
  });
  return dispatched;
}

function normalizeWorkspace(workspace: string): string {
  const url = new URL(workspace);
  return url.origin.toLowerCase();
}

/** Parse HTTP and Databricks JSON retry timing for a 429 response. */
export async function modelGatewayRateLimit(
  response: Response,
  now: number,
  policy: ResolvedCooldownPolicy,
): Promise<ModelGatewayRateLimit> {
  const body = await response
    .clone()
    .json()
    .catch(() => undefined);
  return profileRateLimit(response.headers.get("retry-after"), body, now, policy);
}

/** Interpret Retry-After and Databricks rate-limit details without a Response. */
export function profileRateLimit(
  retryAfter: string | null,
  body: unknown,
  now: number,
  policy: ResolvedCooldownPolicy,
): ModelGatewayRateLimit {
  const headerDelay = retryAfterHeaderMs(retryAfter, now);
  const details = rateLimitBody(body);
  if (policy.upstreamHints !== "ignore" && headerDelay !== undefined) {
    return { ...details, retryAfterMs: cooldownDelay(headerDelay, policy), source: "header" };
  }
  if (policy.upstreamHints !== "ignore" && details.retryAfterMs !== undefined) {
    return {
      ...details,
      retryAfterMs: cooldownDelay(details.retryAfterMs, policy),
      source: "body",
    };
  }
  if (isWorkspaceTokenRateLimit(details.message)) {
    return {
      ...details,
      retryAfterMs: cooldownDelay(policy.workspaceTokenMs, policy),
      source: "workspace-token-window",
    };
  }
  return {
    ...details,
    retryAfterMs: cooldownDelay(policy.defaultMs, policy),
    source: "default",
  };
}

function cooldownDelay(value: number, policy: ResolvedCooldownPolicy): number {
  return Math.min(policy.maximumMs, Math.max(policy.minimumMs, value));
}

function rateLimitBody(value: unknown): {
  readonly retryAfterMs?: number;
  readonly errorCode?: string;
  readonly message?: string;
} {
  const root = record(value);
  const error = record(root?.error) ?? root;
  const retryAfter = integer(error?.retry_after ?? root?.retry_after);
  const errorCode = trimToUndefined(error?.error_code ?? root?.error_code);
  const message =
    trimToUndefined(error?.message ?? root?.message) ??
    (typeof root?.error === "string" ? trimToUndefined(root.error) : undefined);
  return {
    ...(retryAfter !== undefined ? { retryAfterMs: retryAfter * 1_000 } : {}),
    ...(errorCode ? { errorCode } : {}),
    ...(message ? { message } : {}),
  };
}

function isWorkspaceTokenRateLimit(message: string | undefined): boolean {
  return (
    message !== undefined && /exceeded workspace .*tokens per minute rate limit/i.test(message)
  );
}

function integer(value: unknown): number | undefined {
  const normalized = typeof value === "string" ? value.trim().replaceAll(",", "") : value;
  const parsed = typeof normalized === "number" ? normalized : Number(normalized);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : undefined;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return isRecord(value) ? value : undefined;
}
