/**
 * Databricks Smart Router transport, request construction, response mapping,
 * availability probing, and per-agent pinning.
 *
 * Behavior mirrors the Unity Gateway shared client: one absolute deadline per
 * selection, retries only for HTTP 429 and 503, fail-open to a caller-supplied
 * default, and exact-string validation of the picked model.
 *
 * @module
 */

import { createHash } from "node:crypto";
import { CacheManager, getExecutionContext, type WorkspaceClient } from "@databricks/appkit";
import { fetchWorkspace } from "@dbx-tools/auth-fetch";
import {
  classifyModelFailure,
  compareVersionTuples,
  parseReasoningEffort,
  retryAfterHeaderMs,
  versionTuple,
} from "@dbx-tools/model";
import { isRecord, log, toError } from "@dbx-tools/shared-core";
import type { ClientProtocol, ReasoningEffort } from "@dbx-tools/shared-model";
import {
  MODEL_GATEWAY_DEFAULTS,
  PACKAGE_VERSION,
  SMART_ROUTER_EXPLANATION_KEY_PATTERN,
  SMART_ROUTER_EXPLANATION_MODEL_ID_PATTERN,
  SmartRouterExplanationSchema,
  SmartRouterObservationSchema,
  SmartRouterRequestSchema,
  SmartRouterResponseSchema,
  SmartRouterValidateRequestSchema,
  type ModelTarget,
  type RequestedFeatures,
  type ResolvedModelGatewayOptions,
  type SmartRouterExplanation,
  type SmartRouterHarness,
  type SmartRouterObservation,
  type SmartRouterParams,
  type SmartRouterRequest,
  type SmartRouterRouteOption,
} from "@dbx-tools/shared-model-gateway";

import { CapabilityProbeCache, type ProbeStore } from "./_probe-cache.ts";
import type { RouterObserver } from "./_router-events.ts";
import {
  normalizeModelContext,
  truncateModelText,
  type NormalizedModelContext,
} from "./model-context.ts";
import { resolveRoute } from "./router.ts";

const logger = log.logger("appkit/model-gateway/smart-router");
const ROUTE_PATH = "/ai-gateway/routing/v1/routes:select";
const VALIDATE_PATH = "/ai-gateway/routing/v1/routes:validate";
const PIN_CACHE_NAMESPACE = "model-gateway-smart-router";
const PIN_CACHE_VERSION = 2;
const ROUTER = "smart-router" as const;
const RETRYABLE_STATUSES: ReadonlySet<number> = new Set([429, 503]);
const VALIDATE_TIMEOUT_MS = 10_000;
const RETRY_JITTER_MS = 250;
const EXPLANATION_MAX_BYTES = 65_536;
const CANONICAL_MODEL_MAX = 160;
const CLAUDE_FAMILIES = ["opus", "sonnet", "haiku"] as const;
const ROUTER_EFFORTS: ReadonlySet<string> = new Set(["high", "max"]);
const EFFORT_RANKS: Readonly<Record<string, number>> = {
  low: 0,
  medium: 1,
  high: 2,
  xhigh: 3,
  max: 4,
};
const TIER_RANKS: Readonly<Record<string, number>> = { Low: 0, Medium: 1, High: 2 };
const ATTRIBUTION_NAMES = {
  claude: ["x-claude-code-session-id", "x-claude-code-agent-id"],
  codex: ["session-id", "thread-id"],
} as const satisfies Record<SmartRouterHarness, readonly string[]>;
const SMART_ROUTER_FAILURES = {
  noSelection: "router returned no model selection",
  notOffered: "router selected a model it was not offered",
  timedOut: "router request timed out",
  requestFailed: "router request failed",
} as const;

/** Runtime settings for Smart Router, defaulted from the shared model-gateway options. */
export type SmartRouterSettings = Pick<
  ResolvedModelGatewayOptions,
  | "routerProbeRefreshMs"
  | "routerProbeTtlMs"
  | "retryBackoffMaxMs"
  | "retryBackoffMs"
  | "smartRouterAcceptEffort"
  | "smartRouterContextTokenBudget"
  | "smartRouterFailOpen"
  | "smartRouterInstructionMaxChars"
  | "smartRouterMaxRouteOptions"
  | "smartRouterMinAttemptMs"
  | "smartRouterName"
  | "smartRouterPinTtlMs"
  | "smartRouterPolicyVersion"
  | "smartRouterRetries"
  | "smartRouterRetryAfterMaxMs"
  | "smartRouterTimeoutMs"
>;

/** Clock, sleep, and jitter sources, injectable for deterministic tests. */
export interface SmartRouterRuntime {
  readonly now: () => number;
  readonly random: () => number;
  readonly sleep: (ms: number) => Promise<void>;
}

