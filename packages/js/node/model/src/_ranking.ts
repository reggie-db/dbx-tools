import type { ModelQuery, RankedModel, ServingEndpointSummary } from "@dbx-tools/shared-model";
import Fuse from "fuse.js";

import { endpointCapabilities, versionTuple } from "./classify.ts";
import { modelCatalogPolicyRecordFor } from "./metadata.ts";
import { isOpenWeightsGpt, modelFamily } from "./policy.ts";

/** Default fuzzy distance threshold below which a match is accepted. */
export const DEFAULT_FUZZY_THRESHOLD = 0.4;

interface NativeRankingOptions {
  readonly includeDeprecated?: boolean;
  readonly preferSystemModels?: boolean;
  readonly task?: string;
}

/** Rank endpoint records without creating a second model-tier policy. */
export function rankEndpoints(
  endpoints: readonly ServingEndpointSummary[],
  query: ModelQuery = {},
  options: NativeRankingOptions = {},
): RankedModel[] {
  const defaultModelSource =
    query.modelSource ??
    (query.name === undefined && query.search === undefined ? "foundation" : undefined);
  const normalized = endpoints
    .map((endpoint) => ({
      ...endpoint,
      ...(options.task ? { task: options.task } : {}),
    }))
    .filter(
      (endpoint) =>
        (defaultModelSource === undefined || endpoint.modelSource === defaultModelSource) &&
        matchesModelQuery(endpoint, query),
    );
  const search = query.search?.trim();
  const includeDeprecated = query.includeDeprecated ?? options.includeDeprecated ?? false;
  const preferSystemModels = options.preferSystemModels ?? false;
  const candidates = normalized
    .filter((endpoint) => includeDeprecated || !isDeprecated(endpoint))
    .filter((endpoint) => {
      const capabilities = endpointCapabilities(endpoint);
      if (query.requiresTools && !capabilities.tools) return false;
      if (query.requiresStructuredOutput && !endpoint.supportsStructuredOutput) return false;
      if (query.requiresImageInput && !acceptsImageInput(endpoint)) return false;
      if (query.modelTier !== undefined && !capabilities.chat) return false;
      if (
        search === undefined &&
        query.task === undefined &&
        query.dimension === undefined &&
        query.minDimension === undefined &&
        query.maxDimension === undefined
      ) {
        return capabilities.chat;
      }
      return capabilities.chat || capabilities.embedding;
    })
    .map((endpoint): RankedModel => ({ endpoint }));

  const exact = search
    ? candidates.find((candidate) => candidate.endpoint.name === search)
    : undefined;
  let ranked: RankedModel[];
  if (exact) {
    ranked = [{ ...exact, score: 0 }];
  } else {
    const selectable = preferSystemModels
      ? preferSystemCandidates(candidates)
      : candidates.filter((candidate) => !isSystemModel(candidate.endpoint));
    ranked = [...selectable].sort((left, right) => compareRanked(left, right, preferSystemModels));
    if (!search && query.optimizeFor !== undefined) {
      ranked.sort((left, right) => compareOptimized(left, right, query.optimizeFor!));
    }
    if (!search && query.optimizeFor === undefined) {
      ranked = preferLatestWithinLeadingFamily(ranked, preferSystemModels);
    }
    if (search) {
      const threshold = query.threshold ?? DEFAULT_FUZZY_THRESHOLD;
      const searchTokens = tokenize(search);
      const tokenMatches = selectable
        .filter((candidate) => {
          const candidateTokens = new Set(searchableValues(candidate.endpoint).flatMap(tokenize));
          return (
            searchTokens.length > 0 && searchTokens.every((token) => candidateTokens.has(token))
          );
        })
        .map((candidate) => ({ ...candidate, score: 0 }));
      if (tokenMatches.length > 0) {
        ranked = tokenMatches.sort((left, right) => compareRanked(left, right, preferSystemModels));
      } else {
        const fuse = new Fuse(selectable, {
          keys: [
            "endpoint.name",
            "endpoint.displayName",
            "endpoint.family",
            "endpoint.modelServiceName",
            "endpoint.serviceNames",
            "endpoint.catalog.aliases",
          ],
          threshold,
          ignoreLocation: true,
          includeScore: true,
          useExtendedSearch: true,
          isCaseSensitive: false,
        });
        const normalizedSearch = tokenize(search).join(" ");
        ranked = normalizedSearch
          ? fuse
              .search(normalizedSearch)
              .filter((result) => (result.score ?? 0) <= threshold)
              .map((result) => ({ ...result.item, score: result.score ?? 0 }))
              .sort((left, right) => compareRanked(left, right, preferSystemModels))
          : [];
      }
    }
  }
  return query.limit === undefined ? ranked : ranked.slice(0, Math.max(0, query.limit));
}

/** True when the endpoint's published record accepts image input; unknown models do not. */
export function acceptsImageInput(endpoint: ServingEndpointSummary): boolean {
  return modelCatalogPolicyRecordFor(endpoint)?.modalities.input.includes("image") === true;
}

