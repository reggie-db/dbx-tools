/**
 * Privacy-bounded model-gateway operational event contracts.
 *
 * @module
 */

import { z } from "zod";

const EventBaseSchema = z
  .object({
    version: z.literal(1).describe("Wire contract version."),
    instanceId: z.string().uuid().describe("Process-local gateway instance identifier."),
    sequence: z.number().int().positive().describe("Monotonic process-local event sequence."),
    timestamp: z.string().datetime().describe("Event publication time."),
  })
  .strict();

const RequestEventBaseSchema = EventBaseSchema.extend({
  requestId: z.string().uuid().describe("Process-local logical request identifier."),
});

/** One strict, privacy-bounded gateway event. */
export const ModelGatewayEventSchema = z.discriminatedUnion("type", [
  RequestEventBaseSchema.extend({
    type: z.literal("request.started"),
    model: z.string().min(1).describe("Safe requested model label."),
  }).strict(),
  RequestEventBaseSchema.extend({
    type: z.literal("attempt.completed"),
    model: z.string().min(1).describe("Safe concrete model label."),
    profileIndex: z
      .number()
      .int()
      .nonnegative()
      .describe("Zero-based configured profile position."),
    status: z.number().int().min(100).max(599).describe("Upstream HTTP status."),
    attempt: z.number().int().positive().describe("Ordered attempt number for the request."),
  }).strict(),
  RequestEventBaseSchema.extend({
    type: z.literal("cooldown.changed"),
    model: z.string().min(1).describe("Safe concrete model label."),
    profileIndex: z
      .number()
      .int()
      .nonnegative()
      .describe("Zero-based configured profile position."),
    retryAfterMs: z.number().int().nonnegative().describe("Observed cooldown interval."),
  }).strict(),
  RequestEventBaseSchema.extend({
    type: z.literal("chain.moved"),
    chain: z.string().min(1).describe("Configured virtual model name."),
    from: z.number().int().nonnegative().describe("Previous zero-based chain member position."),
    to: z.number().int().nonnegative().describe("Selected zero-based chain member position."),
    reason: z.literal("rate-limit").describe("Reason for chain movement."),
  }).strict(),
  RequestEventBaseSchema.extend({
    type: z.literal("request.completed"),
    model: z.string().min(1).describe("Safe served or terminal model label."),
    status: z.number().int().min(100).max(599).describe("Terminal HTTP status."),
    outcome: z.enum(["success", "error", "aborted"]).describe("Logical request outcome."),
    durationMs: z.number().nonnegative().describe("Elapsed request duration."),
  }).strict(),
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
