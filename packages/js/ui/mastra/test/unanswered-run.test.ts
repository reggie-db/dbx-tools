import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MODEL_ROUTE_PART_TYPE } from "@dbx-tools/shared-mastra";
import type { UIMessage } from "ai";

import { unansweredRun } from "../src/react/chat-history.ts";

const question: UIMessage = {
  id: "u",
  role: "user",
  parts: [
    { type: "text", text: "Build a deck" },
    {
      type: MODEL_ROUTE_PART_TYPE,
      data: { runId: "run-1", model: "m", selection: "fuzzy-match" },
    },
  ],
};

describe("a run another tab started", () => {
  it("is found on the newest message while it has no saved answer", () => {
    assert.deepEqual(unansweredRun([question]), { runId: "run-1", userMessage: question });
  });

  it("is not looked for once answered, or when no run id was saved", () => {
    const answer: UIMessage = { id: "a", role: "assistant", parts: [] };
    assert.equal(unansweredRun([question, answer]), undefined);
    assert.equal(unansweredRun([{ ...question, parts: [] }]), undefined);
    assert.equal(unansweredRun([]), undefined);
  });
});