/** Wall-clock runtime used outside tests. */
export const SYSTEM_SMART_ROUTER_RUNTIME: SmartRouterRuntime = Object.freeze({
  now: () => Date.now(),
  random: () => Math.random(),
  sleep: (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
});

/** One route option associated with the caller-owned value it represents. */
export interface SmartRouterCandidate<T> {
  readonly harness: SmartRouterHarness;
  readonly model: string;
  readonly value: T;
}

/** Result returned after mapping a Databricks route back to a caller-owned value. */
export interface SmartRouterSelection<T> {
  readonly canonicalModel?: string;
  readonly explanation?: SmartRouterExplanation;
  readonly harness: SmartRouterHarness;
  readonly latencyMs: number;
  readonly params?: Readonly<Record<string, unknown>>;
  readonly rationale?: string;
  readonly routeModel: string;
  /** Router-requested effort (high or max) before clamping to the chosen target. */
  readonly routedEffort?: ReasoningEffort;
  readonly routerName: string;
  readonly value: T;
}

/** Portable persistence surface for pinned Smart Router agents. */
export interface SmartRouterStore {
  get(key: string): Promise<unknown>;
  set(key: string, value: SmartRouterObservation, ttlMs: number): Promise<void>;
}

/** Result applied to one concrete gateway request. */
export interface SmartRouterResult {
  readonly body: Readonly<Record<string, unknown>>;
  readonly observation: SmartRouterObservation;
  readonly target: ModelTarget;
}

/** Bounded task context extracted from an arbitrary supported input shape. */
export interface SmartRouterContext extends NormalizedModelContext {
  /** First user message of the routed conversation, bounded by the context budget. */
  readonly prompt: string;
  /** Latest user message, before the instruction cap applied at send time. */
  readonly latestUserInstruction?: string;
}

/** Error carrying an HTTP status and a fixed, loggable reason. */
export class SmartRouterError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "SmartRouterError";
  }
}

/** Raw HTTP outcome returned by a Smart Router invoker. */
export interface SmartRouterHttpResponse {
  readonly status: number;
  readonly headers: Headers;
  readonly body?: unknown;
}

/** Transport seam: one JSON POST to a routing path under the given deadline. */
export type SmartRouterInvoker = (
  client: WorkspaceClient,
  path: string,
  body: unknown,
  options: {
    readonly headers: Headers;
    readonly signal: AbortSignal;
    readonly timeoutMs: number;
  },
) => Promise<SmartRouterHttpResponse>;

/** AppKit cache adapter; configured Lakebase/Postgres storage remains AppKit-owned. */
export class AppKitSmartRouterStore implements SmartRouterStore {
  async get(key: string): Promise<unknown> {
    const cache = await CacheManager.getInstance();
    return cache.get(cache.generateKey([PIN_CACHE_NAMESPACE, PIN_CACHE_VERSION], key));
  }

  async set(key: string, value: SmartRouterObservation, ttlMs: number): Promise<void> {
    const cache = await CacheManager.getInstance();
    await cache.set(cache.generateKey([PIN_CACHE_NAMESPACE, PIN_CACHE_VERSION], key), value, {
      ttl: Math.max(1, Math.ceil(ttlMs / 1_000)),
    });
  }
}

/** Optional identity, cancellation, request headers, and observer for one selection. */
export interface SmartRouterSelectOptions {
  readonly client?: WorkspaceClient;
  /** Already-analyzed context; skips re-analysis of the input. */
  readonly context?: SmartRouterContext;
  /** Incoming request headers; attribution headers are forwarded from here. */
  readonly headers?: Headers;
  readonly observer?: RouterObserver;
  readonly signal?: AbortSignal;
}

/**
 * Dedicated Smart Router service for strings, request objects, message arrays,
 * and generic JSON-like inputs.
 */
export class SmartRouterService {
  readonly context: SmartRouterContextBuilder;
  private readonly settings: SmartRouterSettings;
  private readonly probeCache: CapabilityProbeCache;
  private readonly probeKeys = new WeakMap<object, Set<string>>();

  constructor(
    settings: Partial<SmartRouterSettings> = {},
    private readonly invoke: SmartRouterInvoker = invokeSmartRouter,
    probeStore?: ProbeStore,
    private readonly runtime: SmartRouterRuntime = SYSTEM_SMART_ROUTER_RUNTIME,
  ) {
    this.settings = { ...MODEL_GATEWAY_DEFAULTS, ...settings };
    this.context = new SmartRouterContextBuilder(this.settings.smartRouterContextTokenBudget);
    this.probeCache = new CapabilityProbeCache(
      {
        cacheTtlMs:
          Math.max(this.settings.routerProbeRefreshMs, this.settings.routerProbeTtlMs) * 2,
        maxEntries: 32,
        positiveTtlMs: this.settings.routerProbeTtlMs,
        refreshIntervalMs: this.settings.routerProbeRefreshMs,
      },
      probeStore,
    );
  }

  /** Select one offered route for arbitrary input content. */
  async select<T>(
    input: unknown,
    candidates: readonly SmartRouterCandidate<T>[],
    options: SmartRouterSelectOptions = {},
  ): Promise<SmartRouterSelection<T>> {
    const context = options.context ?? (await this.context.analyze(input));
    if (!context.prompt) {
      throw new SmartRouterError(400, "Smart Router input contains no routable text");
    }
    const client = options.client ?? getExecutionContext().client;
    try {
      const selection = await this.selectTask(context, candidates, { ...options, client });
      this.setProbeValue(candidates, client, true);
      return selection;
    } catch (error) {
      this.setProbeUnavailable(candidates, client);
      throw error;
    }
  }

  /**
   * Return a memoized availability probe for the active identity and candidate menu.
   *
   * Uses routes:validate. HTTP 404 means the routing endpoint exists but the flag is
   * off, so routing stays enabled. `is_supported: false` or any failure disables it.
   */
  async isEnabled<T>(
    candidates: readonly SmartRouterCandidate<T>[],
    client = getExecutionContext().client,
  ): Promise<boolean> {
    const offered = uniqueCandidates(candidates);
    if (offered.length === 0) return false;
    const key = probeKey(offered, this.settings.smartRouterName);
    this.rememberProbeKey(client, key);
    return this.probeCache.get(key, client, () => this.executeProbe(offered, client));
  }

  /** Stop process-local probe caches after their active refreshes settle. */
  dispose(): void {
    this.probeCache.dispose();
  }

