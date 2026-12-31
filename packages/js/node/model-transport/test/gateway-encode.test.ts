import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ClientProtocol } from "@dbx-tools/shared-model";
import type { FinishReason, TextStreamPart, ToolSet } from "ai";

import {
  encodeGatewayResponse,
  encodeGatewayStream,
  type GatewayRequestTools,
} from "../src/gateway-encode.ts";
import { collectGeneration, generationEvents } from "../src/gateway-generation.ts";
import { namespacedToolNames } from "../src/tool-namespaces.ts";

type Part = TextStreamPart<ToolSet>;
type Json = Record<string, any>;

const PROTOCOLS = ["openai-responses", "openai-chat", "anthropic-messages"] as const;

/** Reasoning, text the provider leaves open, then two calls that overlap. */
const MIXED_OUTPUT: Part[] = [
  { type: "reasoning-delta", id: "0", text: "Think." },
  { type: "text-delta", id: "1", text: "Looking " },
  { type: "text-delta", id: "1", text: "it up." },
  { type: "tool-input-start", id: "call-1", toolName: "lookup" },
  { type: "tool-input-delta", id: "call-1", delta: '{"q":' },
  { type: "text-end", id: "1" },
  { type: "tool-input-start", id: "call-2", toolName: "lookup" },
  { type: "tool-input-delta", id: "call-2", delta: '{"q":"b"}' },
  { type: "tool-input-delta", id: "call-1", delta: '"a"}' },
  call("call-2", "lookup", { q: "b" }),
  call("call-1", "lookup", { q: "a" }),
  finish("tool-calls"),
];

