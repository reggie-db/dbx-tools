/**
 * AI Decide routing owner: selection, session affinity, upgrade floors, failover
 * ordering, fail-open, and decision records for the gateway and Mastra.
 *
 * @module
 */

import { randomUUID } from "node:crypto";
import type { TierDefinition } from "@dbx-tools/dbx-model-catalog/browser";
import {
  AiDecideActivityTracker,
  AiDecideError,
  classifyModelFailure,
  selectWithAiDecide,
  selection as modelSelection,
  type AiDecideCandidate,
  type AiDecideInvoker,
  type AiDecideRequirements,
  type AiDecideSelection,
} from "@dbx-tools/model";
import { errorUtils, log, toError } from "@dbx-tools/shared-core";
import {
  AI_DECIDE_AUTO_TIER,
  AI_DECIDE_SERVICE_ID,
  AiDecideObservationSchema,
  AiDecideTierSchema,
  type AiDecideObservation,
  type AiDecideTier,
  type ReasoningEffort,
  type ServingEndpointSummary,
} from "@dbx-tools/shared-model";
import {
  aIDecide,
  MODEL_GATEWAY_DEFAULTS,
  type ResolvedModelGatewayOptions,
} from "@dbx-tools/shared-model-gateway";
import type { ModelMessage } from "ai";
import { z } from "zod";

import { CapabilityProbeCache, type ProbeStore } from "./_probe-cache.ts";
import { type RouterObserver } from "./_router-events.ts";
import { estimateContextTokens } from "./model-context.ts";
import { rotateProfiles } from "./profile-fallback.ts";
import {
  principalIdentity,
  RouteRecordCache,
  type RouteStore,
  type GatewayIdentity,
  type RoutingSession,
} from "./route-affinity.ts";

const logger = log.logger("model-runtime/ai-decide");
const PROBE_KEY = AI_DECIDE_SERVICE_ID;
const ROUTER = "ai-decide" as const;

/** Settings this service reads, all owned by the gateway option schema. */
const AI_DECIDE_SETTING_KEYS = [
  "aiDecideAffinity",
  "aiDecideSubagentScope",
  "aiDecideTimeoutMs",
  "aiDecideMaxCandidates",
  "aiDecideFailOpen",
  "aiDecideProbabilityMargin",
  "aiDecideConfidenceThreshold",
  "aiDecideSessionTtlMs",
  "aiDecideSessionMaxEntries",
  "aiDecideDecisionTtlMs",
  "aiDecideDecisionMaxEntries",
  "aiDecideDecisionsPerSession",
  "routerProbeTtlMs",
  "routerProbeRefreshMs",
  "routerProbeNegativeTtlMs",
] as const satisfies readonly (keyof ResolvedModelGatewayOptions)[];

/** Resolved AI Decide settings owned by the gateway option schema. */
export type AiDecideSettings = Pick<
  ResolvedModelGatewayOptions,
  (typeof AI_DECIDE_SETTING_KEYS)[number]
>;

/** Explicit overrides of {@link AiDecideSettings}; absent keys use the option defaults. */
export type AiDecideRouterOptions = Partial<AiDecideSettings>;

const AiDecideSessionRecordSchema = z
  .object({
    affinities: z
      .array(aIDecide.AiDecideAffinitySchema)
      .describe("Sticky routing per tier, at most one entry each."),
    upgrade: aIDecide.AiDecideUpgradeSchema.optional().describe(
      "Capability floor requested for this session.",
    ),
    ladders: z
      .array(
        z
          .object({
            tier: AiDecideTierSchema.describe("Tier whose candidates were last offered."),
            rungs: z
              .array(modelSelection.CapabilityRungSchema)
              .describe("Measured candidate levels from the last routing call."),
          })
          .strict(),
      )
      .describe("Measured capability ladders per tier, used to target upgrades."),
  })
  .strict()
  .describe("Routing state retained for one session.");

type AiDecideSessionRecord = z.infer<typeof AiDecideSessionRecordSchema>;

const DecisionIndexSchema = z
  .object({
    decisionIds: z
      .array(z.string().uuid())
      .describe("Decision identifiers for one session, newest first."),
  })
  .strict()
  .describe("Retained decisions for one session.");