  private async executeProbe<T>(
    candidates: readonly SmartRouterCandidate<T>[],
    client: WorkspaceClient,
  ): Promise<boolean> {
    const body = SmartRouterValidateRequestSchema.parse({
      route_options: routeOptionsFor(candidates, this.settings.smartRouterMaxRouteOptions),
      route_selector: { router_name: this.settings.smartRouterName },
    });
    try {
      const response = await this.invoke(client, VALIDATE_PATH, body, {
        headers: requestHeaders(),
        signal: new AbortController().signal,
        timeoutMs: Math.min(this.settings.smartRouterTimeoutMs, VALIDATE_TIMEOUT_MS),
      });
      if (response.status === 404) return true;
      if (response.status < 200 || response.status >= 300) return false;
      return !(isRecord(response.body) && response.body.is_supported === false);
    } catch (error) {
      logger.debug("Smart Router availability probe failed", { error: toError(error) });
      return false;
    }
  }

  private setProbeValue<T>(
    candidates: readonly SmartRouterCandidate<T>[],
    client: WorkspaceClient,
    enabled: boolean,
  ): void {
    const offered = uniqueCandidates(candidates);
    if (offered.length === 0) return;
    const key = probeKey(offered, this.settings.smartRouterName);
    this.rememberProbeKey(client, key);
    this.probeCache.set(key, client, enabled);
  }

  private setProbeUnavailable<T>(
    candidates: readonly SmartRouterCandidate<T>[],
    client: WorkspaceClient,
  ): void {
    const offered = uniqueCandidates(candidates);
    const requestedKey = probeKey(offered, this.settings.smartRouterName);
    this.rememberProbeKey(client, requestedKey);
    const keys = this.probeKeys.get(client) ?? new Set([requestedKey]);
    for (const key of keys) {
      this.probeCache.set(key, client, false);
    }
  }

  private rememberProbeKey(client: WorkspaceClient, key: string): void {
    let keys = this.probeKeys.get(client);
    if (!keys) {
      keys = new Set();
      this.probeKeys.set(client, keys);
    }
    keys.add(key);
  }

  private async selectTask<T>(
    context: SmartRouterContext,
    candidates: readonly SmartRouterCandidate<T>[],
    options: SmartRouterSelectOptions & { readonly client: WorkspaceClient },
  ): Promise<SmartRouterSelection<T>> {
    const offered = uniqueCandidates(candidates);
    if (offered.length === 0) {
      throw new SmartRouterError(400, "No compatible system models are available to Smart Router");
    }
    const harness = offered[0]!.harness;
    const routeOptions = routeOptionsFor(offered, this.settings.smartRouterMaxRouteOptions);
    const sent = new Set(routeOptions.map((option) => option.model));
    const request = buildRequest(context, routeOptions, this.settings);
    const headers = requestHeaders(attributionHeaders(harness, options.headers));
    const deadline = this.runtime.now() + this.settings.smartRouterTimeoutMs;
    const startedAt = this.runtime.now();
    const response = await this.route(options.client, request, headers, deadline, options);
    const latencyMs = this.runtime.now() - startedAt;
    if (this.runtime.now() > deadline) {
      throw new SmartRouterError(504, SMART_ROUTER_FAILURES.timedOut);
    }

    const parsed = SmartRouterResponseSchema.safeParse(response.body);
    const selection = parsed.success ? parsed.data.route_selection?.[0] : undefined;
    const pick = selection?.route_option?.model;
    if (!parsed.success || !pick) {
      throw new SmartRouterError(502, SMART_ROUTER_FAILURES.noSelection);
    }
    const selected = offered.find((candidate) => candidate.model === pick);
    if (!selected || !sent.has(pick)) {
      throw new SmartRouterError(502, SMART_ROUTER_FAILURES.notOffered);
    }

    const params = selection?.params;
    const rationale = formatRationale(params, parsed.data.rationale ?? "");
    const canonicalModel = sanitizeText(params?.canonical_model, CANONICAL_MODEL_MAX);
    const explanation = parseRoutingExplanation(params?.routing_explanation, [...sent], pick);
    const routerEffort = params?.reasoning_effort;
    const routedEffort =
      this.settings.smartRouterAcceptEffort &&
      typeof routerEffort === "string" &&
      ROUTER_EFFORTS.has(routerEffort)
        ? (routerEffort as ReasoningEffort)
        : undefined;
    return {
      value: selected.value,
      routeModel: pick,
      harness: selected.harness,
      routerName: this.settings.smartRouterName,
      latencyMs,
      ...(rationale ? { rationale } : {}),
      ...(params ? { params } : {}),
      ...(explanation ? { explanation } : {}),
      ...(canonicalModel ? { canonicalModel } : {}),
      ...(routedEffort ? { routedEffort } : {}),
    };
  }

