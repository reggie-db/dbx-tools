/**
 * Direct access to the public model catalog plus locally learned reasoning ladders.
 *
 * Public model records, capabilities, lifecycle, rankings, latency, limits, and
 * prices remain owned by `@dbx-tools/dbx-model-catalog`. This package owns only
 * workspace identity matching, limited newer-version policy inheritance, price
 * estimation, and error-learned reasoning state.
 *
 * @module
 */
import type { ModelCatalogClient } from "@dbx-tools/dbx-model-catalog";
import type {
  CatalogModelRecord,
  Latency,
  Price,
  RateLimits,
} from "@dbx-tools/dbx-model-catalog/browser";
import type { CloudProvider } from "@dbx-tools/shared-core";
import {
  ReasoningEffortSchema,
  type ReasoningEffort,
  type ModelTokenUsage as ReportedTokenUsage,
  type ServingEndpointSummary,
} from "@dbx-tools/shared-model";

import { unique } from "./_unique.ts";
import { compareVersionTuples, versionTuple } from "./classify.ts";
import { createMetadataCache, mergePreferFreshRecord } from "./metadata-cache.ts";
import {
  modelFamily,
  modelReasoningEfforts as fallbackReasoningEfforts,
  modelSearchQuery,
} from "./policy.ts";
import {
  defaultReasoningLevels,
  documentedReasoningLevels,
  parseReasoning,
  parseReasoningLevels,
  ReasoningLevel,
  type ReasoningModelCatalogue,
  uniqueReasoningLevels,
} from "./reasoning-translation.ts";

interface MetadataIndex {
  readonly learnedReasoning: ReasoningModelCatalogue;
}

/** Catalog-resolved input accepted by pure metadata policy helpers. */
export type CatalogMetadataInput = string | ServingEndpointSummary | CatalogModelRecord;

/** Token counts used to estimate one Databricks model invocation. */
export interface ModelTokenUsage extends Readonly<
  Pick<ReportedTokenUsage, "inputTokens" | "outputTokens" | "cacheReadTokens" | "cacheWriteTokens">
> {
  readonly cacheWriteOneHourTokens?: number;
}

/** Select a cloud-specific price instead of the catalog's normalized average. */
export interface EstimateModelTokenPriceOptions {
  readonly cloud?: CloudProvider;
}

/** Estimated cost using catalog-owned DBU and USD price records. */
export interface ModelTokenPriceEstimate {
  readonly model: string;
  readonly catalog: CatalogModelRecord;
  readonly rate: Price;
  readonly price: Readonly<{
    dbu: number;
    usd?: number;
  }>;
}

const learnedReasoningCache = createMetadataCache<
  Readonly<Record<string, readonly ReasoningLevel[]>>
>({
  key: "learned-reasoning",
  fallback: {},
  merge: mergePreferFreshRecord,
});

let liveIndex: MetadataIndex | undefined;

function metadataIndex(): MetadataIndex {
  return (
    liveIndex ?? {
      learnedReasoning: {},
    }
  );
}

/** Resolve a catalog record through the asynchronous catalog owner. */
export async function loadModelCatalogRecord(
  client: ModelCatalogClient,
  model: CatalogMetadataInput,
): Promise<CatalogModelRecord | undefined> {
  if (isCatalogRecord(model)) return model;
  if (typeof model !== "string" && model.catalog) return model.catalog;
  for (const identity of modelIdentities(model)) {
    const record = await client.get(identity);
    if (record) return record;
  }
  return undefined;
}

/** Resolve the direct catalog record for a model identity or live endpoint. */
export function modelCatalogRecordFor(model: CatalogMetadataInput): CatalogModelRecord | undefined {
  if (isCatalogRecord(model)) return model;
  if (typeof model !== "string" && model.catalog) return model.catalog;
  return undefined;
}

/** Resolve the catalog record used for local model-selection policy. */
export function modelCatalogPolicyRecordFor(
  model: CatalogMetadataInput,
  records: readonly CatalogModelRecord[] = [],
): CatalogModelRecord | undefined {
  const exact = modelCatalogRecordFor(model);
  if (exact) return exact;
  for (const identity of modelIdentities(model)) {
    const inherited = inheritedCatalogRecord(identity, records);
    if (inherited) return inherited;
  }
  return undefined;
}

/** Resolve catalog-owned pay-per-token limits. */
export function modelRateLimitsFor(model: CatalogMetadataInput): RateLimits | undefined {
  return modelCatalogPolicyRecordFor(model)?.rate_limits ?? undefined;
}

/** Resolve catalog-owned latency measurements. */
export function modelLatencyFor(model: CatalogMetadataInput): Latency | undefined {
  return modelCatalogPolicyRecordFor(model)?.latency ?? undefined;
}

/** Resolve catalog-owned competitive rankings. */
export function modelRankingsFor(
  model: CatalogMetadataInput,
): CatalogModelRecord["rankings"] | undefined {
  return modelCatalogPolicyRecordFor(model)?.rankings;
}

