/**
 * Privacy-bounded model operational event contracts.
 *
 * @module
 */

import { sha256Hex } from "@dbx-tools/shared-core";
import { z } from "zod";

import { ReasoningEffortSchema } from "./contracts.ts";

/** Current operational event wire contract. */
export const MODEL_EVENT_VERSION = 7;

const Sha256HexSchema = z
  .string()
  .regex(/^[0-9a-f]{64}$/)
  .describe("Lowercase hex SHA-256 digest.");

/** Where the gateway read a request's routing session id. */
export const ModelEventSessionClientSchema = z
  .enum(["dbx-tools", "claude-code", "codex", "mastra", "body"])
  .describe(
    "Session id source: dbx-tools (x-dbx-tools-session-id), claude-code (x-claude-code-session-id), codex (session_id, session-id, or x-codex-turn-metadata), mastra (x-mastra-thread-id), or body (prompt_cache_key or metadata.user_id).",
  );
export type ModelEventSessionClient = z.infer<typeof ModelEventSessionClientSchema>;

export const ModelEventSessionSchema = z
  .object({
    idSha256: Sha256HexSchema.describe(
      "SHA-256 of the client's session id after trimming; compute it with sessionIdSha256().",
    ),
    client: ModelEventSessionClientSchema,
    agentIdSha256: Sha256HexSchema.optional().describe(
      "SHA-256 of the subagent id (x-claude-code-agent-id or thread-id) after trimming, when present.",
    ),
  })
  .strict()
  .describe(
    "Client session that produced a request event. Present only for a client-supplied session id, never a prompt hash; raw ids are never published.",
  );
export type ModelEventSession = z.infer<typeof ModelEventSessionSchema>;

/**
 * The `session.idSha256` value events carry for a session id: lowercase hex
 * SHA-256 of the UTF-8 id after trimming. Use it for agent ids
 * (`session.agentIdSha256`) too. Requires Web Crypto.
 */
export function sessionIdSha256(sessionId: string): Promise<string> {
  return sha256Hex(sessionId.trim());
}

/** Normalized provider-reported token counts; omitted counts are unknown, not zero. */
export const ModelTokenUsageSchema = z
  .object({
    inputTokens: z
      .number()
      .int()
      .nonnegative()
      .optional()
      .describe("Reported input tokens, including cached input."),
    outputTokens: z
      .number()
      .int()
      .nonnegative()
      .optional()
      .describe("Reported output tokens, including reasoning."),
    totalTokens: z
      .number()
      .int()
      .nonnegative()
      .optional()
      .describe("Reported total, or input plus output when both are known."),
    cacheReadTokens: z
      .number()
      .int()
      .nonnegative()
      .optional()
      .describe("Reported cached input tokens read; included in inputTokens."),
    cacheWriteTokens: z
      .number()
      .int()
      .nonnegative()
      .optional()
      .describe("Reported input tokens written to cache; included in inputTokens."),
    reasoningTokens: z
      .number()
      .int()
      .nonnegative()
      .optional()
      .describe("Reported reasoning tokens; included in outputTokens."),
  })
  .strict()
  .describe("Provider-reported token counts without estimates or content.");
export type ModelTokenUsage = z.infer<typeof ModelTokenUsageSchema>;

/** Body-consumption result, separate from dispatch completion. */
export const ModelUsageReportSchema = z
  .object({
    usage: ModelTokenUsageSchema.describe("Known token counts; missing fields remain unknown."),
    state: z
      .enum(["complete", "partial", "unavailable"])
      .describe(
        "Whether final usage was observed, only partial usage is known, or no counts are known.",
      ),
    source: z.enum(["upstream", "ai-sdk"]).describe("Owner that supplied the token counts."),
    reason: z
      .enum([
        "missing-usage",
        "aborted",
        "body-error",
        "observation-limit",
        "invalid-usage",
        "incomplete-stream",
      ])
      .optional()
      .describe("Why final usage could not be established."),
  })
  .strict()
  .describe("One best-effort usage report after body completion, cancellation, or failure.");
export type ModelUsageReport = z.infer<typeof ModelUsageReportSchema>;

/** Bounded failure diagnostics without exception messages or upstream content. */
export const ModelFailureSchema = z
  .object({
    errorCategory: z
      .enum([
        "validation",
        "authentication",
        "permission",
        "not-found",
        "rate-limit",
        "upstream-http",
        "transport",
        "timeout",
        "cancelled",
        "generation",
        "internal",
      ])
      .optional()
      .describe("Low-cardinality failure classification; never a raw exception name or message."),
    failureStage: z
      .enum(["validation", "upstream-headers", "upstream-body", "downstream-delivery"])
      .optional()
      .describe("Observed failure boundary, not an inferred provider-internal cause."),
  })
  .strict()
  .describe("Privacy-safe operational failure diagnostics.");
