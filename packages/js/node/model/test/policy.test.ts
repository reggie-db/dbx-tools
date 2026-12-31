import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { compareVersionTuples, versionTuple } from "../src/classify.ts";
import {
  inheritsNativeWebSearch,
  isOpenWeightsModel,
  modelFamily,
  ModelFamily,
  unityGatewayRoute,
} from "../src/policy.ts";
import * as policy from "../src/policy.ts";
import { fixtureCatalogRecord } from "./fixtures/model-catalog/record.ts";

describe("native web-search version inheritance", () => {
  const documented = ["gpt-5", "gpt-5-4", "gemini-3-1-pro"];

  it("parses versions from arbitrary names and compares component-wise", () => {
    assert.deepEqual(versionTuple("databricks-claude-opus-4-8"), [4, 8, 0]);
    assert.deepEqual(versionTuple("databricks-claude-opus-4-10"), [4, 10, 0]);
    assert.deepEqual(versionTuple("system.ai.gpt-6-1-sol"), [6, 1, 0]);
    assert.deepEqual(versionTuple("databricks-meta-llama-3-3-70b"), [3, 3, 70]);
    assert.ok(compareVersionTuples(versionTuple("opus-4-10"), versionTuple("opus-4-8")) > 0);
    assert.equal(compareVersionTuples(versionTuple("gpt-5"), versionTuple("gpt-5-0")), 0);
  });

  it("enables later intra-family versions than the documented floor", () => {
    assert.equal(inheritsNativeWebSearch("databricks-gpt-5-4", documented), true);
    assert.equal(inheritsNativeWebSearch("databricks-gpt-5", documented), true);
    assert.equal(inheritsNativeWebSearch("databricks-gpt-6-1-sol", documented), true);
    assert.equal(inheritsNativeWebSearch("system.ai.gpt-7-future", documented), true);
    assert.equal(inheritsNativeWebSearch("custom-gpt-5-5-endpoint", documented), true);
    assert.equal(inheritsNativeWebSearch("databricks-gemini-3-1-flash-lite", documented), true);
    assert.equal(inheritsNativeWebSearch("databricks-gemini-4-pro", documented), true);
  });

  it("does not enable older versions, other families, or GPT-OSS", () => {
    assert.equal(inheritsNativeWebSearch("databricks-gpt-4", documented), false);
    assert.equal(inheritsNativeWebSearch("databricks-gpt-oss-120b", documented), false);
    assert.equal(inheritsNativeWebSearch("databricks-claude-sonnet-4-6", documented), false);
    assert.equal(inheritsNativeWebSearch("databricks-gemini-2-5-pro", documented), false);
  });
});

describe("model family values", () => {
  it("returns typed family values from model identities", () => {
    assert.equal(modelFamily("databricks-gpt-6-1-sol"), ModelFamily.Gpt);
    assert.equal(modelFamily("databricks-gemini-3-8-flash"), ModelFamily.Gemini);
    assert.equal(modelFamily("custom-endpoint"), undefined);
  });

  it("owns open-weight eligibility for automatic cost preference", () => {
    for (const name of [
      "databricks-gpt-oss-120b",
      "databricks-meta-llama-3-3-70b-instruct",
      "system.ai.qwen3-next-80b-a3b-instruct",
      "databricks-deepseek-r1",
      "databricks-glm-5-2",
      "databricks-kimi-k3",
      "databricks-gemma-3-27b",
    ]) {
      assert.equal(isOpenWeightsModel(name), true, name);
    }
    assert.equal(isOpenWeightsModel("databricks-claude-sonnet-4-6"), false);
    assert.equal(isOpenWeightsModel("system.ai.gpt-6-1-sol"), false);
    assert.equal(isOpenWeightsModel("custom-endpoint"), false);
  });
});