  /** Run routes:select under one absolute deadline, retrying only 429 and 503. */
  private async route(
    client: WorkspaceClient,
    request: SmartRouterRequest,
    headers: Headers,
    deadline: number,
    options: SmartRouterSelectOptions,
  ): Promise<SmartRouterHttpResponse> {
    const signal = options.signal ?? new AbortController().signal;
    for (let attempt = 1; ; attempt += 1) {
      const remaining = deadline - this.runtime.now();
      if (remaining <= 0) throw new SmartRouterError(504, SMART_ROUTER_FAILURES.timedOut);
      options.observer?.started?.({ router: ROUTER, profileIndex: 0, attempt });
      const attemptStartedAt = this.runtime.now();
      let response: SmartRouterHttpResponse;
      try {
        response = await this.invoke(client, ROUTE_PATH, request, {
          headers,
          signal,
          timeoutMs: remaining,
        });
      } catch (error) {
        const category = classifyModelFailure(undefined, error);
        options.observer?.completed?.({
          router: ROUTER,
          profileIndex: 0,
          attempt,
          durationMs: this.runtime.now() - attemptStartedAt,
          errorCategory: category,
        });
        throw category === "timeout"
          ? new SmartRouterError(504, SMART_ROUTER_FAILURES.timedOut)
          : new SmartRouterError(503, SMART_ROUTER_FAILURES.requestFailed);
      }
      const durationMs = this.runtime.now() - attemptStartedAt;
      const category = classifyModelFailure(response.status, undefined);
      options.observer?.completed?.({
        router: ROUTER,
        profileIndex: 0,
        attempt,
        status: response.status,
        durationMs,
        ...(response.status >= 300 ? { errorCategory: category } : {}),
      });
      if (this.runtime.now() > deadline) {
        throw new SmartRouterError(504, SMART_ROUTER_FAILURES.timedOut);
      }
      if (response.status >= 200 && response.status < 300) return response;
      if (RETRYABLE_STATUSES.has(response.status) && attempt <= this.settings.smartRouterRetries) {
        const delay = this.retryDelayMs(response.headers, attempt - 1);
        if (this.runtime.now() + delay + this.settings.smartRouterMinAttemptMs <= deadline) {
          await this.runtime.sleep(delay);
          continue;
        }
      }
      throw new SmartRouterError(response.status, `router returned HTTP ${response.status}`);
    }
  }

  /** Retry-After (capped) plus jitter, or capped exponential backoff with jitter. */
  private retryDelayMs(headers: Headers, retryIndex: number): number {
    const jitter = this.runtime.random() * RETRY_JITTER_MS;
    const retryAfter = retryAfterHeaderMs(headers.get("retry-after"), this.runtime.now());
    if (retryAfter !== undefined) {
      return Math.min(retryAfter, this.settings.smartRouterRetryAfterMaxMs) + jitter;
    }
    const backoff = this.settings.retryBackoffMs * 2 ** retryIndex;
    return Math.min(backoff, this.settings.retryBackoffMaxMs) + jitter;
  }
}

/** Build a Smart Router candidate menu from values carrying modelServiceName. */
export function smartRouterCandidates<T extends { readonly modelServiceName?: string }>(
  values: readonly T[],
  harness: SmartRouterHarness,
): SmartRouterCandidate<T>[] {
  return values.flatMap((value) => {
    const model = value.modelServiceName?.trim();
    if (!model || !model.toLowerCase().startsWith("system.ai.")) return [];
    return [{ model, harness, value }];
  });
}

/**
 * Context extractor shared by the gateway, Mastra, and the file/stdin CLI.
 * It favors conversation/task fields and ignores credentials, tool schemas,
 * and tool arguments.
 */
export class SmartRouterContextBuilder {
  constructor(
    private readonly tokenBudget = MODEL_GATEWAY_DEFAULTS.smartRouterContextTokenBudget,
  ) {}

  /** Return only the bounded task prompt required by routes:select. */
  async build(input: unknown): Promise<string> {
    return (await this.analyze(input)).prompt;
  }

  /**
   * Return the bounded first user message as the task prompt, plus the latest
   * user message and logical-turn metadata.
   */
  async analyze(input: unknown): Promise<SmartRouterContext> {
    const normalized = await normalizeModelContext(input, { tokenLimit: this.tokenBudget });
    const users = normalized.events.filter((event) => event.role === "user");
    const first = users[0]?.text ?? normalized.task;
    const latest = users.at(-1)?.text;
    return {
      ...normalized,
      prompt: truncateModelText(first, this.tokenBudget, "start"),
      ...(latest ? { latestUserInstruction: latest } : {}),
    };
  }
}

/** Input to {@link SmartModelRouter.resolve}. */
export interface SmartRouterResolveInput {
  readonly body: Readonly<Record<string, unknown>>;
  readonly features: RequestedFeatures;
  readonly headers: Headers;
  /** Default target used when Smart Router fails and smartRouterFailOpen is on. */
  readonly fallbackTarget?: () => Promise<ModelTarget | undefined>;
  readonly observer?: RouterObserver;
  readonly preferSystemModels: boolean;
  readonly protocol: Exclude<ClientProtocol, "openai-embeddings">;
  readonly signal: AbortSignal;
  readonly targets: readonly ModelTarget[];
}

/** Smart Router orchestration shared by Responses, Chat Completions, and Messages. */
export class SmartModelRouter {
  readonly service: SmartRouterService;
  private readonly settings: SmartRouterSettings;

  constructor(
    settings: Partial<SmartRouterSettings> = {},
    service: SmartRouterService | undefined = undefined,
    private readonly store: SmartRouterStore = new AppKitSmartRouterStore(),
    private readonly client?: WorkspaceClient,
  ) {
    this.settings = { ...MODEL_GATEWAY_DEFAULTS, ...settings };
    this.service = service ?? new SmartRouterService(this.settings);
  }

  /** Probe whether Smart Router is usable for the current model catalogue. */
  isEnabled(targets: readonly ModelTarget[]): Promise<boolean> {
    const candidates = smartRouterCandidates(
      targets.filter((target) => target.capabilities.chat && target.capabilities.aiGatewayCodex),
      "codex",
    );
    return this.client
      ? this.service.isEnabled(candidates, this.client)
      : this.service.isEnabled(candidates);
  }

