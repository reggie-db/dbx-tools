import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { toAISdkStream } from "@mastra/ai-sdk";
import { ChunkFrom, type ChunkType, type MastraModelOutput } from "@mastra/core/stream";
import {
  createUIMessageStreamResponse,
  parseJsonEventStream,
  uiMessageChunkSchema,
  type UIMessageChunk,
} from "ai";

import { RESPONSE_FAILED_TEXT, TOOL_FAILED_TEXT } from "../src/_chat-errors.ts";
import { buildToolInputTransform } from "../src/_tool-input.ts";

const toolCallId = "call_e8fafd91-0f23-4b04-80e0-e3c7d54067cf";
const toolName = "presentation__deck_copy";

function call(args: unknown, present = true): ChunkType {
  return {
    type: "tool-call",
    runId: "run-1",
    from: ChunkFrom.AGENT,
    payload: { toolCallId, toolName, ...(present ? { args } : {}) } as Extract<
      ChunkType,
      { type: "tool-call" }
    >["payload"],
  };
}

function deltas(text: string): ChunkType[] {
  return [
    {
      type: "tool-call-input-streaming-start",
      runId: "run-1",
      from: ChunkFrom.AGENT,
      payload: { toolCallId, toolName },
    },
    ...[text.slice(0, 5), text.slice(5)].map((argsTextDelta): ChunkType => ({
      type: "tool-call-delta",
      runId: "run-1",
      from: ChunkFrom.AGENT,
      payload: { toolCallId, toolName, argsTextDelta },
    })),
  ];
}

async function boundary(
  chunks: ChunkType[],
  repair = true,
  onError?: (error: unknown) => string,
): Promise<UIMessageChunk[]> {
  const source = new ReadableStream<ChunkType>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
  // The installed converter accepts a ReadableStream at runtime but its
  // declaration only offers the richer MastraModelOutput wrapper.
  const native = toAISdkStream(source as unknown as MastraModelOutput, {
    from: "agent",
    version: "v7",
    ...(onError ? { onError } : {}),
  });
  const response = createUIMessageStreamResponse({
    stream: (repair
      ? native.pipeThrough(buildToolInputTransform())
      : native) as unknown as ReadableStream<UIMessageChunk>,
  });
  assert.ok(response.body);
  const result: UIMessageChunk[] = [];
  for await (const parsed of parseJsonEventStream({
    stream: response.body,
    schema: uiMessageChunkSchema,
  })) {
    if (!parsed.success) throw parsed.error;
    result.push(parsed.value);
  }
  return result;
}