export type ModelFailure = z.infer<typeof ModelFailureSchema>;

/** Sparse output observations derived while consuming the returned response. */
export const ModelGenerationReportSchema = z
  .discriminatedUnion("type", [
    z
      .object({
        type: z.literal("request.first-output"),
        kind: z
          .enum(["text", "reasoning", "tool-call"])
          .describe(
            "Kind of the first meaningful streamed output; initialization and heartbeat frames do not count.",
          ),
      })
      .strict(),
    z
      .object({
        type: z.literal("request.first-text"),
      })
      .strict(),
    z
      .object({
        type: z.literal("generation.finished"),
        finishReasons: z
          .array(
            z.enum(["stop", "length", "tool-calls", "content-filter", "error", "other", "unknown"]),
          )
          .min(1)
          .max(7)
          .describe(
            "Distinct normalized provider finish reasons; unknown values are never published verbatim.",
          ),
      })
      .strict(),
  ])
  .describe("At most one of each observation per returned response; no token content.");
export type ModelGenerationReport = z.infer<typeof ModelGenerationReportSchema>;

/** HTTP-handler terminal timing, independent of upstream dispatch and token availability. */
export const ModelRequestTerminalSchema = z
  .object({
    durationMs: z
      .number()
      .nonnegative()
      .describe(
        "Monotonic milliseconds from HTTP handler entry to response finish, disconnect, or transport failure.",
      ),
    outcome: z
      .enum(["completed", "aborted", "error"])
      .describe(
        "Completed successful HTTP response, client cancellation, or observed HTTP/transport/generation error; use completed for the successful-latency denominator.",
      ),
    status: z
      .number()
      .int()
      .min(100)
      .max(599)
      .describe("HTTP response status; a pre-header client cancellation uses 499."),
  })
  .merge(ModelFailureSchema)
  .strict()
  .describe("Exactly-once terminal HTTP-handler measurement for a correlated inference request.");
export type ModelRequestTerminal = z.infer<typeof ModelRequestTerminalSchema>;

const EventBaseSchema = z
  .object({
    version: z.literal(MODEL_EVENT_VERSION).describe("Wire contract version."),
    instanceId: z.string().uuid().describe("Process-local producer instance identifier."),
    sequence: z.number().int().positive().describe("Monotonic process-local event sequence."),
    timestamp: z.string().datetime().describe("Event publication time."),
  })
  .strict();

const RequestEventBaseSchema = EventBaseSchema.extend({
  requestId: z.string().uuid().describe("Process-local logical request identifier."),
  session: ModelEventSessionSchema.optional(),
});

const RequestSelectionSchema = z
  .object({
    requestedModel: z
      .string()
      .min(1)
      .optional()
      .describe("Privacy-safe client-requested model, configured default, or virtual alias."),
    requestedModelTier: z
      .string()
      .min(1)
      .optional()
      .describe("Requested catalog model tier when no model identifier was selected."),
    selectionSource: z
      .enum(["explicit", "configured-default", "model-tier", "automatic"])
      .describe("How the producer received or selected the requested model intent."),
  })
  .strict();

/** Router that chose a model for a virtual model request. */
const RouterSchema = z.enum(["ai-decide", "smart-router"]).describe("Router that was called.");

/** How a request's candidate list was produced. */
const RouteStrategySchema = z
  .enum(["explicit", "chain", "ai-decide", "smart-router"])
  .describe("Concrete model, fallback chain, AI Decide, or Smart Router.");

const AttemptIdentitySchema = RequestEventBaseSchema.extend({
  requestedModel: RequestSelectionSchema.shape.requestedModel,
  actualModel: z.string().min(1).describe("Privacy-safe concrete model attempted upstream."),
  profileIndex: z.number().int().nonnegative().describe("Zero-based configured profile position."),
});
const GenerationEventSchema = RequestEventBaseSchema.merge(RequestSelectionSchema).extend({
  actualModel: z
    .string()
    .min(1)
    .optional()
    .describe("Privacy-safe model producing the returned response."),
  durationMs: z
    .number()
    .nonnegative()
    .describe(
      "Monotonic milliseconds since model inference entry; observed at consumption, not provider-internal token generation or client rendering.",
    ),
});