/** Resolve explicit catalog temperature support, or undefined when unpublished. */
export function modelTemperatureSupportFor(model: CatalogMetadataInput): boolean | undefined {
  return modelCatalogPolicyRecordFor(model)?.capabilities.temperature ?? undefined;
}

/** Lowest and highest temperature Databricks serving accepts. */
const TEMPERATURE_RANGE = { min: 0, max: 2 } as const;

/**
 * Fit a request's `temperature` to `model`: drop it when the catalog says the
 * model takes none, clamp it to the Databricks range when the model takes one,
 * and keep it as sent when the catalog does not say. The same body when
 * nothing changes.
 */
export function adaptInferenceTemperature(
  model: CatalogMetadataInput,
  body: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  const { temperature, ...rest } = body;
  if (typeof temperature !== "number") return body;
  const supported = modelTemperatureSupportFor(model);
  if (supported === undefined) return body;
  if (!supported) return rest;
  const clamped = Math.min(TEMPERATURE_RANGE.max, Math.max(TEMPERATURE_RANGE.min, temperature));
  return clamped === temperature ? body : { ...body, temperature: clamped };
}

/** Estimate invocation price from catalog-owned Databricks token rates. */
export function estimateModelTokenPrice(
  model: CatalogMetadataInput,
  usage: ModelTokenUsage,
  options: EstimateModelTokenPriceOptions = {},
): ModelTokenPriceEstimate | undefined {
  const catalog = modelCatalogPolicyRecordFor(model);
  if (!catalog) return undefined;
  const dbuRate = options.cloud ? catalog.price[options.cloud]?.DBU : catalog.average_price.DBU;
  if (!dbuRate) return undefined;
  const usdRate = options.cloud ? catalog.price[options.cloud]?.USD : catalog.average_price.USD;
  const counts = tokenCounts(usage);
  const dbu = priceForCounts(dbuRate, counts);
  if (dbu === undefined) return undefined;
  const usd = usdRate ? priceForCounts(usdRate, counts) : undefined;
  return {
    model: modelPrimaryIdentity(model),
    catalog,
    rate: dbuRate,
    price: {
      dbu,
      ...(usd === undefined ? {} : { usd }),
    },
  };
}

/** Return published catalog reasoning ladders keyed by stable model id. */
export function reasoningModelCatalogue(
  records: readonly CatalogModelRecord[] = [],
): ReasoningModelCatalogue {
  return Object.freeze(
    Object.fromEntries(
      records.flatMap((record) => {
        const levels = catalogReasoningLevels(record);
        return levels?.length ? [[record.id, Object.freeze(levels)]] : [];
      }),
    ),
  );
}

/** Store supported levels learned from an upstream error. */
export async function rememberReasoningLevels(
  model: string,
  levels: readonly ReasoningLevel[],
): Promise<ReasoningLevel[]> {
  const unique = uniqueReasoningLevels(levels);
  if (unique.length === 0) return modelReasoningLevelsFor(model);
  const key = modelKey(model);
  if (!key) return modelReasoningLevelsFor(model);
  const catalogue = await learnedReasoningCache.update((current) => ({
    ...current,
    [key]: unique,
  }));
  liveIndex = {
    ...metadataIndex(),
    learnedReasoning: freezeLearnedCatalogue(catalogue),
  };
  return [...unique];
}

/** Parse and store a reasoning ladder only when the catalog does not publish one. */
export async function learnReasoningLevelsFromError(
  model: CatalogMetadataInput,
  body: unknown,
): Promise<ReasoningLevel[]> {
  const published = catalogReasoningLevels(modelCatalogPolicyRecordFor(model));
  if (published?.length) return published;
  return rememberReasoningLevels(modelPrimaryIdentity(model), parseReasoningLevels(body));
}

/** Resolve catalog, learned, then family-default reasoning levels. */
export function modelReasoningLevelsFor(model: CatalogMetadataInput): ReasoningLevel[] {
  const published = catalogReasoningLevels(modelCatalogPolicyRecordFor(model));
  if (published?.length) return published;
  for (const identity of modelIdentities(model)) {
    const learned = documentedReasoningLevels(identity, metadataIndex().learnedReasoning);
    if (learned?.length) return learned;
  }
  return defaultReasoningLevels(modelPrimaryIdentity(model));
}

/** Resolve exact catalog efforts, then learned and family fallback efforts. */
export function modelReasoningEffortsFor(model: CatalogMetadataInput): ReasoningEffort[] {
  const published = catalogReasoningEfforts(modelCatalogPolicyRecordFor(model));
  if (published?.length) return published;
  for (const identity of modelIdentities(model)) {
    const learned = documentedReasoningLevels(identity, metadataIndex().learnedReasoning);
    if (learned?.length) return unique(learned.map(reasoningEffort));
  }
  return unique(fallbackReasoningEfforts(modelPrimaryIdentity(model)));
}

