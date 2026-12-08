/**
 * Privacy-bounded model-gateway operational event contracts.
 *
 * @module
 */

import { z } from "zod";

const EventBaseSchema = z
  .object({
    version: z.literal(2).describe("Wire contract version."),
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
