/**
 * Browser-safe gateway constants for the Databricks AI Functions model router.
 *
 * @module
 */

/** Canonical virtual model id that selects a model through `ai_decide`. */
export const AI_DECIDE_MODEL_ID = "ai-decide";

/** Concrete endpoint selected by the ai_decide virtual model. */
export const AI_DECIDE_SELECTED_MODEL_HEADER = "x-dbx-tools-ai-decide-model";

/** Optimization objective applied by the ai_decide virtual model. */
export const AI_DECIDE_OBJECTIVE_HEADER = "x-dbx-tools-ai-decide-objective";

/** Decision confidence returned by ai_decide when available. */
export const AI_DECIDE_CONFIDENCE_HEADER = "x-dbx-tools-ai-decide-confidence";

/** Match the canonical ai_decide id with an optional dbx/databricks namespace. */
export function isAiDecideModelId(value: string | undefined): boolean {
  return (
    value
      ?.trim()
      .replace(/^(?:dbx|databricks)\//i, "")
      .toLowerCase() === AI_DECIDE_MODEL_ID
  );
}
