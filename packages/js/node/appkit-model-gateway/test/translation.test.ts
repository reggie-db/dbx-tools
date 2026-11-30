import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { WorkspaceClient } from "@databricks/appkit";
import type { GatewayRoute, ModelCapabilities } from "@dbx-tools/shared-model-gateway";

import { translateGatewayRequest } from "../src/translation.ts";

const CAPABILITIES: ModelCapabilities = {
  responses: true,
  openResponses: true,
  chat: true,
  anthropic: false,
  embeddings: false,
  aiGatewayCodex: false,
  tools: true,
  reasoning: true,
  streaming: true,
  parallelTools: true,
  customTools: true,
  structuredOutput: true,
  webSearch: false,
  imageInput: false,
  applyPatch: true,
};

describe("model gateway translation", () => {
  it("surfaces pre-output streaming API failures for learned retry", async () => {
    const responseBody = JSON.stringify({
      error_code: "BAD_REQUEST",
      message: JSON.stringify({
        error: {
          message: "Unsupported value: 'none'. Supported values are: 'low', 'medium', and 'high'.",
          param: "reasoning.effort",
          type: "invalid_request_error",
        },
      }),
    });
    const response = await translateGatewayRequest(
      route(),
      {
        model: "databricks-gpt-test",
        messages: [{ role: "user", content: "Hello" }],
        reasoning_effort: "none",
        stream: true,
      },
      new AbortController().signal,
      {
        client: workspaceClient(),
        fetch: async () =>
          new Response(responseBody, {
            status: 400,
            headers: { "content-type": "application/json", "x-request-id": "request-1" },
          }),
      },
    );

    assert.equal(response.status, 400);
    assert.equal(response.headers.get("x-request-id"), "request-1");
    assert.equal(await response.text(), responseBody);
  });
});

function route(): GatewayRoute {
  return {
    clientProtocol: "openai-chat",
    upstreamProtocol: "ai-sdk",
    upstreamModel: "databricks-gpt-test",
    translateRequest: true,
    translateResponse: true,
    target: {
      id: "databricks-gpt-test",
      aliases: ["databricks-gpt-test"],
      displayName: "GPT Test",
      capabilities: CAPABILITIES,
      reasoningEfforts: ["none", "low", "medium", "high"],
    },
  };
}

function workspaceClient(): WorkspaceClient {
  return {
    config: {
      async getHost() {
        return new URL("https://example.cloud.databricks.com");
      },
      async authenticate(headers: Headers) {
        headers.set("authorization", "Bearer token");
      },
    },
  } as unknown as WorkspaceClient;
}
