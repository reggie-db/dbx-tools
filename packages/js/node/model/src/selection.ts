/**
 * Runtime-independent model ranking and selection.
 *
 * @module
 */
import type { TierDefinition } from "@dbx-tools/dbx-model-catalog/browser";
import { sequence } from "@dbx-tools/shared-core";
import type {
  ModelQuery,
  RankedModel,
  ResolvedModel,
  ResolvedModelSelection,
  ResolveModelInput,
  ResolveModelOptions,
  ServingEndpointSummary,
} from "@dbx-tools/shared-model";
import { z } from "zod";

import { acceptsImageInput, rankEndpoints } from "./_ranking.ts";
import { FALLBACK_MODEL_IDS } from "./fallback.ts";
import { endpointSupportsTools } from "./policy.ts";

/** Measured public capability of one serving endpoint, keyed by its name. */
export const CapabilityRungSchema = z
  .object({
    name: z.string().min(1).describe("Serving endpoint name."),
    level: z
      .number()
      .int()
      .nonnegative()
      .optional()
      .describe("Measured level on revision 1 of the catalog scale; absent without evidence."),
  })
  .strict()
  .describe("One endpoint's measured public capability level.");

export type CapabilityRung = z.infer<typeof CapabilityRungSchema>;

/** Capability floor set by an accepted upgrade: another model at or above a minimum level. */
export const ModelUpgradeFloorSchema = z
  .object({
    fromModel: z.string().min(1).describe("Endpoint excluded from the upgraded pool."),
    minimumLevel: z
      .number()
      .int()
      .nonnegative()
      .describe("Minimum measured capability level on revision 1 of the catalog scale."),
  })
  .describe("Upward-only capability floor for model selection.");

export type ModelUpgradeFloor = z.infer<typeof ModelUpgradeFloorSchema>;

const WINDOW_BUFFER_RATIO = 0.15;
const MIN_WINDOW_BUFFER_TOKENS = 16_000;

/** In-process model-ranking policy controls. */
export interface ModelSelectionPolicyOptions {
  /** Prefer Databricks system endpoints instead of excluding them from non-exact selection. */
  readonly preferSystemModels?: boolean;
}

/** Rank a catalogue against a model query, best-first. */
export function lookupModels(
  endpoints: readonly ServingEndpointSummary[],
  query: ModelQuery = {},
  policy: ModelSelectionPolicyOptions = {},
): RankedModel[] {
  return rankEndpoints(endpoints, query, policy);
}

/** Resolve the closest model id in one catalogue snapshot. */
export function rankModelId(
  endpoints: readonly ServingEndpointSummary[],
  search: string,
  options: ResolveModelOptions = {},
  policy: ModelSelectionPolicyOptions = {},
): ResolvedModel {
  const [top] = lookupModels(
    endpoints,
    {
      search,
      limit: 1,
      ...(options.threshold !== undefined ? { threshold: options.threshold } : {}),
      ...(options.requiresTools !== undefined ? { requiresTools: options.requiresTools } : {}),
      ...(options.modelSource !== undefined ? { modelSource: options.modelSource } : {}),
    },
    policy,
  );
  if (!top) return { modelId: search, matched: false };
  return { modelId: top.endpoint.name, matched: true, score: top.score };
}

/** Resolve a single model id from a catalogue and caller intent. */
export function resolveModel(
  endpoints: readonly ServingEndpointSummary[],
  input: ResolveModelInput = {},
  policy: ModelSelectionPolicyOptions = {},
): ResolvedModelSelection {
  if (input.explicit !== undefined) {
    if (input.fuzzy === false) {
      if (input.requiresTools) assertToolSupport(endpoints, input.explicit);
      if (input.requiresImageInput) assertImageInput(endpoints, input.explicit);
      return { modelId: input.explicit, source: "explicit" };
    }
    const [top] = lookupModels(endpoints, buildQuery(input, input.explicit), policy);
    if (input.requiresTools && !top) {
      throw new Error(`No tool-capable model matches "${input.explicit}"`);
    }
    if (input.requiresImageInput && !top) {
      throw new Error(`No image-capable model matches "${input.explicit}"`);
    }
    return top
      ? { modelId: top.endpoint.name, source: "fuzzy-match" }
      : { modelId: input.explicit, source: "unmatched" };
  }

  const fits = (endpoint: ServingEndpointSummary) =>
    (!input.requiresTools || endpointSupportsTools(endpoint)) &&
    (!input.requiresImageInput || acceptsImageInput(endpoint)) &&
    (!input.requiresForcedToolChoice ||
      endpoint.catalog?.capabilities.forced_tool_choice !== false);
  if (input.modelTier === undefined && input.fallbacks && input.fallbacks.length > 0) {
    const present = new Set(endpoints.filter(fits).map((endpoint) => endpoint.name));
    const pinned = input.fallbacks.find((id) => present.has(id));
    if (pinned) return { modelId: pinned, source: "fallback" };
  }

  const source = input.modelTier !== undefined ? "tier" : "fallback";
  const [top] = lookupModels(endpoints, buildQuery(input, undefined), policy);
  if (top) return { modelId: top.endpoint.name, source };

  if (input.modelTier !== undefined) {
    throw new Error(`No model in catalog tier "${input.modelTier}" is available`);
  }
  if (input.liveOnly) {
    throw new Error("No matching live Model Serving endpoint is available");
  }

  const floor = sequence(input.fallbacks ?? [])
    .concat(FALLBACK_MODEL_IDS)
    .distinct()
    .toArray();
  if (input.requiresTools || input.requiresForcedToolChoice || input.requiresImageInput) {
    const available = new Set(endpoints.filter(fits).map((endpoint) => endpoint.name));
    const selected = floor.find((id) => available.has(id));
    if (!selected) {
      throw new Error(
        `No ${input.requiresTools ? "tool-capable " : ""}${
          input.requiresImageInput ? "image-capable " : ""
        }model${
          input.requiresForcedToolChoice ? " that accepts a forced tool choice" : ""
        } is available`,
      );
    }
    return { modelId: selected, source };
  }
  return { modelId: pickFirstAvailable(floor, endpoints), source };
}