const EMPTY_SESSION: AiDecideSessionRecord = Object.freeze({ affinities: [], ladders: [] });

/** Dependencies that tests and hosts may inject. */
export interface AiDecideRouterDependencies {
  readonly invoke?: AiDecideInvoker;
  readonly now?: () => number;
  /** Optional shared-level stores; omitted levels use in-memory stores. */
  readonly stores?: {
    readonly probe?: ProbeStore;
    readonly session?: RouteStore;
  };
}

/** One candidate the router may try, in order, for the request. */
export type AiDecideRankedRoute = Pick<AiDecideSelection, "endpoint" | "route" | "reasoningEffort">;

/** Inputs for one routed selection; every candidate is already compatible with the request. */
export interface AiDecideRouteInput {
  readonly tier: AiDecideTier;
  /** Ordered workspace profiles; the first identity scopes records and is probed first. */
  readonly clients: readonly GatewayIdentity[];
  readonly session?: RoutingSession;
  /** The request carries encrypted agent messages that AI Decide cannot read. */
  readonly unreadableAgentMessages?: boolean;
  readonly messages: readonly ModelMessage[];
  readonly expectedOutputTokens?: number;
  readonly candidates: readonly AiDecideCandidate[];
  readonly guidanceCandidates?: readonly AiDecideCandidate[];
  readonly tierDefinitions?: readonly TierDefinition[];
  readonly requirements?: AiDecideRequirements;
  /** False while an endpoint is cooling down; defaults to available. */
  readonly available?: (endpointName: string) => boolean;
  /** Estimated input tokens; defaults to the serialized message size. */
  readonly contextTokens?: number;
  /** Endpoint names that failed earlier in this request. */
  readonly exclude?: readonly string[];
  /** Ignore session reuse and decide again after a failure. */
  readonly replan?: boolean;
  /** Fail-open candidate used when the decision fails and fail-open is enabled. */
  readonly fallback?: () => Promise<AiDecideCandidate | undefined>;
  readonly signal?: AbortSignal;
  readonly observer?: RouterObserver;
  readonly validateSelection?: (selection: AiDecideSelection) => boolean | Promise<boolean>;
}

/** Ranked try order plus the observable decision for the chosen route. */
export interface AiDecideRouteResult {
  readonly ranked: readonly AiDecideRankedRoute[];
  readonly observation: AiDecideObservation;
}

/** Inputs for rewriting a session's affinity after a failover. */
export interface AiDecideCommitInput {
  readonly clients: readonly GatewayIdentity[];
  readonly session: RoutingSession;
  readonly tier: AiDecideTier;
  readonly endpoint: ServingEndpointSummary;
  readonly reasoningEffort?: ReasoningEffort;
  readonly observation: AiDecideObservation;
}

/**
 * Owns AI Decide routing for every virtual and concrete model. Decision records are
 * process-local and owner-scoped; they never reach shared route stores.
 */
export class AiDecideRouterService {
  /** Process-local upstream attempt evidence; the gateway calls `activity.record` per attempt. */
  readonly activity: AiDecideActivityTracker;
  private readonly settings: AiDecideSettings;
  private readonly invoke?: AiDecideInvoker;
  private readonly now: () => number;
  private readonly sessions: RouteRecordCache<AiDecideSessionRecord>;
  private readonly decisions: RouteRecordCache<AiDecideObservation>;
  private readonly decisionIndex: RouteRecordCache<z.infer<typeof DecisionIndexSchema>>;
  private readonly probeCache: CapabilityProbeCache;
  private readonly healthyProfiles = new Map<string, number>();

