import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  APICallError,
  MissingToolResultsError,
  StreamProviderError,
  ToolChoiceViolationError,
  UnsupportedFunctionalityError,
  type FinishReason,
  type TextStreamPart,
  type ToolSet,
} from "ai";

import {
  collectGeneration,
  gatewayFailure,
  generationEvents,
  startGeneration,
  type GenerationBlock,
  type GenerationEvent,
} from "../src/gateway-generation.ts";

type Part = TextStreamPart<ToolSet>;

describe("generation events", () => {
  it("ends text before a tool that starts while the text is still open", async () => {
    assert.deepEqual(
      await trace([
        { type: "text-start", id: "txt-0" },
        text("Looking it up."),
        { type: "tool-input-start", id: "call-1", toolName: "lookup" },
        { type: "tool-input-delta", id: "call-1", delta: '{"q":"a"}' },
        { type: "text-end", id: "txt-0" },
        { type: "tool-input-end", id: "call-1" },
        call("call-1", { q: "a" }),
        finish("tool-calls"),
      ]),
      [
        "start text",
        "delta text Looking it up.",
        "end text Looking it up.",
        "start call-1",
        'delta call-1 {"q":"a"}',
        'end call-1 {"q":"a"}',
        "finish tool-calls",
      ],
    );
  });

  it("opens a new block when a part id is reused or text follows reasoning", async () => {
    assert.deepEqual(
      await trace([
        { type: "reasoning-delta", id: "0", text: "Think." },
        text("One.", "0"),
        call("call-1", {}),
        text("Two.", "0"),
        finish("tool-calls"),
      ]),
      [
        "start reasoning",
        "delta reasoning Think.",
        "end reasoning Think.",
        "start text",
        "delta text One.",
        "end text One.",
        "start call-1",
        "delta call-1 {}",
        "end call-1 {}",
        "start text",
        "delta text Two.",
        "end text Two.",
        "finish tool-calls",
      ],
    );
  });

  it("opens no block for empty text", async () => {
    assert.deepEqual(
      await trace([
        { type: "start" },
        { type: "text-start", id: "txt-0" },
        text(""),
        { type: "text-end", id: "txt-0" },
        finish("stop"),
      ]),
      ["finish stop"],
    );
  });

  it("keeps parallel calls apart", async () => {
    assert.deepEqual(
      await trace([
        { type: "tool-input-start", id: "call-1", toolName: "lookup" },
        { type: "tool-input-start", id: "call-2", toolName: "lookup" },
        { type: "tool-input-delta", id: "call-2", delta: '{"q":"b"}' },
        { type: "tool-input-delta", id: "call-1", delta: '{"q":"a"}' },
        call("call-1", { q: "a" }),
        call("call-2", { q: "b" }),
        finish("tool-calls"),
      ]),
      [
        "start call-1",
        "start call-2",
        'delta call-2 {"q":"b"}',
        'delta call-1 {"q":"a"}',
        'end call-1 {"q":"a"}',
        'end call-2 {"q":"b"}',
        "finish tool-calls",
      ],
    );
  });

  it("sends the input of each call when an upstream repeats a call id", async () => {
    assert.deepEqual(
      await trace([
        { type: "tool-input-start", id: "call-1", toolName: "lookup" },
        { type: "tool-input-delta", id: "call-1", delta: '{"q":"a"}' },
        call("call-1", { q: "a" }),
        call("call-1", { q: "b" }),
        finish("tool-calls"),
      ]),
      [
        "start call-1",
        'delta call-1 {"q":"a"}',
        'end call-1 {"q":"a"}',
        "start call-1",
        'delta call-1 {"q":"b"}',
        'end call-1 {"q":"b"}',
        "finish tool-calls",
      ],
    );
  });

  it("passes input that is not valid JSON through once and unchanged", async () => {
    assert.deepEqual(await trace([invalidCall("call-1", '{"q":'), finish("tool-calls")]), [
      "start call-1",
      'delta call-1 {"q":',
      'end call-1 {"q":',
      "finish tool-calls",
    ]);
  });

  it("ends a call that was cut off without an input", async () => {
    const partial: Part[] = [
      { type: "tool-input-start", id: "call-1", toolName: "lookup" },
      { type: "tool-input-delta", id: "call-1", delta: '{"q":"a' },
    ];
    for (const reason of ["length", "content-filter"] as const) {
      for (const parts of [partial, [invalidCall("call-1", '{"q":"a')]]) {
        assert.deepEqual(await trace([...parts, finish(reason)]), [
          "start call-1",
          'delta call-1 {"q":"a',
          "end call-1 undefined",
          `finish ${reason}`,
        ]);
      }
    }
  });

  it("keeps the input as the model wrote it", async () => {
    assert.deepEqual(
      await trace([
        { type: "tool-input-start", id: "call-1", toolName: "lookup" },
        { type: "tool-input-delta", id: "call-1", delta: '{ "id": 12345678901234567890 }' },
        call("call-1", { id: 12345678901234567000 }),
        call("call-2", "a JSON string"),
        call("call-3", undefined),
        finish("tool-calls"),
      ]),
      [
        "start call-1",
        'delta call-1 { "id": 12345678901234567890 }',
        'end call-1 { "id": 12345678901234567890 }',
        "start call-2",
        'delta call-2 "a JSON string"',
        'end call-2 "a JSON string"',
        "start call-3",
        "delta call-3 {}",
        "end call-3 {}",
        "finish tool-calls",
      ],
    );
  });

  it("treats a call to an unknown tool as a normal call when its input parsed", async () => {
    const unknown = { ...invalidCall("call-1", ""), input: { q: "a" } } as Part;
    assert.deepEqual(await trace([unknown, finish("tool-calls")]), [
      "start call-1",
      'delta call-1 {"q":"a"}',
      'end call-1 {"q":"a"}',
      "finish tool-calls",
    ]);
  });

  it("reports one failure and nothing after it", async () => {
    assert.deepEqual(
      await trace([
        text("Part"),
        { type: "error", error: new Error("Overloaded") },
        text("ial"),
        { type: "error", error: new Error("again") },
        finish("error"),
      ]),
      ["start text", "delta text Part", "failure Overloaded"],
    );
  });

  it("fails when the upstream stream did not finish", async () => {
    const incomplete = "failure The model response ended before it was complete";
    const unfinished: [Part[], string][] = [
      [[], incomplete],
      [[finish("other", null)], incomplete],
      [[finish("interrupted", null)], incomplete],
      [[finish("error", "failed")], "failure The model response ended with status failed"],
      [[{ type: "abort", reason: "client left" }], "failure client left"],
    ];
    for (const [ending, failure] of unfinished) {
      assert.deepEqual(await trace([text("Part"), ...ending]), [
        "start text",
        "delta text Part",
        failure,
      ]);
    }
    assert.deepEqual(await trace([finish("other", "pause_turn")]), ["finish other"]);
  });

  it("turns a source that throws into a failure", async () => {
    async function* broken(): AsyncGenerator<Part> {
      yield text("Part");
      throw new TypeError("terminated");
    }
    assert.deepEqual(await traceEvents(generationEvents(broken())), [
      "start text",
      "delta text Part",
      "failure terminated",
    ]);
  });

  it("finishes normally when the model ignored a forced tool choice", async () => {
    const ignored: [ToolChoiceViolationError["toolChoice"], FinishReason, string][] = [
      [{ type: "required" }, "length", "finish length"],
      [{ type: "tool", toolName: "lookup" }, "stop", "finish stop"],
      // The SDK withholds calls made despite "none", so the client has no call to answer.
      [{ type: "none" }, "tool-calls", "finish stop"],
    ];
    for (const [toolChoice, finishReason, expected] of ignored) {
      const error = new ToolChoiceViolationError({
        toolChoice,
        finishReason,
        provider: "test",
        modelId: "test",
        content: [],
      });
      assert.deepEqual(
        await trace([text("No."), { type: "error", error }, finish("error", finishReason)]),
        ["start text", "delta text No.", "end text No.", expected],
      );
    }
  });

  it("says the model stopped for its calls when the upstream only said stop", async () => {
    const events = await trace([call("call-1", {}), finish("stop")]);
    assert.equal(events.at(-1), "finish tool-calls");
  });

  it("finishes only after the source has ended", async () => {
    let ended = false;
    async function* source(): AsyncGenerator<Part> {
      yield finish("stop");
      await Promise.resolve();
      ended = true;
    }
    const first = await generationEvents(source()).next();
    assert.equal(first.value?.type, "finish");
    assert.equal(ended, true);
  });

  it("closes the source when the reader stops early", async () => {
    const source = endless();
    for await (const event of generationEvents(source.parts)) if (event.type === "delta") break;
    assert.equal(source.closed(), true);
  });
});

