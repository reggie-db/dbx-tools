/**
 * Ordered Databricks profile fallback for rate-limited model requests.
 *
 * @module
 */

import type { WorkspaceClient } from "@databricks/appkit";
import { createDatabricksFetch, type WorkspaceFetchOptions } from "@dbx-tools/auth-fetch";
import { errorUtils, isRecord, log, sleep, trimToUndefined } from "@dbx-tools/shared-core";
import type {
  ModelGatewayEvent,
  ModelGatewayFailure,
  RateLimitCooldownPolicy,
} from "@dbx-tools/shared-model-gateway";
import { classifyGatewayFailure } from "./events.ts";

const logger = log.logger("appkit/model-gateway/profile-fallback");
const GENERIC_RATE_LIMIT_COOLDOWN_MS = 15_000;
const WORKSPACE_TOKEN_COOLDOWN_MS = 60_000;
/**
 * How long a profile is skipped after its credential or connection failed
 * before any response. Short, so a fixed credential returns to rotation
 * quickly, but long enough that a dead credential is not renewed per request.
 */
const PROFILE_FAILURE_COOLDOWN_MS = 30_000;
const NETWORK_ERROR_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ETIMEDOUT",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_SOCKET",
  "ConnectionRefused",
  "ConnectionClosed",
  "FailedToOpenSocket",
]);

/** Identity that keys cooldowns and failures for one profile in fallback order. */
export interface FallbackProfile {
  readonly profile?: string;
  readonly workspace: string;
}

/** One configured workspace identity in fallback order, with its SDK client. */
export interface ModelGatewayProfile extends FallbackProfile {
  readonly client: WorkspaceClient;
}

/** Parsed upstream rate-limit timing and diagnostic fields. */
export interface ModelGatewayRateLimit {
  readonly retryAfterMs: number;
  readonly source: "header" | "body" | "workspace-token-window" | "default";
  readonly errorCode?: string;
  readonly message?: string;
}

/** Injectable time and transport boundaries for profile-fallback tests. */
export interface ProfileFallbackDependencies {
  readonly now?: typeof Date.now;
  readonly monotonicNow?: typeof performance.now;
  readonly sleep?: typeof sleep;
  readonly fetch?: WorkspaceFetchOptions["fetcher"];
}

/** Metadata for one completed upstream attempt. */
export interface ProfileAttemptObservation {
  readonly model: string;
  readonly profileIndex: number;
  readonly status?: number;
  readonly durationMs?: number;
  readonly errorCategory?: ModelGatewayFailure["errorCategory"];
}

