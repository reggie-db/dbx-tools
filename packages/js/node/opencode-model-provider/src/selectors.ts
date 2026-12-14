/** Shared Databricks AI Decide selector metadata and virtual model helpers. */

import type { AiDecideObjective } from "@dbx-tools/shared-model";
import { Model, Provider } from "@opencode/plugin";

import { DATABRICKS_PROVIDER_PREFIX } from "./registry.ts";

/** Databricks provider identifier registered with OpenCode. */
export const CODE_PROVIDER_ID = DATABRICKS_PROVIDER_PREFIX;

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

/** Shared selector stubs prepended ahead of concrete Databricks models. */
export function selectorModels(
  template: Model.Info,
  limits: Readonly<{ context: number; output: number }>,
): Model.Info[] {
  return CODE_SELECTORS.map((selector): Model.Info => ({
    ...structuredClone(template),
    id: Model.ID.make(selector.id),
    modelID: Model.ID.make(selector.id),
    providerID: Provider.ID.make(CODE_PROVIDER_ID),
    name: selector.name,
    variants: [],
    cost: [],
    limit: { context: limits.context, output: limits.output },
  }));
}
