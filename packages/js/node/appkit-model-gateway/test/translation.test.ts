import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { WorkspaceClient } from "@databricks/appkit";
import { observeModelUsage, type ModelTranslationObservation } from "@dbx-tools/model";
import type { ModelUsageReport, ModelGenerationReport } from "@dbx-tools/shared-model";
import type { GatewayRoute, ModelCapabilities } from "@dbx-tools/shared-model-gateway";

import { translateGatewayRequest } from "../src/translation.ts";
import { decodeGatewayRequest } from "@dbx-tools/model-protocol";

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
  it("reports AI SDK usage for translated buffered and streamed Responses", async () => {
    for (const protocol of ["openai-chat", "anthropic-messages"] as const) {
      for (const stream of [false, true]) {
        const observation: ModelTranslationObservation = {};
        const usage = {
          input_tokens: 11,
          output_tokens: 4,
          total_tokens: 15,
          input_tokens_details: { cached_tokens: 2 },
          output_tokens_details: { reasoning_tokens: 1 },
        };
        const upstreamResponse = {
          id: "resp_1",
          object: "response",
          created_at: 1,
          status: "completed",
          model: "databricks-gpt-test",
          output: [
            {
              id: "msg_1",
              type: "message",
              status: "completed",
              role: "assistant",
              content: [{ type: "output_text", text: "Done.", annotations: [] }],
            },
          ],
          usage,
        };
        const controller = new AbortController();
        const response = await translateGatewayRequest(
          { ...route(), clientProtocol: protocol },
          {
            model: "databricks-gpt-test",
            messages: [{ role: "user", content: [{ type: "text", text: "Hello" }] }],
            stream,
          },
          controller.signal,
          {
            client: workspaceClient(),
            observation,
            fetch: async () =>
              new Response(
                `data: ${JSON.stringify({ type: "response.created", response: { ...upstreamResponse, status: "in_progress", output: [] } })}\n\n` +
                  `data: ${JSON.stringify({ type: "response.output_item.added", output_index: 0, item: { id: "msg_1", type: "message", status: "in_progress", role: "assistant", content: [] } })}\n\n` +
                  `data: ${JSON.stringify({ type: "response.output_text.delta", item_id: "msg_1", output_index: 0, content_index: 0, delta: "Done." })}\n\n` +
                  `data: ${JSON.stringify({ type: "response.output_item.done", output_index: 0, item: upstreamResponse.output[0] })}\n\n` +
                  `data: ${JSON.stringify({ type: "response.completed", response: upstreamResponse })}\n\n`,
                {
                  headers: { "content-type": "text/event-stream" },
                },
              ),
          },
        );
        const reports: ModelUsageReport[] = [];
        const generation: ModelGenerationReport[] = [];
        const observed = observeModelUsage(
          response,
          protocol,
          controller.signal,
          (report) => reports.push(report),
          observation,
          (report) => {
            generation.push(report);
          },
        );
        await observed.text();
        assert.deepEqual(reports, [
          {
            usage: {
              inputTokens: 11,
              outputTokens: 4,
              totalTokens: 15,
              cacheReadTokens: 2,
              reasoningTokens: 1,
            },
            state: "complete",
            source: "ai-sdk",
          },
        ]);
        assert.deepEqual(generation, [
          ...(stream
            ? [{ type: "request.first-output", kind: "text" }, { type: "request.first-text" }]
            : []),
          { type: "generation.finished", finishReasons: ["stop"] },
        ]);
      }
    }
  });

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

  it("translates the conversation of the body it is given, after an earlier decode", async () => {
    let upstreamBody = "";
    // A router decodes the original conversation first; that decode is cached.
    const original = { messages: [{ role: "user", content: "wire message" }] };
    decodeGatewayRequest("openai-chat", original);
    const response = await translateGatewayRequest(
      route(),
      {
        model: "databricks-gpt-test",
        messages: [...original.messages, { role: "user", content: "added note" }],
      },
      new AbortController().signal,
      {
        client: workspaceClient(),
        fetch: async (_input, init) => {
          upstreamBody = String(init?.body ?? "");
          return new Response(
            `data: ${JSON.stringify({
              type: "response.completed",
              response: {
                id: "resp_1",
                object: "response",
                created_at: 1,
                status: "completed",
                model: "databricks-gpt-test",
                output: [],
                usage: {
                  input_tokens: 1,
                  output_tokens: 0,
                  total_tokens: 1,
                },
              },
            })}\n\n`,
            { headers: { "content-type": "text/event-stream" } },
          );
        },
      },
    );

    await response.text();
    assert.match(upstreamBody, /wire message/);
    assert.match(upstreamBody, /added note/);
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
    async getHost() {
      return new URL("https://example.cloud.databricks.com");
    },
    async authenticate(headers: Headers) {
      headers.set("authorization", "Bearer token");
    },
  } as unknown as WorkspaceClient;
}
