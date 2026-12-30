/**
 * Browser-safe Smart Router constants and Databricks routing-wire contracts.
 *
 * Shapes follow the Unity Gateway shared client (`routes:select` and
 * `routes:validate`). Known response params are typed; invalid known values are
 * dropped by the response parser instead of failing the whole decision.
 *
 * @module
 */

import { ReasoningEffortSchema } from "@dbx-tools/shared-model";
import { z } from "zod";

import { virtualModelName } from "./virtual-models.ts";

/** Canonical virtual model id that invokes Databricks Smart Router. */
export const SMART_ROUTER_MODEL_ID = "smart-router";

/** Default Databricks router, matching the shared Unity Gateway client. */
export const SMART_ROUTER_NAME = "stable";

/** Concrete endpoint selected for a Smart Router request. */
export const SMART_ROUTER_SELECTED_MODEL_HEADER = "x-dbx-tools-smart-router-model";

/** Router arm returned by Databricks before endpoint resolution. */
export const SMART_ROUTER_ROUTE_MODEL_HEADER = "x-dbx-tools-smart-router-route-model";

/** Coding-agent harness policy used for a Smart Router request. */
export const SMART_ROUTER_HARNESS_HEADER = "x-dbx-tools-smart-router-harness";

/** Runtime source that produced the Smart Router decision: router, pin, or fallback. */
export const SMART_ROUTER_SOURCE_HEADER = "x-dbx-tools-smart-router-source";

/** Task tier reported by task_v3 when present. */
export const SMART_ROUTER_TASK_TIER_HEADER = "x-dbx-tools-smart-router-task-tier";

/** Served tier reported by task_v3 when present. */
export const SMART_ROUTER_SERVED_TIER_HEADER = "x-dbx-tools-smart-router-served-tier";

/** task_v3 profiler status when present. */
export const SMART_ROUTER_PROFILER_STATUS_HEADER = "x-dbx-tools-smart-router-profiler-status";

/** One-line summary of the router's routing explanation when present. */
export const SMART_ROUTER_EXPLANATION_HEADER = "x-dbx-tools-smart-router-explanation";

/** Canonical model name reported by the router when present. */
export const SMART_ROUTER_CANONICAL_MODEL_HEADER = "x-dbx-tools-smart-router-canonical-model";

/** Pattern for a concrete model id inside a routing explanation. */
export const SMART_ROUTER_EXPLANATION_MODEL_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:[\]-]{0,159}$/;

/** Pattern for a component key inside a routing explanation. */
export const SMART_ROUTER_EXPLANATION_KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_. -]{0,63}$/;

/** Harness vocabulary accepted by Databricks Smart Router. */
export const SmartRouterHarnessSchema = z
  .enum(["codex", "claude"])
  .describe("Coding-agent harness policy applied to one Smart Router route option.");

export type SmartRouterHarness = z.infer<typeof SmartRouterHarnessSchema>;

/** One concrete model offered to Databricks Smart Router. */
export const SmartRouterRouteOptionSchema = z
  .object({
    model: z
      .string()
      .trim()
      .min(1)
      .describe("Databricks system model service offered to the router."),
    harness: SmartRouterHarnessSchema,
  })
  .strict()
  .describe("One eligible Smart Router route option.");

export type SmartRouterRouteOption = z.infer<typeof SmartRouterRouteOptionSchema>;

/** Router policy carried in `route_selector.config.smart_router`. */
export const SmartRouterConfigSchema = z
  .object({
    policy_version: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe("Routing policy version the router applies to this request."),
    latest_user_instruction: z
      .string()
      .min(1)
      .optional()
      .describe("Capped tail of the latest user message; sent only with a policy version."),
    attachment_context: z
      .record(z.string(), z.unknown())
      .optional()
      .describe("Attachment context payload; an opaque JSON object owned by the router."),
  })
  .strict()
  .describe("Smart Router policy fields under route_selector.config.");

