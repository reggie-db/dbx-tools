/**
 * Public OpenCode selector metadata and shared AI Decide objectives.
 *
 * @module
 */

import type { AiDecideObjective } from "@dbx-tools/shared-model";

/** Databricks provider identifier registered with OpenCode. */
export const CODE_PROVIDER_ID = "databricks";

/** OpenCode driver used for every Databricks inference request. */
export const CODE_RESPONSES_DRIVER = "@opencode/ai/providers/openai-compatible/responses";

/**
 * Non-secret bootstrap key required by OpenCode 2.4.5 before request hooks
 * replace authentication at the final transport boundary.
 */
export const CODE_AUTH_MARKER = "databricks-authenticated-by-request-hook";

/** One public virtual selector exposed under the Databricks provider. */
export interface CodeSelector {
  readonly id: string;
  readonly name: string;
  readonly setting: string;
  readonly description: string;
  readonly objective: AiDecideObjective;
}

/** Canonical OpenCode selectors. */
export const CODE_SELECTORS = [
  {
    id: "auto",
    name: "Auto",
    setting: "AI Decide",
    description: "Chooses the right model, reasoning effort, and route for each expedition.",
    objective: "automatic",
  },
  {
    id: "prophet",
    name: "Prophet",
    setting: "Maximum",
    description:
      "High-council reasoning for the hardest missions, prioritizing quality over speed and cost.",
    objective: "maximum",
  },
  {
    id: "elite",
    name: "Elite",
    setting: "Advanced",
    description: "Battle-proven coding for complex implementation, architecture, and review.",
    objective: "advanced",
  },
  {
    id: "jackal",
    name: "Jackal",
    setting: "Fast",
    description: "A quick, sharp scout for focused questions, searches, and small changes.",
    objective: "fast",
  },
  {
    id: "grunt",
    name: "Grunt",
    setting: "Economy",
    description: "Low-cost frontline support for simple, repetitive, and routine tasks.",
    objective: "economy",
  },
] as const satisfies readonly CodeSelector[];

/** Resolve a virtual selector by its OpenCode model identifier. */
export function codeSelector(id: string): CodeSelector | undefined {
  return CODE_SELECTORS.find((selector) => selector.id === id);
}