describe("Unity Gateway routes", () => {
  const gatewayOnly = {
    name: "system.ai.llama",
    unityGatewayOnly: true,
    modelServiceName: "system.ai.llama",
  } as const;
  const claude = {
    name: "system.ai.claude-opus-5-6",
    family: "claude",
    unityGatewayOnly: true,
    modelServiceName: "system.ai.claude-opus-5-6",
    unityGatewayApis: [
      "mlflow/v1/chat/completions",
      "anthropic/v1/messages",
      "mlflow/v1/responses",
    ],
  };

  it("uses the model's native API first among the APIs its service lists", () => {
    assert.deepEqual(unityGatewayRoute(claude), {
      service: "system.ai.claude-opus-5-6",
      protocol: "anthropic",
    });
    assert.equal(
      unityGatewayRoute({ ...gatewayOnly, unityGatewayApis: ["mlflow/v1/chat/completions"] })
        ?.protocol,
      "chat",
    );
    assert.equal(
      unityGatewayRoute({ ...gatewayOnly, unityGatewayApis: ["mlflow/v1/embeddings"] })?.protocol,
      "embeddings",
    );
  });

  it("assumes the native API when no service listing applies", () => {
    assert.equal(unityGatewayRoute(gatewayOnly)?.protocol, "responses");
    assert.equal(
      unityGatewayRoute({ ...claude, unityGatewayApis: undefined })?.protocol,
      "anthropic",
    );
  });

  it("honors a caller's protocol preference", () => {
    assert.equal(unityGatewayRoute(claude, ["responses", "chat"])?.protocol, "responses");
    assert.equal(unityGatewayRoute(claude, ["embeddings"]), undefined);
  });

  it("returns nothing for served models and unsupported API types", () => {
    assert.equal(
      unityGatewayRoute({ name: "databricks-llama", modelServiceName: "system.ai.llama" }),
      undefined,
    );
    assert.equal(
      unityGatewayRoute({ ...gatewayOnly, unityGatewayApis: ["typesafe/v1/systemone"] }),
      undefined,
    );
  });
});

describe("Claude reasoning control", () => {
  const adaptive = {
    catalog: fixtureCatalogRecord("databricks-claude-opus-5-6", {
      capabilities: {
        ...fixtureCatalogRecord("x").capabilities,
        reasoning: { supported: true, mode: "adaptive", effort: ["low", "high"] },
      },
    }),
  };
  const budget = {
    catalog: fixtureCatalogRecord("databricks-claude-sonnet-4-5", {
      capabilities: {
        ...fixtureCatalogRecord("x").capabilities,
        reasoning: { supported: true, mode: "budget" },
      },
    }),
  };

  it("reads the documented control from the catalog record", () => {
    assert.equal(policy.reasoningControl(adaptive), "adaptive");
    assert.equal(policy.reasoningControl(budget), "budget");
    assert.equal(policy.reasoningControl({}), undefined);
  });

  it("rewrites budgeted thinking only for adaptive models", () => {
    const body = {
      thinking: { type: "enabled", budget_tokens: 2048 },
      output_config: { effort: "high" },
    };
    assert.deepEqual(policy.adaptAnthropicThinking(adaptive, body), {
      thinking: { type: "adaptive" },
      output_config: { effort: "high" },
    });
    assert.equal(policy.adaptAnthropicThinking(budget, body), body);
    const already = { thinking: { type: "adaptive" } };
    assert.equal(policy.adaptAnthropicThinking(adaptive, already), already);
  });
});

describe("preferredServingApi", () => {
  const record = (id: string, responses: boolean) =>
    fixtureCatalogRecord(id, {
      capabilities: { ...fixtureCatalogRecord("base").capabilities, responses },
    });

  it("uses Anthropic Messages for every Claude, even one whose catalog lists Responses", () => {
    for (const name of [
      "databricks-claude-sonnet-4-6",
      "databricks-claude-opus-5-5",
      "system.ai.databricks_claude_opus_5_5",
    ]) {
      assert.equal(policy.preferredServingApi(name), "anthropic", name);
    }
    const listed = {
      name: "databricks-claude-opus-5-6",
      catalog: record("databricks-claude-opus-5-6", true),
    };
    assert.equal(policy.preferredServingApi(listed), "anthropic");
  });

  it("uses Responses for hosted GPT and Codex, including GPT that also accepts Chat", () => {
    for (const name of [
      "databricks-gpt-6-astra",
      "databricks-gpt-5-6-sol",
      "databricks-gpt-5-5-pro",
      "databricks-gpt-5-4-mini",
      "databricks-gpt-5-3-codex",
      "databricks-gpt-5",
      "databricks-gpt-5-1",
    ]) {
      assert.equal(policy.preferredServingApi(name), "responses", name);
    }
    assert.equal(
      policy.preferredServingApi({ name: "my-endpoint", family: "openai" }),
      "responses",
    );
  });

  it("uses Chat for other models unless their catalog lists Responses", () => {
    for (const name of [
      "databricks-gpt-oss-120b",
      "databricks-gemini-3-1-pro",
      "databricks-llama-4-maverick",
    ]) {
      assert.equal(policy.preferredServingApi(name), "chat", name);
    }
    const listed = {
      name: "databricks-gemini-3-1-pro",
      catalog: record("databricks-gemini-3-1-pro", true),
    };
    assert.equal(policy.preferredServingApi(listed), "responses");
  });
});