  constructor(options: AiDecideRouterOptions = {}, dependencies: AiDecideRouterDependencies = {}) {
    const settings: Record<string, unknown> = { ...MODEL_GATEWAY_DEFAULTS };
    for (const key of AI_DECIDE_SETTING_KEYS) {
      if (options[key] !== undefined) settings[key] = options[key];
    }
    this.settings = settings as AiDecideSettings;
    this.invoke = dependencies.invoke;
    this.now = dependencies.now ?? Date.now;
    const s = this.settings;
    this.activity = new AiDecideActivityTracker(undefined, this.now);
    this.sessions = new RouteRecordCache({
      namespace: "ai-decide-session",
      version: 1,
      schema: AiDecideSessionRecordSchema,
      ttlMs: s.aiDecideSessionTtlMs,
      ...(s.aiDecideSessionMaxEntries !== undefined
        ? { maxEntries: s.aiDecideSessionMaxEntries }
        : {}),
      shared: true,
      ...(dependencies.stores?.session ? { store: dependencies.stores.session } : {}),
      now: this.now,
    });
    this.decisions = new RouteRecordCache({
      namespace: "ai-decide-decision",
      version: 1,
      schema: AiDecideObservationSchema,
      ttlMs: s.aiDecideDecisionTtlMs,
      ...(s.aiDecideDecisionMaxEntries !== undefined
        ? { maxEntries: s.aiDecideDecisionMaxEntries }
        : {}),
      shared: false,
      now: this.now,
    });
    this.decisionIndex = new RouteRecordCache({
      namespace: "ai-decide-decision-index",
      version: 1,
      schema: DecisionIndexSchema,
      ttlMs: s.aiDecideDecisionTtlMs,
      ...(s.aiDecideDecisionMaxEntries !== undefined
        ? { maxEntries: s.aiDecideDecisionMaxEntries }
        : {}),
      shared: false,
      now: this.now,
    });
    this.probeCache = new CapabilityProbeCache(
      {
        cacheTtlMs: Math.max(s.routerProbeRefreshMs, s.routerProbeTtlMs) * 2,
        maxEntries: 1,
        positiveTtlMs: s.routerProbeTtlMs,
        negativeTtlMs: s.routerProbeNegativeTtlMs,
        refreshIntervalMs: s.routerProbeRefreshMs,
        waitForLoadPersistence: true,
      },
      dependencies.stores?.probe,
    );
  }

  /** Record one completed upstream attempt against a concrete endpoint name. */
  record(model: string, status: number): void {
    this.activity.record(model, status);
  }

  /** Probe and memoize whether the active workspace identity can call AI Decide. */
  async isEnabled(
    candidates: readonly AiDecideCandidate[],
    client: GatewayIdentity | undefined = undefined,
  ): Promise<boolean> {
    if (new Set(candidates.map(({ endpoint }) => endpoint.name)).size < 2) return false;
    const workspaceClient = client;
    if (!workspaceClient) return false;
    return this.probeCache.get(PROBE_KEY, workspaceClient, () =>
      selectWithAiDecide(
        {
          client: workspaceClient.client,
          context: {
            messages: [
              {
                role: "user",
                content:
                  "Choose the lowest-latency sufficient model for a one-sentence factual answer.",
              },
            ],
            estimatedInputTokens: 1,
          },
          candidates,
          tier: AI_DECIDE_AUTO_TIER,
          timeoutMs: this.settings.aiDecideTimeoutMs,
          maxCandidates: this.settings.aiDecideMaxCandidates,
        },
        this.invoke ? { invoke: this.invoke, now: this.now } : { now: this.now },
      )
        .then(() => true)
        .catch((error: unknown) => {
          logger.debug("AI Decide capability probe unavailable", { error: toError(error) });
          return false;
        }),
    );
  }

