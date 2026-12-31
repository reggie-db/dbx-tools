import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ModelUsageReportSchema,
  type ModelGenerationReport,
  type ModelUsageReport,
} from "@dbx-tools/shared-model";

import {
  observeModelUsage,
  USAGE_OBSERVATION_LIMIT,
  type ModelTranslationObservation,
} from "../src/usage.ts";

function observe(
  response: Response,
  protocol: Parameters<typeof observeModelUsage>[1],
  signal = new AbortController().signal,
  translation?: ModelTranslationObservation,
) {
  const reports: ModelUsageReport[] = [];
  const generation: ModelGenerationReport[] = [];
  const result = observeModelUsage(
    response,
    protocol,
    signal,
    (report) => {
      reports.push(ModelUsageReportSchema.parse(report));
    },
    translation,
    (report) => generation.push(report),
  );
  return { result, reports, generation };
}

describe("gateway token observation", () => {
  it("leaves response bytes untouched and reads a Responses terminal event split across chunks", async () => {
    const payload =
      'event: response.completed\r\ndata: {"type":"response.completed","response":{"usage":{"input_tokens":12,"output_tokens":7,"total_tokens":19},"output":[{"text":"private"}]}}\r\n\r\n';
    const encoded = new TextEncoder().encode(payload);
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let i = 0; i < encoded.length; i += 3) controller.enqueue(encoded.slice(i, i + 3));
        controller.close();
      },
    });
    const { result, reports } = observe(
      new Response(stream, { headers: { "content-type": "text/event-stream" } }),
      "openai-responses",
    );
    assert.equal(result.body?.locked, false);
    assert.deepEqual(reports, []);
    assert.equal(await result.text(), payload);
    assert.deepEqual(reports, [
      {
        usage: { inputTokens: 12, outputTokens: 7, totalTokens: 19 },
        state: "complete",
        source: "upstream",
      },
    ]);
  });

  it("reads Chat usage only when upstream supplies it, not from content length", async () => {
    const body =
      `data: {"choices":[{"delta":{"content":"hello"},"finish_reason":null}]}\n\n` +
      `data: {"choices":[],"usage":{"prompt_tokens":8,"completion_tokens":3,"total_tokens":11}}\n\n` +
      "data: [DONE]\n\n";
    const reported = observe(
      new Response(body, { headers: { "content-type": "text/event-stream" } }),
      "openai-chat",
    );
    await reported.result.text();
    assert.deepEqual(reported.reports[0], {
      usage: { inputTokens: 8, outputTokens: 3, totalTokens: 11 },
      state: "complete",
      source: "upstream",
    });
    const absent = observe(
      new Response('data: {"choices":[{"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n', {
        headers: { "content-type": "text/event-stream" },
      }),
      "openai-chat",
    );
    await absent.result.text();
    assert.deepEqual(absent.reports[0], {
      usage: {},
      state: "unavailable",
      source: "upstream",
      reason: "missing-usage",
    });
  });

  it("adds Anthropic cache input to uncached input without summing cumulative output deltas", async () => {
    const body =
      `event: message_start\ndata: {"type":"message_start","message":{"usage":{"input_tokens":2,"cache_read_input_tokens":9,"cache_creation_input_tokens":1}}}\n\n` +
      `event: message_delta\ndata: {"type":"message_delta","usage":{"output_tokens":3}}\n\n` +
      `event: message_delta\ndata: {"type":"message_delta","usage":{"output_tokens":5}}\n\n` +
      `event: message_stop\ndata: {"type":"message_stop"}\n\n`;
    const { result, reports } = observe(
      new Response(body, { headers: { "content-type": "text/event-stream" } }),
      "anthropic-messages",
    );
    await result.text();
    assert.deepEqual(reports[0], {
      usage: {
        inputTokens: 12,
        outputTokens: 5,
        totalTokens: 17,
        cacheReadTokens: 9,
        cacheWriteTokens: 1,
      },
      state: "complete",
      source: "upstream",
    });
  });

  it("emits first output, first visible text, and normalized finish reasons without publishing content", async () => {
    const body =
      `data: {"type":"response.reasoning_summary_text.delta","delta":"private thought"}\n\n` +
      `data: {"type":"response.output_text.delta","delta":"private answer"}\n\n` +
      `data: {"type":"response.completed","response":{"status":"completed","usage":{"input_tokens":2,"output_tokens":3}}}\n\n`;
    const observed = observe(
      new Response(body, { headers: { "content-type": "text/event-stream" } }),
      "openai-responses",
    );
    await observed.result.text();
    assert.deepEqual(observed.generation, [
      { type: "request.first-output", kind: "reasoning" },
      { type: "request.first-text" },
      { type: "generation.finished", finishReasons: ["stop"] },
    ]);
    assert.doesNotMatch(JSON.stringify(observed.generation), /private/);
  });

  it("ignores stream setup, empty deltas, and heartbeat frames and observes only consumed output", async () => {
    const frames = [
      ': heartbeat\n\ndata: {"choices":[{"delta":{"role":"assistant","content":""}}]}\n\n',
      'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"name":"","arguments":""}}]}}]}\n\n',
      'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"name":"private_tool","arguments":""}}]}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"answer"},"finish_reason":null}]}\n\n',
      'data: {"choices":[{"delta":{},"finish_reason":"tool_calls"}]}\n\n',
      "data: [DONE]\n\n",
    ];
    let pulls = 0;
    const source = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          if (pulls === frames.length) {
            controller.close();
            return;
          }
          controller.enqueue(new TextEncoder().encode(frames[pulls++]));
        },
      },
      { highWaterMark: 0 },
    );
    const observed = observe(
      new Response(source, { headers: { "content-type": "text/event-stream" } }),
      "openai-chat",
    );
    assert.equal(pulls, 0);
    assert.deepEqual(observed.generation, []);
    const reader = observed.result.body!.getReader();
    await reader.read();
    await reader.read();
    assert.deepEqual(observed.generation, []);
    await reader.read();
    assert.deepEqual(observed.generation, [{ type: "request.first-output", kind: "tool-call" }]);
    await reader.read();
    assert.deepEqual(observed.generation, [
      { type: "request.first-output", kind: "tool-call" },
      { type: "request.first-text" },
    ]);
    while (!(await reader.read()).done) {}
    assert.deepEqual(observed.generation.at(-1), {
      type: "generation.finished",
      finishReasons: ["tool-calls"],
    });
    assert.doesNotMatch(JSON.stringify(observed.generation), /private_tool|answer/);
  });

  it("observes Anthropic thinking/text deltas and stops once before transport EOF", async () => {
    const body =
      'data: {"type":"content_block_start","content_block":{"type":"thinking","thinking":""}}\n\n' +
      'data: {"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"private"}}\n\n' +
      'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"private"}}\n\n' +
      'data: {"type":"message_delta","delta":{"stop_reason":"max_tokens"},"usage":{"output_tokens":3}}\n\n' +
      'data: {"type":"message_stop"}\n\n';
    let source!: ReadableStreamDefaultController<Uint8Array>;
    const observed = observe(
      new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            source = controller;
            controller.enqueue(new TextEncoder().encode(body));
          },
        }),
        { headers: { "content-type": "text/event-stream" } },
      ),
      "anthropic-messages",
    );
    const reader = observed.result.body!.getReader();
    await reader.read();
    assert.deepEqual(observed.generation, [
      { type: "request.first-output", kind: "reasoning" },
      { type: "request.first-text" },
      { type: "generation.finished", finishReasons: ["length"] },
    ]);
    assert.deepEqual(observed.reports, []);
    source.close();
    await reader.read();
    assert.equal(
      observed.generation.filter(({ type }) => type === "generation.finished").length,
      1,
    );
  });

  it("keeps in-band generation failure separate from usage and transport completion", async () => {
    const observed = observe(
      new Response(
        'data: {"type":"response.failed","response":{"status":"failed"},"error":{"message":"private"}}\n\n',
        { headers: { "content-type": "text/event-stream" } },
      ),
      "openai-responses",
    );
    await observed.result.text();
    assert.deepEqual(observed.generation, [
      { type: "generation.finished", finishReasons: ["error"] },
    ]);
    assert.equal(observed.reports[0]?.reason, "body-error");
  });

  it("does not invent TTFT for buffered output, empty streams, or cancellation", async () => {
    const buffered = observe(
      Response.json({
        choices: [{ message: { content: "private" }, finish_reason: "content_filter" }],
      }),
      "openai-chat",
    );
    await buffered.result.text();
    assert.deepEqual(buffered.generation, [
      { type: "generation.finished", finishReasons: ["content-filter"] },
    ]);
    const empty = observe(
      new Response("data: [DONE]\n\n", { headers: { "content-type": "text/event-stream" } }),
      "openai-chat",
    );
    await empty.result.text();
    assert.deepEqual(empty.generation, [
      { type: "generation.finished", finishReasons: ["unknown"] },
    ]);
    const cancelled = observe(
      new Response('data: {"choices":[{"delta":{"content":"private"}}]}\n\n', {
        headers: { "content-type": "text/event-stream" },
      }),
      "openai-chat",
    );
    await cancelled.result.body!.cancel();
    assert.deepEqual(cancelled.generation, []);
  });

  it("observes JSON response and embedding input without guessing an output count", async () => {
    const chat = observe(
      Response.json({ choices: [], usage: { prompt_tokens: 4, completion_tokens: 0 } }),
      "openai-chat",
    );
    await chat.result.text();
    assert.deepEqual(chat.reports[0], {
      usage: { inputTokens: 4, outputTokens: 0, totalTokens: 4 },
      state: "complete",
      source: "upstream",
    });
    const embeddings = observe(
      Response.json({ data: [], usage: { prompt_tokens: 3, total_tokens: 3 } }),
      "openai-embeddings",
    );
    await embeddings.result.text();
    assert.deepEqual(embeddings.reports[0], {
      usage: { inputTokens: 3, totalTokens: 3 },
      state: "complete",
      source: "upstream",
    });
  });

  it("reports partial usage when the body is cancelled, without pulling the rest", async () => {
    let pulls = 0;
    const controller = new AbortController();
    const stream = new ReadableStream<Uint8Array>(
      {
        pull(streamController) {
          pulls += 1;
          streamController.enqueue(
            new TextEncoder().encode(
              'event: message_start\ndata: {"type":"message_start","message":{"usage":{"input_tokens":9}}}\n\n',
            ),
          );
        },
      },
      { highWaterMark: 0 },
    );
    const { result, reports } = observe(
      new Response(stream, { headers: { "content-type": "text/event-stream" } }),
      "anthropic-messages",
      controller.signal,
    );
    assert.equal(pulls, 0);
    const reader = result.body!.getReader();
    await reader.read();
    await reader.cancel();
    assert.equal(pulls, 1);
    assert.deepEqual(reports, [
      {
        usage: { inputTokens: 9 },
        state: "partial",
        source: "upstream",
        reason: "aborted",
      },
    ]);
  });

  it("publishes once on abort even if cancellation follows, with unknown counts omitted", async () => {
    const controller = new AbortController();
    let cancelled: unknown;
    const { result, reports } = observe(
      new Response(
        new ReadableStream({
          cancel(reason) {
            cancelled = reason;
          },
        }),
      ),
      "openai-chat",
      controller.signal,
    );
    controller.abort();
    await result.body!.cancel("consumer cancelled");
    assert.equal(cancelled, "consumer cancelled");
    assert.deepEqual(reports, [
      {
        usage: {},
        state: "unavailable",
        source: "upstream",
        reason: "aborted",
      },
    ]);
  });

  it("preserves body errors and partial usage instead of claiming a successful final count", async () => {
    let upstream!: ReadableStreamDefaultController<Uint8Array>;
    const failure = new Error("broken stream");
    const { result, reports } = observe(
      new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            upstream = controller;
            controller.enqueue(new TextEncoder().encode('data: {"usage":{"prompt_tokens":7}}\n\n'));
          },
        }),
        { headers: { "content-type": "text/event-stream" } },
      ),
      "openai-chat",
    );
    const reader = result.body!.getReader();
    await reader.read();
    upstream.error(failure);
    await assert.rejects(reader.read(), (error) => error === failure);
    assert.deepEqual(reports, [
      {
        usage: { inputTokens: 7 },
        state: "partial",
        source: "upstream",
        reason: "body-error",
      },
    ]);
  });

  it("distinguishes real zero counts, incomplete usage, and invalid values at the upstream boundary", async () => {
    for (const [wire, expected] of [
      [
        { prompt_tokens: 0, completion_tokens: 0 },
        {
          usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
          state: "complete",
        },
      ],
      [
        { prompt_tokens: 5 },
        {
          usage: { inputTokens: 5 },
          state: "partial",
          reason: "missing-usage",
        },
      ],
      [
        { prompt_tokens: "5", completion_tokens: 2 },
        {
          usage: {},
          state: "unavailable",
          reason: "invalid-usage",
        },
      ],
      [
        { prompt_tokens: -1 },
        {
          usage: {},
          state: "unavailable",
          reason: "invalid-usage",
        },
      ],
      [
        { prompt_tokens: Number.MAX_SAFE_INTEGER, completion_tokens: 1 },
        {
          usage: {},
          state: "unavailable",
          reason: "invalid-usage",
        },
      ],
    ] as const) {
      const { result, reports } = observe(Response.json({ usage: wire }), "openai-chat");
      await result.text();
      assert.deepEqual(reports, [{ ...expected, source: "upstream" }]);
    }
  });

  it("does not mark a truncated SSE stream complete even when it carried token counts", async () => {
    const { result, reports } = observe(
      new Response('data: {"usage":{"prompt_tokens":3,"completion_tokens":2}}\n\n', {
        headers: { "content-type": "text/event-stream" },
      }),
      "openai-chat",
    );
    await result.text();
    assert.deepEqual(reports, [
      {
        usage: { inputTokens: 3, outputTokens: 2, totalTokens: 5 },
        state: "partial",
        source: "upstream",
        reason: "incomplete-stream",
      },
    ]);
  });

  it("reports an Anthropic refusal as content filtering", async () => {
    const observed = observe(
      Response.json({ type: "message", content: [], stop_reason: "refusal" }),
      "anthropic-messages",
    );
    await observed.result.text();
    assert.deepEqual(observed.generation, [
      { type: "generation.finished", finishReasons: ["content-filter"] },
    ]);
  });

  it("counts a Responses tool search as a tool call", async () => {
    const item = { type: "tool_search_call", id: "ts_1", call_id: "call_1", arguments: {} };
    const completed = { status: "completed", output: [item] };
    const streamed = observe(
      new Response(
        `data: ${JSON.stringify({ type: "response.output_item.added", item })}\n\n` +
          `data: ${JSON.stringify({ type: "response.completed", response: completed })}\n\n`,
        { headers: { "content-type": "text/event-stream" } },
      ),
      "openai-responses",
    );
    await streamed.result.text();
    assert.deepEqual(streamed.generation, [
      { type: "request.first-output", kind: "tool-call" },
      { type: "generation.finished", finishReasons: ["tool-calls"] },
    ]);

    const buffered = observe(Response.json(completed), "openai-responses");
    await buffered.result.text();
    assert.deepEqual(buffered.generation, [
      { type: "generation.finished", finishReasons: ["tool-calls"] },
    ]);
  });

  it("recognizes streamed Chat custom tool calls as output", async () => {
    const call = { index: 0, id: "call_1", type: "custom", custom: { name: "apply_patch" } };
    const observed = observe(
      new Response(
        `data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [call] } }] })}\n\n` +
          'data: {"choices":[{"delta":{},"finish_reason":"tool_calls"}]}\n\n' +
          "data: [DONE]\n\n",
        { headers: { "content-type": "text/event-stream" } },
      ),
      "openai-chat",
    );
    await observed.result.text();
    assert.deepEqual(observed.generation, [
      { type: "request.first-output", kind: "tool-call" },
      { type: "generation.finished", finishReasons: ["tool-calls"] },
    ]);
  });

  it("keeps the final count when a client closes a translated stream after its last event", async () => {
    const usage = {
      inputTokens: 5,
      inputTokenDetails: {
        noCacheTokens: 5,
        cacheReadTokens: undefined,
        cacheWriteTokens: undefined,
      },
      outputTokens: 2,
      outputTokenDetails: { textTokens: 2, reasoningTokens: undefined },
      totalTokens: 7,
    };
    const closeAfterLastEvent = async (translation: ModelTranslationObservation) => {
      const observed = observe(
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              const event = { type: "response.completed", response: { status: "completed" } };
              controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`));
            },
          }),
          { headers: { "content-type": "text/event-stream" } },
        ),
        "openai-responses",
        undefined,
        translation,
      );
      const reader = observed.result.body!.getReader();
      await reader.read();
      await reader.cancel();
      return observed.reports;
    };

    assert.deepEqual(await closeAfterLastEvent({ usage, finishReason: "stop" }), [
      {
        usage: { inputTokens: 5, outputTokens: 2, totalTokens: 7 },
        state: "complete",
        source: "ai-sdk",
      },
    ]);
    // Without a count from the SDK the stream was closed too early to report one.
    assert.deepEqual(await closeAfterLastEvent({}), [
      { usage: {}, state: "unavailable", source: "ai-sdk", reason: "aborted" },
    ]);
  });

  it("does not retain oversized JSON bodies or change their content", async () => {
    const body = JSON.stringify({
      text: "x".repeat(USAGE_OBSERVATION_LIMIT + 1),
      usage: { prompt_tokens: 4, completion_tokens: 2 },
    });
    const { result, reports } = observe(new Response(body), "openai-chat");
    assert.equal(await result.text(), body);
    assert.equal(reports[0]?.reason, "observation-limit");
    assert.equal(reports[0]?.state, "unavailable");
  });

  it("keeps the wire response working when an event exceeds the observation bound", async () => {
    const large = `data: {"text":"${"a".repeat(USAGE_OBSERVATION_LIMIT + 1)}"}\n\n`;
    const { result, reports } = observe(
      new Response(large, { headers: { "content-type": "text/event-stream" } }),
      "openai-chat",
    );
    assert.equal(await result.text(), large);
    assert.deepEqual(reports[0], {
      usage: {},
      state: "unavailable",
      source: "upstream",
      reason: "observation-limit",
    });
  });
});