function matchesModelQuery(endpoint: ServingEndpointSummary, query: ModelQuery): boolean {
  if (query.name !== undefined && endpoint.name !== query.name) return false;
  if (query.task !== undefined && endpoint.task !== query.task) return false;
  if (
    query.requiresForcedToolChoice &&
    endpoint.catalog?.capabilities.forced_tool_choice === false
  ) {
    return false;
  }
  if (
    query.modelTier !== undefined &&
    !endpoint.catalog?.tiers?.some(({ tier }) => tier === query.modelTier)
  ) {
    return false;
  }
  if (
    query.reasoningEffort !== undefined &&
    !endpoint.reasoningEfforts?.includes(query.reasoningEffort)
  ) {
    return false;
  }
  if (
    query.dimension !== undefined ||
    query.minDimension !== undefined ||
    query.maxDimension !== undefined
  ) {
    if (endpoint.dimension === undefined) return false;
    if (query.dimension !== undefined && endpoint.dimension !== query.dimension) return false;
    if (query.minDimension !== undefined && endpoint.dimension < query.minDimension) return false;
    if (query.maxDimension !== undefined && endpoint.dimension > query.maxDimension) return false;
  }
  return true;
}

function compareOptimized(
  left: RankedModel,
  right: RankedModel,
  optimizeFor: NonNullable<ModelQuery["optimizeFor"]>,
): number {
  if (optimizeFor === "speed") {
    const leftReasoning = Boolean(left.endpoint.reasoningEfforts?.length);
    const rightReasoning = Boolean(right.endpoint.reasoningEfforts?.length);
    if (leftReasoning !== rightReasoning) return leftReasoning ? 1 : -1;
  }
  const leftValue = left.endpoint.profile?.[optimizeFor];
  const rightValue = right.endpoint.profile?.[optimizeFor];
  if (leftValue !== undefined || rightValue !== undefined) {
    if (leftValue === undefined) return 1;
    if (rightValue === undefined) return -1;
    const difference = optimizeFor === "cost" ? leftValue - rightValue : rightValue - leftValue;
    if (difference !== 0) return difference;
  }
  return compareRanked(left, right, false);
}

function compareRanked(left: RankedModel, right: RankedModel, preferSystemModels: boolean): number {
  const score = Math.round((left.score ?? 0) * 1000) - Math.round((right.score ?? 0) * 1000);
  if (score !== 0) return score;
  if (preferSystemModels) {
    const leftSystem = isSystemModel(left.endpoint);
    const rightSystem = isSystemModel(right.endpoint);
    if (leftSystem !== rightSystem) return leftSystem ? -1 : 1;
  }
  const leftQuality = left.endpoint.profile?.quality;
  const rightQuality = right.endpoint.profile?.quality;
  if (leftQuality !== undefined || rightQuality !== undefined) {
    if (leftQuality === undefined) return 1;
    if (rightQuality === undefined) return -1;
    const profileQuality = rightQuality - leftQuality;
    if (profileQuality !== 0) return profileQuality;
  }
  const leftOss = isOpenWeightsGpt(left.endpoint.name);
  const rightOss = isOpenWeightsGpt(right.endpoint.name);
  if (leftOss !== rightOss) return leftOss ? 1 : -1;
  const leftVersion = versionTuple(left.endpoint.name);
  const rightVersion = versionTuple(right.endpoint.name);
  for (let index = 0; index < 3; index += 1) {
    const version = rightVersion[index]! - leftVersion[index]!;
    if (version !== 0) return version;
  }
  const variant = modelVariantRank(left.endpoint.name) - modelVariantRank(right.endpoint.name);
  if (variant !== 0) return variant;
  return left.endpoint.name.localeCompare(right.endpoint.name);
}

function preferLatestWithinLeadingFamily(
  candidates: readonly RankedModel[],
  preferSystemModels: boolean,
): RankedModel[] {
  const leading = candidates[0];
  if (!leading) return [];
  const family = modelFamily(leading.endpoint.name);
  if (!family) return [...candidates];
  const sameFamily = candidates
    .filter((candidate) => modelFamily(candidate.endpoint.name) === family)
    .sort((left, right) => compareRanked(left, right, preferSystemModels));
  const selected = new Set(sameFamily.map((candidate) => candidate.endpoint.name));
  return [
    ...sameFamily,
    ...candidates.filter((candidate) => !selected.has(candidate.endpoint.name)),
  ];
}

function preferSystemCandidates(candidates: readonly RankedModel[]): RankedModel[] {
  return [
    ...candidates.filter((candidate) => isSystemModel(candidate.endpoint)),
    ...candidates.filter((candidate) => !isSystemModel(candidate.endpoint)),
  ];
}

function isDeprecated(endpoint: ServingEndpointSummary): boolean {
  return endpoint.catalog?.status === "deprecated" || endpoint.catalog?.status === "retired";
}

/**
 * A `system.ai.*` duplicate of a model that also has a serving endpoint. A Unity
 * Gateway-only model is not one: its service is the only way to reach it.
 */
function isSystemModel(endpoint: ServingEndpointSummary): boolean {
  return endpoint.name.toLowerCase().startsWith("system.ai.") && endpoint.unityGatewayOnly !== true;
}

function modelVariantRank(name: string): number {
  if (!/(?:^|[-_.])gpt(?:[-_.]|$)/i.test(name)) return 2;
  if (/(?:^|[-_.])sol(?:[-_.]|$)/i.test(name)) return 0;
  if (/(?:^|[-_.])luna(?:[-_.]|$)/i.test(name)) return 1;
  return 2;
}

function tokenize(value: string): string[] {
  return value.toLowerCase().match(/[a-z0-9]+/g) ?? [];
}

function searchableValues(endpoint: ServingEndpointSummary): string[] {
  return [
    endpoint.name,
    endpoint.displayName,
    endpoint.family,
    endpoint.modelServiceName,
    ...Object.values(endpoint.serviceNames ?? {}),
    // Catalog-documented names, such as the legacy endpoint name of a model whose
    // record is keyed by its Unity Gateway service.
    ...(endpoint.catalog?.aliases ?? []),
  ].filter((value): value is string => Boolean(value));
}
