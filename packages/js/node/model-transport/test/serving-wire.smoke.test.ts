import { spyOn } from "bun:test";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createDatabricksServingFetch } from "../src/provider.ts";
import {
  repairAnthropicResponseStream,
  repairResponsesResponseStream,
  rewriteServingBody,
  rewriteServingRequest,
  rewriteServingResponseBody,
  rewriteServingResponseStream,
} from "../src/serving-wire.ts";

/**
 * Trimmed copy of a real Databricks-hosted Gemini reply: `content` is the
 * Gemini-native parts array, and the text part also carries the signed
 * `thoughtSignature` the model returns alongside it.
 */
const geminiPartsResponse = {
  model: "gemini-3.1-flash-lite",
  choices: [
    {
      message: {
        role: "assistant",
        content: [
          { type: "text", text: "Fuel Mart Weekly Sales Summary", thoughtSignature: "AY89a18" },
        ],
      },
      index: 0,
      finish_reason: "stop",
    },
  ],
  usage: { prompt_tokens: 2098, completion_tokens: 5, total_tokens: 2201 },
  object: "chat.completion",
};

describe("serving request sanitize", () => {
  it("leaves other models and compatible Astra requests unchanged", () => {
    for (const body of [
      JSON.stringify({
        model: "databricks-claude-opus-4-8",
        tools: [{ type: "function" }],
      }),
      JSON.stringify({
        model: "databricks-gpt-6-astra",
        tools: [{ type: "function" }],
      }),
      JSON.stringify({
        model: "databricks-gpt-5-5-pro",
        tools: [{ type: "function" }],
        reasoning_effort: "high",
      }),
      JSON.stringify({ model: "databricks-gpt-6-astra", tools: [] }),
      JSON.stringify({ model: "databricks-gpt-6-astra" }),
    ]) {
      assert.equal(rewriteServingBody(body), body);
    }
  });

  it("preserves an explicit Astra reasoning effort", () => {
    const body = JSON.stringify({
      model: "system.ai.databricks-gpt-6-astra",
      tools: [{ type: "function" }],
      reasoning_effort: "high",
    });
    assert.equal(rewriteServingBody(body), body);
  });

  it("removes unsupported metadata recursively from Gemini tool schemas", () => {
    const body = JSON.stringify({
      model: "databricks-gemini-3-8-flash",
      tools: [
        {
          type: "function",
          function: {
            name: "write_file",
            description: "Write a file",
            parameters: {
              $schema: "https://json-schema.org/draft/2020-12/schema",
              type: "object",
              appkitTool: true,
              properties: {
                path: { type: "string", readOnly: true },
                options: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      overwrite: { type: "boolean", "x-optional": true },
                    },
                  },
                },
              },
              required: ["path"],
              additionalProperties: false,
            },
          },
        },
      ],
    });

    assert.deepEqual(JSON.parse(rewriteServingBody(body)), {
      model: "databricks-gemini-3-8-flash",
      tools: [
        {
          type: "function",
          function: {
            name: "write_file",
            description: "Write a file",
            parameters: {
              type: "object",
              properties: {
                path: { type: "string" },
                options: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: { overwrite: { type: "boolean" } },
                  },
                },
              },
              required: ["path"],
              additionalProperties: false,
            },
          },
        },
      ],
    });
  });

  it("preserves property names that match unsupported Gemini schema metadata", () => {
    const body = JSON.stringify({
      model: "databricks-gemini-3-8-flash",
      tools: [
        {
          type: "function",
          function: {
            name: "mount_volume",
            parameters: {
              type: "object",
              properties: {
                readOnly: { type: "boolean", readOnly: true },
                appkitTool: { type: "string", appkitTool: true },
              },
              required: ["readOnly", "appkitTool"],
            },
          },
        },
      ],
    });

    assert.deepEqual(JSON.parse(rewriteServingBody(body)), {
      model: "databricks-gemini-3-8-flash",
      tools: [
        {
          type: "function",
          function: {
            name: "mount_volume",
            parameters: {
              type: "object",
              properties: {
                readOnly: { type: "boolean" },
                appkitTool: { type: "string" },
              },
              required: ["readOnly", "appkitTool"],
            },
          },
        },
      ],
    });
  });

  it("does not remove Gemini-incompatible schema metadata for other model families", () => {
    const body = JSON.stringify({
      model: "databricks-gpt-6-astra",
      tools: [
        {
          type: "function",
          function: {
            name: "write_file",
            parameters: {
              $schema: "https://json-schema.org/draft/2020-12/schema",
              type: "object",
              properties: { path: { type: "string", readOnly: true } },
            },
          },
        },
      ],
    });

    assert.equal(rewriteServingBody(body), body);
  });

  it("uses the configured Gemini model when the request body omits its model", async () => {
    let received: Request | undefined;
    const wrapped = createDatabricksServingFetch(
      async (input, init) => {
        received =
          input instanceof Request
            ? new Request(input, init)
            : new Request(input instanceof URL ? input.href : input, init);
        return Response.json({});
      },
      "https://example.com/",
      "databricks-gemini-3-8-flash",
    );

    await wrapped(new URL("https://example.com/serving-endpoints/chat/completions"), {
      method: "POST",
      body: JSON.stringify({
        tools: [
          {
            type: "function",
            function: {
              name: "write_file",
              parameters: {
                $schema: "https://json-schema.org/draft/2020-12/schema",
                type: "object",
              },
            },
          },
        ],
      }),
    });

    assert.ok(received);
    const rewritten = JSON.parse(await received.text());
    assert.equal(rewritten.tools[0].function.parameters.$schema, undefined);
    assert.equal(rewritten.tools[0].function.parameters.type, "object");
  });

  it("rewrites a Request-owned body and drops stale byte headers", async () => {
    const request = new Request("https://example.com/serving-endpoints/chat/completions", {
      method: "POST",
      headers: {
        "content-length": "1",
        "content-encoding": "gzip",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: "databricks-gpt-5-6-sol",
        tools: [{ type: "function" }],
        reasoning_effort: "high",
        store: true,
      }),
    });

    const rewritten = await rewriteServingRequest(request);
    assert.ok(rewritten.input instanceof Request);
    assert.equal(rewritten.init, undefined);
    assert.equal(rewritten.input.headers.get("content-length"), null);
    assert.equal(rewritten.input.headers.get("content-encoding"), null);
    const body = JSON.parse(await rewritten.input.clone().text());
    assert.equal(body.reasoning_effort, "high");
    assert.equal(body.store, undefined);
  });

  it("intercepts Request-owned bodies without an init object", async () => {
    let received: Request | undefined;
    const original: Parameters<typeof createDatabricksServingFetch>[0] = async (input, init) => {
      received =
        input instanceof Request
          ? new Request(input, init)
          : new Request(input instanceof URL ? input.href : input, init);
      return new Response("{}", {
        headers: { "content-type": "application/json" },
      });
    };
    const wrapped = createDatabricksServingFetch(original);
    const request = new Request("https://example.com/serving-endpoints/chat/completions", {
      method: "POST",
      body: JSON.stringify({
        model: "databricks-gpt-5-6-sol",
        tools: [{ type: "function" }],
      }),
    });

    await wrapped(request);

    assert.ok(received);
    assert.equal(JSON.parse(await received.clone().text()).reasoning_effort, undefined);
  });

  it("routes Chat Completions with the configured model when the body omits it", async () => {
    let received: Request | undefined;
    const wrapped = createDatabricksServingFetch(
      async (input, init) => {
        received =
          input instanceof Request
            ? new Request(input, init)
            : new Request(input instanceof URL ? input.href : input, init);
        return Response.json({});
      },
      "https://example.com/",
      "databricks-fast",
    );

    await wrapped(
      new Request("https://example.com/serving-endpoints/chat/completions", {
        method: "POST",
        body: JSON.stringify({ messages: [{ role: "user", content: "hello" }] }),
      }),
    );

    assert.equal(
      received?.url,
      "https://example.com/serving-endpoints/databricks-fast/invocations",
    );
  });

  it("does not apply Chat Completions mutations to Responses requests", async () => {
    let received: Request | undefined;
    const original: Parameters<typeof createDatabricksServingFetch>[0] = async (input, init) => {
      received =
        input instanceof Request
          ? new Request(input, init)
          : new Request(input instanceof URL ? input.href : input, init);
      return new Response("{}", {
        headers: { "content-type": "application/json" },
      });
    };
    const wrapped = createDatabricksServingFetch(original);
    const body = JSON.stringify({
      model: "databricks-gpt-6-astra",
      tools: [{ type: "function" }],
    });

    await wrapped(
      new Request("https://example.com/serving-endpoints/responses", {
        method: "POST",
        body,
      }),
    );

    assert.ok(received);
    assert.equal(await received.text(), body);
  });
});

