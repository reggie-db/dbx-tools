/** Retry behavior for model steps that end a turn without an answer. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { log } from "@dbx-tools/shared-core";
import { TripWire } from "@mastra/core/agent";
import type { ProcessOutputStepArgs } from "@mastra/core/processors";
import {
  EMPTY_ANSWER_FAILURE_MESSAGE,
  EMPTY_ANSWER_RETRY_FEEDBACK,
  EMPTY_ANSWER_RETRY_LIMIT,
  emptyAnswerRetryProcessor,
} from "../src/_empty-answer-retry.ts";

const processor = emptyAnswerRetryProcessor(log.logger("test/empty-answer-retry"));
const messageList = { marker: "message-list" };

/** Run the processor's step hook with only the fields it reads. */
function step(overrides: Partial<ProcessOutputStepArgs>): unknown {
  const args = {
    abort: (reason?: string, options?: { retry?: boolean }) => {
      throw new TripWire(reason ?? "", options);
    },
    finishReason: "stop",
    messageList,
    retryCount: 0,
    stepNumber: 2,
    text: "",
    toolCalls: [],
    ...overrides,
  } as unknown as ProcessOutputStepArgs;
  return processor.processOutputStep!(args);
}

describe("emptyAnswerRetryProcessor", () => {
  it("retries a stop step with no text and no tool calls", () => {
    assert.throws(
      () => step({}),
      (error: unknown) =>
        error instanceof TripWire &&
        error.message === EMPTY_ANSWER_RETRY_FEEDBACK &&
        error.options.retry === true,
    );
  });

  it("treats whitespace-only text as empty", () => {
    assert.throws(() => step({ text: " \n " }), TripWire);
  });

  it("keeps steps that answered, called tools, or stopped for another reason", () => {
    assert.equal(step({ text: "Here are four stories." }), messageList);
    assert.equal(
      step({ toolCalls: [{ toolName: "web_search", toolCallId: "call-1", args: {} }] }),
      messageList,
    );
    assert.equal(step({ finishReason: "tool-calls" }), messageList);
    assert.equal(step({ finishReason: "length" }), messageList);
  });

  it("surfaces an explicit error once the retry budget is spent", () => {
    assert.throws(
      () => step({ retryCount: EMPTY_ANSWER_RETRY_LIMIT }),
      (error: unknown) =>
        error instanceof TripWire &&
        error.message === EMPTY_ANSWER_FAILURE_MESSAGE &&
        error.options.retry !== true,
    );
  });
});
