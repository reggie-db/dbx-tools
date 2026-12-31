/**
 * Browser-safe contracts for Databricks AI Decide model selection.
 *
 * @module
 */

import { TierSchema, type Tier } from "@dbx-tools/dbx-model-catalog/browser";
import { durationSchema, positiveIntSchema } from "@dbx-tools/shared-core";
import { z } from "zod";

import { ReasoningEffortSchema } from "./contracts.ts";
import { ModelTokenUsageSchema } from "./events.ts";

/** Public service identifier; this does not identify its underlying decision model. */
export const AI_DECIDE_SERVICE_ID = "ai-decide-v2";

/** Catalog tiers in published order, read from the catalog's own `TierSchema` enum. */
export const TIERS: readonly Tier[] = enumOptions(TierSchema);

/** AI Decide tier that routes across every eligible catalog tier. */
export const AI_DECIDE_AUTO_TIER = "auto";

export const AiDecideTierSchema = z
  .union([z.literal(AI_DECIDE_AUTO_TIER), TierSchema])
  .describe("Automatic cross-tier routing, or one catalog tier that restricts eligible choices.");

export type AiDecideTier = z.infer<typeof AiDecideTierSchema>;

export const AiDecideUncertaintyPolicySchema = z
  .object({
    probabilityMargin: z.coerce
      .number()
      .min(0)
      .max(1)
      .default(0.1)
      .meta({ env: "AI_DECIDE_UNCERTAINTY_MARGIN" })
      .describe(
        "Maximum top-two aggregate model probability gap that favors stronger catalog capability membership; zero disables this trigger.",
      ),
    confidenceThreshold: z.coerce
      .number()
      .min(0)
      .max(1)
      .default(0.6)
      .meta({ env: "AI_DECIDE_UNCERTAINTY_CONFIDENCE_THRESHOLD" })
      .describe(
        "Service confidence below this threshold favors stronger catalog capability membership among the top two aggregate models; zero disables this trigger.",
      ),
  })
  .strict()
  .describe("Policy for uncertain AI Decide assessments; set both thresholds to zero to disable.");

export type AiDecideUncertaintyPolicy = z.infer<typeof AiDecideUncertaintyPolicySchema>;

/** Documented combined UTF-8 limit for AI Decide state and questions. */
export const AI_DECIDE_INPUT_BUDGET_BYTES = 32 * 1024;

/** Maximum number of model and reasoning-effort combinations accepted by AI Decide. */
export const AI_DECIDE_MAX_CHOICES = 255;

export const AiDecideSelectionOptionsSchema = z
  .object({
    timeoutMs: durationSchema({ min: 1_000, max: 60_000 })
      .default(10_000)
      .describe("Total milliseconds for one AI Decide decision, across every profile tried."),
    maxCandidates: positiveIntSchema
      .max(AI_DECIDE_MAX_CHOICES)
      .default(24)
      .describe("Maximum model menu size before the AI Decide choice and byte budgets apply."),
  })
  .strict()
  .describe("Bounds for one AI Decide selection.");

/** Defaults owned by {@link AiDecideSelectionOptionsSchema}. */
export const AI_DECIDE_SELECTION_DEFAULTS = Object.freeze(AiDecideSelectionOptionsSchema.parse({}));

const AiDecideJsonValueSchema = z.union([z.record(z.string(), z.unknown()), z.array(z.unknown())]);

export const AiDecideStatePartSchema = z
  .discriminatedUnion("type", [
    z
      .object({
        type: z.literal("text").describe("Text state part."),
        text: z.string().trim().min(1).describe("Nonblank text evaluated by AI Decide."),
      })
      .strict(),
    z
      .object({
        type: z.literal("json").describe("Structured state part."),
        data: AiDecideJsonValueSchema.describe("JSON object or array evaluated by AI Decide."),
      })
      .strict(),
  ])
  .describe("One typed Databricks AI Decide v2 state part.");

export type AiDecideStatePart = z.infer<typeof AiDecideStatePartSchema>;

const AiDecideInstructionsSchema = z
  .string()
  .trim()
  .min(1)
  .describe("Nonblank instructions used to evaluate the question.");
