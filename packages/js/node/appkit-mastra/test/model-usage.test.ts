import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { estimateModelTokenPrice } from "@dbx-tools/model";
import { RequestContext } from "@mastra/core/request-context";
// eslint-disable-next-line import/no-relative-packages -- Reuse the model package's deterministic catalog fixture.
import { fixtureCatalogRecord } from "../../model/test/fixtures/model-catalog/record.ts";

import { modelRoutePartData, modelUsagePartData } from "../src/model-usage.ts";
import { MASTRA_MODEL_ROUTE_KEY } from "../src/serving.ts";

const GPT_5_4_CATALOG = fixtureCatalogRecord("databricks-gpt-5-4");
const GPT_5_4_PRICE = GPT_5_4_CATALOG.average_price.DBU;
assert.ok(GPT_5_4_PRICE);

describe("Mastra model usage events", () => {
  it("retains the requested model alongside the concrete selected model", () => {
    const context = new RequestContext();
    context.set(MASTRA_MODEL_ROUTE_KEY, {
      requestedModel: "auto",
      model: "databricks-gpt-5-4",
      selection: "smart-router",
    });
    assert.equal(modelRoutePartData(context)?.requestedModel, "auto");
    assert.equal(modelUsagePartData(context, { totalTokens: 1 })?.requestedModel, "auto");
  });

  it("publishes routing, cumulative tokens, and estimated cost", () => {
    const requestContext = new RequestContext();
    requestContext.set(MASTRA_MODEL_ROUTE_KEY, {
      model: "databricks-gpt-5-4",
      selection: "smart-router",
      catalog: GPT_5_4_CATALOG,
      smartRouter: {
        selectedModel: "databricks-gpt-5-4",
        routeModel: "system.ai.gpt-5-4",
        harness: "codex",
        routerName: "task_v3",
        source: "router",
      },
    });

    assert.deepEqual(modelRoutePartData(requestContext, "run-1"), {
      runId: "run-1",
      model: "databricks-gpt-5-4",
      selection: "smart-router",
      smartRouter: {
        selectedModel: "databricks-gpt-5-4",
        routeModel: "system.ai.gpt-5-4",
        harness: "codex",
        routerName: "task_v3",
        source: "router",
      },
      pricing: GPT_5_4_PRICE,
    });
    const usage = modelUsagePartData(
      requestContext,
      { inputTokens: 800, outputTokens: 200, totalTokens: 1_000 },
      "run-1",
    );
    const expectedCost = estimateModelTokenPrice(GPT_5_4_CATALOG, {
      inputTokens: 800,
      outputTokens: 200,
      cacheReadTokens: 0,
    })?.price.dbu;
    assert.deepEqual(usage, {
      runId: "run-1",
      model: "databricks-gpt-5-4",
      selection: "smart-router",
      smartRouter: {
        selectedModel: "databricks-gpt-5-4",
        routeModel: "system.ai.gpt-5-4",
        harness: "codex",
        routerName: "task_v3",
        source: "router",
      },
      pricing: GPT_5_4_PRICE,
      usage: { inputTokens: 800, outputTokens: 200, totalTokens: 1_000 },
      estimatedCostDbu: expectedCost,
    });
  });

  it("does not emit before a model route resolves", () => {
    assert.equal(modelUsagePartData(new RequestContext(), { totalTokens: 10 }), undefined);
  });
});
