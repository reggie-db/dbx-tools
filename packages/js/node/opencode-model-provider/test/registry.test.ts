import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ServingEndpointSummary } from "@dbx-tools/shared-model";
import { Model, Provider } from "@opencode/plugin";

import { databricksProviderModels } from "../src/registry.ts";

describe("Databricks OpenCode model registry", () => {
  it("fills missing catalog limits from the exact native OpenCode model without inventing values", () => {
    const discovered = endpoint("grok-test", "xAI");
    discovered.catalog!.limits = { context: 500_000 };
    const native = {
      ...Model.Info.default(Provider.ID.make("databricks"), Model.ID.make(discovered.name)),
      limit: { context: 256_000, output: 32_000 },
    };
    const [model] = databricksProviderModels(
      "databricks",
      [discovered],
      [native],
      "https://workspace.invalid",
    );
    assert.deepEqual(model?.info.limit, { context: 500_000, output: 32_000 });
    assert.deepEqual(model?.endpoint.catalog?.limits, { context: 500_000, output: 32_000 });
    assert.equal(discovered.catalog?.limits.output, undefined);
    assert.deepEqual(
      databricksProviderModels(
        "databricks",
        [discovered],
        [{ ...native, id: Model.ID.make("unrelated"), modelID: Model.ID.make("unrelated") }],
        "https://workspace.invalid",
      ),
      [],
    );
  });
  it("supports all catalog families through Unified Responses without native Responses or patch tools", () => {
    const endpoints = [
      endpoint("claude-test", "Anthropic"),
      endpoint("grok-test", "xAI"),
      endpoint("gemini-test", "Google"),
      endpoint("gpt-oss-test", "OpenAI"),
      endpoint("qwen-test", "Alibaba"),
      endpoint("future-family", "Future Publisher"),
    ];
    for (const value of endpoints) {
      value.catalog!.capabilities.responses = false;
      value.catalog!.capabilities.apply_patch = false;
    }
    const models = databricksProviderModels(
      "databricks",
      endpoints,
      [],
      "https://workspace.invalid/ai-gateway/mlflow/v1",
    );
    assert.deepEqual(
      new Set(models.map(({ endpoint }) => endpoint.name)),
      new Set(endpoints.map(({ name }) => name)),
    );
  });

  it("rejects inactive, non-tool, non-text, missing-limit, and missing-service models", () => {
    const endpoints = Array.from({ length: 8 }, (_, index) => endpoint(`test-${index}`, "Any"));
    endpoints[0]!.catalog!.status = "deprecated";
    endpoints[1]!.catalog!.capabilities.tools = false;
    endpoints[2]!.catalog!.modalities.output = ["image"];
    endpoints[3]!.catalog!.limits!.context = null;
    endpoints[4]!.modelServiceName = undefined;
    endpoints[4]!.catalog!.aliases = [];
    endpoints[5]!.state = "NOT_READY";
    endpoints[6]!.supportsTools = false;
    endpoints[7]!.modelSource = "custom";
    assert.deepEqual(
      databricksProviderModels("databricks", endpoints, [], "https://workspace.invalid"),
      [],
    );
  });

  it("sets the profile provider ID and sorts by the shared family order", () => {
    const models = databricksProviderModels(
      "databricks",
      [endpoint("gpt-6-sol", "OpenAI"), endpoint("claude-opus-5", "Anthropic")],
      [],
      "https://workspace.invalid/ai-gateway/mlflow/v1",
      "team-one",
    );
    assert.deepEqual(
      models.map(({ info }) => [info.providerID, info.id, info.modelID]),
      [
        ["databricks", "team-one/databricks-claude-opus-5", "system.ai.claude-opus-5"],
        ["databricks", "team-one/databricks-gpt-6-sol", "system.ai.gpt-6-sol"],
      ],
    );
  });
});

function endpoint(family: string, publisher: string): ServingEndpointSummary {
  return {
    name: `databricks-${family}`,
    displayName: family,
    family: family.split("-")[0],
    modelServiceName: `system.ai.${family}`,
    reasoningEfforts: [],
    catalog: {
      id: `databricks-${family}`,
      name: family,
      publisher,
      provider: "Databricks",
      description: family,
      type: "chat",
      status: "active",
      aliases: [`system.ai.${family}`],
      modalities: { input: ["text"], output: ["text"] },
      capabilities: {
        tools: true,
        responses: true,
        streaming: true,
        structured_output: true,
      },
      limits: { context: 128_000, output: 16_000 },
      price: {},
      rankings: [],
    } as unknown as NonNullable<ServingEndpointSummary["catalog"]>,
  };
}
