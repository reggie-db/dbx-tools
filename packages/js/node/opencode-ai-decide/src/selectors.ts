/**
 * Public OpenCode selector metadata and shared AI Decide objectives.
 *
 * @module
 */

import type { AiDecideObjective } from "@dbx-tools/shared-model";

/** Databricks provider identifier registered with OpenCode. */
export const CODE_PROVIDER_ID = "databricks";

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
    name: "AI Decide - Auto",
    setting: "AI Decide",
    description: "Chooses the right model, reasoning effort, and route for each expedition.",
    objective: "automatic",
  },
  {
    id: "prophet",
    name: "AI Decide - Prophet",
    setting: "Maximum",
    description:
      "High-council reasoning for the hardest missions, prioritizing quality over speed and cost.",
    objective: "maximum",
  },
  {
    id: "elite",
    name: "AI Decide - Elite",
    setting: "Advanced",
    description: "Battle-proven coding for complex implementation, architecture, and review.",
    objective: "advanced",
  },
  {
    id: "jackal",
    name: "AI Decide - Jackal",
    setting: "Fast",
    description: "A quick, sharp scout for focused questions, searches, and small changes.",
    objective: "fast",
  },
  {
    id: "grunt",
    name: "AI Decide - Grunt",
    setting: "Economy",
    description: "Low-cost frontline support for simple, repetitive, and routine tasks.",
    objective: "economy",
  },
] as const satisfies readonly CodeSelector[];

/** Resolve a virtual selector by its OpenCode model identifier. */
export function codeSelector(id: string): CodeSelector | undefined {
  return CODE_SELECTORS.find((selector) => selector.id === id);
}