/** Resolve the concrete documented default effort, or undefined when omission is the default. */
export function modelDefaultReasoningEffortFor(
  model: CatalogMetadataInput,
): ReasoningEffort | undefined {
  const reasoning = modelCatalogPolicyRecordFor(model)?.capabilities.reasoning;
  if (!reasoning?.supported || reasoning.default_effort == null) return undefined;
  const parsed = ReasoningEffortSchema.safeParse(reasoning.default_effort);
  return parsed.success ? parsed.data : undefined;
}

function catalogReasoningLevels(
  record: CatalogModelRecord | undefined,
): ReasoningLevel[] | undefined {
  const reasoning = record?.capabilities.reasoning;
  if (!reasoning?.supported || !reasoning.effort?.length) return undefined;
  const levels = uniqueReasoningLevels(
    reasoning.effort.flatMap((effort) => parseReasoning(effort) ?? []),
  );
  return levels.length ? levels : undefined;
}

function catalogReasoningEfforts(
  record: CatalogModelRecord | undefined,
): ReasoningEffort[] | undefined {
  const reasoning = record?.capabilities.reasoning;
  if (!reasoning?.supported || !reasoning.effort?.length) return undefined;
  const efforts = unique(
    reasoning.effort.flatMap((effort) => {
      const parsed = ReasoningEffortSchema.safeParse(effort);
      return parsed.success ? [parsed.data] : [];
    }),
  );
  return efforts.length ? efforts : undefined;
}

function reasoningEffort(level: ReasoningLevel): ReasoningEffort {
  return level === ReasoningLevel.ExtraHigh ? "xhigh" : level;
}

function freezeLearnedCatalogue(
  models: Readonly<Record<string, readonly ReasoningLevel[]>>,
): ReasoningModelCatalogue {
  return Object.freeze(
    Object.fromEntries(
      Object.entries(models).map(([key, levels]) => [
        key,
        Object.freeze(uniqueReasoningLevels(levels)),
      ]),
    ),
  );
}

function modelIdentities(model: CatalogMetadataInput): string[] {
  if (typeof model === "string") return [model];
  if (isCatalogRecord(model)) return [model.id, model.name, ...model.aliases];
  return [
    model.name,
    model.displayName,
    model.modelServiceName,
    ...Object.values(model.serviceNames ?? {}),
  ].filter((value): value is string => Boolean(value));
}

function modelPrimaryIdentity(model: CatalogMetadataInput): string {
  if (typeof model === "string") return model;
  if (isCatalogRecord(model)) return model.id;
  return model.modelServiceName ?? model.name;
}

function isCatalogRecord(model: CatalogMetadataInput): model is CatalogModelRecord {
  return typeof model !== "string" && "id" in model && "capabilities" in model;
}

function inheritedCatalogRecord(
  identity: string,
  records: readonly CatalogModelRecord[],
): CatalogModelRecord | undefined {
  const family = modelFamily(identity);
  const variant = modelVariant(identity);
  const targetVersion = versionTuple(identity);
  if (!family || !variant || targetVersion.every((value) => value === 0)) return undefined;
  return records
    .filter((record) => {
      if (modelFamily(record.id) !== family || modelVariant(record.id) !== variant) return false;
      const version = versionTuple(record.id);
      return (
        !version.every((value) => value === 0) && compareVersionTuples(targetVersion, version) >= 0
      );
    })
    .sort((left, right) => compareVersionTuples(versionTuple(right.id), versionTuple(left.id)))[0];
}

function modelVariant(identity: string): string | undefined {
  const query = modelSearchQuery(identity);
  if (!query) return undefined;
  const [family, ...tokens] = query.split(" ");
  return `${family}:${tokens.filter((token) => !/^\d+$/.test(token)).join("-")}`;
}

function tokenCounts(usage: ModelTokenUsage): Readonly<Record<string, number>> {
  return {
    input: tokenCount(usage.inputTokens, "inputTokens"),
    output: tokenCount(usage.outputTokens, "outputTokens"),
    cache_read: tokenCount(usage.cacheReadTokens, "cacheReadTokens"),
    cache_write: tokenCount(usage.cacheWriteTokens, "cacheWriteTokens"),
    cache_write_1hr: tokenCount(usage.cacheWriteOneHourTokens, "cacheWriteOneHourTokens"),
  };
}

function priceForCounts(rate: Price, counts: Readonly<Record<string, number>>): number | undefined {
  let price = 0;
  for (const [name, tokens] of Object.entries(counts)) {
    if (tokens === 0) continue;
    const perMillionTokens = rate.rates[name] ?? rate.rates[`short_context_${name}`];
    if (perMillionTokens === undefined) return undefined;
    price += (tokens / 1_000_000) * perMillionTokens;
  }
  return price;
}

function tokenCount(value: number | undefined, field: string): number {
  if (value === undefined) return 0;
  if (!Number.isFinite(value) || value < 0 || !Number.isInteger(value)) {
    throw new RangeError(`${field} must be a nonnegative integer`);
  }
  return value;
}

function modelKey(value: string): string | undefined {
  return modelSearchQuery(value)?.replaceAll(" ", "-");
}
