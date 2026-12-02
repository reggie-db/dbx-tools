import { isRecord, trimToUndefined } from "@dbx-tools/shared-core";
import {
  ModelClass as ModelClassValues,
  type ModelClass as ModelClassType,
  type ModelQuery,
  type RankedModel,
  type ServingEndpointSummary,
} from "@dbx-tools/shared-model";
import { toModelDisplayName } from "@dbx-tools/shared-model";
import Fuse from "fuse.js";

import { classesAtOrBelow, CHAT_CLASS_ORDER, MODEL_CLASS_ORDER } from "./classes.ts";
import {
  classifyEndpoints,
  endpointCapabilities,
  supportsToolsByFamily,
  versionTuple,
} from "./classify.ts";
import {
  modelDefaultReasoningEffortFor,
  modelCatalogPolicyRecordFor,
  modelCatalogRecordFor,
  modelReasoningEffortsFor,
} from "./metadata.ts";
import { isOpenWeightsGpt, modelFamily, modelServiceNames } from "./policy.ts";

type ModelClass = ModelClassType;
const ModelClass = ModelClassValues;

const DEFAULT_FUZZY_THRESHOLD = 0.4;

interface NativeRankingOptions {
  readonly includeDeprecated?: boolean;
  readonly modelClass?: ModelClass;
  readonly preferSystemModels?: boolean;
  readonly task?: string;
}

