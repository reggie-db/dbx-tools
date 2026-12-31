import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type {
  ModelCapabilities,
  ModelTarget,
  RequestedFeatures,
} from "@dbx-tools/shared-model-gateway";
import type express from "express";
import {
  isCodexRequest,
  requestedFeatures,
  resolveRoute,
  UnsupportedGatewayFeatureError,
} from "../src/router.ts";

const BASE_CAPABILITIES: ModelCapabilities = {
  responses: false,
  openResponses: false,
  chat: true,
  anthropic: false,
  embeddings: false,
  aiGatewayCodex: false,
  tools: true,
  reasoning: true,
  streaming: true,
  parallelTools: true,
  customTools: false,
  structuredOutput: true,
  webSearch: false,
  imageInput: false,
  applyPatch: false,
};

const NO_FEATURES: RequestedFeatures = {
  background: false,
  customTools: false,
  parallelTools: false,
  previousResponse: false,
  reasoning: false,
  storage: false,
  structuredOutput: false,
  tools: false,
  unsupportedOpenResponsesTools: false,
  webSearch: false,
  imageInput: false,
  applyPatch: false,
};

describe("model gateway routing", () => {
  it("never sends a gateway-only model to a Model Serving path", () => {
    const target = {
      ...fixtureTarget({ responses: true, aiGatewayCodex: true, customTools: true }),
      endpoint: {
        name: "databricks-gpt-6-3-astra",
        modelServiceName: "system.ai.gpt-6-3-astra",
        unityGatewayOnly: true,
      },
    };
    const responses = resolveRoute({
      clientProtocol: "openai-responses",
      requestedModel: target.id,
      features: NO_FEATURES,
      target,
    });
    assert.equal(responses.upstreamProtocol, "databricks-unified-responses");
    assert.equal(responses.upstreamModel, target.endpoint.modelServiceName);

    const chat = resolveRoute({
      clientProtocol: "openai-chat",
      requestedModel: target.id,
      features: NO_FEATURES,
      target,
    });
    assert.equal(chat.upstreamProtocol, "ai-sdk");
    const anthropic = resolveRoute({
      clientProtocol: "anthropic-messages",
      requestedModel: target.id,
      features: NO_FEATURES,
      target,
    });
    assert.equal(anthropic.upstreamProtocol, "ai-sdk");
  });

  it("translates Responses clients when a gateway-only model lacks Unified Responses", () => {
    const target = {
      ...fixtureTarget({ responses: true, chat: true }),
      endpoint: {
        name: "system.ai.meta-llama-3-3-70b-instruct",
        modelServiceName: "system.ai.meta-llama-3-3-70b-instruct",
        unityGatewayOnly: true,
        unityGatewayApis: ["mlflow/v1/chat/completions"],
      },
    };
    const route = resolveRoute({
      clientProtocol: "openai-responses",
      requestedModel: target.id,
      features: NO_FEATURES,
      target,
    });
    assert.equal(route.upstreamProtocol, "ai-sdk");
  });

  it("keeps gateway-only Claude on Anthropic Messages", () => {
    const target = {
      ...fixtureTarget({ anthropic: true, tools: true }, "claude"),
      endpoint: {
        name: "system.ai.claude-opus-5-6",
        modelServiceName: "system.ai.claude-opus-5-6",
        unityGatewayOnly: true,
        unityGatewayApis: ["anthropic/v1/messages", "mlflow/v1/responses"],
      },
    };
    const anthropic = resolveRoute({
      clientProtocol: "anthropic-messages",
      requestedModel: target.id,
      features: NO_FEATURES,
      target,
    });
    assert.equal(anthropic.upstreamProtocol, "databricks-unity-gateway-anthropic");
    assert.equal(anthropic.upstreamModel, "system.ai.claude-opus-5-6");
    // Codex and other Responses clients are translated onto Anthropic Messages.
    const responses = resolveRoute({
      clientProtocol: "openai-responses",
      requestedModel: target.id,
      features: NO_FEATURES,
      target,
    });
    assert.equal(responses.upstreamProtocol, "ai-sdk");
  });

  it("detects Codex requests from Originator before client_version", () => {
    assert.equal(isCodexRequest(request({ originator: "OpenAI-CoDeX-CLI" })), true);
    assert.equal(isCodexRequest(request({ originator: "openai-cli" })), false);
    assert.equal(isCodexRequest(request({}, { client_version: "0.1.0" })), true);
    assert.equal(isCodexRequest(request({}, { client_version: "  " })), false);
  });

  it("uses the Unity Gateway Codex fast path for model-service slugs", () => {
    const target = fixtureTarget({
      responses: true,
      aiGatewayCodex: true,
      customTools: true,
    });
    const route = resolveRoute({
      clientProtocol: "openai-responses",
      requestedModel: `databricks/${target.modelServiceName}`,
      originator: "codex-cli",
      features: NO_FEATURES,
      target,
    });

    assert.equal(route.upstreamProtocol, "databricks-ai-gateway-codex");
    assert.equal(route.upstreamModel, target.modelServiceName);
    assert.equal(route.translateResponse, false);
  });

  it("keeps fuzzy aliases on the serving endpoint unless system models are preferred", () => {
    const target = fixtureTarget({
      responses: true,
      aiGatewayCodex: true,
      customTools: true,
    });
    for (const originator of ["codex", undefined]) {
      const input = {
        clientProtocol: "openai-responses" as const,
        requestedModel: "gpt",
        ...(originator ? { originator } : {}),
        features: { ...NO_FEATURES, tools: true },
        target,
      };

      assert.equal(resolveRoute(input).upstreamProtocol, "databricks-responses", originator);
      const preferred = resolveRoute({ ...input, preferSystemModels: true });
      assert.equal(preferred.upstreamProtocol, "databricks-ai-gateway-codex", originator);
      assert.equal(preferred.upstreamModel, target.modelServiceName);
    }
  });

  it("honors exact system service names for every originator", () => {
    const target = fixtureTarget({ responses: true, aiGatewayCodex: true, customTools: true });
    const route = resolveRoute({
      clientProtocol: "openai-responses",
      requestedModel: target.modelServiceName,
      features: NO_FEATURES,
      target,
    });

    assert.equal(route.upstreamProtocol, "databricks-ai-gateway-codex");
  });

  it("applies the system preference to class and default selections", () => {
    const target = fixtureTarget({ responses: true, aiGatewayCodex: true, customTools: true });
    const input = { clientProtocol: "openai-responses" as const, features: NO_FEATURES, target };

    assert.equal(resolveRoute(input).upstreamProtocol, "databricks-responses");
    assert.equal(
      resolveRoute({ ...input, preferSystemModels: true }).upstreamProtocol,
      "databricks-ai-gateway-codex",
    );
  });

  it("keeps endpoint-name Responses requests on the serving fast path", () => {
    const target = fixtureTarget({ responses: true, aiGatewayCodex: true, customTools: true });
    const route = resolveRoute({
      clientProtocol: "openai-responses",
      requestedModel: target.id,
      originator: "codex",
      preferSystemModels: true,
      features: NO_FEATURES,
      target,
    });

    assert.equal(route.upstreamProtocol, "databricks-responses");
    assert.equal(route.upstreamModel, target.id);
  });

  it("uses AI Gateway before Open Responses for compatible non-OpenAI models", () => {
    const target = fixtureTarget(
      {
        openResponses: true,
        aiGatewayCodex: true,
      },
      "grok",
    );
    const route = resolveRoute({
      clientProtocol: "openai-responses",
      requestedModel: target.id,
      features: NO_FEATURES,
      target,
    });

    assert.equal(route.upstreamProtocol, "databricks-ai-gateway-codex");
  });

  it("routes Claude and Gemini through cross-provider Open Responses", () => {
    for (const family of ["claude", "gemini"]) {
      const target = fixtureTarget({ openResponses: true }, family);
      const route = resolveRoute({
        clientProtocol: "openai-responses",
        requestedModel: target.id,
        features: NO_FEATURES,
        target,
      });
      assert.equal(route.upstreamProtocol, "databricks-open-responses", family);
    }
  });

  it("uses native Anthropic Messages only for compatible models", () => {
    const direct = fixtureTarget({ anthropic: true }, "claude");
    assert.equal(
      resolveRoute({
        clientProtocol: "anthropic-messages",
        requestedModel: direct.id,
        features: NO_FEATURES,
        target: direct,
      }).upstreamProtocol,
      "databricks-anthropic",
    );

    const translated = fixtureTarget({ chat: false, responses: true }, "gpt");
    assert.equal(
      resolveRoute({
        clientProtocol: "anthropic-messages",
        requestedModel: translated.id,
        features: NO_FEATURES,
        target: translated,
      }).upstreamProtocol,
      "ai-sdk",
    );
  });

  it("translates Chat tools for reasoning models through Responses when available", () => {
    const target = fixtureTarget({ responses: true });
    const route = resolveRoute({
      clientProtocol: "openai-chat",
      requestedModel: target.id,
      features: { ...NO_FEATURES, tools: true },
      target,
    });

    assert.equal(route.upstreamProtocol, "ai-sdk");
    assert.equal(route.translateRequest, true);

    const nonReasoningTarget = fixtureTarget({ responses: true, reasoning: false });
    const direct = resolveRoute({
      clientProtocol: "openai-chat",
      requestedModel: nonReasoningTarget.id,
      features: { ...NO_FEATURES, tools: true },
      target: nonReasoningTarget,
    });
    assert.equal(direct.upstreamProtocol, "databricks-chat");
  });

  it("routes embeddings only to embedding endpoints", () => {
    const target = fixtureTarget({
      chat: false,
      tools: false,
      reasoning: false,
      parallelTools: false,
      embeddings: true,
    });
    const route = resolveRoute({
      clientProtocol: "openai-embeddings",
      requestedModel: target.id,
      features: NO_FEATURES,
      target,
    });

    assert.equal(route.upstreamProtocol, "databricks-embeddings");
    assert.equal(route.translateRequest, false);
  });

  it("rejects stateful Responses features instead of dropping them", () => {
    const target = fixtureTarget({ responses: true });
    assert.throws(
      () =>
        resolveRoute({
          clientProtocol: "openai-responses",
          requestedModel: target.id,
          features: { ...NO_FEATURES, previousResponse: true },
          target,
        }),
      UnsupportedGatewayFeatureError,
    );
  });

  it("rejects a forced tool choice on a model whose forced_tool_choice is false", () => {
    const target = fixtureTarget({ anthropic: true, forcedToolChoice: false });
    assert.throws(
      () =>
        resolveRoute({
          clientProtocol: "anthropic-messages",
          features: { ...NO_FEATURES, tools: true, forcedToolChoice: true },
          target,
        }),
      (error: unknown) =>
        error instanceof UnsupportedGatewayFeatureError &&
        error.features.includes("tool_choice") &&
        error.message.includes(target.id) &&
        error.message.includes('tool_choice: "auto"'),
    );
  });

  it("routes unforced tool calls and models whose forced_tool_choice is true or unknown", () => {
    for (const forcedToolChoice of [true, undefined]) {
      const target = fixtureTarget({
        anthropic: true,
        ...(forcedToolChoice === undefined ? {} : { forcedToolChoice }),
      });
      assert.equal(
        resolveRoute({
          clientProtocol: "anthropic-messages",
          features: { ...NO_FEATURES, tools: true, forcedToolChoice: true },
          target,
        }).upstreamProtocol,
        "databricks-anthropic",
      );
    }
    assert.equal(
      resolveRoute({
        clientProtocol: "anthropic-messages",
        features: { ...NO_FEATURES, tools: true },
        target: fixtureTarget({ anthropic: true, forcedToolChoice: false }),
      }).upstreamProtocol,
      "databricks-anthropic",
    );
  });

  /** Synthetic Fernet-shaped ciphertext; never a real token. */
  const CIPHERTEXT = "gAAAAAsynthetic-test-ciphertext-not-real==";
  const encryptedAgentMessage = {
    type: "agent_message",
    author: "/root",
    recipient: "/root/worker",
    content: [
      { type: "input_text", text: "Message Type: NEW_TASK\nPayload:\n" },
      { type: "encrypted_content", encrypted_content: CIPHERTEXT },
    ],
  };

  it("detects encrypted agent messages but not encrypted reasoning or plaintext agent messages", () => {
    assert.equal(
      requestedFeatures({
        input: [{ type: "message", role: "user", content: "hi" }, encryptedAgentMessage],
      }).encryptedAgentMessages,
      true,
    );
    assert.equal(
      requestedFeatures({
        input: [{ type: "reasoning", summary: [], encrypted_content: CIPHERTEXT }],
      }).encryptedAgentMessages,
      undefined,
    );
    assert.equal(
      requestedFeatures({
        input: [
          { ...encryptedAgentMessage, content: [{ type: "input_text", text: "Compute 2+2" }] },
        ],
      }).encryptedAgentMessages,
      undefined,
    );
    assert.equal(requestedFeatures({ input: "hi" }).encryptedAgentMessages, undefined);
  });

  it("routes encrypted agent messages only over a route probed to read them", () => {
    const features: RequestedFeatures = { ...NO_FEATURES, encryptedAgentMessages: true };
    const both = { responses: true, aiGatewayCodex: true } as const;
    const route = (
      capabilities: Partial<ModelCapabilities>,
      routeFeatures: RequestedFeatures = features,
    ) =>
      resolveRoute({
        clientProtocol: "openai-responses",
        features: routeFeatures,
        target: fixtureTarget(capabilities),
      }).upstreamProtocol;
    // Without the feature, the normal preference (direct Responses) is unchanged.
    assert.equal(route(both, NO_FEATURES), "databricks-responses");
    assert.equal(
      route({ ...both, encryptedAgentMessages: ["databricks-ai-gateway-codex"] }),
      "databricks-ai-gateway-codex",
    );
    assert.equal(
      route({ ...both, encryptedAgentMessages: ["databricks-responses"] }),
      "databricks-responses",
    );
  });

  it("rejects encrypted agent messages with a 400 when no route can read them", () => {
    const features = { ...NO_FEATURES, encryptedAgentMessages: true };
    const rejects = (
      clientProtocol: "openai-responses" | "anthropic-messages",
      capabilities: Partial<ModelCapabilities>,
    ) =>
      assert.throws(
        () => resolveRoute({ clientProtocol, features, target: fixtureTarget(capabilities) }),
        (error: unknown) =>
          error instanceof UnsupportedGatewayFeatureError &&
          error.status === 400 &&
          error.features.includes("encrypted_agent_message") &&
          error.message.includes("databricks-gpt-test"),
      );
    // Unknown support is unsupported.
    rejects("openai-responses", { responses: true, aiGatewayCodex: true });
    // A probed route that this request cannot use does not count.
    rejects("openai-responses", {
      openResponses: true,
      encryptedAgentMessages: ["databricks-responses"],
    });
    // Translation never preserves the ciphertext.
    rejects("openai-responses", { encryptedAgentMessages: ["ai-sdk"] });
    rejects("anthropic-messages", {
      anthropic: true,
      encryptedAgentMessages: ["databricks-anthropic"],
    });
  });

  it("detects forced tool choices in every client protocol", () => {
    const tools = [{ name: "lookup", input_schema: { type: "object" } }];
    for (const tool_choice of [
      "required",
      { type: "any" },
      { type: "tool", name: "lookup" },
      { type: "function", function: { name: "lookup" } },
      { type: "allowed_tools", mode: "required", tools: [] },
    ]) {
      assert.equal(
        requestedFeatures({ tools, tool_choice }).forcedToolChoice,
        true,
        JSON.stringify(tool_choice),
      );
    }
    for (const tool_choice of [
      "auto",
      "none",
      { type: "auto" },
      { type: "allowed_tools", mode: "auto" },
    ]) {
      assert.equal(requestedFeatures({ tools, tool_choice }).forcedToolChoice, undefined);
    }
    assert.equal(requestedFeatures({ tool_choice: "required" }).forcedToolChoice, undefined);
  });

  it("detects tools, structured output, and stateful options", () => {
    assert.deepEqual(
      requestedFeatures({
        tools: [{ type: "custom", name: "apply_patch" }],
        parallel_tool_calls: true,
        previous_response_id: "resp_1",
        store: true,
        background: true,
        text: { format: { type: "json_schema" } },
        reasoning: { effort: "high" },
      }),
      {
        background: true,
        customTools: true,
        parallelTools: true,
        previousResponse: true,
        reasoning: true,
        storage: true,
        structuredOutput: true,
        tools: true,
        unsupportedOpenResponsesTools: true,
        webSearch: false,
        imageInput: false,
        applyPatch: true,
      },
    );
    assert.equal(
      requestedFeatures({ thinking: { type: "adaptive" }, output_config: { effort: "high" } })
        .reasoning,
      true,
    );
  });
});

function request(
  headers: Readonly<Record<string, string>> = {},
  query: Readonly<Record<string, unknown>> = {},
): express.Request {
  return {
    header(name: string): string | undefined {
      return headers[name.toLowerCase()];
    },
    query,
  } as express.Request;
}

function fixtureTarget(capabilities: Partial<ModelCapabilities>, family = "gpt"): ModelTarget {
  return {
    id: `databricks-${family}-test`,
    aliases: [`databricks-${family}-test`, `system.ai.${family}-test`],
    displayName: `${family} test`,
    family,
    modelServiceName: `system.ai.${family}-test`,
    capabilities: { ...BASE_CAPABILITIES, ...capabilities },
    reasoningEfforts: ["low", "medium", "high"],
  };
}
