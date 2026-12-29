import assert from "node:assert/strict";

import { describe, it } from "node:test";

import { compactionThreshold, sessionTokens } from "../src/_compaction.ts";
import type { OpenCodeStoredMessage } from "../src/messages.ts";

describe("OpenCode compaction arithmetic", () => {
  it("reserves the host's default buffer below the smaller positive window", () => {
    for (const [limit, expected] of [
      [{ context: 1_000_000, output: 1 }, 850_000],
      [{ context: 1_050_000, input: 922_000, output: 1 }, 783_700],
      [{ context: 64_000, output: 1 }, 48_000],
      [{ context: 32_000, output: 1 }, 16_000],
      [{ context: 31_999, output: 1 }, 27_200],
      [{ context: 30_000, output: 1 }, 25_500],
      [{ context: 0, output: 1 }, Number.POSITIVE_INFINITY],
    ] as const) {
      assert.equal(compactionThreshold(limit), expected);
    }
  });

  it("adds tool results and later messages to the last reported provider usage", () => {
    const text = "x".repeat(400);
    const messages: OpenCodeStoredMessage[] = [
      assistant("a1", "databricks", 1_000),
      {
        ...assistant("a2", "databricks", 2_000),
        content: [
          {
            type: "tool",
            id: "t1",
            name: "read",
            time: { created: 1 },
            state: { status: "completed", input: {}, content: [{ type: "text", text }] },
          },
        ],
      },
      assistant("a3", "other", 9_000),
      { id: "u1", type: "user", time: { created: 1 }, text },
    ];
    assert.equal(sessionTokens(messages, "databricks"), 2_000 + 20 + 5 + 30 + 40 + 100 + 100);
  });

  it("ignores failed and zero-input reports and estimates unmeasured attachments", () => {
    const messages: OpenCodeStoredMessage[] = [
      assistant("a1", "databricks", 1_000),
      { ...assistant("a2", "databricks", 900_000), error: { type: "aborted", message: "Stopped" } },
      {
        ...assistant("a3", "databricks", 0),
        tokens: { input: 0, output: 100, reasoning: 0, cache: { read: 0, write: 0 } },
      },
      {
        id: "u2",
        type: "user",
        time: { created: 2 },
        text: "Next",
        files: [
          {
            mime: "image/png",
            data: "data:image/png;base64,dGVzdA==",
            source: { type: "uri", uri: "file:///workspace/file" },
          },
          {
            mime: "application/pdf",
            data: "data:application/pdf;base64,dGVzdA==",
            source: { type: "uri", uri: "file:///workspace/file" },
          },
        ],
      },
    ];
    assert.equal(sessionTokens(messages, "databricks"), 1_095 + 1 + 1_500 + 2_000);
  });

  it("ignores usage recorded before the last completed compaction", () => {
    const messages: OpenCodeStoredMessage[] = [
      assistant("a1", "databricks", 900_000),
      {
        id: "c1",
        type: "compaction",
        time: { created: 1 },
        status: "completed",
        reason: "auto",
        summary: "x".repeat(400),
      },
    ];
    assert.equal(sessionTokens(messages, "databricks"), 0);
    messages.push({ id: "u2", type: "user", time: { created: 2 }, text: "Next" });
    assert.equal(sessionTokens(messages, "databricks"), 101);
  });
});

function assistant(
  id: string,
  providerID: string,
  input: number,
): Extract<OpenCodeStoredMessage, { type: "assistant" }> {
  return {
    id,
    type: "assistant",
    time: { created: 1 },
    agent: "build",
    model: { providerID, id: "model" },
    content: [],
    tokens: { input, output: 20, reasoning: 5, cache: { read: 30, write: 40 } },
  };
}