function buildQuery(input: ResolveModelInput, search: string | undefined): ModelQuery {
  return {
    ...(search !== undefined ? { search } : {}),
    ...(input.modelTier !== undefined ? { modelTier: input.modelTier } : {}),
    ...(input.requiresTools !== undefined ? { requiresTools: input.requiresTools } : {}),
    ...(input.requiresStructuredOutput !== undefined
      ? { requiresStructuredOutput: input.requiresStructuredOutput }
      : {}),
    ...(input.requiresForcedToolChoice !== undefined
      ? { requiresForcedToolChoice: input.requiresForcedToolChoice }
      : {}),
    ...(input.requiresImageInput !== undefined
      ? { requiresImageInput: input.requiresImageInput }
      : {}),
    ...(input.optimizeFor !== undefined ? { optimizeFor: input.optimizeFor } : {}),
    ...(input.modelSource !== undefined ? { modelSource: input.modelSource } : {}),
    ...(input.task !== undefined ? { task: input.task } : {}),
    ...(input.threshold !== undefined ? { threshold: input.threshold } : {}),
    limit: 1,
  };
}

function assertToolSupport(endpoints: readonly ServingEndpointSummary[], modelId: string): void {
  const endpoint = endpoints.find((candidate) => candidate.name === modelId);
  if (!endpoint || !endpointSupportsTools(endpoint)) {
    throw new Error(`Model "${modelId}" does not support function tools`);
  }
}

function assertImageInput(endpoints: readonly ServingEndpointSummary[], modelId: string): void {
  const endpoint = endpoints.find((candidate) => candidate.name === modelId);
  if (!endpoint || !acceptsImageInput(endpoint)) {
    throw new Error(`Model "${modelId}" does not accept image input`);
  }
}

function pickFirstAvailable(
  candidates: readonly string[],
  endpoints: readonly ServingEndpointSummary[],
): string {
  const present = new Set(endpoints.map((endpoint) => endpoint.name));
  for (const candidate of candidates) {
    if (present.has(candidate)) return candidate;
  }
  return candidates[0] ?? FALLBACK_MODEL_IDS[0]!;
}

/** Keep catalog tier definitions that contain at least one eligible concrete endpoint. */
export function eligibleModelTierDefinitions(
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

/** Measured capability of one endpoint; the rung has no level without comparable evidence. */
export function capabilityRung(endpoint: ServingEndpointSummary): CapabilityRung {
  const level = modelCapabilityLevel(endpoint);
  return level === undefined ? { name: endpoint.name } : { name: endpoint.name, level };
}

/** Next strictly higher measured level among other rungs; undefined when none is stronger. */
export function upgradeTarget(
  current: CapabilityRung,
  rungs: Iterable<CapabilityRung>,
): number | undefined {
  if (current.level === undefined) return undefined;
  let target: number | undefined;
  for (const rung of rungs) {
    if (rung.name === current.name || rung.level === undefined) continue;
    if (rung.level > current.level && (target === undefined || rung.level < target)) {
      target = rung.level;
    }
  }
  return target;
}

/** Whether a rung satisfies an upgrade floor: a different model at or above its minimum level. */
export function upgradeAllows(floor: ModelUpgradeFloor, rung: CapabilityRung): boolean {
  return (
    rung.name !== floor.fromModel && rung.level !== undefined && rung.level >= floor.minimumLevel
  );
}

/**
 * Input size at which automatic compaction starts for an endpoint, including equality.
 * Infinity when the catalog publishes no positive window.
 */
export function compactionThreshold(endpoint: ServingEndpointSummary): number {
  const limits = endpoint.catalog?.limits;
  const input = positiveLimit(limits?.input);
  const context = positiveLimit(limits?.context);
  const window =
    input !== undefined && context !== undefined ? Math.min(input, context) : (input ?? context);
  if (window === undefined) return Number.POSITIVE_INFINITY;
  const floor = window >= 2 * MIN_WINDOW_BUFFER_TOKENS ? MIN_WINDOW_BUFFER_TOKENS : 0;
  return window - Math.max(Math.floor(window * WINDOW_BUFFER_RATIO), floor);
}

/** Whether an estimated input leaves room before automatic compaction starts. */
export function contextFits(
  endpoint: ServingEndpointSummary,
  inputTokens: number | undefined,
): boolean {
  return inputTokens === undefined || compactionThreshold(endpoint) > inputTokens;
}

function positiveLimit(value: number | null | undefined): number | undefined {
  return value != null && Number.isFinite(value) && value > 0 ? value : undefined;
}

/** Public catalog capability scale, revision 1. Scoped filter membership is not a measurement. */
export function modelCapabilityLevel(endpoint: ServingEndpointSummary): number | undefined {
  const measurement = endpoint.catalog?.evidence?.find(
    (item) =>
      item.usable !== false &&
      item.score != null &&
      item.metadata?.capability_revision === 1 &&
      item.dataset === "artificial-analysis" &&
      item.name === "intelligence_index",
  );
  const level = measurement?.metadata?.capability_level;
  return typeof level === "number" && Number.isSafeInteger(level) && level >= 0 ? level : undefined;
}