export type SmartRouterConfig = z.infer<typeof SmartRouterConfigSchema>;

/** Databricks routes:select request body. */
export const SmartRouterRequestSchema = z
  .object({
    route_options: z
      .array(SmartRouterRouteOptionSchema)
      .min(1)
      .describe("Eligible concrete system-model routes."),
    task: z
      .object({
        prompt: z
          .string()
          .trim()
          .min(1)
          .describe("Bounded task context classified by Smart Router."),
      })
      .strict(),
    route_selector: z
      .object({
        router_name: z.string().trim().min(1).describe("Configured Databricks router name."),
        config: z
          .object({ smart_router: SmartRouterConfigSchema })
          .strict()
          .optional()
          .describe("Router policy configuration; omitted when no policy is configured."),
      })
      .strict(),
  })
  .strict()
  .describe("Validated Databricks Smart Router selection request.");

export type SmartRouterRequest = z.infer<typeof SmartRouterRequestSchema>;

/** Databricks routes:validate request body: availability check without a task. */
export const SmartRouterValidateRequestSchema = z
  .object({
    route_options: z
      .array(SmartRouterRouteOptionSchema)
      .min(1)
      .describe("Eligible concrete system-model routes to validate."),
    route_selector: z
      .object({
        router_name: z.string().trim().min(1).describe("Configured Databricks router name."),
      })
      .strict(),
  })
  .strict()
  .describe("Validated Databricks Smart Router availability request.");

export type SmartRouterValidateRequest = z.infer<typeof SmartRouterValidateRequestSchema>;

/**
 * Router-specific profiling and policy metadata.
 *
 * Known fields that fail their shape are dropped; unknown fields pass through.
 * `routing_explanation` is kept as-is here and validated by
 * {@link SmartRouterExplanationSchema} after sanitization.
 */
export const SmartRouterParamsSchema = z
  .object({
    routing_explanation: z
      .unknown()
      .optional()
      .describe("Router decision explanation; sanitized and validated before use."),
    canonical_model: z
      .unknown()
      .optional()
      .describe("Canonical model name; sanitized to 160 characters."),
    reasoning_effort: z
      .unknown()
      .optional()
      .describe("Router reasoning effort; only high or max is ever applied."),
    router_version: z.string().optional().catch(undefined).describe("Router version tag."),
    task_tier: z.string().optional().catch(undefined).describe("task_v3 task tier."),
    served_tier: z.string().optional().catch(undefined).describe("task_v3 served tier."),
    profiler_status: z.string().optional().catch(undefined).describe("task_v3 profiler status."),
    task_profile: z
      .record(z.string(), z.unknown())
      .optional()
      .catch(undefined)
      .describe("task_v3 task profile dimensions."),
    evidence_spans: z.unknown().optional().describe("task_v3 evidence spans."),
  })
  .passthrough()
  .describe("Router-specific profiling and policy metadata.");

export type SmartRouterParams = z.infer<typeof SmartRouterParamsSchema>;

/** One Smart Router route selection and its profiling metadata. */
export const SmartRouterRouteSelectionSchema = z
  .object({
    route_option: SmartRouterRouteOptionSchema.partial({ harness: true }).passthrough(),
    params: SmartRouterParamsSchema.optional().catch(undefined),
  })
  .passthrough()
  .describe("One Smart Router route selection and its profiling metadata.");

export type SmartRouterRouteSelection = z.infer<typeof SmartRouterRouteSelectionSchema>;

/** Databricks routes:select response body; semantic checks happen in the client. */
export const SmartRouterResponseSchema = z
  .object({
    route_selection: z.array(SmartRouterRouteSelectionSchema).optional(),
    rationale: z.string().optional().catch(undefined),
  })
  .passthrough()
  .describe("Databricks Smart Router response.");

export type SmartRouterResponse = z.infer<typeof SmartRouterResponseSchema>;

const BoundedNumberSchema = z.number().finite().min(-1e12).max(1e12);

