import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ServingEndpointSummary } from "@dbx-tools/shared-model";

import { databricksProviderModels } from "../src/registry.ts";

describe("Databricks OpenCode model registry", () => {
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
      capabilities: { tools: true, streaming: true, structured_output: true },
      limits: { context: 128_000, output: 16_000 },
      price: {},
      rankings: [],
    } as unknown as NonNullable<ServingEndpointSummary["catalog"]>,
  };
}
