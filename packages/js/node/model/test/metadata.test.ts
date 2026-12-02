import assert from "node:assert/strict";
import test from "node:test";
import { bundledModelCatalogIndex } from "@dbx-tools/dbx-model-catalog/snapshot";
import type { ServingEndpointSummary } from "@dbx-tools/shared-model";

import {
  estimateModelTokenPrice,
  modelCatalogPolicyRecordFor,
  modelCatalogRecordFor,
  modelCatalogUpdatedAt,
  modelLatencyFor,
  modelDefaultReasoningEffortFor,
  modelRankingsFor,
  modelRateLimitsFor,
  modelReasoningEffortsFor,
  modelReasoningLevelsFor,
  modelTemperatureSupportFor,
} from "../src/metadata.ts";

test("returns catalog-owned records and fields without translating their shape", () => {
  const record = bundledModelCatalogIndex.records.find(
    (candidate) => candidate.latency && candidate.rankings.length > 0,
  );
  assert.ok(record);
  const endpoint: ServingEndpointSummary = { name: "catalog-record", catalog: record };
  assert.equal(modelCatalogRecordFor(endpoint), record);
  assert.equal(modelLatencyFor(endpoint), record.latency);
  assert.equal(modelRankingsFor(endpoint), record.rankings);
  assert.equal(modelRateLimitsFor(endpoint), record.rate_limits ?? undefined);
  assert.equal(modelTemperatureSupportFor(endpoint), record.capabilities.temperature ?? undefined);
});

test("resolves catalog aliases and live endpoint augmentation", () => {
  const record = bundledModelCatalogIndex.records.find((candidate) => candidate.aliases.length > 0);
  assert.ok(record);
  assert.equal(modelCatalogRecordFor(record.aliases[0]!)?.id, record.id);
  assert.equal(
    modelCatalogRecordFor({ name: "workspace-endpoint", catalog: record })?.id,
    record.id,
  );
});

test("inherits a prior direct record only for local newer-version policy", () => {
  const inherited = modelCatalogPolicyRecordFor("databricks-gpt-99-sol");
  assert.ok(inherited);
  assert.equal(inherited.family, "gpt-sol");
  assert.equal(modelCatalogRecordFor("databricks-gpt-99-sol"), undefined);
});

test("estimates cost from catalog-owned average price records", () => {
  const record = bundledModelCatalogIndex.records.find(
    (candidate) =>
      candidate.average_price.DBU?.rates.input !== undefined &&
      candidate.average_price.DBU?.rates.output !== undefined,
  );
  assert.ok(record);
  const endpoint: ServingEndpointSummary = { name: "priced-model", catalog: record };
  const estimate = estimateModelTokenPrice(endpoint, {
    inputTokens: 1_000_000,
    outputTokens: 1_000_000,
  });
  assert.ok(estimate);
  assert.equal(estimate.catalog, record);
  assert.equal(
    estimate.price.dbu,
    record.average_price.DBU!.rates.input! + record.average_price.DBU!.rates.output!,
  );
  assert.throws(() => estimateModelTokenPrice(record.id, { inputTokens: -1 }), RangeError);
});

test("uses catalog short-context rates as the default token price", () => {
  const record = bundledModelCatalogIndex.records.find(
    (candidate) =>
      candidate.average_price.DBU?.rates.short_context_input !== undefined &&
      candidate.average_price.DBU?.rates.short_context_output !== undefined,
  );
  assert.ok(record);
  const estimate = estimateModelTokenPrice(record.id, {
    inputTokens: 1_000_000,
    outputTokens: 1_000_000,
  });
  assert.ok(estimate);
  assert.equal(
    estimate.price.dbu,
    record.average_price.DBU!.rates.short_context_input! +
      record.average_price.DBU!.rates.short_context_output!,
  );
});

test("uses catalog reasoning efforts before local family defaults", () => {
  const record = bundledModelCatalogIndex.records.find(
    (candidate) =>
      candidate.capabilities.reasoning?.supported === true &&
      Boolean(candidate.capabilities.reasoning.effort?.length),
  );
  assert.ok(record);
  assert.ok(modelReasoningLevelsFor(record.id).length > 0);
  assert.ok(modelReasoningLevelsFor("unknown-model").length > 0);
});

test("preserves exact catalog efforts and only publishes concrete defaults", () => {
  const record = bundledModelCatalogIndex.records.find(
    (candidate) => candidate.capabilities.reasoning?.supported === true,
  );
  assert.ok(record);
  const endpoint: ServingEndpointSummary = {
    name: "workspace-reasoner",
    catalog: {
      ...record,
      capabilities: {
        ...record.capabilities,
        reasoning: {
          supported: true as const,
          effort: ["none", "minimal", "low", "medium", "high", "xhigh", "max"],
          default_effort: "none" as const,
        },
      },
    },
  };

  assert.deepEqual(modelReasoningEffortsFor(endpoint), [
    "none",
    "minimal",
    "low",
    "medium",
    "high",
    "xhigh",
    "max",
  ]);
  assert.equal(modelDefaultReasoningEffortFor(endpoint), "none");
  assert.equal(modelDefaultReasoningEffortFor(record.id), undefined);
});

test("reports the active catalog publication timestamp", () => {
  const updatedAt = modelCatalogUpdatedAt();
  assert.equal(Number.isNaN(Date.parse(updatedAt)), false);
});