  /**
   * Choose the ordered routes for one request: reuse session affinity when allowed,
   * otherwise decide once across the profile list, and fail open when configured.
   */
  async route(input: AiDecideRouteInput): Promise<AiDecideRouteResult> {
    const principal = input.clients[0];
    if (!principal) throw new AiDecideError(400, "AI Decide routing requires a workspace client");
    const mode = this.settings.aiDecideAffinity;
    const sessionKey = this.recordKey(input.session);
    const record =
      sessionKey !== undefined ? await this.sessions.get(sessionKey, principal) : undefined;
    const affinity = record?.affinities.find((item) => item.tier === input.tier);
    const floor = activeFloor(record?.upgrade, input.tier, mode, input.session?.turn);
    const exclude = new Set(input.exclude ?? []);
    const available = input.available ?? (() => true);
    const contextTokens = input.contextTokens ?? estimateContextTokens(input.messages);
    const forced = input.requirements?.requiresForcedToolChoice === true;
    const pool = input.candidates.filter(
      ({ endpoint }) =>
        !(forced && rejectsForcedToolChoice(endpoint)) &&
        !exclude.has(endpoint.name) &&
        available(endpoint.name) &&
        (!floor || modelSelection.upgradeAllows(floor, modelSelection.capabilityRung(endpoint))),
    );

    if (input.session && affinity && !input.replan && mode !== "request") {
      const reused = pool.find(
        ({ endpoint, route }) =>
          endpoint.name === affinity.model && route.id === affinity.observation.route,
      );
      if (
        reused &&
        modelSelection.contextFits(reused.endpoint, contextTokens) &&
        (mode === "session" || affinity.turn === input.session.turn)
      ) {
        return this.reuse({
          input,
          principal,
          affinity,
          reused,
          pool,
          contextTokens,
        });
      }
    }

    const startedAt = this.now();
    const pendingFloor =
      record?.upgrade?.status === "pending" && floor ? record.upgrade : undefined;
    const source = pendingFloor ? "upgrade" : input.replan ? "replan" : "router";
    try {
      if (pool.length === 0) {
        throw new AiDecideError(
          503,
          forced
            ? "No AI Decide candidate is available for this request; it forces a tool call and every remaining model rejects or ignores a forced tool choice"
            : "No AI Decide candidate is available for this request",
        );
      }
      const fitting = pool.filter(({ endpoint }) =>
        modelSelection.contextFits(endpoint, contextTokens),
      );
      const menu = fitting.length > 0 ? fitting : pool;
      const deferred = pool.filter((candidate) => !menu.includes(candidate));
      const offered = menu.map((candidate) => {
        const snapshot = this.activity.snapshot(candidate.endpoint.name);
        return snapshot ? { ...candidate, recentActivity: snapshot } : candidate;
      });
      const identity = await principalIdentity(principal);
      const start = this.healthyProfiles.get(identity) ?? 0;
      const validateSelection = async (selection: AiDecideSelection): Promise<boolean> =>
        pool.some(
          ({ endpoint, route }) =>
            endpoint.name === selection.endpoint.name && route.id === selection.route.id,
        ) && (input.validateSelection ? await input.validateSelection(selection) : true);
      const context = {
        messages: [...input.messages],
        estimatedInputTokens: contextTokens,
        inputUpperBoundTokens: contextTokens,
        ...requestFlags(input),
        ...(input.expectedOutputTokens !== undefined
          ? { expectedOutputTokens: input.expectedOutputTokens }
          : {}),
        ...(affinity
          ? {
              currentModel: affinity.model,
              ...(affinity.reasoningEffort
                ? { currentReasoningEffort: affinity.reasoningEffort }
                : {}),
            }
          : {}),
      };
      let attempt = 0;
      const { value: selection, index } = await rotateProfiles(
        input.clients,
        async (client, profileIndex, signal, remainingMs) => {
          attempt += 1;
          const attemptNumber = attempt;
          const attemptStarted = this.now();
          input.observer?.started?.({ router: ROUTER, profileIndex, attempt: attemptNumber });
          try {
            const selected = await selectWithAiDecide(
              {
                client: client.client,
                context,
                candidates: offered,
                tier: input.tier,
                ...(input.tierDefinitions ? { tierDefinitions: input.tierDefinitions } : {}),
                ...(input.guidanceCandidates
                  ? { guidanceCandidates: input.guidanceCandidates }
                  : {}),
                ...(input.requirements ? { requirements: input.requirements } : {}),
                uncertaintyPolicy: {
                  probabilityMargin: this.settings.aiDecideProbabilityMargin,
                  confidenceThreshold: this.settings.aiDecideConfidenceThreshold,
                },
                signal,
                timeoutMs: remainingMs,
                maxCandidates: this.settings.aiDecideMaxCandidates,
                validateSelection,
              },
              this.invoke ? { invoke: this.invoke, now: this.now } : { now: this.now },
            );
            input.observer?.completed?.({
              router: ROUTER,
              profileIndex,
              attempt: attemptNumber,
              durationMs: Math.max(0, this.now() - attemptStarted),
            });
            return selected;
          } catch (error) {
            input.observer?.completed?.({
              router: ROUTER,
              profileIndex,
              attempt: attemptNumber,
              durationMs: Math.max(0, this.now() - attemptStarted),
              ...(error instanceof AiDecideError ? { status: error.status } : {}),
              errorCategory:
                classifyModelFailure(
                  error instanceof AiDecideError ? error.status : undefined,
                  error,
                ) ?? "internal",
            });
            throw error;
          }
        },
        {
          start,
          timeoutMs: this.settings.aiDecideTimeoutMs,
          ...(input.signal ? { signal: input.signal } : {}),
          retryable: canRetryDecision,
          now: this.now,
        },
      );
      this.healthyProfiles.set(identity, index);
      this.probeCache.set(PROBE_KEY, input.clients[index]!, true);
      const decisionId = randomUUID();
      const observation: AiDecideObservation = {
        ...selection.observation,
        ...requestFlags(input),
        decisionId,
        decidedAt: new Date(this.now()).toISOString(),
        source,
      };
      const chain = [selection, ...(selection.alternatives ?? [])].map(
        ({ endpoint, route, reasoningEffort }) => ({
          endpoint,
          route,
          ...(reasoningEffort ? { reasoningEffort } : {}),
        }),
      );
      const ranked = dedupeRoutes([
        ...chain,
        ...deferred.map(({ endpoint, route }) => ({ endpoint, route })),
      ]);
      await this.remember({
        input,
        principal,
        observation,
        decision: {
          endpoint: selection.endpoint,
          reasoningEffort: selection.reasoningEffort,
          pendingFloor: pendingFloor !== undefined,
        },
      });
      return { ranked, observation };
    } catch (error) {
      if (input.signal?.aborted) throw error;
      if (!this.settings.aiDecideFailOpen || !input.fallback) throw error;
      const candidate = await input.fallback();
      if (!candidate || (forced && rejectsForcedToolChoice(candidate.endpoint))) throw error;
      const observation = AiDecideObservationSchema.parse({
        tier: input.tier,
        ...requestFlags(input),
        selectedModel: candidate.endpoint.name,
        route: candidate.route.id,
        decisionId: randomUUID(),
        decidedAt: new Date(this.now()).toISOString(),
        source: "fallback",
        preparationMs: 0,
        routerMs: Math.max(0, this.now() - startedAt),
      });
      logger.debug("AI Decide failed open", { error: toError(error) });
      await this.remember({ input, principal, observation });
      return {
        ranked: [{ endpoint: candidate.endpoint, route: candidate.route }],
        observation,
      };
    }
  }

