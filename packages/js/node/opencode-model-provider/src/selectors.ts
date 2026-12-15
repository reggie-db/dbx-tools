/** Catalog-backed Databricks AI Decide selector metadata and virtual model helpers. */

import type { TierDefinition } from "@dbx-tools/dbx-model-catalog/browser";
import type { AiDecideObjective, ServingEndpointSummary } from "@dbx-tools/shared-model";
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
  readonly definition?: TierDefinition;
}

const AUTO_SELECTOR: CodeSelector = {
  id: "auto",
  name: "AI Decide - Auto",
  setting: "AI Decide",
  description: "Chooses a model, reasoning effort, and route from every eligible catalog group.",
  objective: "automatic",
};

/** Generate Auto and the currently eligible catalog-owned group selectors. */
export function codeSelectors(definitions: readonly TierDefinition[]): CodeSelector[] {
  return [
    AUTO_SELECTOR,
    ...definitions.map((definition) => ({
      id: definition.id,
      name: `AI Decide - ${displayGroupName(definition.id)}`,
      setting: displayGroupName(definition.id),
      description: definition.description,
      objective: definition.id,
      definition,
    })),
  ];
}

/** Keep catalog definitions that contain at least one eligible concrete model. */
export function eligibleModelGroupDefinitions(
  definitions: readonly TierDefinition[],
  endpoints: Iterable<ServingEndpointSummary>,
): TierDefinition[] {
  const memberships = new Set(
    [...endpoints].flatMap((endpoint) => endpoint.catalog?.tiers?.map(({ tier }) => tier) ?? []),
  );
  return definitions.filter(
    (definition) => definition.kind === "objective" && memberships.has(definition.id),
  );
}

/** Resolve a virtual selector by its OpenCode model identifier. */
export function codeSelector(
  id: string,
  definitions: readonly TierDefinition[] = [],
): CodeSelector | undefined {
  return codeSelectors(definitions).find((selector) => selector.id === id);
}

/** Whether an OpenCode model record is an AI Decide virtual selector stub. */
export function isCodeSelectorModel(
  model: Readonly<{ id: string; name?: string }>,
  definitions: readonly TierDefinition[] = [],
): boolean {
  return (
    codeSelector(model.id, definitions) !== undefined ||
    model.name === AUTO_SELECTOR.name ||
    model.name?.startsWith("AI Decide - ") === true
  );
}

/** Shared selector stubs prepended ahead of concrete Databricks models. */
export function selectorModels(
  selectors: readonly CodeSelector[],
  template: Model.Info,
  limits: Readonly<{ context: number; output: number }>,
): Model.Info[] {
  return selectors.map((selector): Model.Info => ({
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

function displayGroupName(id: string): string {
  return id
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => `${part[0]?.toUpperCase() ?? ""}${part.slice(1)}`)
    .join(" ");
}