describe("serving response sanitize", () => {
  it("materializes empty Anthropic tool input without corrupting non-empty input", async () => {
    const frames = [
      {
        type: "content_block_start",
        index: 0,
        content_block: { type: "tool_use", id: "tool-0", name: "empty", input: {} },
      },
      {
        type: "content_block_delta",
        index: 0,
        delta: { type: "input_json_delta", partial_json: "" },
      },
      { type: "content_block_stop", index: 0 },
      {
        type: "content_block_start",
        index: 1,
        content_block: { type: "tool_use", id: "tool-1", name: "search", input: {} },
      },
      {
        type: "content_block_delta",
        index: 1,
        delta: { type: "input_json_delta", partial_json: "" },
      },
      {
        type: "content_block_delta",
        index: 1,
        delta: { type: "input_json_delta", partial_json: '{"query":"metrics"}' },
      },
      { type: "content_block_stop", index: 1 },
    ];
    const source = new Response(
      frames.map((frame) => `event: ${frame.type}\ndata: ${JSON.stringify(frame)}\n\n`).join(""),
    ).body!;

    const repaired = await new Response(repairAnthropicResponseStream(source)).text();
    const deltas = repaired
      .split("\n")
      .filter((line) => line.startsWith("data: "))
      .map((line) => JSON.parse(line.slice(6)))
      .filter((event) => event.type === "content_block_delta")
      .map((event) => event.delta.partial_json);

    assert.deepEqual(deltas, ["{}", '{"query":"metrics"}']);
  });

  it("completes a Responses stream when every announced output item finished", async () => {
    const frames = [
      {
        type: "response.created",
        sequence_number: 0,
        response: { id: "resp-1", object: "response", status: "in_progress", output: [] },
      },
      {
        type: "response.output_item.added",
        sequence_number: 1,
        output_index: 0,
        item: { id: "msg-1", type: "message", status: "in_progress", content: [] },
      },
      {
        type: "response.output_item.done",
        sequence_number: 2,
        output_index: 0,
        item: {
          id: "msg-1",
          type: "message",
          status: "completed",
          content: [{ type: "output_text", text: "done", annotations: [] }],
        },
      },
    ];
    const source = new Response(
      frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join(""),
    ).body!;

    const repaired = await new Response(repairResponsesResponseStream(source)).text();
    const events = repaired
      .split("\n")
      .filter((line) => line.startsWith("data: "))
      .map((line) => JSON.parse(line.slice(6)));

    assert.equal(events.at(-1).type, "response.completed");
    assert.equal(events.at(-1).sequence_number, 3);
    assert.equal(events.at(-1).response.status, "completed");
    assert.deepEqual(events.at(-1).response.output, [frames[2]!.item]);
  });

  type Frame = Record<string, unknown>;
  const sse = (frame: Frame) => new TextEncoder().encode(`data: ${JSON.stringify(frame)}\n\n`);
  const created = (id: string): Frame => ({
    type: "response.created",
    sequence_number: 0,
    response: { id, object: "response", status: "in_progress", output: [] },
  });
  const itemFrames = (index: number, item: Frame): Frame[] => [
    {
      type: "response.output_item.added",
      sequence_number: index * 2 + 1,
      output_index: index,
      item: { ...item, status: "in_progress" },
    },
    {
      type: "response.output_item.done",
      sequence_number: index * 2 + 2,
      output_index: index,
      item: { ...item, status: "completed" },
    },
  ];
  const finalMessage = (id: string, text: string): Frame => ({
    id,
    type: "message",
    role: "assistant",
    content: [{ type: "output_text", text, annotations: [] }],
  });
  const dataEvents = (text: string): Frame[] =>
    text
      .split("\n")
      .filter((line) => line.startsWith("data: "))
      .map((line) => JSON.parse(line.slice(6)) as Frame);
  it("separates a synthesized completion from an unterminated final SSE frame", async () => {
    const frames = [created("resp-1"), ...itemFrames(0, finalMessage("msg-1", "done"))];
    const body = frames.map((frame) => `data: ${JSON.stringify(frame)}`).join("\n\n");
    for (const suffix of ["", "\n", "\r\n", "\n\n"]) {
      const source = new Response(body + suffix).body!;
      const repaired = await new Response(repairResponsesResponseStream(source)).text();
      const events = repaired.trimEnd().split(/\r?\n\r?\n/);
      assert.equal(events.length, frames.length + 1);
      assert.equal(dataEvents(events.at(-1)!)[0]?.type, "response.completed");
    }
  });

  /** Upstream that sends batches separated by silent pauses, then optionally closes. */
  const pausedUpstream = (batches: Frame[][], pauseMs: number, close = true) =>
    new ReadableStream<Uint8Array>({
      async start(controller) {
        for (const [index, batch] of batches.entries()) {
          if (index > 0) await new Promise((resolve) => setTimeout(resolve, pauseMs));
          for (const frame of batch) controller.enqueue(sse(frame));
        }
        if (close) controller.close();
      },
    });

  it("clears missing-terminal diagnostics when the consumer cancels", async () => {
    const originalSetTimeout = globalThis.setTimeout;
    const originalClearTimeout = globalThis.clearTimeout;
    let diagnosticTimer: ReturnType<typeof setTimeout> | undefined;
    const cleared = new Set<unknown>();
    let resolveCleanup!: () => void;
    const cleanup = new Promise<void>((resolve) => {
      resolveCleanup = resolve;
    });
    const set = spyOn(globalThis, "setTimeout").mockImplementation(
      Object.assign((...args: Parameters<typeof setTimeout>) => {
        const handle = originalSetTimeout(...args);
        if (args[1] === 60_000) diagnosticTimer = handle;
        return handle;
      }, originalSetTimeout),
    );
    const clear = spyOn(globalThis, "clearTimeout").mockImplementation(
      Object.assign((...args: Parameters<typeof clearTimeout>) => {
        const [handle] = args;
        cleared.add(handle);
        if (handle === diagnosticTimer) resolveCleanup();
        originalClearTimeout(...args);
      }, originalClearTimeout),
    );
    let upstreamCancelled = false;
    const frames = [created("resp-cancel"), ...itemFrames(0, finalMessage("msg-cancel", "done"))];
    const source = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const frame of frames) controller.enqueue(sse(frame));
      },
      cancel() {
        upstreamCancelled = true;
      },
    });
    const reader = repairResponsesResponseStream(source, {
      awaitingTerminalAfterMs: 60_000,
      onAwaitingTerminal: () => {
        throw new Error("Cancelled stream emitted a diagnostic.");
      },
    }).getReader();
    try {
      for (const _frame of frames) {
        await reader.read();
        await reader.read();
      }
      assert.ok(diagnosticTimer);
      await reader.cancel();
      assert.equal(upstreamCancelled, true);
      await cleanup;
      assert.equal(cleared.has(diagnosticTimer), true);
    } finally {
      await reader.cancel();
      if (diagnosticTimer) originalClearTimeout(diagnosticTimer);
      set.mockRestore();
      clear.mockRestore();
    }
  });

  it("reports a finished Responses stream left open instead of closing it on a timer", async () => {
    const reports: unknown[] = [];
    const source = pausedUpstream(
      [[created("resp-open"), ...itemFrames(0, finalMessage("msg-open", "done"))]],
      0,
      false,
    );

    const reader = repairResponsesResponseStream(source, {
      awaitingTerminalAfterMs: 20,
      onAwaitingTerminal: (event) => reports.push(event),
    }).getReader();
    const forwarded: string[] = [];
    const decoder = new TextDecoder();
    let ended = false;
    let read = reader.read();
    for (;;) {
      const result = await Promise.race([
        read,
        new Promise<"idle">((resolve) => setTimeout(() => resolve("idle"), 100)),
      ]);
      if (result === "idle") break;
      if (result.done) {
        ended = true;
        break;
      }
      forwarded.push(decoder.decode(result.value));
      read = reader.read();
    }
    await reader.cancel();

    assert.equal(ended, false);
    assert.match(forwarded.join(""), /"id":"msg-open"/);
    assert.doesNotMatch(forwarded.join(""), /response\.completed/);
    assert.deepEqual(reports, [{ lastOutputItemType: "message", idleMs: 20 }]);
  });

  it("keeps a Responses stream open across a pause after a hosted web search", async () => {
    const reports: unknown[] = [];
    const upstreamCompleted: Frame = {
      type: "response.completed",
      sequence_number: 9,
      response: { id: "resp-search", status: "completed", output: [], usage: { total_tokens: 7 } },
    };
    const source = pausedUpstream(
      [
        [
          created("resp-search"),
          ...itemFrames(0, { id: "rs-1", type: "reasoning", summary: [] }),
          ...itemFrames(1, { id: "ws-1", type: "web_search_call", action: { type: "search" } }),
        ],
        [...itemFrames(2, finalMessage("msg-search", "answer")), upstreamCompleted],
      ],
      80,
    );

    const text = await new Response(
      repairResponsesResponseStream(source, {
        awaitingTerminalAfterMs: 20,
        onAwaitingTerminal: (event) => reports.push(event),
      }),
    ).text();
    const events = dataEvents(text);
    const completions = events.filter((event) => event.type === "response.completed");

    assert.equal(completions.length, 1);
    assert.deepEqual(completions[0], upstreamCompleted);
    assert.ok(
      events.some(
        (event) =>
          event.type === "response.output_item.done" && (event.item as Frame).id === "msg-search",
      ),
    );
    assert.deepEqual(reports, []);
  });

  it("keeps a Responses stream open across pauses after reasoning and commentary", async () => {
    const source = pausedUpstream(
      [
        [
          created("resp-commentary"),
          ...itemFrames(0, { id: "rs-2", type: "reasoning", summary: [] }),
        ],
        [...itemFrames(1, { ...finalMessage("msg-progress", "working"), phase: "commentary" })],
        [...itemFrames(2, finalMessage("msg-final", "finished"))],
      ],
      60,
    );

    const events = dataEvents(
      await new Response(
        repairResponsesResponseStream(source, { awaitingTerminalAfterMs: 20 }),
      ).text(),
    );
    const completed = events.at(-1)!;

    assert.equal(completed.type, "response.completed");
    assert.deepEqual(
      ((completed.response as Frame).output as Frame[]).map((item) => item.id),
      ["rs-2", "msg-progress", "msg-final"],
    );
  });

  it("does not invent a completion when the upstream closes after reasoning or a hosted call", async () => {
    for (const last of [
      { id: "rs-3", type: "reasoning", summary: [] },
      { id: "ws-3", type: "web_search_call", action: { type: "search" } },
      { ...finalMessage("msg-progress-3", "working"), phase: "commentary" },
    ]) {
      const source = pausedUpstream([[created("resp-closed"), ...itemFrames(0, last)]], 0);

      const text = await new Response(repairResponsesResponseStream(source)).text();

      assert.doesNotMatch(text, /response\.completed/, `${String(last.type)} must not complete`);
    }
  });

  it("completes on upstream close after a client-executed tool call", async () => {
    const source = pausedUpstream(
      [
        [
          created("resp-tool"),
          ...itemFrames(0, { id: "fc-1", type: "function_call", name: "exec", arguments: "{}" }),
        ],
      ],
      0,
    );

    const events = dataEvents(await new Response(repairResponsesResponseStream(source)).text());

    assert.equal(events.at(-1)!.type, "response.completed");
  });

  it("closes after forwarding a real terminal event without waiting for the upstream socket", async () => {
    const source = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          new TextEncoder().encode(
            `event: response.completed\ndata: ${JSON.stringify({
              type: "response.completed",
              sequence_number: 1,
              response: { id: "resp-terminal", status: "completed", output: [] },
            })}\n\n`,
          ),
        );
      },
    });

    const text = await new Response(repairResponsesResponseStream(source)).text();

    assert.match(text, /"type":"response\.completed"/);
  });

  it("completes a final-answer text item when Databricks closes without item and response terminals", async () => {
    const frames = [
      {
        type: "response.created",
        sequence_number: 0,
        response: { id: "resp-text", object: "response", status: "in_progress", output: [] },
      },
      {
        type: "response.output_item.added",
        sequence_number: 1,
        output_index: 0,
        item: {
          id: "msg-text",
          type: "message",
          role: "assistant",
          status: "in_progress",
          content: [],
          phase: "final_answer",
        },
      },
      {
        type: "response.output_text.done",
        sequence_number: 2,
        item_id: "msg-text",
        output_index: 0,
        content_index: 0,
        text: "done",
      },
    ];
    const source = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        for (const frame of frames) {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(frame)}\n\n`));
        }
        controller.close();
      },
    });

    const text = await new Response(repairResponsesResponseStream(source)).text();
    const events = text
      .split("\n")
      .filter((line) => line.startsWith("data: "))
      .map((line) => JSON.parse(line.slice(6)));

    assert.equal(events.at(-1).type, "response.completed");
    assert.equal(events.at(-1).response.output[0].status, "completed");
    assert.equal(events.at(-1).response.output[0].content[0].text, "done");
  });

  it("does not complete a Responses stream with unfinished output", async () => {
    const frames = [
      {
        type: "response.created",
        sequence_number: 0,
        response: { id: "resp-1", object: "response", status: "in_progress", output: [] },
      },
      {
        type: "response.output_item.added",
        sequence_number: 1,
        output_index: 0,
        item: { id: "msg-1", type: "message", status: "in_progress", content: [] },
      },
    ];
    const source = new Response(
      frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join(""),
    ).body!;

    const repaired = await new Response(repairResponsesResponseStream(source)).text();

    assert.doesNotMatch(repaired, /response\.completed/);
  });

  it("flattens Gemini's content parts to the string the AI SDK expects", () => {
    const result = JSON.parse(rewriteServingResponseBody(JSON.stringify(geminiPartsResponse)));
    assert.equal(result.choices[0].message.content, "Fuel Mart Weekly Sales Summary");
  });

  it("preserves every sibling field while rewriting content", () => {
    const result = JSON.parse(rewriteServingResponseBody(JSON.stringify(geminiPartsResponse)));
    assert.equal(result.choices[0].finish_reason, "stop");
    assert.equal(result.choices[0].message.role, "assistant");
    assert.deepEqual(result.usage, geminiPartsResponse.usage);
    assert.equal(result.model, "gemini-3.1-flash-lite");
  });

  it("joins multiple text parts and ignores non-text ones", () => {
    const body = JSON.stringify({
      choices: [
        {
          message: {
            content: [
              { type: "text", text: "Fuel Mart " },
              { type: "image", image_url: "https://example.invalid/x.png" },
              { type: "text", text: "Sales" },
            ],
          },
        },
      ],
    });
    const result = JSON.parse(rewriteServingResponseBody(body));
    assert.equal(result.choices[0].message.content, "Fuel Mart Sales");
  });

  it("flattens a parts array holding no text to an empty string", () => {
    const body = JSON.stringify({
      choices: [{ message: { content: [{ thoughtSignature: "AY89" }] }, finish_reason: "stop" }],
    });
    const result = JSON.parse(rewriteServingResponseBody(body));
    assert.equal(result.choices[0].message.content, "");
    assert.equal(result.choices[0].finish_reason, "stop");
  });

  it("flattens a single content part like a one-item array", () => {
    const body = JSON.stringify({
      choices: [{ message: { content: { type: "text", text: "KPI summary" } } }],
    });
    const result = JSON.parse(rewriteServingResponseBody(body));
    assert.equal(result.choices[0].message.content, "KPI summary");
  });

  it("returns a compliant OpenAI response byte-identical", () => {
    const body = JSON.stringify({
      choices: [{ message: { role: "assistant", content: "already a string" } }],
    });
    assert.equal(rewriteServingResponseBody(body), body);
  });

  it("leaves a non-JSON or choice-less body untouched", () => {
    assert.equal(rewriteServingResponseBody("not json"), "not json");
    assert.equal(
      rewriteServingResponseBody('{"error_code":"BAD_REQUEST"}'),
      '{"error_code":"BAD_REQUEST"}',
    );
  });

  it("repairs every choice when the provider returns more than one", () => {
    const body = JSON.stringify({
      choices: [
        { message: { content: [{ type: "text", text: "first" }] } },
        { message: { content: [{ type: "text", text: "second" }] } },
      ],
    });
    const result = JSON.parse(rewriteServingResponseBody(body));
    assert.deepEqual(
      result.choices.map((c: { message: { content: string } }) => c.message.content),
      ["first", "second"],
    );
  });

  it("preserves Claude reasoning while flattening text across split SSE chunks", async () => {
    const sse = [
      `data: ${JSON.stringify({
        choices: [
          {
            delta: {
              role: "assistant",
              content: [
                {
                  type: "reasoning",
                  summary: [
                    { type: "summary_text", text: "Planning ", signature: "" },
                    { type: "summary_text", text: "the answer.", signature: "" },
                  ],
                },
              ],
            },
          },
        ],
      })}\n\n`,
      `data: ${JSON.stringify({
        choices: [{ delta: { content: { type: "text", text: "KPI summary" } } }],
      })}\n\n`,
      "data: null\n\n",
      "data: : keepalive\n\n",
      "data: [DONE]\n\n",
    ].join("");
    const bytes = new TextEncoder().encode(sse);
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, 17));
        controller.enqueue(bytes.slice(17, 73));
        controller.enqueue(bytes.slice(73));
        controller.close();
      },
    });

    const rewritten = await new Response(rewriteServingResponseStream(body)).text();
    const data = rewritten
      .split("\n")
      .filter((line) => line.startsWith("data: {"))
      .map((line) => JSON.parse(line.slice(6)));

    assert.equal(data[0].choices[0].delta.content, "");
    assert.equal(data[0].choices[0].delta.reasoning_content, "Planning the answer.");
    assert.equal(data[0].choices[0].delta.role, "assistant");
    assert.equal(data[1].choices[0].delta.content, "KPI summary");
    assert.doesNotMatch(rewritten, /data: null|data: : keepalive/);
    assert.ok(rewritten.endsWith("data: [DONE]\n\n"));
  });

  it("preserves reasoning in non-streaming Chat Completions responses", () => {
    const body = JSON.stringify({
      choices: [
        {
          message: {
            role: "assistant",
            content: [
              {
                type: "reasoning",
                summary: [{ type: "summary_text", text: "Checking the result." }],
              },
              { type: "text", text: "The result is valid." },
            ],
          },
        },
      ],
    });

    const result = JSON.parse(rewriteServingResponseBody(body));
    assert.equal(result.choices[0].message.reasoning_content, "Checking the result.");
    assert.equal(result.choices[0].message.content, "The result is valid.");
  });
});