  /**
   * Resolve one virtual smart-router request to a concrete compatible target.
   *
   * Selection failures return `fallbackTarget` with source `fallback` when
   * smartRouterFailOpen is on; otherwise they throw.
   */
  async resolve(input: SmartRouterResolveInput): Promise<SmartRouterResult> {
    const harness: SmartRouterHarness =
      input.protocol === "anthropic-messages" ? "claude" : "codex";
    const explicit = explicitReasoningEffort(input.body);
    const eligibleTargets = input.targets.filter((target) =>
      isEligibleTarget(
        target,
        { ...input, originator: input.headers.get("originator") ?? undefined },
        explicit,
        harness,
      ),
    );
    const candidates = smartRouterCandidates(eligibleTargets, harness);
    if (candidates.length === 0) {
      throw new SmartRouterError(
        400,
        "No compatible system models are available to Databricks Smart Router",
      );
    }
    const context = await this.service.context.analyze(input.body);
    if (!context.prompt) {
      throw new SmartRouterError(400, "Smart Router request contains no task text");
    }
    const pinKey =
      smartRouterPinKey(attributionHeaders(harness, input.headers), harness) ??
      smartRouterTurnKey(context.logicalTurn, candidates, {
        harness,
        protocol: input.protocol,
        features: input.features,
      });

    const pinned = await this.readPinned(pinKey, eligibleTargets);
    if (pinned) {
      await this.writePinned(pinKey, pinned);
      const target = eligibleTargets.find((candidate) => candidate.id === pinned.selectedModel)!;
      return {
        target,
        body: applyEffort(input.body, pinned.reasoningEffort),
        observation: { ...pinned, source: "pin" },
      };
    }

    let selected: SmartRouterSelection<ModelTarget>;
    try {
      selected = await this.service.select(input.body, candidates, {
        context,
        headers: input.headers,
        observer: input.observer,
        signal: input.signal,
        ...(this.client ? { client: this.client } : {}),
      });
    } catch (error) {
      if (!this.settings.smartRouterFailOpen || !input.fallbackTarget) throw error;
      const fallback = await input.fallbackTarget();
      if (!fallback) throw error;
      const failure =
        error instanceof SmartRouterError ? error.message : SMART_ROUTER_FAILURES.requestFailed;
      logger.debug("Smart Router failed open", { failure, model: fallback.id });
      return {
        target: fallback,
        body: input.body,
        observation: SmartRouterObservationSchema.parse({
          selectedModel: fallback.id,
          routeModel: fallback.modelServiceName ?? fallback.id,
          harness,
          routerName: this.settings.smartRouterName,
          source: "fallback",
          failure,
        }),
      };
    }

    const target = selected.value;
    const effort = selected.routedEffort
      ? clampReasoningEffort(selected.routedEffort, target.reasoningEfforts)
      : undefined;
    const observation = SmartRouterObservationSchema.parse({
      selectedModel: target.id,
      routeModel: selected.routeModel,
      harness: selected.harness,
      routerName: selected.routerName,
      source: "router",
      latencyMs: selected.latencyMs,
      ...(selected.rationale ? { rationale: selected.rationale } : {}),
      ...(selected.params ? { params: selected.params } : {}),
      ...(selected.explanation ? { explanation: selected.explanation } : {}),
      ...(selected.canonicalModel ? { canonicalModel: selected.canonicalModel } : {}),
      ...(effort ? { reasoningEffort: effort } : {}),
    });
    await this.writePinned(pinKey, observation);
    logger.debug("selected Smart Router model", {
      candidateCount: candidates.length,
      harness,
      latencyMs: observation.latencyMs,
      model: observation.selectedModel,
      routeModel: observation.routeModel,
      routerName: observation.routerName,
    });
    return { target, body: applyEffort(input.body, effort), observation };
  }

  private async readPinned(
    key: string,
    targets: readonly ModelTarget[],
  ): Promise<SmartRouterObservation | undefined> {
    try {
      const parsed = SmartRouterObservationSchema.safeParse(await this.store.get(key));
      if (!parsed.success) return undefined;
      return targets.some((target) => target.id === parsed.data.selectedModel)
        ? parsed.data
        : undefined;
    } catch (error) {
      logger.debug("Smart Router pin read failed", { error: toError(error) });
      return undefined;
    }
  }

  /** Write the pin; on reuse this renews its idle TTL. */
  private async writePinned(key: string, observation: SmartRouterObservation): Promise<void> {
    try {
      await this.store.set(key, observation, this.settings.smartRouterPinTtlMs);
    } catch (error) {
      logger.debug("Smart Router pin write failed", { error: toError(error) });
    }
  }
}

/** Stable logical-turn key used when a request carries no attribution headers. */
export function smartRouterTurnKey(
  logicalTurn: string,
  candidates: readonly SmartRouterCandidate<unknown>[],
  context: Readonly<Record<string, unknown>>,
): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        logicalTurn,
        candidates: candidates.map(({ model, harness }) => ({ model, harness })),
        context,
      }),
    )
    .digest("hex");
}

/**
 * Per-agent pin key from the routing session and agent attribution, or undefined
 * when the request carries no attribution headers.
 */
export function smartRouterPinKey(
  attribution: Readonly<Record<string, string>>,
  harness: SmartRouterHarness,
): string | undefined {
  const [sessionName, agentName] = ATTRIBUTION_NAMES[harness];
  const session = attribution[sessionName];
  const agent = attribution[agentName];
  if (!session && !agent) return undefined;
  return createHash("sha256")
    .update(JSON.stringify({ harness, session: session ?? "", agent: agent ?? "" }))
    .digest("hex");
}