  /** Rewrite a session's affinity after a failover chose a different route. */
  async commit(input: AiDecideCommitInput): Promise<void> {
    const principal = input.clients[0];
    if (!principal) throw new AiDecideError(400, "AI Decide routing requires a workspace client");
    const next = affinityFor(input, this.now());
    await this.updateSession(this.recordKey(input.session)!, principal, (current) => ({
      ...current,
      affinities: upsertAffinity(current.affinities, next),
    }));
  }

  /**
   * Request an upward-only floor for a session's routed tier. The next routed request
   * excludes the current model and requires a strictly higher measured level.
   * Under `agent` subagent scope the floor applies to the lead alone, or to the one
   * subagent named by `agent`; under `session` scope it applies to the whole session.
   */
  async requestUpgrade(
    clients: readonly GatewayIdentity[],
    sessionKey: string,
    input: { readonly reason: string },
    agent?: string,
  ): Promise<aIDecide.AiDecideUpgrade> {
    const principal = clients[0];
    if (!principal) throw new AiDecideError(400, "AI Decide upgrades require a workspace client");
    const parsed = aIDecide.AiDecideUpgradeInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new AiDecideError(400, parsed.error.issues[0]?.message ?? "Invalid upgrade request");
    }
    const key = this.recordKey({ key: sessionKey, agent })!;
    const record = await this.sessions.get(key, principal);
    const affinity = latestAffinity(record?.affinities);
    if (!record || !affinity) {
      throw new AiDecideError(
        409,
        "A model upgrade requires an existing AI Decide-routed session.",
      );
    }
    if (record.upgrade?.turn === affinity.turn) {
      throw new AiDecideError(409, "A model upgrade was already requested for this turn.");
    }
    const rungs = record.ladders.find((ladder) => ladder.tier === affinity.tier)?.rungs ?? [];
    const currentRung: modelSelection.CapabilityRung = rungs.find(
      (rung) => rung.name === affinity.model,
    ) ?? { name: affinity.model };
    const target = modelSelection.upgradeTarget(currentRung, rungs);
    if (target === undefined) {
      throw new AiDecideError(
        409,
        "No stronger measured route is available: the current model is in the highest capability tier or lacks comparable evidence.",
      );
    }
    const upgrade = aIDecide.AiDecideUpgradeSchema.parse({
      reason: parsed.data.reason,
      tier: affinity.tier,
      fromModel: affinity.model,
      minimumLevel: target,
      turn: affinity.turn,
      status: "pending",
      requestedAt: this.now(),
    });
    await this.updateSession(key, principal, (current) => ({ ...current, upgrade }));
    return upgrade;
  }

  /** Retained decision record, scoped to the calling principal. */
  async decision(
    clients: readonly GatewayIdentity[],
    decisionId: string,
  ): Promise<AiDecideObservation | undefined> {
    const principal = clients[0];
    if (!principal) return undefined;
    return this.decisions.get(decisionId, principal);
  }

  /** Routing state for one session, or one of its subagents, scoped to the calling principal. */
  async session(
    clients: readonly GatewayIdentity[],
    sessionKey: string,
    agent?: string,
  ): Promise<aIDecide.AiDecideSessionResponse | undefined> {
    const principal = clients[0];
    if (!principal) return undefined;
    const key = this.recordKey({ key: sessionKey, agent })!;
    const record = await this.sessions.get(key, principal);
    const index = await this.decisionIndex.get(key, principal);
    const decisions = (
      await Promise.all((index?.decisionIds ?? []).map((id) => this.decisions.get(id, principal)))
    ).filter((decision): decision is AiDecideObservation => decision !== undefined);
    if (!record && decisions.length === 0) return undefined;
    return aIDecide.AiDecideSessionResponseSchema.parse({
      session: sessionKey,
      ...(key !== sessionKey ? { agent } : {}),
      affinities: record?.affinities ?? [],
      ...(record?.upgrade ? { upgrade: record.upgrade } : {}),
      decisions,
    });
  }

  /** Stop process-local caches after their active refreshes settle. */
  dispose(): void {
    this.probeCache.dispose();
    this.sessions.dispose();
    this.decisions.dispose();
    this.decisionIndex.dispose();
  }

  /** Record key for one conversation: the session, or a subagent of it under `agent` scope. */
  private recordKey(
    session: { readonly key: string; readonly agent?: string | undefined } | undefined,
  ): string | undefined {
    if (!session) return undefined;
    const { key, agent } = session;
    return agent && agent !== key && this.settings.aiDecideSubagentScope === "agent"
      ? JSON.stringify(["agent", key, agent])
      : key;
  }

  private async reuse(args: {
    readonly input: AiDecideRouteInput;
    readonly principal: GatewayIdentity;
    readonly affinity: aIDecide.AiDecideAffinity;
    readonly reused: AiDecideCandidate;
    readonly pool: readonly AiDecideCandidate[];
    readonly contextTokens: number;
  }): Promise<AiDecideRouteResult> {
    const { input, principal, affinity, reused, pool, contextTokens } = args;
    const session = input.session!;
    const key = this.recordKey(session)!;
    const origin = affinity.observation.decisionId
      ? await this.decisions.get(affinity.observation.decisionId, principal)
      : undefined;
    const observation: AiDecideObservation = {
      ...affinity.observation,
      // The reused decision may come from another agent of this session.
      subagent: undefined,
      unreadableAgentMessages: undefined,
      ...requestFlags(input),
      tier: input.tier,
      decisionId: randomUUID(),
      decidedAt: new Date(this.now()).toISOString(),
      source: "affinity",
      ...(origin?.presented ? { presented: origin.presented } : {}),
    };
    const retained = (affinity.observation.alternatives ?? []).flatMap((alternative) => {
      const match = pool.find(
        ({ endpoint, route }) =>
          endpoint.name === alternative.selectedModel && route.id === alternative.route,
      );
      return match
        ? [
            {
              endpoint: match.endpoint,
              route: match.route,
              ...(alternative.reasoningEffort
                ? { reasoningEffort: alternative.reasoningEffort }
                : {}),
            },
          ]
        : [];
    });
    const ranked = fittingFirst(
      dedupeRoutes([
        {
          endpoint: reused.endpoint,
          route: reused.route,
          ...(affinity.reasoningEffort ? { reasoningEffort: affinity.reasoningEffort } : {}),
        },
        ...retained,
      ]),
      contextTokens,
    );
    const next = { ...affinity, turn: session.turn, updatedAt: this.now() };
    await this.updateSession(key, principal, (current) => ({
      ...current,
      affinities: upsertAffinity(current.affinities, next),
    }));
    await this.recordDecision(key, principal, observation);
    return { ranked, observation };
  }

  /** Persist the decision record, the session index and the session's affinity and floor state. */
  private async remember(args: {
    readonly input: AiDecideRouteInput;
    readonly principal: GatewayIdentity;
    readonly observation: AiDecideObservation;
    readonly decision?: {
      readonly endpoint: ServingEndpointSummary;
      readonly reasoningEffort?: ReasoningEffort;
      readonly pendingFloor: boolean;
    };
  }): Promise<void> {
    const { input, principal, observation, decision } = args;
    await this.recordDecision(this.recordKey(input.session), principal, observation);
    if (!input.session || !decision) return;
    const session = input.session;
    const rungs = measuredRungs(input.candidates);
    const next = affinityFor(
      {
        clients: input.clients,
        session,
        tier: input.tier,
        endpoint: decision.endpoint,
        ...(decision.reasoningEffort ? { reasoningEffort: decision.reasoningEffort } : {}),
        observation,
      },
      this.now(),
    );
    await this.updateSession(this.recordKey(session)!, principal, (current) => ({
      affinities: upsertAffinity(current.affinities, next),
      ladders: upsertLadder(current.ladders, input.tier, rungs),
      ...(current.upgrade
        ? {
            upgrade:
              decision.pendingFloor && current.upgrade.status === "pending"
                ? { ...current.upgrade, status: "applied" as const }
                : current.upgrade,
          }
        : {}),
    }));
  }

  private async recordDecision(
    sessionKey: string | undefined,
    principal: GatewayIdentity,
    observation: AiDecideObservation,
  ): Promise<void> {
    const ttlMs = this.settings.aiDecideDecisionTtlMs;
    await this.decisions.set(observation.decisionId!, principal, observation, ttlMs);
    if (sessionKey === undefined) return;
    const current = (await this.decisionIndex.get(sessionKey, principal))?.decisionIds ?? [];
    await this.decisionIndex.set(
      sessionKey,
      principal,
      {
        decisionIds: [observation.decisionId!, ...current].slice(
          0,
          this.settings.aiDecideDecisionsPerSession,
        ),
      },
      ttlMs,
    );
  }

  private async updateSession(
    sessionKey: string,
    principal: GatewayIdentity,
    mutate: (current: AiDecideSessionRecord) => AiDecideSessionRecord,
  ): Promise<void> {
    const current = (await this.sessions.get(sessionKey, principal)) ?? EMPTY_SESSION;
    await this.sessions.set(
      sessionKey,
      principal,
      mutate(current),
      this.settings.aiDecideSessionTtlMs,
    );
  }
}

