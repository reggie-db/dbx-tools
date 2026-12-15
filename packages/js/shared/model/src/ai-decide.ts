/**
 * Browser-safe contracts for Databricks AI Decide model selection.
 *
 * @module
 */

import { ModelGroupSchema } from "@dbx-tools/dbx-model-catalog/browser";
import { z } from "zod";

export const AiDecideObjectiveSchema = z
  .union([z.literal("automatic"), ModelGroupSchema])
  .describe(
    "Automatic cross-group routing or one catalog-owned model group used to restrict eligible choices.",
  );

export type AiDecideObjective = z.infer<typeof AiDecideObjectiveSchema>;

export const AiDecideObservationSchema = z
  .object({
    selectedModel: z.string().trim().min(1).describe("Concrete serving endpoint selected."),
    objective: AiDecideObjectiveSchema,
    reasoningEffort: z
      .enum(["none", "minimal", "low", "medium", "high", "xhigh", "max"])
      .optional()
      .describe("Validated reasoning effort selected for the concrete endpoint."),
    route: z
      .string()
      .trim()
      .min(1)
      .describe("Validated caller-supplied route selected for the concrete endpoint."),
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
