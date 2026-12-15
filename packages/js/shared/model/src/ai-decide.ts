/**
 * Browser-safe contracts for Databricks AI Decide model selection.
 *
 * @module
 */

import { ModelGroupSchema } from "@dbx-tools/dbx-model-catalog/browser";
import { z } from "zod";

import { ReasoningEffortSchema } from "./contracts.ts";

export const AiDecideObjectiveSchema = z
  .union([z.literal("automatic"), ModelGroupSchema])
  .describe(
    "Automatic cross-group routing or one catalog-owned model group used to restrict eligible choices.",
  );

export type AiDecideObjective = z.infer<typeof AiDecideObjectiveSchema>;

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

export const AiDecideObservationSchema = AiDecideSelectionDetailsSchema.extend({
  objective: AiDecideObjectiveSchema,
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
