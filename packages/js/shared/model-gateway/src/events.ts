/**
 * Privacy-bounded model-gateway operational event contracts.
 *
 * @module
 */

import { z } from "zod";

/** Current operational event wire contract. */
export const MODEL_GATEWAY_EVENT_VERSION = 3;

/** Normalized provider-reported token counts; omitted counts are unknown, not zero. */
export const ModelGatewayTokenUsageSchema = z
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
  })
  .strict()
  .describe("Provider-reported token counts without estimates or content.");
export type ModelGatewayTokenUsage = z.infer<typeof ModelGatewayTokenUsageSchema>;

/** Body-consumption result, separate from dispatch completion. */
export const ModelGatewayUsageReportSchema = z
  .object({
    usage: ModelGatewayTokenUsageSchema.describe(
      "Known token counts; missing fields remain unknown.",
    ),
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
export type ModelGatewayUsageReport = z.infer<typeof ModelGatewayUsageReportSchema>;

/** HTTP-handler terminal timing, independent of upstream dispatch and token availability. */
export const ModelGatewayRequestTerminalSchema = z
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
        "Completed successful HTTP response, client cancellation, or HTTP/transport error; use completed for the successful-latency denominator.",
      ),
    status: z
      .number()
      .int()
      .min(100)
      .max(599)
      .describe("HTTP response status; a pre-header client cancellation uses 499."),
  })
  .strict()
  .describe("Exactly-once terminal HTTP-handler measurement for a correlated inference request.");
export type ModelGatewayRequestTerminal = z.infer<typeof ModelGatewayRequestTerminalSchema>;

const EventBaseSchema = z
  .object({
    version: z.literal(MODEL_GATEWAY_EVENT_VERSION).describe("Wire contract version."),
    instanceId: z.string().uuid().describe("Process-local gateway instance identifier."),
    sequence: z.number().int().positive().describe("Monotonic process-local event sequence."),
    timestamp: z.string().datetime().describe("Event publication time."),
  })
  .strict();

const RequestEventBaseSchema = EventBaseSchema.extend({
  requestId: z.string().uuid().describe("Process-local logical request identifier."),
});

const RequestSelectionSchema = z
  .object({
    requestedModel: z
      .string()
      .min(1)
      .optional()
      .describe("Privacy-safe client-requested model, configured default, or virtual alias."),
    requestedModelClass: z
      .string()
      .min(1)
      .optional()
      .describe("Requested model class when no model identifier was selected."),
    selectionSource: z
      .enum(["explicit", "configured-default", "model-class", "automatic"])
      .describe("How the gateway received or selected the requested model intent."),
  })
  .strict();

/** One strict, privacy-bounded gateway event. */
export const ModelGatewayEventSchema = z.discriminatedUnion("type", [
  RequestEventBaseSchema.merge(RequestSelectionSchema)
    .extend({
      type: z.literal("request.started"),
    })
    .strict(),
  RequestEventBaseSchema.extend({
    type: z.literal("attempt.completed"),
    requestedModel: z
      .string()
      .min(1)
      .optional()
      .describe("Privacy-safe requested model or virtual alias."),
    actualModel: z.string().min(1).describe("Privacy-safe concrete model attempted upstream."),
    profileIndex: z
      .number()
      .int()
      .nonnegative()
      .describe("Zero-based configured profile position."),
    status: z.number().int().min(100).max(599).describe("Upstream HTTP status."),
    attempt: z.number().int().positive().describe("Ordered attempt number for the request."),
  }).strict(),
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
    type: z.literal("chain.moved"),
    chain: z.string().min(1).describe("Configured virtual model name."),
    from: z.number().int().nonnegative().describe("Previous zero-based chain member position."),
    to: z.number().int().nonnegative().describe("Selected zero-based chain member position."),
    reason: z.literal("rate-limit").describe("Reason for chain movement."),
  }).strict(),
  RequestEventBaseSchema.merge(RequestSelectionSchema)
    .extend({
      type: z
        .literal("request.completed")
        .describe(
          "Gateway dispatch finished and response headers or a classified failure are known.",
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
        .describe("Gateway dispatch outcome; success does not mean a streaming body was consumed."),
      durationMs: z
        .number()
        .nonnegative()
        .describe("Elapsed time until response headers or failure."),
    })
    .strict(),
  RequestEventBaseSchema.merge(RequestSelectionSchema)
    .merge(ModelGatewayUsageReportSchema)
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
    .merge(ModelGatewayRequestTerminalSchema)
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

/** One strict, privacy-bounded gateway event. */
export type ModelGatewayEvent = z.infer<typeof ModelGatewayEventSchema>;