const AiDecideDescriptionSchema = z
  .string()
  .trim()
  .min(1)
  .describe("Nonblank criterion description.");

export const AiDecideNoulQuestionSchema = z
  .object({
    type: z.literal("noul").describe("Databricks probability question type."),
    instructions: AiDecideInstructionsSchema,
    criteria: z
      .object({
        true: AiDecideDescriptionSchema.optional(),
        false: AiDecideDescriptionSchema.optional(),
      })
      .strict()
      .optional()
      .describe("Optional descriptions for true and false outcomes."),
  })
  .strict()
  .describe("Databricks AI Decide v2 noul question.");

export const AiDecideChoiceQuestionSchema = z
  .object({
    type: z.literal("choice").describe("Choice question type."),
    instructions: AiDecideInstructionsSchema,
    criteria: z
      .record(z.string().trim().min(1), AiDecideDescriptionSchema)
      .refine((criteria) => Object.keys(criteria).length >= 1, {
        message: "Choice criteria must contain at least one label",
      })
      .refine((criteria) => Object.keys(criteria).length <= AI_DECIDE_MAX_CHOICES, {
        message: `Choice criteria cannot contain more than ${AI_DECIDE_MAX_CHOICES} labels`,
      })
      .describe("Choice labels mapped to meaningful nonblank descriptions."),
  })
  .strict()
  .describe("Databricks AI Decide v2 choice question.");

export const AiDecideScoreQuestionSchema = z
  .object({
    type: z.literal("score").describe("Ordered score question type."),
    instructions: AiDecideInstructionsSchema,
    criteria: z
      .array(AiDecideDescriptionSchema)
      .min(2)
      .max(10)
      .refine((criteria) => new Set(criteria).size === criteria.length, {
        message: "Score criteria must be unique",
      })
      .describe("Unique descriptions ordered from lowest to highest."),
  })
  .strict()
  .describe("Databricks AI Decide v2 score question.");

export const AiDecideQuestionSchema = z
  .discriminatedUnion("type", [
    AiDecideNoulQuestionSchema,
    AiDecideChoiceQuestionSchema,
    AiDecideScoreQuestionSchema,
  ])
  .describe("One Databricks AI Decide v2 question.");

export type AiDecideChoiceQuestion = z.infer<typeof AiDecideChoiceQuestionSchema>;
export type AiDecideQuestion = z.infer<typeof AiDecideQuestionSchema>;

export const AiDecideRequestSchema = z
  .object({
    state: z
      .array(AiDecideStatePartSchema)
      .min(1)
      .describe("Nonempty typed state supplied to AI Decide."),
    questions: z
      .record(z.string().trim().min(1), AiDecideQuestionSchema)
      .refine((questions) => Object.keys(questions).length > 0, {
        message: "AI Decide requires at least one question",
      })
      .describe("Choice questions keyed by stable nonblank identifiers."),
    options: z
      .object({
        version: z.literal("2.0").describe("Required GA AI Decide protocol version."),
      })
      .strict()
      .describe("AI Decide protocol options."),
  })
  .strict()
  .superRefine((request, context) => {
    const bytes = aiDecideInputBytes(request);
    if (bytes > AI_DECIDE_INPUT_BUDGET_BYTES) {
      context.addIssue({
        code: "custom",
        message: `AI Decide state and questions use ${bytes} bytes, exceeding ${AI_DECIDE_INPUT_BUDGET_BYTES}`,
      });
    }
  })
  .describe("Validated Databricks AI Decide v2 request.");

export type AiDecideRequest = z.infer<typeof AiDecideRequestSchema>;

/** Return the exact UTF-8 bytes counted by the documented 32 KiB limit. */
export function aiDecideInputBytes(request: Pick<AiDecideRequest, "state" | "questions">): number {
  return new TextEncoder().encode(
    JSON.stringify({ state: request.state, questions: request.questions }),
  ).length;
}

