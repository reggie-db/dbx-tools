import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { modelMessageSchema } from "ai";

import { decodeGatewayRequest } from "../src/gateway-decode.ts";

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
});
