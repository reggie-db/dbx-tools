/**
 * Databricks Smart Router transport, context construction, probing, and turn pinning.
 *
 * @module
 */

import { createHash } from "node:crypto";
import { CacheManager, getExecutionContext, type WorkspaceClient } from "@databricks/appkit";
import { fetchWorkspace } from "@dbx-tools/auth-fetch";
import { isRecord, log, toError } from "@dbx-tools/shared-core";
import {
  ReasoningEffortSchema,
  type ReasoningEffort,
  type ClientProtocol,
} from "@dbx-tools/shared-model";
import {
  SMART_ROUTER_NAME,
  MODEL_GATEWAY_DEFAULTS,
  SmartRouterObservationSchema,
  SmartRouterRequestSchema,
  SmartRouterResponseSchema,
  type ModelTarget,
  type RequestedFeatures,
  type SmartRouterHarness,
  type SmartRouterObservation,
  type SmartRouterRequest,
} from "@dbx-tools/shared-model-gateway";

import { CapabilityProbeCache, type ProbeStore } from "./_probe-cache.ts";
import { normalizeModelContext, type NormalizedModelContext } from "./model-context.ts";
import { resolveRoute } from "./router.ts";

const logger = log.logger("appkit/model-gateway/smart-router");
const ROUTE_CACHE_NAMESPACE = "model-gateway-smart-router";
const ROUTE_POLICY_VERSION = 1;
const PROBE_TASK = "Check whether Smart Router can select an available model.";

/** Runtime settings for Smart Router. */
export interface SmartRouterSettings {
  readonly contextTokenBudget: number;
  readonly probeRefreshIntervalMs: number;
  readonly probeTtlMs: number;
  readonly routeTtlSeconds: number;
  readonly routerName: string;
  readonly timeoutMs: number;
}

/** Defaults shared by gateway, Mastra, and CLI Smart Router callers. */
export const SMART_ROUTER_DEFAULT_SETTINGS: SmartRouterSettings = Object.freeze({
  contextTokenBudget: MODEL_GATEWAY_DEFAULTS.smartRouterContextTokenBudget,
  probeRefreshIntervalMs: MODEL_GATEWAY_DEFAULTS.smartRouterProbeRefreshIntervalMs,
  probeTtlMs: MODEL_GATEWAY_DEFAULTS.smartRouterProbeTtlMs,
  routeTtlSeconds: MODEL_GATEWAY_DEFAULTS.smartRouterRouteTtlSeconds,
  routerName: SMART_ROUTER_NAME,
  timeoutMs: MODEL_GATEWAY_DEFAULTS.smartRouterTimeoutMs,
});

/** One route option associated with the caller-owned value it represents. */
export interface SmartRouterCandidate<T> {
  readonly harness: SmartRouterHarness;
  readonly model: string;
  readonly value: T;
}

/** Result returned after mapping a Databricks route back to a caller-owned value. */
export interface SmartRouterSelection<T> {
  readonly harness: SmartRouterHarness;
  readonly latencyMs: number;
  readonly params?: Readonly<Record<string, unknown>>;
  readonly rationale?: string;
  readonly routeModel: string;
  readonly routerName: string;
  readonly value: T;
}

/** Portable persistence surface for a pinned Smart Router turn. */
export interface SmartRouterStore {
  get(key: string): Promise<unknown>;
  set(key: string, value: SmartRouterObservation, ttlSeconds: number): Promise<void>;
}

/** Result applied to one concrete gateway request. */
export interface SmartRouterResult {
  readonly body: Readonly<Record<string, unknown>>;
  readonly observation: SmartRouterObservation;
  readonly target: ModelTarget;
}

/** Bounded task context extracted from an arbitrary supported input shape. */
export type SmartRouterContext = NormalizedModelContext;

/** Error carrying an HTTP status for Smart Router validation or availability failures. */
export class SmartRouterError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "SmartRouterError";
  }
}