/** Attach one caller-owned route to every endpoint for availability probing. */
export function aiDecideCandidates(
  endpoints: readonly AiDecideCandidate["endpoint"][],
  routeId: string,
  routeDescription: string,
): AiDecideCandidate[] {
  return endpoints.map((endpoint) => ({
    endpoint,
    route: { id: routeId, description: routeDescription },
  }));
}

/** Floor that applies to this request: pending always, applied when the mode keeps it. */
function activeFloor(
  upgrade: aIDecide.AiDecideUpgrade | undefined,
  tier: AiDecideTier,
  mode: AiDecideSettings["aiDecideAffinity"],
  turn: string | undefined,
): modelSelection.ModelUpgradeFloor | undefined {
  if (!upgrade || upgrade.tier !== tier) return undefined;
  if (upgrade.status === "pending") return upgrade;
  if (mode === "session" || (mode === "turn" && upgrade.turn === turn)) return upgrade;
  return undefined;
}

function affinityFor(input: AiDecideCommitInput, updatedAt: number): aIDecide.AiDecideAffinity {
  const { presented: _presented, ...observation } = input.observation;
  return {
    tier: input.tier,
    model: input.endpoint.name,
    ...(input.reasoningEffort ? { reasoningEffort: input.reasoningEffort } : {}),
    turn: input.session.turn,
    observation,
    updatedAt,
  };
}