/**
 * Validate and sanitize a router routing explanation.
 *
 * Strings are decoded as JSON. Text is stripped of ANSI sequences and control
 * characters, then cut to the doc-400 limits. Any structural violation drops the
 * whole explanation; optional numeric or component fields drop only themselves.
 */
export function parseRoutingExplanation(
  raw: unknown,
  offeredModels: readonly string[],
  routedModel: string,
): SmartRouterExplanation | undefined {
  const value = typeof raw === "string" ? parseJsonRecord(raw) : raw;
  if (!isRecord(value)) return undefined;
  if (Buffer.byteLength(JSON.stringify(value)) > EXPLANATION_MAX_BYTES) return undefined;

  const summary = sanitizeText(value.summary, 2000);
  const selectedModel = modelIdValue(value.selected_model);
  if (!summary || !selectedModel || selectedModel !== routedModel) return undefined;
  if (!Array.isArray(value.models) || value.models.length === 0) return undefined;

  const offered = new Set(offeredModels);
  const seen = new Set<string>();
  const models: SmartRouterExplanation["models"][number][] = [];
  for (const item of value.models) {
    if (!isRecord(item)) return undefined;
    const id = modelIdValue(item.id);
    if (!id || !offered.has(id) || seen.has(id)) return undefined;
    seen.add(id);
    const reason = sanitizeText(item.reason, 1200);
    if (!reason || typeof item.selected !== "boolean" || typeof item.considered !== "boolean") {
      return undefined;
    }
    if (item.selected && !item.considered) return undefined;
    const name = sanitizeText(item.name, 128);
    models.push({
      id,
      ...(name ? { name } : {}),
      reason,
      selected: item.selected,
      considered: item.considered,
    });
  }
  const selectedIds = models.filter((model) => model.selected).map((model) => model.id);
  if (selectedIds.length !== 1 || selectedIds[0] !== selectedModel) return undefined;

  // Optional fields drop themselves when invalid; the explanation survives.
  const understanding =
    Array.isArray(value.task_understanding) && value.task_understanding.length <= 8
      ? value.task_understanding
          .map((item) => sanitizeText(item, 240))
          .filter((item): item is string => item !== undefined)
      : [];
  const explanation = SmartRouterExplanationSchema.safeParse({
    summary,
    selectedModel,
    models,
    taskUnderstanding: understanding.length > 0 ? understanding : undefined,
    qualityEstimate: finiteNumber(value.quality_estimate),
    routingScore: finiteNumber(value.routing_score),
    estimatedCostUsd: nonNegative(value.estimated_cost_usd),
    components: scoreRecord(value.components),
    differenceFromWinner: scoreRecord(value.difference_from_winner),
    formula: sanitizeText(value.formula, 500),
  });
  return explanation.success ? explanation.data : undefined;
}

/**
 * Format a task_v3 rationale into the display sentence. Any other router version,
 * tier mismatch, or unrecognized shape returns the raw rationale unchanged.
 */
export function formatRationale(params: SmartRouterParams | undefined, raw: string): string {
  if (params?.router_version !== "task_v3") return raw;
  const task = tierName(params.task_tier);
  const served = tierName(params.served_tier);
  if (!task || !served || TIER_RANKS[served]! < TIER_RANKS[task]!) return raw;
  const spans = params.evidence_spans;
  const evidence =
    typeof spans === "string"
      ? spans
      : Array.isArray(spans) && spans.length === 1 && typeof spans[0] === "string"
        ? spans[0]
        : undefined;
  if (evidence === undefined) return raw;
  const differs = task !== served;
  const ending =
    ` Request: “${evidence}”.` +
    (differs ? ` Your configured model availability requires service at ${served}.` : "");
  const index = raw.indexOf(ending);
  if (index < 0) return raw;
  const reason = profileReason(params, task, served);
  if (!reason) return raw;
  const notice = raw.slice(index + ending.length).trim();
  const reasonText = differs
    ? `${reason} A higher-tier model was selected because the requested tier isn't available.`
    : reason;
  return [reasonText, notice].filter(Boolean).join(" ");
}

/**
 * Clamp a router effort to the nearest level the target supports: exact match,
 * else the highest at or below, else the lowest above. Unranked levels are ignored.
 */
export function clampReasoningEffort(
  requested: ReasoningEffort,
  supported: readonly ReasoningEffort[],
): ReasoningEffort | undefined {
  const ranked = supported
    .filter((effort) => effort in EFFORT_RANKS)
    .sort((left, right) => EFFORT_RANKS[left]! - EFFORT_RANKS[right]!);
  if (ranked.length === 0) return undefined;
  if (ranked.includes(requested)) return requested;
  const rank = EFFORT_RANKS[requested];
  if (rank === undefined) return undefined;
  const below = ranked.filter((effort) => EFFORT_RANKS[effort]! < rank).at(-1);
  return below ?? ranked.find((effort) => EFFORT_RANKS[effort]! > rank);
}