describe("Mastra tool input at the serialized AI SDK UI boundary", () => {
  it("reproduces the installed bridge rejecting optional Mastra args", async () => {
    await assert.rejects(boundary([call(undefined, false)], false));
    await assert.rejects(boundary([call(undefined)], false));
  });

  for (const input of [{ id: "deck-1", name: "Copy", baseRevision: 7 }, {}, null, false, 0, ""]) {
    it(`preserves defined input ${JSON.stringify(input)} without truthiness defaults`, async () => {
      const chunks = await boundary([...deltas('{"not":"the real input"}'), call(input)]);
      const available = chunks.find((chunk) => chunk.type === "tool-input-available");
      assert.equal(available?.type, "tool-input-available");
      assert.deepEqual(available.input, input);
    });
  }

  it("recovers complete real streamed arguments when the terminal payload loses them", async () => {
    const input = { id: "deck-1", name: "Copied deck", baseRevision: 7 };
    const chunks = await boundary([...deltas(JSON.stringify(input)), call(undefined)]);
    assert.deepEqual(chunks.find((chunk) => chunk.type === "tool-input-available")?.input, input);
  });

  it("recognizes an explicitly streamed empty object as real input", async () => {
    const chunks = await boundary([...deltas("{}"), call(undefined)]);
    assert.deepEqual(chunks.find((chunk) => chunk.type === "tool-input-available")?.input, {});
  });

  it("reports a stream that ends before a terminal tool call", async () => {
    const chunks = await boundary(deltas('{"deckId":'));
    const failure = chunks.find((chunk) => chunk.type === "error");
    assert.ok(failure);
    assert.match(failure.errorText, /ended before arguments became available/);
    assert.equal(
      chunks.some((chunk) => chunk.type === "tool-input-available"),
      false,
    );
  });

  it("does not share streamed arguments between concurrent tool calls", async () => {
    const other = call(undefined);
    assert.equal(other.type, "tool-call");
    other.payload.toolCallId = "other-call";
    const chunks = await boundary([...deltas('{"deckId":"deck-1"}'), other, call(undefined)]);
    assert.equal(chunks.find((chunk) => chunk.type === "error")?.type, "error");
    assert.deepEqual(chunks.find((chunk) => chunk.type === "tool-input-available")?.input, {
      deckId: "deck-1",
    });
  });

  it("distinguishes a missing UI property from present undefined without weakening validation", async () => {
    for (const present of [false, true]) {
      // The installed bridge always creates input: undefined; also cover a
      // producer that omitted the property before it reaches this boundary.
      const source = new ReadableStream<UIMessageChunk>({
        start(controller) {
          controller.enqueue(
            present
              ? { type: "tool-input-available", toolCallId, toolName, input: undefined }
              : ({ type: "tool-input-available", toolCallId, toolName } as UIMessageChunk),
          );
          controller.close();
        },
      });
      const chunks = await Array.fromAsync(source.pipeThrough(buildToolInputTransform()));
      assert.equal(chunks[0]?.type, "error");
      assert.match(chunks[0].errorText, present ? /undefined arguments/ : /missing arguments/);
    }
  });

  for (const text of ['{"deckId":', '{"deckId":bad}', "   ", ""]) {
    it(`does not repair incomplete/malformed/empty streamed arguments ${JSON.stringify(text)}`, async () => {
      const chunks = await boundary([...deltas(text), call(undefined)]);
      assert.equal(
        chunks.some((chunk) => chunk.type === "tool-input-available"),
        false,
      );
      const failure = chunks.find(
        (chunk) => chunk.type === "tool-input-error" || chunk.type === "error",
      );
      assert.ok(failure);
      if (text.trim()) {
        assert.equal(failure.type, "tool-input-error");
        assert.equal(failure.input, text);
      } else {
        assert.equal(failure.type, "error");
      }
    });
  }

  for (const present of [false, true]) {
    it(`reports ${present ? "undefined" : "absent"} args without fabricating an input`, async () => {
      const chunks = await boundary([call(undefined, present)]);
      assert.equal(chunks[0]?.type, "error");
      assert.equal(
        chunks.some((chunk) => "input" in chunk),
        false,
      );
    });
  }

  it("preserves native execution errors after valid arguments", async () => {
    const chunks = await boundary([
      call({ deckId: "deck-1" }),
      {
        type: "tool-error",
        runId: "run-1",
        from: ChunkFrom.AGENT,
        payload: { toolCallId, toolName, error: new Error("Deck not found") },
      },
    ]);
    assert.equal(chunks[0]?.type, "tool-input-available");
    assert.equal(chunks[1]?.type, "tool-output-error");
  });

  it("separates a failed production tool call from a failed turn and keeps other details", async () => {
    const failed: ChunkType[] = [
      call({ deckId: "deck-1" }),
      {
        type: "tool-error",
        runId: "run-1",
        from: ChunkFrom.AGENT,
        payload: { toolCallId, toolName, error: new Error("Deck not found") },
      },
      {
        type: "error",
        runId: "run-1",
        from: ChunkFrom.AGENT,
        payload: { error: new Error("model offline") },
      },
    ];
    const texts = async (onError: (error: unknown) => string) =>
      (await boundary(failed, true, onError)).flatMap((chunk) =>
        "errorText" in chunk ? [[chunk.type, chunk.errorText]] : [],
      );
    assert.deepEqual(await texts(() => RESPONSE_FAILED_TEXT), [
      ["tool-output-error", TOOL_FAILED_TEXT],
      ["error", RESPONSE_FAILED_TEXT],
    ]);
    assert.deepEqual(await texts((error) => (error as Error).message), [
      ["tool-output-error", "Deck not found"],
      ["error", "model offline"],
    ]);
  });

  it("keeps invalid-input errors from becoming success when execution also fails", async () => {
    const chunks = await boundary([
      ...deltas('{"deckId":'),
      call(undefined),
      {
        type: "tool-error",
        runId: "run-1",
        from: ChunkFrom.AGENT,
        payload: { toolCallId, toolName, error: new Error("Invalid tool arguments") },
      },
    ]);
    assert.equal(
      chunks.some((chunk) => chunk.type === "tool-output-error"),
      false,
    );
    assert.equal(
      chunks.some((chunk) => chunk.type === "tool-input-error"),
      true,
    );
    assert.equal(
      chunks.some((chunk) => chunk.type === "error"),
      true,
    );
  });
});