/** Rank endpoint records through the TypeScript-owned model policy. */
export function rankEndpoints(
  endpoints: readonly ServingEndpointSummary[],
  query: ModelQuery = {},
  options: NativeRankingOptions = {},
): RankedModel[] {
  const defaultModelSource =
    query.modelSource ??
    (query.name === undefined && query.search === undefined ? "foundation" : undefined);
  const filtered = endpoints.filter(
    (endpoint) =>
      (defaultModelSource === undefined || endpoint.modelSource === defaultModelSource) &&
      matchesModelQuery(endpoint, query),
  );
  const originalByName = new Map(filtered.map((endpoint) => [endpoint.name, endpoint]));
  const normalized = filtered.map((endpoint) => ({
    ...endpoint,
    ...(options.modelClass ? { class: options.modelClass } : {}),
    ...(options.task ? { task: options.task } : {}),
  }));
  const classified = options.modelClass
    ? {
        [ModelClass.ChatThinking]: [],
        [ModelClass.ChatBalanced]: [],
        [ModelClass.ChatFast]: [],
        [ModelClass.Embedding]: [],
        [options.modelClass]: normalized,
      }
    : classifyEndpoints(normalized);
  const search = query.search?.trim();
  const requestedClass = options.modelClass ?? query.modelClass;
  const includeDeprecated = query.includeDeprecated ?? options.includeDeprecated ?? false;
  const preferSystemModels = options.preferSystemModels ?? false;
  const eligible = requestedClass ? classesAtOrBelow(requestedClass) : CHAT_CLASS_ORDER;
  const candidates: RankedModel[] = [];
  if (search && requestedClass === undefined) {
    const classByName = classifyEndpointClasses(normalized);
    for (const endpoint of normalized) {
      if (!includeDeprecated && isDeprecated(endpoint)) continue;
      const capabilities = endpointCapabilities(endpoint);
      if (!capabilities.chat || (query.requiresTools && !capabilities.tools)) continue;
      if (query.requiresStructuredOutput && !endpoint.supportsStructuredOutput) continue;
      candidates.push({
        endpoint,
        modelClass: classByName.get(endpoint.name) ?? ModelClass.ChatBalanced,
      });
    }
  } else {
    for (const modelClass of eligible) {
      for (const endpoint of classified[modelClass]) {
        if (!includeDeprecated && isDeprecated(endpoint)) continue;
        if (query.requiresTools && !endpointCapabilities(endpoint).tools) continue;
        if (query.requiresStructuredOutput && !endpoint.supportsStructuredOutput) continue;
        candidates.push({ endpoint, modelClass });
      }
    }
  }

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
    ranked =
      !search && requestedClass === undefined
        ? preferLatestWithinLeadingFamily(selectable, preferSystemModels)
        : selectable;
    if (!search && query.optimizeFor !== undefined) {
      ranked = [...ranked].sort((left, right) => compareOptimized(left, right, query.optimizeFor!));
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
  const restored = ranked.map((result) => ({
    ...result,
    endpoint: originalByName.get(result.endpoint.name) ?? result.endpoint,
  }));
  return query.limit === undefined ? restored : restored.slice(0, Math.max(0, query.limit));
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

function matchesModelQuery(endpoint: ServingEndpointSummary, query: ModelQuery): boolean {
  if (query.name !== undefined && endpoint.name !== query.name) return false;
  if (query.task !== undefined && endpoint.task !== query.task) return false;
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

/** Classify chat and embedding endpoints through the TypeScript-owned policy. */
export function classifyEndpointClasses(
  endpoints: readonly ServingEndpointSummary[],
): ReadonlyMap<string, ModelClass> {
  const classified = classifyEndpoints(endpoints);
  const result = new Map<string, ModelClass>();
  for (const modelClass of MODEL_CLASS_ORDER) {
    for (const endpoint of classified[modelClass]) result.set(endpoint.name, modelClass);
  }
  return result;
}

/** Normalize serialized SDK endpoint records without native bindings. */
export function normalizeEndpoints(endpoints: readonly unknown[]): ServingEndpointSummary[] {
  const summaries = endpoints.flatMap((value) => {
    const endpoint = record(value);
    const name = trimToUndefined(endpoint.name);
    if (!name) return [];
    const entities = endpointEntities(endpoint);
    const identities = [
      name,
      ...entities.flatMap((entity) =>
        [
          entityName(entity),
          trimToUndefined(foundationModel(entity).name),
          trimToUndefined(externalModel(entity).name),
        ].filter((identity): identity is string => Boolean(identity)),
      ),
    ];
    const modelServiceName = entities
      .map(
        (entity) =>
          trimToUndefined(foundationModel(entity).name) ?? entityName(entity),
      )
      .find(Boolean);
    const foundationModels = entities.map(foundationModel);
    const modelSource = foundationModels.some((model) => Object.keys(model).length > 0)
      ? "foundation"
      : "custom";
    const family =
      foundationModels.map((model) => trimToUndefined(model.model_class)).find(Boolean) ??
      identities.map(modelFamily).find(Boolean);
    const catalog = identities.map(modelCatalogRecordFor).find(Boolean);
    const reasoningEfforts =
      identities
        .map(modelReasoningEffortsFor)
        .sort((left, right) => right.length - left.length)[0] ?? [];
    const defaultReasoningEffort = identities
      .map(modelDefaultReasoningEffortFor)
      .find((effort) => effort !== undefined);
    const profile = entities.map(modelProfile).find(Boolean);
    const capabilitiesRecord = record(endpoint.capabilities);
    const foundationDescription = foundationModels
      .map((model) => trimToUndefined(model.description))
      .find(Boolean);
    const description = trimToUndefined(endpoint.description) ?? foundationDescription;
    const summary: ServingEndpointSummary = {
      name,
      displayName: toModelDisplayName(name, providedDisplayName(endpoint, entities)),
      ...(family ? { family } : {}),
      ...(trimToUndefined(endpoint.task) ? { task: trimToUndefined(endpoint.task) } : {}),
      ...(trimToUndefined(record(endpoint.state).ready)
        ? { state: trimToUndefined(record(endpoint.state).ready) }
        : {}),
      ...(description ? { description } : {}),
      supportsTools:
        booleanValue(capabilitiesRecord.function_calling) ??
        booleanValue(capabilitiesRecord.functionCalling) ??
        catalog?.capabilities.tools ??
        identities.some(supportsToolsByFamily),
      supportsStructuredOutput: identities.some(
        (identity) =>
          modelCatalogPolicyRecordFor(identity)?.capabilities.structured_output === true,
      ),
      ...(profile ? { profile } : {}),
      modelSource,
      serviceNames: Object.assign({}, ...identities.map(modelServiceNames)),
      ...(modelServiceName ? { modelServiceName } : {}),
      ...(reasoningEfforts.length ? { reasoningEfforts } : {}),
      ...(defaultReasoningEffort ? { defaultReasoningEffort } : {}),
      ...(catalog ? { catalog } : {}),
    };
    return [summary];
  });
  const classes = classifyEndpointClasses(summaries);
  return summaries.map((summary) => {
    const modelClass = classes.get(summary.name);
    return modelClass ? { ...summary, class: modelClass } : summary;
  });
}

function isDeprecated(endpoint: ServingEndpointSummary): boolean {
  return endpoint.catalog?.status === "deprecated" || endpoint.catalog?.status === "retired";
}

function compareRanked(left: RankedModel, right: RankedModel, preferSystemModels: boolean): number {
  const score = Math.round((left.score ?? 0) * 1000) - Math.round((right.score ?? 0) * 1000);
  if (score !== 0) return score;
  if (preferSystemModels) {
    const leftSystem = isSystemModel(left.endpoint);
    const rightSystem = isSystemModel(right.endpoint);
    if (leftSystem !== rightSystem) return leftSystem ? -1 : 1;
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
  return MODEL_CLASS_ORDER.indexOf(left.modelClass) - MODEL_CLASS_ORDER.indexOf(right.modelClass);
}

function preferSystemCandidates(candidates: readonly RankedModel[]): RankedModel[] {
  return [
    ...candidates.filter((candidate) => isSystemModel(candidate.endpoint)),
    ...candidates.filter((candidate) => !isSystemModel(candidate.endpoint)),
  ];
}

function isSystemModel(endpoint: ServingEndpointSummary): boolean {
  return endpoint.name.toLowerCase().startsWith("system.ai.");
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
  ].filter((value): value is string => Boolean(value));
}

function modelProfile(entity: Record<string, unknown>) {
  const foundation = foundationModel(entity);
  const source = record(foundation.ai_gateway_model_profile ?? foundation.aiGatewayModelProfile);
  const quality = finiteNumber(source.quality);
  const speed = finiteNumber(source.speed);
  const cost = finiteNumber(source.cost);
  if (quality === undefined && speed === undefined && cost === undefined) return undefined;
  return {
    ...(quality !== undefined ? { quality } : {}),
    ...(speed !== undefined ? { speed } : {}),
    ...(cost !== undefined ? { cost } : {}),
  };
}

function providedDisplayName(
  endpoint: Record<string, unknown>,
  entities: readonly Record<string, unknown>[],
): string | undefined {
  for (const tag of arrayValue(endpoint.tags).map(record)) {
    if (!["display_name", "displayName", "name"].includes(String(tag.key))) continue;
    const value = trimToUndefined(tag.value);
    if (value) return value;
  }
  return (
    entities
      .map((entity) => {
        const foundation = foundationModel(entity);
        return trimToUndefined(foundation.display_name) ?? trimToUndefined(foundation.displayName);
      })
      .find(Boolean) ??
    entities.map((entity) => trimToUndefined(externalModel(entity).name)).find(Boolean)
  );
}

function endpointEntities(endpoint: Record<string, unknown>): Record<string, unknown>[] {
  const config = record(endpoint.config);
  for (const key of ["served_entities", "servedEntities", "served_models", "servedModels"]) {
    const entities = arrayValue(config[key]);
    if (entities.length > 0) return entities.map(record);
  }
  return [];
}

function entityName(entity: Record<string, unknown>): string | undefined {
  return trimToUndefined(entity.entity_name) ?? trimToUndefined(entity.entityName);
}

function foundationModel(entity: Record<string, unknown>): Record<string, unknown> {
  return record(entity.foundation_model ?? entity.foundationModel);
}

function externalModel(entity: Record<string, unknown>): Record<string, unknown> {
  return record(entity.external_model ?? entity.externalModel);
}

function record(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

function arrayValue(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function booleanValue(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}