/** One strict, privacy-bounded model event. */
export const ModelEventSchema = z.discriminatedUnion("type", [
  GenerationEventSchema.merge(ModelGenerationReportSchema.options[0]).strict(),
  GenerationEventSchema.merge(ModelGenerationReportSchema.options[1]).strict(),
  GenerationEventSchema.merge(ModelGenerationReportSchema.options[2]).strict(),
  AttemptIdentitySchema.extend({
    type: z.literal("attempt.started"),
    attempt: z
      .number()
      .int()
      .positive()
      .describe("Ordered upstream attempt number for the request."),
    reasoningEffort: ReasoningEffortSchema.optional().describe(
      "Reasoning effort a router chose for this candidate.",
    ),
    previous: z
      .object({
        model: z.string().min(1).describe("Privacy-safe model of the previous attempt."),
        profileIndex: z
          .number()
          .int()
          .nonnegative()
          .describe("Zero-based profile position of the previous attempt."),
      })
      .strict()
      .optional()
      .describe(
        "Previous attempt of this request, present only when its model or profile differs: a failover or profile switch.",
      ),
  }).strict(),
  AttemptIdentitySchema.merge(ModelFailureSchema)
    .extend({
      type: z.literal("attempt.completed"),
      status: z
        .number()
        .int()
        .min(100)
        .max(599)
        .optional()
        .describe("Observed HTTP status; omitted when the attempt failed before headers."),
      attempt: z
        .number()
        .int()
        .positive()
        .describe("Ordered upstream attempt number for the request."),
      durationMs: z
        .number()
        .nonnegative()
        .describe(
          "Monotonic upstream dispatch time until headers or failure, excluding preceding cooldown waits.",
        ),
    })
    .strict(),
  AttemptIdentitySchema.extend({
    type: z.literal("cooldown.wait.started"),
    plannedWaitMs: z
      .number()
      .nonnegative()
      .describe("Cooldown delay at the start of an actual wait."),
  }).strict(),
  AttemptIdentitySchema.extend({
    type: z.literal("cooldown.wait.ended"),
    plannedWaitMs: z.number().nonnegative().describe("Originally planned cooldown wait."),
    durationMs: z.number().nonnegative().describe("Actual monotonic elapsed cooldown wait."),
    outcome: z
      .enum(["completed", "aborted", "error"])
      .describe("How the wait ended; completion does not prove rate-limit recovery."),
  }).strict(),
  RequestEventBaseSchema.merge(RequestSelectionSchema)
    .extend({
      type: z.literal("request.started"),
    })
    .strict(),
  RequestEventBaseSchema.extend({
    type: z.literal("rate-limit.activated"),
    requestedModel: z
      .string()
      .min(1)
      .optional()
      .describe("Privacy-safe requested model or virtual alias."),
    actualModel: z.string().min(1).describe("Privacy-safe concrete model with changed state."),
    profileIndex: z
      .number()
      .int()
      .nonnegative()
      .describe("Zero-based configured profile position."),
    effectiveRetryAfterMs: z
      .number()
      .int()
      .nonnegative()
      .describe("Effective cooldown after applying the configured policy bounds."),
    retryAfterSource: z
      .enum(["header", "body", "workspace-token-window", "default"])
      .describe("Observed upstream hint or local fallback used for the effective cooldown."),
  }).strict(),
  RequestEventBaseSchema.extend({
    type: z.literal("rate-limit.recovered"),
    requestedModel: z
      .string()
      .min(1)
      .optional()
      .describe("Privacy-safe requested model or virtual alias."),
    actualModel: z.string().min(1).describe("Privacy-safe concrete model observed recovering."),
    profileIndex: z
      .number()
      .int()
      .nonnegative()
      .describe("Zero-based configured profile position."),
    status: z
      .number()
      .int()
      .min(100)
      .max(599)
      .describe("Successful non-429 probe status that demonstrated recovery."),
  }).strict(),
  RequestEventBaseSchema.extend({
    type: z.literal("router.started"),
    router: RouterSchema,
    profileIndex: AttemptIdentitySchema.shape.profileIndex,
    attempt: z.number().int().positive().describe("Ordered router call number for the request."),
  }).strict(),
  RequestEventBaseSchema.merge(ModelFailureSchema)
    .extend({
      type: z.literal("router.completed"),
      router: RouterSchema,
      profileIndex: AttemptIdentitySchema.shape.profileIndex,
      attempt: z.number().int().positive().describe("Ordered router call number for the request."),
      status: z
        .number()
        .int()
        .min(100)
        .max(599)
        .optional()
        .describe("Observed router HTTP status; omitted when the call failed before headers."),
      durationMs: z.number().nonnegative().describe("Monotonic router call time."),
    })
    .strict(),
  RequestEventBaseSchema.merge(RequestSelectionSchema)
    .extend({
      type: z.literal("route.selected"),
      strategy: RouteStrategySchema,
      tier: z.string().min(1).optional().describe("AI Decide tier, or auto, for AI Decide routes."),
      actualModel: z.string().min(1).describe("Privacy-safe concrete model selected first."),
      source: z
        .enum(["router", "affinity", "cache", "replan", "upgrade", "fallback"])
        .describe("Whether a router call, sticky reuse, an upgrade floor, or fail-open chose it."),
      candidates: z
        .number()
        .int()
        .nonnegative()
        .describe("Eligible candidates the strategy chose from."),
      reasoningEffort: ReasoningEffortSchema.optional().describe(
        "Reasoning effort chosen with the model.",
      ),
      previous: z
        .object({
          model: z.string().min(1).describe("Privacy-safe model the session selected before."),
          reasoningEffort: ReasoningEffortSchema.optional().describe(
            "Reasoning effort the session selected before.",
          ),
        })
        .strict()
        .optional()
        .describe(
          "The session's previous selection for the same strategy and tier, present only when the model or effort changed.",
        ),
      confidence: z.number().min(0).max(1).optional().describe("Router-reported confidence."),
      decisionId: z
        .string()
        .uuid()
        .optional()
        .describe("AI Decide decision record identifier; the record itself is never an event."),
    })
    .strict(),
  RequestEventBaseSchema.extend({
    type: z.literal("route.moved"),
    strategy: RouteStrategySchema,
    requestedModel: RequestSelectionSchema.shape.requestedModel,
    from: z.number().int().nonnegative().describe("Previous zero-based candidate position."),
    to: z.number().int().nonnegative().describe("Next zero-based candidate position."),
    fromModel: z.string().min(1).describe("Privacy-safe model that failed."),
    toModel: z.string().min(1).describe("Privacy-safe model tried next."),
    reason: z
      .enum(["rate-limit", "unavailable", "incompatible", "timeout"])
      .describe("Failure class that moved the request to the next candidate."),
  }).strict(),
  RequestEventBaseSchema.merge(RequestSelectionSchema)
    .extend({
      type: z
        .literal("request.completed")
        .describe(
          "Model dispatch finished and response headers or a classified failure are known.",
        ),
      actualModel: z
        .string()
        .min(1)
        .optional()
        .describe(
          "Privacy-safe concrete model that produced the terminal response, when resolved.",
        ),
      status: z
        .number()
        .int()
        .min(100)
        .max(599)
        .describe("Returned response status or classified pre-header failure status."),
      outcome: z
        .enum(["success", "error", "aborted"])
        .describe("Model dispatch outcome; success does not mean a streaming body was consumed."),
      durationMs: z
        .number()
        .nonnegative()
        .describe("Elapsed time until response headers or failure."),
    })
    .strict(),
  RequestEventBaseSchema.merge(RequestSelectionSchema)
    .merge(ModelUsageReportSchema)
    .extend({
      type: z
        .literal("request.usage")
        .describe("Usage observed after dispatch; emitted at most once for the returned body."),
      actualModel: z
        .string()
        .min(1)
        .optional()
        .describe("Privacy-safe model that produced the returned body."),
    })
    .strict(),
  RequestEventBaseSchema.merge(RequestSelectionSchema)
    .merge(ModelRequestTerminalSchema)
    .extend({
      type: z
        .literal("request.terminal")
        .describe("HTTP response finished, was cancelled, or failed after dispatch."),
      actualModel: z
        .string()
        .min(1)
        .optional()
        .describe("Privacy-safe model selected for the HTTP request, when resolved."),
    })
    .strict(),
  EventBaseSchema.extend({
    type: z.literal("snapshot"),
    requests: z.number().int().nonnegative().describe("Logical requests since process start."),
    attempts: z.number().int().nonnegative().describe("Upstream attempts since process start."),
    statuses: z
      .record(z.string(), z.number().int().nonnegative())
      .describe("Attempt counts by HTTP status."),
  }).strict(),
  EventBaseSchema.extend({
    type: z.literal("gap"),
    dropped: z.number().int().positive().describe("Events omitted for a slow subscriber."),
  }).strict(),
]);

/** One strict, privacy-bounded model event. */
export type ModelEvent = z.infer<typeof ModelEventSchema>;
