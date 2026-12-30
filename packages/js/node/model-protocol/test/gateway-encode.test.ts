import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { TextStreamPart, ToolSet } from "ai";

import { encodeGatewayStream } from "../src/gateway-encode.ts";

describe("gateway protocol streams", () => {
  it("limits upstream reads and closes the source when the reader cancels", async () => {
    let reads = 0;
    const closed = Promise.withResolvers<void>();
    async function* source(): AsyncGenerator<TextStreamPart<ToolSet>> {
      try {
        while (reads < 100) {
          reads += 1;
          yield { type: "text-delta", id: "text-1", text: "hello" };
        }
      } finally {
        closed.resolve();
      }
    }
    const reader = encodeGatewayStream("openai-chat", "test", source()).getReader();
    await reader.read(); // Role preamble.
    const delta = await reader.read();
    assert.match(new TextDecoder().decode(delta.value), /hello/);
    // An eager encoder drains the whole source here, before the reader asks for more.
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.ok(reads < 100);
    await reader.cancel();
    await closed.promise;
  });

  it("emits a complete Responses SSE lifecycle", async () => {
    const body = encodeGatewayStream(
      "openai-responses",
      "databricks-gpt-test",
      parts([
        { type: "start" },
        { type: "text-start", id: "text-1" },
        { type: "text-delta", id: "text-1", text: "hello" },
        { type: "text-end", id: "text-1" },
        {
          type: "finish",
          finishReason: "stop",
          rawFinishReason: "stop",
          totalUsage: usage(2, 1),
        },
      ]),
    );
    const text = await new Response(body).text();

    assert.match(text, /event: response\.created/);
    assert.match(text, /event: response\.in_progress/);
    assert.match(text, /event: response\.output_text\.delta/);
    assert.match(text, /"delta":"hello"/);
    assert.match(text, /"content":\[\{"type":"output_text","text":"hello"/);
    assert.match(text, /event: response\.completed/);
    assert.doesNotMatch(text, /data: \[DONE\]/);
  });

  it("reports a length-limited Responses stream as incomplete, not completed", async () => {
    const body = encodeGatewayStream(
      "openai-responses",
      "databricks-claude-opus-5-6",
      parts([
        { type: "start" },
        { type: "text-start", id: "text-1" },
        { type: "text-delta", id: "text-1", text: "I'm building it now." },
        { type: "text-end", id: "text-1" },
        { type: "tool-input-start", id: "call-1", toolName: "apply_patch" },
        { type: "tool-input-delta", id: "call-1", delta: '{"input":"*** Begin Patch' },
        {
          type: "finish",
          finishReason: "length",
          rawFinishReason: "max_output_tokens",
          totalUsage: usage(2, 8192),
        },
      ]),
    );
    const text = await new Response(body).text();

    assert.match(text, /event: response\.incomplete/);
    assert.doesNotMatch(text, /event: response\.completed/);
    const terminal = JSON.parse(
      text.split("event: response.incomplete\ndata: ")[1]!.split("\n")[0]!,
    ) as { response: { status: string; incomplete_details: unknown } };
    assert.equal(terminal.response.status, "incomplete");
    assert.deepEqual(terminal.response.incomplete_details, { reason: "max_output_tokens" });
  });

  it("synthesizes a complete Responses tool item from a final tool call", async () => {
    const body = encodeGatewayStream(
      "openai-responses",
      "databricks-gpt-test",
      parts([
        {
          type: "tool-call",
          toolCallId: "call-1",
          toolName: "lookup",
          input: { q: "model" },
        },
        {
          type: "finish",
          finishReason: "tool-calls",
          rawFinishReason: "tool_calls",
          totalUsage: usage(4, 3),
        },
      ]),
    );
    const text = await new Response(body).text();

    assert.match(text, /event: response\.output_item\.added/);
    assert.match(text, /event: response\.function_call_arguments\.done/);
    assert.match(text, /event: response\.output_item\.done/);
    assert.match(text, /"name":"lookup"/);
    assert.match(text, /"arguments":"\{\\"q\\":\\"model\\"\}"/);
  });

  it("synthesizes a Chat tool delta from a final tool call", async () => {
    const body = encodeGatewayStream(
      "openai-chat",
      "databricks-gpt-test",
      parts([
        {
          type: "tool-call",
          toolCallId: "call-1",
          toolName: "lookup",
          input: { q: "model" },
        },
        {
          type: "finish",
          finishReason: "tool-calls",
          rawFinishReason: "tool_calls",
          totalUsage: usage(4, 3),
        },
      ]),
    );
    const events = chatEvents(await new Response(body).text());
    const argumentsText = events
      .flatMap((event) => event.choices ?? [])
      .flatMap((choice) => choice.delta.tool_calls ?? [])
      .map((call) => call.function.arguments ?? "")
      .join("");

    assert.equal(argumentsText, '{"q":"model"}');
    assert.equal(events.at(-1)?.choices?.[0]?.finish_reason, "tool_calls");
    assert.equal(events[1]?.choices?.[0]?.delta.tool_calls?.[0]?.function.name, "lookup");
  });

  it("preserves streamed tool argument deltas in Chat format", async () => {
    const body = encodeGatewayStream(
      "openai-chat",
      "databricks-gpt-test",
      parts([
        { type: "tool-input-start", id: "call-1", toolName: "lookup" },
        { type: "tool-input-delta", id: "call-1", delta: '{"q":' },
        { type: "tool-input-delta", id: "call-1", delta: '"model"}' },
        { type: "tool-input-end", id: "call-1" },
        {
          type: "tool-call",
          toolCallId: "call-1",
          toolName: "lookup",
          input: { q: "model" },
        },
        {
          type: "finish",
          finishReason: "tool-calls",
          rawFinishReason: "tool_calls",
          totalUsage: usage(4, 3),
        },
      ]),
    );
    const events = chatEvents(await new Response(body).text());
    const argumentsText = events
      .flatMap((event) => event.choices ?? [])
      .flatMap((choice) => choice.delta.tool_calls ?? [])
      .map((call) => call.function.arguments ?? "")
      .join("");

    assert.equal(argumentsText, '{"q":"model"}');
    assert.equal(events.at(-1)?.choices?.[0]?.finish_reason, "tool_calls");
    assert.equal(events[1]?.choices?.[0]?.delta.tool_calls?.[0]?.function.name, "lookup");
  });

  it("emits Anthropic content and terminal events", async () => {
    const body = encodeGatewayStream(
      "anthropic-messages",
      "databricks-claude-test",
      parts([
        { type: "text-start", id: "text-1" },
        { type: "text-delta", id: "text-1", text: "hello" },
        { type: "text-end", id: "text-1" },
        {
          type: "finish",
          finishReason: "stop",
          rawFinishReason: "end_turn",
          totalUsage: usage(3, 2),
        },
      ]),
    );
    const text = await new Response(body).text();

    assert.match(text, /event: message_start/);
    assert.match(text, /event: content_block_delta/);
    assert.match(text, /event: message_stop/);
  });

  it("synthesizes an Anthropic tool block from a final tool call", async () => {
    const body = encodeGatewayStream(
      "anthropic-messages",
      "databricks-gpt-test",
      parts([
        {
          type: "tool-call",
          toolCallId: "call-1",
          toolName: "lookup",
          input: { q: "model" },
        },
        {
          type: "finish",
          finishReason: "tool-calls",
          rawFinishReason: "tool_calls",
          totalUsage: usage(4, 3),
        },
      ]),
    );
    const text = await new Response(body).text();

    assert.match(text, /"type":"tool_use","id":"call-1","name":"lookup"/);
    assert.match(text, /"partial_json":"\{\\"q\\":\\"model\\"\}"/);
    assert.match(text, /"stop_reason":"tool_use"/);
  });
});

interface ChatEvent {
  readonly choices?: Array<{
    readonly delta: {
      readonly tool_calls?: Array<{
        readonly function: { readonly name?: string; readonly arguments?: string };
      }>;
    };
    readonly finish_reason: string | null;
  }>;
}

function chatEvents(stream: string): ChatEvent[] {
  return stream
    .split("\n")
    .filter((line) => line.startsWith("data: ") && line !== "data: [DONE]")
    .map((line) => JSON.parse(line.slice("data: ".length)) as ChatEvent);
}

async function* parts(
  values: Array<TextStreamPart<ToolSet>>,
): AsyncGenerator<TextStreamPart<ToolSet>> {
  yield* values;
}

function usage(inputTokens: number, outputTokens: number) {
  return {
    inputTokens,
    inputTokenDetails: {
      noCacheTokens: inputTokens,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
    },
    outputTokens,
    outputTokenDetails: {
      textTokens: outputTokens,
      reasoningTokens: 0,
    },
    totalTokens: inputTokens + outputTokens,
  };
}