describe("gateway protocol streams", () => {
  it("limits upstream reads and closes the source when the reader cancels", async () => {
    let reads = 0;
    const closed = Promise.withResolvers<void>();
    async function* source(): AsyncGenerator<Part> {
      try {
        while (reads < 100) {
          reads += 1;
          yield { type: "text-delta", id: "text-1", text: "hello" };
        }
      } finally {
        closed.resolve();
      }
    }
    const reader = encodeGatewayStream(
      "openai-chat",
      "test",
      generationEvents(source()),
    ).getReader();
    await reader.read(); // Role preamble.
    const delta = await reader.read();
    assert.match(new TextDecoder().decode(delta.value), /hello/);
    // An eager encoder drains the whole source here, before the reader asks for more.
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.ok(reads < 100);
    await reader.cancel();
    await closed.promise;
  });

  it("emits a complete Responses lifecycle", async () => {
    const { text, events } = await streamed("openai-responses", [
      { type: "start" },
      { type: "text-start", id: "text-1" },
      { type: "text-delta", id: "text-1", text: "hello" },
      { type: "text-end", id: "text-1" },
      finish("stop"),
    ]);

    assert.deepEqual(
      events.map((event) => event.type),
      [
        "response.created",
        "response.in_progress",
        "response.output_item.added",
        "response.content_part.added",
        "response.output_text.delta",
        "response.output_text.done",
        "response.content_part.done",
        "response.output_item.done",
        "response.completed",
      ],
    );
    assert.deepEqual(
      events.map((event) => event.sequence_number),
      events.map((_, index) => index),
    );
    for (const event of events) assert.ok(text.includes(`event: ${event.type}\ndata: {`));
    assert.doesNotMatch(text, /\[DONE\]/);
  });

  it("announces and completes each Responses item under one id and index", async () => {
    const { events } = await streamed("openai-responses", MIXED_OUTPUT);
    const added = events.filter((event) => event.type === "response.output_item.added");
    const done = events.filter((event) => event.type === "response.output_item.done");
    const { output } = events.at(-1)!.response;

    assert.deepEqual(
      added.map(({ output_index, item }) => [output_index, item.type, item.call_id]),
      [
        [0, "reasoning", undefined],
        [1, "message", undefined],
        [2, "function_call", "call-1"],
        [3, "function_call", "call-2"],
      ],
    );
    assert.deepEqual(
      output.map((item: Json) => item.id),
      added.map((event) => event.item.id),
    );
    assert.equal(done.length, 4);
    for (const { output_index, item } of done) assert.deepEqual(item, output[output_index]);
    for (const event of events.filter((candidate) => candidate.item_id)) {
      assert.equal(event.item_id, output[event.output_index].id, event.type);
    }
  });

  it("numbers Anthropic content blocks and closes each once", async () => {
    const { events } = await streamed("anthropic-messages", MIXED_OUTPUT);
    assert.deepEqual(
      events.map((event) => [event.type, event.index]),
      [
        ["message_start", undefined],
        ["content_block_start", 0],
        ["content_block_delta", 0],
        ["content_block_delta", 0],
        ["content_block_stop", 0],
        ["content_block_start", 1],
        ["content_block_delta", 1],
        ["content_block_start", 2],
        ["content_block_delta", 2],
        ["content_block_delta", 1],
        ["content_block_stop", 2],
        ["content_block_stop", 1],
        ["message_delta", undefined],
        ["message_stop", undefined],
      ],
    );
  });

  it("ends a failed stream with one error in the client's protocol", async () => {
    const parts: Part[] = [
      { type: "text-delta", id: "1", text: "Part" },
      { type: "error", error: Object.assign(new Error("slow down"), { statusCode: 429 }) },
      finish("error"),
    ];
    const responses = await streamed("openai-responses", parts);
    const failed = responses.events.at(-1)!;
    assert.equal(failed.type, "response.failed");
    assert.equal(failed.response.status, "failed");
    assert.deepEqual(failed.response.error, { code: "rate_limit_exceeded", message: "slow down" });
    assert.deepEqual(failed.response.output, []);
    assert.doesNotMatch(responses.text, /response\.completed|event: error/);

    const chat = await streamed("openai-chat", parts);
    assert.deepEqual(chat.events.at(-1), {
      error: { message: "slow down", type: "invalid_request_error", code: 429 },
    });
    assert.doesNotMatch(chat.text, /\[DONE\]|"finish_reason":"/);

    const anthropic = await streamed("anthropic-messages", parts);
    assert.deepEqual(anthropic.events.at(-1), {
      type: "error",
      error: { type: "invalid_request_error", message: "slow down" },
    });
    assert.doesNotMatch(anthropic.text, /message_delta|message_stop/);
  });

  it("does not report a truncated upstream stream as finished", async () => {
    for (const protocol of PROTOCOLS) {
      const { text } = await streamed(protocol, [{ type: "text-delta", id: "1", text: "Part" }]);
      assert.match(text, /ended before it was complete/);
      assert.doesNotMatch(text, /response\.completed|\[DONE\]|message_stop/);
    }
  });

  it("does not complete a tool call that the output limit cut off", async () => {
    const { events } = await streamed("openai-responses", [
      { type: "text-delta", id: "1", text: "I'm building it now." },
      { type: "tool-input-start", id: "call-1", toolName: "lookup" },
      { type: "tool-input-delta", id: "call-1", delta: '{"q":"mod' },
      finish("length"),
    ]);
    const { type, response } = events.at(-1)!;
    assert.equal(type, "response.incomplete");
    assert.equal(response.status, "incomplete");
    assert.deepEqual(response.incomplete_details, { reason: "max_output_tokens" });
    assert.deepEqual(
      response.output.map((item: Json) => item.type),
      ["message"],
    );
    assert.deepEqual(
      events
        .filter((event) => event.type === "response.output_item.done")
        .map((event) => event.item.type),
      ["message"],
    );
  });
});

describe("streamed and JSON responses", () => {
  for (const protocol of PROTOCOLS) {
    it(`carry the same ${protocol} output`, async () => {
      const { events } = await streamed(protocol, MIXED_OUTPUT);
      const assembled = assemble(protocol, events);
      const json = await buffered(protocol, MIXED_OUTPUT);
      assert.deepEqual(withoutIds(assembled), withoutIds(json));
    });
  }

  it("put reasoning, text and calls where each client reads them", async () => {
    const responses = await buffered("openai-responses", MIXED_OUTPUT);
    assert.deepEqual(withoutIds(responses).output, [
      { type: "reasoning", summary: [{ type: "summary_text", text: "Think." }] },
      {
        type: "message",
        role: "assistant",
        status: "completed",
        phase: "final_answer",
        content: [{ type: "output_text", text: "Looking it up.", annotations: [], logprobs: [] }],
      },
      {
        type: "function_call",
        call_id: "call-1",
        name: "lookup",
        status: "completed",
        arguments: '{"q":"a"}',
      },
      {
        type: "function_call",
        call_id: "call-2",
        name: "lookup",
        status: "completed",
        arguments: '{"q":"b"}',
      },
    ]);

    const chat = await buffered("openai-chat", MIXED_OUTPUT);
    assert.deepEqual(chat.choices, [
      {
        index: 0,
        message: {
          role: "assistant",
          content: "Looking it up.",
          reasoning_content: "Think.",
          tool_calls: [
            {
              id: "call-1",
              type: "function",
              function: { name: "lookup", arguments: '{"q":"a"}' },
            },
            {
              id: "call-2",
              type: "function",
              function: { name: "lookup", arguments: '{"q":"b"}' },
            },
          ],
        },
        finish_reason: "tool_calls",
      },
    ]);

    // Anthropic thinking needs a signature that only Anthropic can make.
    const anthropic = await buffered("anthropic-messages", MIXED_OUTPUT);
    assert.deepEqual(anthropic.content, [
      { type: "text", text: "Looking it up." },
      { type: "tool_use", id: "call-1", name: "lookup", input: { q: "a" } },
      { type: "tool_use", id: "call-2", name: "lookup", input: { q: "b" } },
    ]);
    assert.equal(anthropic.stop_reason, "tool_use");
  });

  it("return a custom tool call as its raw text", async () => {
    const patch = "*** Begin Patch\n*** End Patch\n";
    const tools = { customTools: new Set(["apply_patch"]) };
    const parts = [
      ...inputDeltas("call-1", "apply_patch", JSON.stringify({ input: patch })),
      call("call-1", "apply_patch", { input: patch }),
      finish("tool-calls"),
    ];
    const item = {
      type: "custom_tool_call",
      id: "ctc_call-1",
      call_id: "call-1",
      name: "apply_patch",
      status: "completed",
      input: patch,
    };
    const { text, events } = await streamed("openai-responses", parts, tools);
    assert.deepEqual(events.at(-1)!.response.output, [item]);
    assert.deepEqual((await buffered("openai-responses", parts, tools)).output, [item]);
    assert.deepEqual(
      events
        .slice(2, -1)
        .map(({ type, delta, input, item: value }) => [type, delta ?? input ?? value.input]),
      [
        ["response.output_item.added", ""],
        ["response.custom_tool_call_input.delta", patch],
        ["response.custom_tool_call_input.done", patch],
        ["response.output_item.done", patch],
      ],
    );
    assert.doesNotMatch(text, /function_call/);

    const chat = await buffered("openai-chat", parts, tools);
    const toolCalls = [
      { id: "call-1", type: "custom", custom: { name: "apply_patch", input: patch } },
    ];
    assert.deepEqual(chat.choices[0].message.tool_calls, toolCalls);
    const chatStream = await streamed("openai-chat", parts, tools);
    const assembled = assemble("openai-chat", chatStream.events);
    assert.deepEqual(assembled.choices[0].message.tool_calls, toolCalls);
  });

  it("use whatever text a model wrote for a custom tool", async () => {
    const tools = { customTools: new Set(["apply_patch"]) };
    for (const [written, expected] of [
      ['"*** Begin Patch"', "*** Begin Patch"],
      ["*** Begin Patch", "*** Begin Patch"],
      ['{"patch":"x"}', '{"patch":"x"}'],
    ] as const) {
      const parts = [
        ...inputDeltas("call-1", "apply_patch", written),
        call("call-1", "apply_patch", {}),
        finish("tool-calls"),
      ];
      const { output } = await buffered("openai-responses", parts, tools);
      assert.equal(output[0].input, expected);
    }
  });

  it("return namespaced and tool search calls under their own names", async () => {
    const names = namespacedToolNames({
      tools: [
        { type: "namespace", name: "mcp__docs", tools: [{ type: "function", name: "search" }] },
        { type: "tool_search" },
      ],
    })!;
    const tools = { customTools: new Set<string>(), names };
    const parts = [
      call("call-1", "mcp__docs__search", { q: "a" }),
      ...inputDeltas("call-2", "tool_search", '{"query":"b"}'),
      call("call-2", "tool_search", { query: "b" }),
      finish("tool-calls"),
    ];
    const { text, events } = await streamed("openai-responses", parts, tools);
    const { output } = await buffered("openai-responses", parts, tools);
    assert.deepEqual(events.at(-1)!.response.output, output);
    assert.deepEqual(withoutIds({ output }).output, [
      {
        type: "function_call",
        call_id: "call-1",
        namespace: "mcp__docs",
        name: "search",
        status: "completed",
        arguments: '{"q":"a"}',
      },
      {
        type: "tool_search_call",
        call_id: "call-2",
        status: "completed",
        execution: "client",
        arguments: { query: "b" },
      },
    ]);
    assert.doesNotMatch(text, /mcp__docs__search/);
    // A tool search carries its arguments whole, so only the other call streams them.
    assert.equal(text.match(/event: response\.function_call_arguments\.done/g)?.length, 1);
  });

  it("keep tool input that is not a JSON object usable", async () => {
    for (const [input, anthropicInput] of [
      ['{"q":', { input: '{"q":' }],
      ["[1]", { input: "[1]" }],
      ["{}", {}],
    ] as const) {
      const parts = [
        ...inputDeltas("call-1", "lookup", input),
        call("call-1", "lookup", {}),
        finish("tool-calls"),
      ];
      const { output } = await buffered("openai-responses", parts);
      assert.equal(output[0].arguments, input);
      const { content } = await buffered("anthropic-messages", parts);
      assert.deepEqual(content[0].input, anthropicInput);
    }
  });

  it("name the reason output stopped", async () => {
    const reasons = {
      stop: ["completed", "stop", "end_turn"],
      length: ["incomplete", "length", "max_tokens"],
      "content-filter": ["incomplete", "content_filter", "refusal"],
      "tool-calls": ["completed", "tool_calls", "tool_use"],
      other: ["completed", "stop", "end_turn"],
    } as const;
    for (const [reason, [status, chatReason, anthropicReason]] of Object.entries(reasons)) {
      const parts = [finish(reason as FinishReason)];
      for (const read of [buffered, assembledStream]) {
        assert.equal((await read("openai-responses", parts)).status, status);
        assert.equal((await read("openai-chat", parts)).choices[0].finish_reason, chatReason);
        assert.equal((await read("anthropic-messages", parts)).stop_reason, anthropicReason);
      }
    }
    const filtered = await buffered("openai-responses", [finish("content-filter")]);
    assert.deepEqual(filtered.incomplete_details, { reason: "content_filter" });
  });

  it("report cached and reasoning tokens", async () => {
    const parts = [finish("stop")];
    for (const read of [buffered, assembledStream]) {
      assert.deepEqual((await read("openai-responses", parts)).usage, {
        input_tokens: 10,
        input_tokens_details: { cached_tokens: 6 },
        output_tokens: 5,
        output_tokens_details: { reasoning_tokens: 2 },
        total_tokens: 15,
      });
      assert.deepEqual((await read("openai-chat", parts)).usage, {
        prompt_tokens: 10,
        completion_tokens: 5,
        total_tokens: 15,
        prompt_tokens_details: { cached_tokens: 6 },
        completion_tokens_details: { reasoning_tokens: 2 },
      });
      // Anthropic counts cached input separately from input_tokens.
      assert.deepEqual((await read("anthropic-messages", parts)).usage, {
        input_tokens: 1,
        cache_read_input_tokens: 6,
        cache_creation_input_tokens: 3,
        output_tokens: 5,
      });
    }
  });
});

/** The SSE text of `parts` and its parsed JSON events. */
async function streamed(
  protocol: ClientProtocol,
  parts: readonly Part[],
  tools?: GatewayRequestTools,
): Promise<{ readonly text: string; readonly events: Json[] }> {
  const body = encodeGatewayStream(protocol, "test", generationEvents(stream(parts)), tools);
  const text = await new Response(body).text();
  const events = text
    .split("\n")
    .filter((line) => line.startsWith("data: ") && line !== "data: [DONE]")
    .map((line) => JSON.parse(line.slice("data: ".length)) as Json);
  return { text, events };
}

async function buffered(
  protocol: ClientProtocol,
  parts: readonly Part[],
  tools?: GatewayRequestTools,
): Promise<Json> {
  const generation = await collectGeneration(generationEvents(stream(parts)));
  // Round-trip, because undefined fields are not sent.
  return JSON.parse(JSON.stringify(encodeGatewayResponse(protocol, "test", generation, tools)));
}

async function assembledStream(protocol: ClientProtocol, parts: readonly Part[]): Promise<Json> {
  return assemble(protocol, (await streamed(protocol, parts)).events);
}

/** Put a stream back together the way a client of `protocol` does. */
function assemble(protocol: ClientProtocol, events: readonly Json[]): Json {
  if (protocol === "openai-responses") return events.at(-1)!.response;
  if (protocol === "anthropic-messages") {
    const { message } = events[0]!;
    const inputs: string[] = [];
    for (const { type, index, content_block, delta, usage } of events) {
      if (type === "content_block_start") message.content[index] = content_block;
      if (type === "content_block_delta" && delta.type === "text_delta") {
        message.content[index].text += delta.text;
      }
      if (type === "content_block_delta" && delta.type === "input_json_delta") {
        inputs[index] = (inputs[index] ?? "") + delta.partial_json;
      }
      if (type === "content_block_stop" && inputs[index]) {
        message.content[index].input = JSON.parse(inputs[index]);
      }
      if (type === "message_delta") Object.assign(message, delta, { usage });
    }
    return message;
  }
  const message: Json = { role: "assistant", content: null };
  const last = events.at(-1)!;
  for (const { delta } of events.flatMap((event) => event.choices)) {
    if (delta.content) message.content = (message.content ?? "") + delta.content;
    if (delta.reasoning_content) {
      message.reasoning_content = (message.reasoning_content ?? "") + delta.reasoning_content;
    }
    for (const { index, function: fn, custom, ...rest } of delta.tool_calls ?? []) {
      const calls = (message.tool_calls ??= []);
      const entry = (calls[index] ??= {
        ...rest,
        ...(fn ? { function: { name: fn.name, arguments: "" } } : {}),
        ...(custom ? { custom: { name: custom.name, input: "" } } : {}),
      });
      if (fn) entry.function.arguments += fn.arguments;
      if (custom) entry.custom.input += custom.input;
    }
  }
  return {
    ...last,
    object: "chat.completion",
    choices: [{ index: 0, message, finish_reason: last.choices[0].finish_reason }],
  };
}

/** A response without the ids and times that differ between two encodings. */
function withoutIds({
  id: _id,
  created: _c,
  created_at: _a,
  completed_at: _d,
  ...body
}: Json): Json {
  return Array.isArray(body.output)
    ? { ...body, output: body.output.map(({ id: _itemId, ...item }: Json) => item) }
    : body;
}

function call(toolCallId: string, toolName: string, input: unknown): Part {
  return { type: "tool-call", toolCallId, toolName, input, dynamic: true };
}

function inputDeltas(id: string, toolName: string, input: string): Part[] {
  return [
    { type: "tool-input-start", id, toolName },
    { type: "tool-input-delta", id, delta: input.slice(0, 5) },
    { type: "tool-input-delta", id, delta: input.slice(5) },
    { type: "tool-input-end", id },
  ];
}

/** Ten input tokens, six read from cache and three written to it; five output, two reasoning. */
function finish(finishReason: FinishReason): Part {
  return {
    type: "finish",
    finishReason,
    rawFinishReason: finishReason,
    totalUsage: {
      inputTokens: 10,
      inputTokenDetails: { noCacheTokens: 1, cacheReadTokens: 6, cacheWriteTokens: 3 },
      outputTokens: 5,
      outputTokenDetails: { textTokens: 3, reasoningTokens: 2 },
      totalTokens: 15,
    },
  };
}

async function* stream(parts: readonly Part[]): AsyncGenerator<Part> {
  yield* parts;
}