function isEligibleTarget(
  target: ModelTarget,
  input: {
    readonly features: RequestedFeatures;
    readonly originator?: string;
    readonly preferSystemModels: boolean;
    readonly protocol: Exclude<ClientProtocol, "openai-embeddings">;
  },
  explicit: ReasoningEffort | undefined,
  harness: SmartRouterHarness,
): boolean {
  if (
    !target.endpoint ||
    target.endpoint.catalog?.status === "deprecated" ||
    target.endpoint.catalog?.status === "retired"
  ) {
    return false;
  }
  if (!target.modelServiceName?.toLowerCase().startsWith("system.ai.")) return false;
  if (!target.capabilities.chat) return false;
  if (harness === "codex" && !target.capabilities.aiGatewayCodex) return false;
  if (harness === "claude" && !target.capabilities.anthropic) return false;
  if (input.features.tools && !target.capabilities.tools) return false;
  if (input.features.parallelTools && !target.capabilities.parallelTools) return false;
  if (input.features.customTools && !target.capabilities.customTools) return false;
  if (input.features.structuredOutput && !target.capabilities.structuredOutput) return false;
  if (input.features.webSearch && !target.capabilities.webSearch) return false;
  if (input.features.imageInput && !target.capabilities.imageInput) return false;
  if (input.features.applyPatch && !target.capabilities.applyPatch) return false;
  if (input.features.reasoning && !target.capabilities.reasoning) return false;
  if (explicit && explicit !== "none" && !target.reasoningEfforts.includes(explicit)) return false;
  try {
    resolveRoute({
      clientProtocol: input.protocol,
      ...(input.originator ? { originator: input.originator } : {}),
      preferSystemModels: input.preferSystemModels,
      features: input.features,
      target,
    });
    return true;
  } catch {
    return false;
  }
}

/** Raw reasoning effort from the request, before normalization. */
function rawReasoningEffort(body: Readonly<Record<string, unknown>>): unknown {
  const reasoning = isRecord(body.reasoning) ? body.reasoning : undefined;
  const outputConfig = isRecord(body.output_config) ? body.output_config : undefined;
  return body.reasoning_effort ?? reasoning?.effort ?? outputConfig?.effort;
}

/** Effort the request explicitly asks for; provider default is not explicit. */
function explicitReasoningEffort(
  body: Readonly<Record<string, unknown>>,
): ReasoningEffort | undefined {
  const parsed = parseReasoningEffort(rawReasoningEffort(body));
  return parsed && parsed !== "default" ? parsed : undefined;
}

/** Set `reasoning_effort` on a copy of the body, only when the request sets none. */
function applyEffort(
  body: Readonly<Record<string, unknown>>,
  effort: ReasoningEffort | undefined,
): Readonly<Record<string, unknown>> {
  if (!effort || rawReasoningEffort(body) !== undefined) return body;
  return { ...body, reasoning_effort: effort };
}

/** Attribution headers forwarded to Smart Router for the harness. */
function attributionHeaders(
  harness: SmartRouterHarness,
  incoming: Headers | undefined,
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!incoming) return out;
  for (const name of ATTRIBUTION_NAMES[harness]) {
    const value = incoming.get(name)?.trim();
    if (value) out[name] = value;
  }
  if (harness === "codex") {
    const metadata = parseTurnMetadata(incoming.get("x-codex-turn-metadata"));
    if (metadata.session && !out["session-id"]) out["session-id"] = metadata.session;
    if (metadata.thread && !out["thread-id"]) out["thread-id"] = metadata.thread;
  }
  return out;
}

function parseTurnMetadata(value: string | null): { session?: string; thread?: string } {
  if (!value) return {};
  const parsed = parseJsonRecord(value);
  if (!parsed) return {};
  const pick = (...keys: string[]) => {
    for (const key of keys) {
      const candidate = parsed[key];
      if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
    }
    return undefined;
  };
  const session = pick("session_id", "sessionId");
  const thread = pick("thread_id", "threadId");
  return { ...(session ? { session } : {}), ...(thread ? { thread } : {}) };
}

/** Request headers: JSON content type, the dbx-tools User-Agent, and attribution. */
function requestHeaders(attribution: Readonly<Record<string, string>> = {}): Headers {
  const headers = new Headers({
    "content-type": "application/json",
    "user-agent": `@dbx-tools/appkit-model-gateway/${PACKAGE_VERSION}`,
  });
  for (const [name, value] of Object.entries(attribution)) headers.set(name, value);
  return headers;
}

/** Build the routes:select body; latest instruction is sent only with a policy version. */
function buildRequest(
  context: SmartRouterContext,
  routeOptions: readonly SmartRouterRouteOption[],
  settings: SmartRouterSettings,
): SmartRouterRequest {
  const policy = settings.smartRouterPolicyVersion;
  const instruction =
    policy && context.latestUserInstruction
      ? capInstruction(context.latestUserInstruction, settings.smartRouterInstructionMaxChars)
      : "";
  return SmartRouterRequestSchema.parse({
    route_options: routeOptions,
    task: { prompt: context.prompt },
    route_selector: {
      router_name: settings.smartRouterName,
      ...(policy
        ? {
            config: {
              smart_router: {
                policy_version: policy,
                ...(instruction ? { latest_user_instruction: instruction } : {}),
              },
            },
          }
        : {}),
    },
  });
}

/**
 * Keep the last `maxChars` characters and at most `maxChars` UTF-8 bytes, dropping
 * whole code points from the front; lone surrogates become U+FFFD.
 */
export function capInstruction(text: string, maxChars: number): string {
  const wellFormed = text.replace(
    /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g,
    "\uFFFD",
  );
  let kept = Array.from(wellFormed).slice(-maxChars);
  while (kept.length > 0 && Buffer.byteLength(kept.join("")) > maxChars) kept = kept.slice(1);
  return kept.join("").trim();
}