describe("started generations", () => {
  it("throws a failure that comes before any output and closes the source", async () => {
    let closed = false;
    async function* source(): AsyncGenerator<Part> {
      try {
        yield { type: "start" };
        yield { type: "error", error: new Error("Overloaded") };
        yield finish("error");
      } finally {
        closed = true;
      }
    }
    await assert.rejects(startGeneration(generationEvents(source())), /Overloaded/);
    assert.equal(closed, true);
  });

  it("returns every event once output has started, including a later failure", async () => {
    const parts: Part[] = [text("Part"), { type: "error", error: new Error("Overloaded") }];
    assert.deepEqual(await traceEvents(await startGeneration(generationEvents(stream(parts)))), [
      "start text",
      "delta text Part",
      "failure Overloaded",
    ]);
  });

  it("closes the source when the reader stops at the first event", async () => {
    const source = endless();
    for await (const _ of await startGeneration(generationEvents(source.parts))) break;
    assert.equal(source.closed(), true);
  });
});

describe("collected generations", () => {
  it("keeps completed blocks in order and leaves out a call that was cut off", async () => {
    const generation = await collectGeneration(
      generationEvents(
        stream([
          { type: "reasoning-delta", id: "0", text: "Think." },
          text("Looking."),
          call("call-1", { q: "a" }),
          invalidCall("call-2", '{"q":'),
          finish("length"),
        ]),
      ),
    );
    assert.deepEqual(generation.blocks, [
      { type: "reasoning", text: "Think." },
      { type: "text", text: "Looking." },
      { type: "tool", id: "call-1", name: "lookup", input: '{"q":"a"}' },
    ]);
    assert.equal(generation.finishReason, "length");
    assert.equal(generation.usage.outputTokens, 1);
  });

  it("throws the failure after reading the source to its end", async () => {
    let ended = false;
    async function* source(): AsyncGenerator<Part> {
      yield { type: "error", error: new Error("Overloaded") };
      yield finish("error");
      ended = true;
    }
    await assert.rejects(collectGeneration(generationEvents(source())), /Overloaded/);
    assert.equal(ended, true);
  });
});