/** One actual cooldown wait, distinct from skipping a cooling profile. */
export type ProfileWaitObservation = { readonly model: string; readonly profileIndex: number } & (
  | Pick<Extract<ModelGatewayEvent, { type: "cooldown.wait.started" }>, "type" | "plannedWaitMs">
  | Pick<
      Extract<ModelGatewayEvent, { type: "cooldown.wait.ended" }>,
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
  readonly cooldownPolicy?: (
    profile: P,
    profileIndex: number,
  ) => RateLimitCooldownPolicy | undefined;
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
  readonly exhausted: boolean;
}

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
  private readonly profileFetches = new WeakMap<
    ModelGatewayProfile,
    ReturnType<typeof createDatabricksFetch>
  >();

  constructor(
    readonly profiles: readonly P[],
    dependencies: ProfileFallbackDependencies = {},
  ) {
    this.now = dependencies.now ?? Date.now;
    this.monotonicNow = dependencies.monotonicNow ?? (() => performance.now());
    this.sleep = dependencies.sleep ?? sleep;
    this.fetcher = dependencies.fetch ?? globalThis.fetch.bind(globalThis);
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
    const profiles = options.profiles ?? this.profiles;
    let lastResponse: Response | undefined;
    let lastIndex: number | undefined;
    let lastFailure: unknown;
    let failed = false;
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
      const key = this.key(profile.workspace, model, options.scope);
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
        let response: Response;
        try {
          response = await observeProfileAttempt(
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
            until: this.now() + PROFILE_FAILURE_COOLDOWN_MS,
            error,
          });
          failed = true;
          lastFailure = error;
          logger.warn("model profile unavailable; trying next profile", {
            model,
            profile: profile.profile ?? "default",
            profileIndex: index,
            cooldownMs: PROFILE_FAILURE_COOLDOWN_MS,
            error: errorUtils.toError(error),
          });
          continue;
        }
        if (lastResponse) await lastResponse.body?.cancel().catch(() => undefined);
        lastResponse = response;
        lastIndex = index;
        if (response.status !== 429) {
          this.cooldowns.delete(key);
          this.failures.delete(this.profileKey(profile));
          if (until !== undefined) {
            options.onRateLimit?.({
              model,
              profileIndex: index,
              status: response.status,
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
          return { response, profileIndex: index, exhausted: false };
        }
        const rateLimit = await modelGatewayRateLimit(
          response,
          this.now(),
          options.cooldownPolicy?.(profile, index),
        );
        this.cooldowns.set(key, this.now() + rateLimit.retryAfterMs);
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
    if (failed && !lastResponse && !cooldown) throw lastFailure;
    return {
      ...(lastResponse ? { response: lastResponse } : {}),
      ...(lastIndex !== undefined
        ? { profileIndex: lastIndex }
        : cooldown
          ? { profileIndex: cooldown.profileIndex }
          : {}),
      ...(cooldown ? { retryAfterMs: cooldown.retryAfterMs } : {}),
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
        const key = this.key(profile.workspace, model, scope);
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

  private key(workspace: string, model: string, scope = ""): string {
    return `${scope}\0${normalizeWorkspace(workspace)}\0${model}`;
  }

  private profileKey(profile: FallbackProfile): string {
    return `${normalizeWorkspace(profile.workspace)}\0${profile.profile ?? ""}`;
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

/**
 * Whether an attempt failed before any upstream response for a reason tied to
 * the profile (credential acquisition, connection, or timeout) rather than to
 * the request, so another profile may serve it.
 */
export function isProfileUnavailableError(error: unknown): boolean {
  for (let current = error, depth = 0; current && depth < 5; depth += 1) {
    if (!(current instanceof Error)) return false;
    if (current.name === "AuthError" || current.name === "TimeoutError") return true;
    const code = (current as { code?: unknown }).code;
    if (typeof code === "string" && NETWORK_ERROR_CODES.has(code)) return true;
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
  const startedAt = options.onAttemptStarted ? now() : undefined;
  options.onAttemptStarted?.({ model, profileIndex });
  let response: Response;
  try {
    response = await send();
  } catch (error) {
    options.onAttempt?.({
      model,
      profileIndex,
      ...(startedAt !== undefined ? { durationMs: Math.max(0, now() - startedAt) } : {}),
      errorCategory: signal.aborted ? "cancelled" : classifyGatewayFailure(undefined, error),
    });
    throw error;
  }
  options.onAttempt?.({
    model,
    profileIndex,
    status: response.status,
    ...(startedAt !== undefined ? { durationMs: Math.max(0, now() - startedAt) } : {}),
    ...(response.ok ? {} : { errorCategory: classifyGatewayFailure(response.status) }),
  });
  return response;
}

function normalizeWorkspace(workspace: string): string {
  const url = new URL(workspace);
  return url.origin.toLowerCase();
}

/** Parse HTTP and Databricks JSON retry timing for a 429 response. */
export async function modelGatewayRateLimit(
  response: Response,
  now = Date.now(),
  policy: RateLimitCooldownPolicy = {},
): Promise<ModelGatewayRateLimit> {
  const headerDelay = retryAfterHeaderMs(response.headers.get("retry-after"), now);
  const body = await response
    .clone()
    .json()
    .catch(() => undefined);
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
      retryAfterMs: cooldownDelay(policy.workspaceTokenMs ?? WORKSPACE_TOKEN_COOLDOWN_MS, policy),
      source: "workspace-token-window",
    };
  }
  return {
    ...details,
    retryAfterMs: cooldownDelay(policy.defaultMs ?? GENERIC_RATE_LIMIT_COOLDOWN_MS, policy),
    source: "default",
  };
}

function cooldownDelay(value: number, policy: RateLimitCooldownPolicy): number {
  const minimum = policy.minimumMs ?? 0;
  const maximum = policy.maximumMs ?? 3_600_000;
  return Math.min(maximum, Math.max(minimum, value));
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

function retryAfterHeaderMs(value: string | null, now: number): number | undefined {
  const normalized = value?.trim();
  if (!normalized) return undefined;
  const seconds = Number(normalized);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1_000;
  const timestamp = Date.parse(normalized);
  return Number.isFinite(timestamp) ? Math.max(0, timestamp - now) : undefined;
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