/** Route options: exact-string dedupe, capped with each Claude family's newest model first. */
function routeOptionsFor<T>(
  candidates: readonly SmartRouterCandidate<T>[],
  maxRouteOptions: number,
): SmartRouterRouteOption[] {
  const unique = uniqueCandidates(candidates);
  const ordered =
    unique.length <= maxRouteOptions
      ? unique
      : [
          ...CLAUDE_FAMILIES.flatMap((family) => {
            const newest = newestClaudeModel(unique, family);
            return newest ? [newest] : [];
          }),
          ...unique,
        ];
  const seen = new Set<SmartRouterCandidate<T>>();
  const capped: SmartRouterRouteOption[] = [];
  for (const candidate of ordered) {
    if (seen.has(candidate) || capped.length >= maxRouteOptions) continue;
    seen.add(candidate);
    capped.push({ model: candidate.model, harness: candidate.harness });
  }
  return capped;
}

function newestClaudeModel<T>(
  candidates: readonly SmartRouterCandidate<T>[],
  family: (typeof CLAUDE_FAMILIES)[number],
): SmartRouterCandidate<T> | undefined {
  const pattern = new RegExp(`claude-${family}`, "i");
  return candidates
    .filter((candidate) => pattern.test(candidate.model))
    .reduce<SmartRouterCandidate<T> | undefined>(
      (newest, candidate) =>
        !newest ||
        compareVersionTuples(versionTuple(candidate.model), versionTuple(newest.model)) > 0
          ? candidate
          : newest,
      undefined,
    );
}

function uniqueCandidates<T>(
  candidates: readonly SmartRouterCandidate<T>[],
): SmartRouterCandidate<T>[] {
  const seen = new Set<string>();
  return candidates.filter((candidate) => {
    const key = `${candidate.harness}:${candidate.model}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function probeKey<T>(candidates: readonly SmartRouterCandidate<T>[], routerName: string): string {
  return JSON.stringify({
    routerName,
    candidates: candidates
      .map(({ model, harness }) => ({ model, harness }))
      .sort((left, right) =>
        `${left.harness}:${left.model}`.localeCompare(`${right.harness}:${right.model}`),
      ),
  });
}

function profileReason(
  params: SmartRouterParams,
  task: string,
  served: string,
): string | undefined {
  if (params.profiler_status === "unavailable") {
    return task === "High" && served === "High"
      ? "The task could not be assessed, so a high-capability model was selected."
      : undefined;
  }
  if (params.profiler_status !== "ok" || !params.task_profile) return undefined;
  const profile = params.task_profile;
  const table: readonly (readonly [boolean, string])[] = [
    [
      profile.localization_burden === "open_search",
      "This task needs investigation to find what needs attention.",
    ],
    [profile.scope === "cross_cutting", "This task spans several components."],
    [profile.environment_burden === "live_external", "This task depends on live systems or data."],
    [
      profile.reasoning_depth === "open_ended",
      "Solving this task requires exploring possible approaches.",
    ],
    [
      profile.verification_strength === "weak",
      "There is no clear way to check the result of this task.",
    ],
    [profile.scope === "connected", "This task involves several related components."],
    [profile.reasoning_depth === "multi_step", "This task involves several dependent steps."],
    [profile.localization_burden === "bounded_search", "This task needs a focused search."],
  ];
  const match = table.find(([test]) => test)?.[1];
  if (match) return match;
  return profile.localization_burden === "explicit_target" && profile.scope === "localized"
    ? "This task has a clear target and limited scope."
    : undefined;
}

function tierName(value: unknown): string | undefined {
  return typeof value === "string" && value in TIER_RANKS ? value : undefined;
}

/**
 * Strip ANSI sequences, replace control characters with spaces, collapse
 * whitespace, trim, and cut to `limit` characters. Returns undefined when empty.
 */
function sanitizeText(value: unknown, limit: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const cleaned = value
    .replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, "")
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const cut = Array.from(cleaned).slice(0, limit).join("").trim();
  return cut || undefined;
}

function modelIdValue(value: unknown): string | undefined {
  return typeof value === "string" && SMART_ROUTER_EXPLANATION_MODEL_ID_PATTERN.test(value)
    ? value
    : undefined;
}

/** A finite number within the doc-400 magnitude bound, otherwise undefined. */
function finiteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 1e12
    ? value
    : undefined;
}

function nonNegative(value: unknown): number | undefined {
  const number = finiteNumber(value);
  return number !== undefined && number >= 0 ? number : undefined;
}

/** Up to eight score components with well-formed keys and finite values. */
function scoreRecord(value: unknown): Record<string, number> | undefined {
  if (!isRecord(value)) return undefined;
  const entries = Object.entries(value);
  if (entries.length === 0 || entries.length > 8) return undefined;
  const valid = entries.every(
    ([name, item]) =>
      SMART_ROUTER_EXPLANATION_KEY_PATTERN.test(name) && finiteNumber(item) !== undefined,
  );
  return valid ? (Object.fromEntries(entries) as Record<string, number>) : undefined;
}

function parseJsonRecord(text: string): Record<string, unknown> | undefined {
  if (Buffer.byteLength(text) > EXPLANATION_MAX_BYTES) return undefined;
  try {
    const parsed: unknown = JSON.parse(text);
    return isRecord(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

async function invokeSmartRouter(
  client: WorkspaceClient,
  path: string,
  body: unknown,
  options: { readonly headers: Headers; readonly signal: AbortSignal; readonly timeoutMs: number },
): Promise<SmartRouterHttpResponse> {
  const response = await fetchWorkspace(client, path, {
    method: "POST",
    headers: options.headers,
    body: JSON.stringify(body),
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });
  if (!response.ok) {
    await response.arrayBuffer().catch(() => undefined);
    return { status: response.status, headers: response.headers };
  }
  const parsed: unknown = await response.json().catch(() => undefined);
  return { status: response.status, headers: response.headers, body: parsed };
}