describe("gateway failures", () => {
  it("keeps an upstream status and provider code", () => {
    assert.deepEqual(gatewayFailure(apiError(429)), { status: 429, message: "upstream" });
    assert.deepEqual(
      gatewayFailure(new StreamProviderError({ message: "busy", statusCode: 529, code: "full" })),
      { status: 529, message: "busy", code: "full" },
    );
  });

  it("is a bad gateway when nothing usable came back", () => {
    // The headers arrived with status 200, then the body broke.
    assert.deepEqual(gatewayFailure(apiError(200)), { status: 502, message: "upstream" });
    const refused = Object.assign(new TypeError("fetch failed"), { code: "ECONNREFUSED" });
    assert.deepEqual(gatewayFailure(refused), { status: 502, message: "fetch failed" });
    assert.deepEqual(gatewayFailure("plain"), { status: 502, message: "plain" });
  });

  it("is a bad request when the SDK rejects what the client sent", () => {
    for (const error of [
      new MissingToolResultsError({ toolCallIds: ["call-1"] }),
      new UnsupportedFunctionalityError({ functionality: "audio" }),
    ]) {
      assert.equal(gatewayFailure(error).status, 400);
    }
  });
});

function apiError(statusCode: number): APICallError {
  return new APICallError({
    message: "upstream",
    url: "https://example.test",
    requestBodyValues: {},
    statusCode,
  });
}

function text(value: string, id = "txt-0"): Part {
  return { type: "text-delta", id, text: value };
}

function call(toolCallId: string, input: unknown): Part {
  return { type: "tool-call", toolCallId, toolName: "lookup", input, dynamic: true };
}

/** The call the SDK reports when the arguments are not valid JSON. */
function invalidCall(toolCallId: string, input: string): Part {
  return {
    type: "tool-call",
    toolCallId,
    toolName: "lookup",
    input,
    dynamic: true,
    invalid: true,
    error: new Error("invalid input"),
  };
}

/** A finish part; a null raw reason means the provider never sent one. */
function finish(finishReason: FinishReason, rawFinishReason: string | null = finishReason): Part {
  return {
    type: "finish",
    finishReason,
    rawFinishReason: rawFinishReason ?? undefined,
    totalUsage: {
      inputTokens: 1,
      inputTokenDetails: { noCacheTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 },
      outputTokens: 1,
      outputTokenDetails: { textTokens: 1, reasoningTokens: 0 },
      totalTokens: 2,
    },
  };
}

async function* stream(parts: readonly Part[]): AsyncGenerator<Part> {
  yield* parts;
}

function endless(): { readonly parts: AsyncIterable<Part>; closed(): boolean } {
  let closed = false;
  async function* parts(): AsyncGenerator<Part> {
    try {
      while (true) yield text("more");
    } finally {
      closed = true;
    }
  }
  return { parts: parts(), closed: () => closed };
}

function trace(parts: readonly Part[]): Promise<string[]> {
  return traceEvents(generationEvents(stream(parts)));
}

/** Events as short lines; a tool block goes by its call id, other blocks by their type. */
async function traceEvents(events: AsyncIterable<GenerationEvent>): Promise<string[]> {
  const name = (block: GenerationBlock) => (block.type === "tool" ? block.id : block.type);
  const content = (block: GenerationBlock) => (block.type === "tool" ? block.input : block.text);
  const lines: string[] = [];
  for await (const event of events) {
    if (event.type === "finish") lines.push(`finish ${event.finishReason}`);
    else if (event.type === "failure") lines.push(`failure ${event.error.message}`);
    else if (event.type === "delta") lines.push(`delta ${name(event.block)} ${event.delta}`);
    else if (event.type === "start") lines.push(`start ${name(event.block)}`);
    else lines.push(`end ${name(event.block)} ${content(event.block)}`);
  }
  return lines;
}
