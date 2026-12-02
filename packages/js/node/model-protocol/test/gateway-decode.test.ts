import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { modelMessageSchema } from "ai";

import { decodeGatewayRequest, deduplicateGatewayRequest } from "../src/gateway-decode.ts";

describe("gateway protocol decoding", () => {
  it("returns schema-valid model messages for every supported protocol", () => {
    const requests = [
      ["openai-responses", { input: "hello" }],
      ["openai-chat", { messages: [{ role: "user", content: "hello" }] }],
      ["anthropic-messages", { messages: [{ role: "user", content: "hello" }] }],
    ] as const;

    for (const [protocol, body] of requests) {
      const decoded = decodeGatewayRequest(protocol, body);
      assert.equal(modelMessageSchema.array().safeParse(decoded.messages).success, true);
    }
  });

  it("consolidates Codex developer instructions into one system message", () => {
    const decoded = decodeGatewayRequest("openai-responses", {
      input: [
        { type: "message", role: "developer", content: "First instruction" },
        { type: "message", role: "developer", content: "Second instruction" },
        { type: "message", role: "user", content: "Hello" },
      ],
    });

    assert.deepEqual(decoded.messages, [
      { role: "system", content: "First instruction\n\nSecond instruction" },
      { role: "user", content: "Hello" },
    ]);
  });

  it("maps a Codex custom tool to a provider-safe object schema", () => {
    const decoded = decodeGatewayRequest("openai-responses", {
      input: "Hello",
      tools: [{ type: "custom", name: "apply_patch", description: "Apply a patch" }],
    });

    assert.ok(decoded.tools.apply_patch);
  });

  it("decodes reasoning effort from every supported client field", () => {
    for (const body of [
      { reasoning_effort: "none" },
      { reasoning: { effort: "high" } },
      { output_config: { effort: "xhigh" } },
    ]) {
      const decoded = decodeGatewayRequest("openai-chat", body);
      assert.equal(
        decoded.reasoningEffort,
        body.reasoning_effort ?? body.reasoning?.effort ?? body.output_config?.effort,
      );
    }
  });

  it("removes only exact Responses items with the same stable identity", () => {
    const duplicate = {
      type: "function_call_output",
      call_id: "call-1",
      output: "result",
    };
    const conflicting = { ...duplicate, output: "different result" };
    const user = { type: "message", role: "user", content: "repeat me intentionally" };

    const normalized = deduplicateGatewayRequest("openai-responses", {
      input: [duplicate, { ...duplicate }, conflicting, user, { ...user }],
    });

    assert.equal(normalized.duplicateItems, 1);
    assert.deepEqual(normalized.body.input, [duplicate, conflicting, user, user]);
  });

  it("removes exact duplicate tool definitions for every gateway protocol", () => {
    const tool = {
      type: "function",
      function: {
        name: "search",
        description: "Search",
        parameters: { type: "object", properties: {} },
      },
    };

    for (const protocol of ["openai-responses", "openai-chat", "anthropic-messages"] as const) {
      const normalized = deduplicateGatewayRequest(protocol, {
        tools: [tool, { ...tool }, { ...tool, function: { ...tool.function, name: "read" } }],
      });
      assert.equal(normalized.duplicateTools, 1);
      assert.deepEqual(normalized.body.tools, [
        tool,
        { ...tool, function: { ...tool.function, name: "read" } },
      ]);
    }
  });

  it("preserves opaque Responses items without stable identities", () => {
    const message = { type: "message", role: "assistant", content: "same text" };
    const normalized = deduplicateGatewayRequest("openai-responses", {
      input: [message, { ...message }],
    });

    assert.equal(normalized.duplicateItems, 0);
    assert.deepEqual(normalized.body.input, [message, message]);
  });
});
