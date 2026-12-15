/**
 * Runtime-independent model ranking and selection.
 *
 * @module
 */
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

import { rankEndpoints } from "./_ranking.ts";
import { FALLBACK_MODEL_IDS } from "./fallback.ts";
import { endpointSupportsTools } from "./policy.ts";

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
      return { modelId: input.explicit, source: "explicit" };
    }
    const [top] = lookupModels(endpoints, buildQuery(input, input.explicit), policy);
    if (input.requiresTools && !top) {
      throw new Error(`No tool-capable model matches "${input.explicit}"`);
    }
    return top
      ? { modelId: top.endpoint.name, source: "fuzzy-match" }
      : { modelId: input.explicit, source: "unmatched" };
  }

  if (input.modelGroup === undefined && input.fallbacks && input.fallbacks.length > 0) {
    const present = new Set(
      endpoints
        .filter((endpoint) => !input.requiresTools || endpointSupportsTools(endpoint))
        .map((endpoint) => endpoint.name),
    );
    const pinned = input.fallbacks.find((id) => present.has(id));
    if (pinned) return { modelId: pinned, source: "fallback" };
  }

  const source = input.modelGroup !== undefined ? "group" : "fallback";
  const [top] = lookupModels(endpoints, buildQuery(input, undefined), policy);
  if (top) return { modelId: top.endpoint.name, source };

  if (input.modelGroup !== undefined) {
    throw new Error(`No model in catalog group "${input.modelGroup}" is available`);
  }
  if (input.liveOnly) {
    throw new Error("No matching live Model Serving endpoint is available");
  }

  const floor = sequence(input.fallbacks ?? [])
    .concat(FALLBACK_MODEL_IDS)
    .distinct()
    .toArray();
  if (input.requiresTools) {
    const available = new Set(
      endpoints.filter(endpointSupportsTools).map((endpoint) => endpoint.name),
    );
    const selected = floor.find((id) => available.has(id));
    if (!selected) throw new Error("No tool-capable model is available");
    return { modelId: selected, source };
  }
  return { modelId: pickFirstAvailable(floor, endpoints), source };
}

function buildQuery(input: ResolveModelInput, search: string | undefined): ModelQuery {
  return {
    ...(search !== undefined ? { search } : {}),
    ...(input.modelGroup !== undefined ? { modelGroup: input.modelGroup } : {}),
    ...(input.requiresTools !== undefined ? { requiresTools: input.requiresTools } : {}),
    ...(input.requiresStructuredOutput !== undefined
      ? { requiresStructuredOutput: input.requiresStructuredOutput }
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