function upsertAffinity(
  affinities: readonly aIDecide.AiDecideAffinity[],
  next: aIDecide.AiDecideAffinity,
): aIDecide.AiDecideAffinity[] {
  return [...affinities.filter((item) => item.tier !== next.tier), next];
}

function upsertLadder(
  ladders: AiDecideSessionRecord["ladders"],
  tier: AiDecideTier,
  rungs: readonly modelSelection.CapabilityRung[],
): AiDecideSessionRecord["ladders"] {
  return [...ladders.filter((ladder) => ladder.tier !== tier), { tier, rungs: [...rungs] }];
}

function measuredRungs(candidates: readonly AiDecideCandidate[]): modelSelection.CapabilityRung[] {
  const byName = new Map<string, modelSelection.CapabilityRung>();
  for (const candidate of candidates) {
    const rung = modelSelection.capabilityRung(candidate.endpoint);
    if (rung.level !== undefined) byName.set(rung.name, rung);
  }
  return [...byName.values()];
}

function latestAffinity(
  affinities: readonly aIDecide.AiDecideAffinity[] | undefined,
): aIDecide.AiDecideAffinity | undefined {
  return [...(affinities ?? [])].sort((left, right) => right.updatedAt - left.updatedAt)[0];
}

function dedupeRoutes(routes: readonly AiDecideRankedRoute[]): AiDecideRankedRoute[] {
  const seen = new Set<string>();
  return routes.filter(({ endpoint, route, reasoningEffort }) => {
    const key = `${endpoint.name}\0${route.id}\0${reasoningEffort ?? ""}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Stable partition: routes whose window holds the input first, deferred ones last. */
function fittingFirst(
  routes: readonly AiDecideRankedRoute[],
  contextTokens: number,
): AiDecideRankedRoute[] {
  return [
    ...routes.filter(({ endpoint }) => modelSelection.contextFits(endpoint, contextTokens)),
    ...routes.filter(({ endpoint }) => !modelSelection.contextFits(endpoint, contextTokens)),
  ];
}

/** Only the selector request can move to another profile, before inference starts. */
function canRetryDecision(error: unknown): boolean {
  for (const cause of errorUtils.errorNodes(error)) {
    if (cause instanceof AiDecideError) {
      return (
        cause.upstream && (cause.status === 408 || cause.status === 429 || cause.status >= 500)
      );
    }
    if (!(cause instanceof Error)) continue;
    if (cause.name === "AbortError" || cause.name === "AuthError") return false;
    if (
      errorUtils.isNetworkError(cause) ||
      (cause instanceof DOMException && cause.name === "TimeoutError")
    ) {
      return true;
    }
  }
  return false;
}

/** True when the catalog says `endpoint` rejects or ignores a forced tool choice. */
function rejectsForcedToolChoice(endpoint: ServingEndpointSummary): boolean {
  return endpoint.catalog?.capabilities.forced_tool_choice === false;
}

/** Facts about the current request that AI Decide is told and every decision record keeps. */
function requestFlags(
  input: AiDecideRouteInput,
): Pick<AiDecideObservation, "subagent" | "unreadableAgentMessages"> {
  return {
    ...(input.session?.agent ? { subagent: true } : {}),
    ...(input.unreadableAgentMessages ? { unreadableAgentMessages: true } : {}),
  };
}
