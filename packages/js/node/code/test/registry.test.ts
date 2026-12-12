import assert from "node:assert/strict";

import { describe, it } from "node:test";
import type { ServingEndpointSummary } from "@dbx-tools/shared-model";
import { Model, Provider } from "@opencode/plugin";

import { codeModels, registeredModels, selectorModels } from "../src/registry.ts";
import { CODE_PROVIDER_ID, CODE_RESPONSES_DRIVER, CODE_SELECTORS } from "../src/selectors.ts";

describe("OpenCode Databricks registry", () => {
  it("retains active GPT and Claude tool models with real system.ai aliases", () => {
    const models = codeModels(
      [
        endpoint("gpt", "OpenAI", "system.ai.databricks-gpt-test", ["low", "high"]),
        endpoint("claude", "Anthropic", "system.ai.claude-test"),
        endpoint("gemini", "Google", "system.ai.gemini-test"),
        endpoint("inactive", "OpenAI", "system.ai.inactive", [], "deprecated"),
        endpoint("missing-service", "OpenAI", undefined),
      ],
      [nativeModel("system.ai.gpt-test")],
      "https://workspace.invalid/ai-gateway/mlflow/v1",
    );

    assert.deepEqual(
      models.map(({ info, service }) => ({
        id: info.id,
        modelID: info.modelID,
        service,
        package: info.package,
        variants: info.variants.map(({ id, settings }) => ({ id, settings })),
      })),
      [
        {
          id: "databricks-gpt-test",
          modelID: "system.ai.gpt-test",
          service: "system.ai.gpt-test",
          package: CODE_RESPONSES_DRIVER,
          variants: [
            { id: "low", settings: { reasoningEffort: "low" } },
            { id: "high", settings: { reasoningEffort: "high" } },
          ],
        },
        {
          id: "databricks-claude-test",
          modelID: "system.ai.claude-test",
          service: "system.ai.claude-test",
          package: CODE_RESPONSES_DRIVER,
          variants: [],
        },
      ],
    );
    assert.equal(models[0]?.info.providerID, CODE_PROVIDER_ID);
    assert.deepEqual(models[0]?.info.capabilities, {
      tools: true,
      input: ["text"],
      output: ["text"],
      freeform: [],
    });
    assert.deepEqual(models[0]?.info.limit, {
      context: 128_000,
      output: 16_384,
      input: 120_000,
    });
  });

  it("keeps the full supported Databricks model list outside AI Decide", () => {
    const models = codeModels(
      [
        endpoint("gpt-5-6-sol", "OpenAI", "system.ai.gpt-5-6-sol"),
        endpoint("gpt-6-1-sol", "OpenAI", "system.ai.gpt-6-1-sol"),
        endpoint("claude-sonnet-4-7", "Anthropic", "system.ai.claude-sonnet-4-7"),
        endpoint("claude-sonnet-4-8", "Anthropic", "system.ai.claude-sonnet-4-8"),
      ],
      [],
      "https://workspace.invalid/ai-gateway/mlflow/v1",
    );

    assert.deepEqual(
      models.map(({ info }) => info.id),
      [
        "databricks-gpt-5-6-sol-test",
        "databricks-gpt-6-1-sol-test",
        "databricks-claude-sonnet-4-7-test",
        "databricks-claude-sonnet-4-8-test",
      ],
    );
  });

  it("lists selectors first, then models in shared catalog family order", () => {
    const real = codeModels(
      [
        endpoint("gpt-5-6-sol", "OpenAI", "system.ai.gpt-5-6-sol"),
        endpoint("claude-sonnet-4-8", "Anthropic", "system.ai.claude-sonnet-4-8"),
        endpoint("gpt-5-5", "OpenAI", "system.ai.gpt-5-5"),
      ],
      [],
      "https://workspace.invalid/ai-gateway/mlflow/v1",
    );

    assert.deepEqual(
      registeredModels(real).map(({ id }) => id),
      [
        ...CODE_SELECTORS.map(({ id }) => id),
        "databricks-claude-sonnet-4-8-test",
        "databricks-gpt-5-6-sol-test",
        "databricks-gpt-5-5-test",
      ],
    );
  });

  it("registers the exact five public selectors from the accepted specification", () => {
    const real = codeModels(
      [endpoint("gpt", "OpenAI", "system.ai.gpt-test")],
      [],
      "https://workspace.invalid/ai-gateway/mlflow/v1",
    );
    const selectors = selectorModels(real);

    assert.deepEqual(
      selectors.map(({ id, name, modelID, variants, cost }) => ({
        id,
        name,
        modelID,
        variants,
        cost,
      })),
      CODE_SELECTORS.map((selector) => ({
        id: selector.id,
        name: `${selector.name} · ${selector.setting}`,
        modelID: selector.id,
        variants: [],
        cost: [],
      })),
    );
    assert.deepEqual(CODE_SELECTORS, [
      {
        id: "auto",
        name: "Auto",
        setting: "AI Decide",
        description: "Chooses the right model, reasoning effort, and route for each expedition.",
        objective: "automatic",
      },
      {
        id: "prophet",
        name: "Prophet",
        setting: "Maximum",
        description:
          "High-council reasoning for the hardest missions, prioritizing quality over speed and cost.",
        objective: "maximum",
      },
      {
        id: "elite",
        name: "Elite",
        setting: "Advanced",
        description: "Battle-proven coding for complex implementation, architecture, and review.",
        objective: "advanced",
      },
      {
        id: "jackal",
        name: "Jackal",
        setting: "Fast",
        description: "A quick, sharp scout for focused questions, searches, and small changes.",
        objective: "fast",
      },
      {
        id: "grunt",
        name: "Grunt",
        setting: "Economy",
        description: "Low-cost frontline support for simple, repetitive, and routine tasks.",
        objective: "economy",
      },
    ]);
  });
});

function endpoint(
  family: string,
  publisher: string,
  modelServiceName: string | undefined,
  reasoningEfforts: ServingEndpointSummary["reasoningEfforts"] = [],
  status: "active" | "deprecated" = "active",
): ServingEndpointSummary {
  return {
    name: `databricks-${family}-test`,
    displayName: `${family} test`,
    family,
    modelServiceName,
    reasoningEfforts,
    profile: { quality: 0.7, speed: 0.6, cost: 0.5 },
    catalog: {
      id: `databricks-${family}-test`,
      name: `${family} test`,
      publisher,
      provider: "Databricks",
      description: `${family} fixture`,
      type: "chat",
      status,
      aliases: modelServiceName ? [modelServiceName] : [],
      modalities: { input: ["text"], output: ["text"] },
      capabilities: {
        tools: true,
        streaming: true,
        structured_output: true,
        reasoning: reasoningEfforts.length > 0,
      },
      limits: { context: 128_000, input: 120_000, output: 16_384 },
      price: {},
    } as unknown as NonNullable<ServingEndpointSummary["catalog"]>,
  };
}

function nativeModel(id: string): Model.Info {
  return {
    ...Model.Info.default(Provider.ID.make(CODE_PROVIDER_ID), Model.ID.make(id)),
    id: Model.ID.make(id),
    modelID: Model.ID.make(id),
    providerID: Provider.ID.make(CODE_PROVIDER_ID),
  };
}