const AiDecideSelectionDetailsSchema = z
  .object({
    selectedModel: z.string().trim().min(1).describe("Concrete serving endpoint selected."),
    reasoningEffort: ReasoningEffortSchema.optional().describe(
      "Validated reasoning effort selected for the concrete endpoint.",
    ),
    route: z
      .string()
      .trim()
      .min(1)
      .describe("Validated caller-supplied route selected for the concrete endpoint."),
  })
  .strict()
  .describe("Concrete model, effort, and caller route for one offered selection.");

export const AiDecideSourceSchema = z
  .enum(["router", "affinity", "replan", "upgrade", "fallback"])
  .describe(
    "How the routed model was obtained: a new decision, session reuse, a decision after failures, an applied upgrade floor, or the fail-open default.",
  );

export type AiDecideSource = z.infer<typeof AiDecideSourceSchema>;

export const AiDecideObservationSchema = AiDecideSelectionDetailsSchema.extend({
  tier: AiDecideTierSchema,
  decisionService: z
    .literal(AI_DECIDE_SERVICE_ID)
    .optional()
    .describe("Public service used for a successful decision, not its underlying model."),
  decisionModel: z
    .string()
    .trim()
    .min(1)
    .regex(/^[\x21-\x7e]+$/)
    .refine((model) => model !== AI_DECIDE_SERVICE_ID, {
      message: "The public decision service identifier is not an underlying model identifier",
    })
    .optional()
    .describe("Upstream-reported decision model identifier; absent when unknown."),
  usage: ModelTokenUsageSchema.optional().describe(
    "Token usage for the originating decision call, not the selected answer model or a new charge on affinity reuse.",
  ),
  decisionId: z
    .string()
    .uuid()
    .optional()
    .describe("Identifier of the routing decision record that produced this selection."),
  decidedAt: z
    .string()
    .datetime()
    .optional()
    .describe("When this decision record was made, including affinity reuse and fail-open."),
  source: AiDecideSourceSchema.optional(),
  subagent: z.boolean().optional().describe("The routed request came from a subagent."),
  unreadableAgentMessages: z
    .boolean()
    .optional()
    .describe(
      "The request carried encrypted agent messages, so the decision did not assess their content.",
    ),
  rawSelection: AiDecideSelectionDetailsSchema.extend({
    choice: z.string().trim().min(1).describe("Original criterion label returned by AI Decide."),
  })
    .optional()
    .describe("Unmodified service choice before aggregate-model and uncertainty resolution."),
  uncertaintyReason: z
    .enum(["narrow-margin", "low-confidence", "narrow-margin-and-low-confidence"])
    .optional()
    .describe("Why the uncertainty policy replaced the highest aggregate-probability model."),
  confidence: z
    .number()
    .min(0)
    .max(1)
    .optional()
    .describe("Service-reported support for the assessment."),
  probabilities: z
    .record(z.string(), z.number().min(0).max(1))
    .optional()
    .describe("Choice probabilities aggregated by concrete serving endpoint."),
  explanation: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe("Explanation returned by the service when one is present."),
  alternatives: z
    .array(
      AiDecideSelectionDetailsSchema.extend({
        probability: z.number().min(0).max(1).describe("Service probability for this choice."),
      }),
    )
    .optional()
    .describe("Ranked fallback choices from the same decision, best first."),
  presented: AiDecideRequestSchema.optional().describe(
    "Exact AI Decide request: task context, candidate menu, tier guidance and requirements.",
  ),
  preparationMs: z
    .number()
    .int()
    .nonnegative()
    .describe("Time spent preparing and validating candidates before the router call."),
  routerMs: z
    .number()
    .int()
    .nonnegative()
    .describe("Time spent awaiting and validating the Databricks AI Decide response."),
})
  .strict()
  .describe("Observable result of one Databricks AI Decide selection.");

export type AiDecideObservation = z.infer<typeof AiDecideObservationSchema>;

function enumOptions<T extends string>(schema: z.ZodType<T>): readonly T[] {
  if (!(schema instanceof z.ZodEnum)) {
    throw new TypeError("The model catalog Tier schema is no longer an enum");
  }
  return Object.freeze([...(schema.options as T[])]);
}
