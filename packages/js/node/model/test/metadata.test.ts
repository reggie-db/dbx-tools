import assert from "node:assert/strict";
import test, { describe, it } from "node:test";
import { parseModelCatalog } from "@dbx-tools/dbx-model-catalog/browser";
import type { ServingEndpointSummary } from "@dbx-tools/shared-model";

import {
  adaptInferenceTemperature,
  estimateModelTokenPrice,
  modelCatalogRecordFor,
  modelDefaultReasoningEffortFor,
  modelLatencyFor,
  modelRankingsFor,
  modelRateLimitsFor,
  modelReasoningEffortsFor,
  modelReasoningLevelsFor,
  modelTemperatureSupportFor,
} from "../src/metadata.ts";
import { fixtureCatalogRecord } from "./fixtures/model-catalog/record.ts";

const FIXTURE = parseModelCatalog(
  await Bun.file(new URL("./fixtures/model-catalog/catalog.json", import.meta.url)).json(),
);
const RECORD = {
  ...FIXTURE.models["databricks-gpt-test"]!,
  id: "databricks-gpt-test",
};

test("returns catalog-owned records and fields without translating their shape", () => {
  const record = RECORD;
  const endpoint: ServingEndpointSummary = { name: "catalog-record", catalog: record };
  assert.equal(modelCatalogRecordFor(endpoint), record);
  assert.equal(modelLatencyFor(endpoint), record.latency);
  assert.equal(modelRankingsFor(endpoint), record.rankings);
  assert.equal(modelRateLimitsFor(endpoint), record.rate_limits ?? undefined);
  assert.equal(modelTemperatureSupportFor(endpoint), record.capabilities.temperature ?? undefined);
});

test("uses direct catalog records and live endpoint augmentation", () => {
  const record = RECORD;
  assert.equal(modelCatalogRecordFor(record)?.id, record.id);
  assert.equal(
    modelCatalogRecordFor({ name: "workspace-endpoint", catalog: record })?.id,
    record.id,
  );
});

test("estimates cost from catalog-owned average price records", () => {
  const record = RECORD;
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
  assert.throws(() => estimateModelTokenPrice(record, { inputTokens: -1 }), RangeError);
});

test("uses catalog short-context rates as the default token price", () => {
  const record = RECORD;
  const estimate = estimateModelTokenPrice(record, {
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
  const record = RECORD;
  assert.ok(modelReasoningLevelsFor(record).length > 0);
  assert.ok(modelReasoningLevelsFor("unknown-model").length > 0);
});

test("preserves exact catalog efforts and only publishes concrete defaults", () => {
  const record = RECORD;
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
  assert.equal(modelDefaultReasoningEffortFor(record), "medium");
});

describe("adaptInferenceTemperature", () => {
  it("clamps temperature for models.dev-supported Databricks models", () => {
    const model = {
      name: "databricks-gpt-5-4",
      catalog: fixtureCatalogRecord("databricks-gpt-5-4", {
        capabilities: {
          ...fixtureCatalogRecord("base").capabilities,
          temperature: true,
        },
      }),
    };
    assert.deepEqual(adaptInferenceTemperature(model, { temperature: -1 }), {
      temperature: 0,
    });
    assert.deepEqual(adaptInferenceTemperature(model, { temperature: 3 }), {
      temperature: 2,
    });
    const supported = { temperature: 1 };
    assert.equal(adaptInferenceTemperature(model, supported), supported);
  });

  it("omits catalog-unsupported temperature and preserves unknown custom models", () => {
    const unsupported = {
      name: "databricks-gpt-5-5-pro",
      catalog: fixtureCatalogRecord("databricks-gpt-5-5-pro", {
        capabilities: {
          ...fixtureCatalogRecord("base").capabilities,
          temperature: false,
        },
      }),
    };
    assert.deepEqual(adaptInferenceTemperature(unsupported, { temperature: 1 }), {});
    const custom = { temperature: 3 };
    const omitted = { model: "custom-model" };
    assert.equal(adaptInferenceTemperature("custom-model", custom), custom);
    assert.equal(adaptInferenceTemperature(unsupported, omitted), omitted);
  });
});