/** AppKit cache adapter; configured Lakebase/Postgres storage remains AppKit-owned. */
export class AppKitSmartRouterStore implements SmartRouterStore {
  async get(key: string): Promise<unknown> {
    const cache = await CacheManager.getInstance();
    return cache.get(cache.generateKey([ROUTE_CACHE_NAMESPACE, ROUTE_POLICY_VERSION], key));
  }

  async set(key: string, value: SmartRouterObservation, ttlSeconds: number): Promise<void> {
    const cache = await CacheManager.getInstance();
    await cache.set(cache.generateKey([ROUTE_CACHE_NAMESPACE, ROUTE_POLICY_VERSION], key), value, {
      ttl: ttlSeconds,
    });
  }
}

/** Optional identity and cancellation inputs for one Smart Router call. */
export interface SmartRouterSelectOptions {
  readonly client?: WorkspaceClient;
  readonly signal?: AbortSignal;
}

type SmartRouterInvoker = (
  client: WorkspaceClient,
  request: SmartRouterRequest,
  signal: AbortSignal,
  timeoutMs: number,
) => Promise<unknown>;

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
  ) {
    this.settings = { ...SMART_ROUTER_DEFAULT_SETTINGS, ...settings };
    this.context = new SmartRouterContextBuilder(this.settings.contextTokenBudget);
    this.probeCache = new CapabilityProbeCache(
      {
        cacheTtlMs: Math.max(this.settings.probeRefreshIntervalMs, this.settings.probeTtlMs) * 2,
        maxEntries: 32,
        positiveTtlMs: this.settings.probeTtlMs,
        refreshIntervalMs: this.settings.probeRefreshIntervalMs,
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
    const task = await this.context.build(input);
    if (!task) throw new SmartRouterError(400, "Smart Router input contains no routable text");
    const client = options.client ?? getExecutionContext().client;
    try {
      const selection = await this.selectTask(task, candidates, { ...options, client });
      this.setProbeValue(candidates, client, true);
      return selection;
    } catch (error) {
      this.setProbeUnavailable(candidates, client);
      throw error;
    }
  }

  /** Return a memoized live capability probe for the active identity and candidate menu. */
  async isEnabled<T>(
    candidates: readonly SmartRouterCandidate<T>[],
    client = getExecutionContext().client,
  ): Promise<boolean> {
    const offered = uniqueCandidates(candidates);
    if (offered.length === 0) return false;
    const key = probeKey(offered, this.settings.routerName);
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
    return this.selectTask(PROBE_TASK, candidates, { client })
      .then(() => true)
      .catch((error) => {
        logger.debug("Smart Router capability probe unavailable", { error: toError(error) });
        return false;
      });
  }

  private setProbeValue<T>(
    candidates: readonly SmartRouterCandidate<T>[],
    client: WorkspaceClient,
    enabled: boolean,
  ): void {
    const offered = uniqueCandidates(candidates);
    if (offered.length === 0) return;
    const key = probeKey(offered, this.settings.routerName);
    this.rememberProbeKey(client, key);
    this.probeCache.set(key, client, enabled);
  }

  private setProbeUnavailable<T>(
    candidates: readonly SmartRouterCandidate<T>[],
    client: WorkspaceClient,
  ): void {
    const offered = uniqueCandidates(candidates);
    const requestedKey = probeKey(offered, this.settings.routerName);
    this.rememberProbeKey(client, requestedKey);
    const keys = this.probeKeys.get(client) ?? new Set([requestedKey]);
    for (const key of keys) {
      this.probeCache.set(key, client, false);
    }
  }

  private rememberProbeKey(client: WorkspaceClient, key: string): void {
    const owner = client;
    let keys = this.probeKeys.get(owner);
    if (!keys) {
      keys = new Set();
      this.probeKeys.set(owner, keys);
    }
    keys.add(key);
  }

  private async selectTask<T>(
    task: string,
    candidates: readonly SmartRouterCandidate<T>[],
    options: SmartRouterSelectOptions,
  ): Promise<SmartRouterSelection<T>> {
    const offered = uniqueCandidates(candidates);
    if (offered.length === 0) {
      throw new SmartRouterError(400, "No compatible system models are available to Smart Router");
    }
    const request = SmartRouterRequestSchema.parse({
      route_options: offered.map(({ model, harness }) => ({ model, harness })),
      task: { prompt: task },
      route_selector: { router_name: this.settings.routerName },
    });
    const client = options.client ?? getExecutionContext().client;
    const signal = options.signal ?? new AbortController().signal;
    const startedAt = Date.now();
    const response = SmartRouterResponseSchema.parse(
      await this.invoke(client, request, signal, this.settings.timeoutMs),
    );
    const selection = response.route_selection[0]!;
    const selected = offered.find(
      (candidate) =>
        normalizeRouteModel(candidate.model) ===
          normalizeRouteModel(selection.route_option.model) &&
        (!selection.route_option.harness || candidate.harness === selection.route_option.harness),
    );
    if (!selected) {
      throw new SmartRouterError(
        502,
        `Smart Router selected an unsupported model: ${selection.route_option.model}`,
      );
    }
    return {
      value: selected.value,
      routeModel: selection.route_option.model,
      harness: selected.harness,
      routerName: this.settings.routerName,
      latencyMs: Date.now() - startedAt,
      ...(response.rationale ? { rationale: response.rationale } : {}),
      ...(selection.params ? { params: selection.params } : {}),
    };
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
    return (await this.analyze(input)).task;
  }

  /** Return bounded task text plus logical-turn metadata used for pinning. */
  analyze(input: unknown): Promise<SmartRouterContext> {
    return normalizeModelContext(input, { tokenLimit: this.tokenBudget });
  }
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
    this.settings = { ...SMART_ROUTER_DEFAULT_SETTINGS, ...settings };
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

  /** Resolve one virtual smart-router request to a concrete compatible target. */
  async resolve(input: {
    readonly body: Readonly<Record<string, unknown>>;
    readonly features: RequestedFeatures;
    readonly headers: Headers;
    readonly preferSystemModels: boolean;
    readonly protocol: Exclude<ClientProtocol, "openai-embeddings">;
    readonly signal: AbortSignal;
    readonly targets: readonly ModelTarget[];
  }): Promise<SmartRouterResult> {
    const harness: SmartRouterHarness =
      input.protocol === "anthropic-messages" ? "claude" : "codex";
    const explicitReasoningEffort = requestedReasoningEffort(input.body);
    const eligibleTargets = input.targets.filter((target) =>
      isEligibleTarget(
        target,
        { ...input, originator: input.headers.get("originator") ?? undefined },
        explicitReasoningEffort,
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
    if (!context.task) {
      throw new SmartRouterError(400, "Smart Router request contains no task text");
    }
    const key = smartRouterTurnKey(context.logicalTurn, candidates, {
      harness,
      protocol: input.protocol,
      features: input.features,
      ...(explicitReasoningEffort ? { explicitReasoningEffort } : {}),
    });
    const cached = context.continuation ? await this.readCached(key, eligibleTargets) : undefined;
    if (cached) {
      return {
        target: eligibleTargets.find((target) => target.id === cached.selectedModel)!,
        body: input.body,
        observation: { ...cached, source: "cache" },
      };
    }

    const selected = await this.service.select(context.task, candidates, {
      signal: input.signal,
      ...(this.client ? { client: this.client } : {}),
    });
    const target = selected.value;
    const observation = SmartRouterObservationSchema.parse({
      selectedModel: target.id,
      routeModel: selected.routeModel,
      harness: selected.harness,
      routerName: selected.routerName,
      source: "router",
      latencyMs: selected.latencyMs,
      ...(selected.rationale ? { rationale: selected.rationale } : {}),
      ...(selected.params ? { params: selected.params } : {}),
    });
    await this.writeCached(key, observation);
    logger.debug("selected Smart Router model", {
      candidateCount: candidates.length,
      harness,
      latencyMs: observation.latencyMs,
      model: observation.selectedModel,
      routeModel: observation.routeModel,
      routerName: observation.routerName,
    });
    return { target, body: input.body, observation };
  }

  private async readCached(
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
      logger.debug("Smart Router cache read failed", { error: toError(error) });
      return undefined;
    }
  }

  private async writeCached(key: string, observation: SmartRouterObservation): Promise<void> {
    try {
      await this.store.set(key, observation, this.settings.routeTtlSeconds);
    } catch (error) {
      logger.debug("Smart Router cache write failed", { error: toError(error) });
    }
  }
}

/** Stable logical-turn key shared by initial requests and tool continuations. */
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

function isEligibleTarget(
  target: ModelTarget,
  input: {
    readonly features: RequestedFeatures;
    readonly originator?: string;
    readonly preferSystemModels: boolean;
    readonly protocol: Exclude<ClientProtocol, "openai-embeddings">;
  },
  explicitReasoningEffort: ReasoningEffort | undefined,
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
  if (
    explicitReasoningEffort &&
    explicitReasoningEffort !== "none" &&
    !target.reasoningEfforts.includes(explicitReasoningEffort)
  ) {
    return false;
  }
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

function requestedReasoningEffort(
  body: Readonly<Record<string, unknown>>,
): ReasoningEffort | undefined {
  const reasoning = isRecord(body.reasoning) ? body.reasoning : undefined;
  const outputConfig = isRecord(body.output_config) ? body.output_config : undefined;
  const raw = body.reasoning_effort ?? reasoning?.effort ?? outputConfig?.effort;
  if (raw === undefined || raw === null) return undefined;
  const normalized = String(raw).trim().toLowerCase().replaceAll("_", "-");
  const parsed = ReasoningEffortSchema.safeParse(
    normalized === "extra-high" ? "xhigh" : normalized,
  );
  if (!parsed.success) {
    throw new SmartRouterError(400, `Unsupported Smart Router reasoning effort: ${String(raw)}`);
  }
  return parsed.data;
}

function uniqueCandidates<T>(
  candidates: readonly SmartRouterCandidate<T>[],
): SmartRouterCandidate<T>[] {
  const seen = new Set<string>();
  return candidates.filter((candidate) => {
    const key = `${candidate.harness}:${normalizeRouteModel(candidate.model)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function normalizeRouteModel(model: string): string {
  let normalized = model.trim().toLowerCase().split("/").at(-1) ?? "";
  for (const prefix of ["databricks-", "system.ai."] as const) {
    if (normalized.startsWith(prefix)) {
      normalized = normalized.slice(prefix.length);
      break;
    }
  }
  return normalized;
}

function probeKey<T>(candidates: readonly SmartRouterCandidate<T>[], routerName: string): string {
  return JSON.stringify({
    routerName,
    candidates: candidates
      .map(({ model, harness }) => ({ model: normalizeRouteModel(model), harness }))
      .sort((left, right) =>
        `${left.harness}:${left.model}`.localeCompare(`${right.harness}:${right.model}`),
      ),
  });
}

async function invokeSmartRouter(
  client: WorkspaceClient,
  body: SmartRouterRequest,
  signal: AbortSignal,
  timeoutMs: number,
): Promise<unknown> {
  const headers = new Headers({ "content-type": "application/json" });
  const combinedSignal = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]);
  const response = await fetchWorkspace(client, "/ai-gateway/routing/v1/routes:select", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: combinedSignal,
  });
  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).trim().slice(0, 500);
    throw new SmartRouterError(
      response.status === 404 ? 404 : 503,
      `Databricks Smart Router failed with HTTP ${response.status}${detail ? `: ${detail}` : ""}`,
    );
  }
  return response.json();
}