const ExplanationModelIdSchema = z
  .string()
  .regex(SMART_ROUTER_EXPLANATION_MODEL_ID_PATTERN)
  .describe("Offered model id the explanation scores.");

/** One model considered by the router, after sanitization. */
export const SmartRouterExplanationModelSchema = z
  .object({
    id: ExplanationModelIdSchema,
    name: z.string().min(1).max(128).optional().describe("Display name, at most 128 characters."),
    reason: z.string().min(1).max(1200).describe("Why the router scored this model."),
    selected: z.boolean().describe("Whether this model was the router's pick."),
    considered: z.boolean().describe("Whether the router scored this model at all."),
  })
  .strict();

/** Sanitized routing explanation kept for display and persistence. */
export const SmartRouterExplanationSchema = z
  .object({
    summary: z.string().min(1).max(2000).describe("One-paragraph explanation of the decision."),
    selectedModel: ExplanationModelIdSchema.describe("Model the router selected."),
    taskUnderstanding: z
      .array(z.string().min(1).max(240))
      .max(8)
      .optional()
      .describe("What the router understood the task to need."),
    models: z.array(SmartRouterExplanationModelSchema).min(1).describe("Scored candidates."),
    qualityEstimate: BoundedNumberSchema.optional().describe("Estimated answer quality."),
    routingScore: BoundedNumberSchema.optional().describe("Router score for the pick."),
    estimatedCostUsd: z
      .number()
      .finite()
      .min(0)
      .max(1e12)
      .optional()
      .describe("Estimated request cost in USD."),
    components: z
      .record(z.string().regex(SMART_ROUTER_EXPLANATION_KEY_PATTERN), BoundedNumberSchema)
      .refine((value) => Object.keys(value).length <= 8)
      .optional()
      .describe("Score components, at most eight."),
    differenceFromWinner: z
      .record(z.string().regex(SMART_ROUTER_EXPLANATION_KEY_PATTERN), BoundedNumberSchema)
      .refine((value) => Object.keys(value).length <= 8)
      .optional()
      .describe("Per-component difference from the winning model, at most eight."),
    formula: z.string().min(1).max(500).optional().describe("Scoring formula, when reported."),
  })
  .strict()
  .describe("Sanitized Smart Router routing explanation.");

export type SmartRouterExplanation = z.infer<typeof SmartRouterExplanationSchema>;

/** Persistable result of one Smart Router decision. */
export const SmartRouterObservationSchema = z
  .object({
    selectedModel: z.string().min(1).describe("Concrete serving endpoint selected for the turn."),
    routeModel: z.string().min(1).describe("Model service returned by Databricks Smart Router."),
    harness: SmartRouterHarnessSchema,
    routerName: z.string().min(1).describe("Router name used for the decision."),
    source: z
      .enum(["router", "pin", "fallback"])
      .describe("router: fresh decision; pin: reused for this agent; fallback: default model."),
    failure: z
      .string()
      .min(1)
      .max(160)
      .optional()
      .describe("Fixed reason the router failed open, when source is fallback."),
    rationale: z.string().optional().describe("Formatted routing rationale."),
    explanation: SmartRouterExplanationSchema.optional(),
    canonicalModel: z.string().min(1).max(160).optional().describe("Router canonical model name."),
    reasoningEffort: ReasoningEffortSchema.optional().describe("Effort applied to the request."),
    params: z.record(z.string(), z.unknown()).optional(),
    latencyMs: z.number().int().nonnegative().optional(),
  })
  .strict()
  .describe("Persistable and observable Smart Router result.");

export type SmartRouterObservation = z.infer<typeof SmartRouterObservationSchema>;

/** Match the canonical Smart Router id with an optional dbx/databricks namespace. */
export function isSmartRouterModelId(value: string | undefined): boolean {
  return virtualModelName(value) === SMART_ROUTER_MODEL_ID;
}
