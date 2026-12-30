import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  aiDecideSessionWithoutMessages,
  aiDecideWithoutMessages,
  type AiDecideSessionResponse,
} from "../src/ai-decide.ts";

const STATE = {
  current_request: "user words",
  conversation_context: [{ role: "user", content: "earlier words" }],
  tier: "frontier",
  requirements: { tools: true },
};

const DECISION = {
  tier: "frontier",
  selectedModel: "databricks-claude-opus-5-6",
  route: "ai-sdk",
  explanation: "Opus fits the multi-package refactor.",
  presented: {
    state: [{ type: "json", data: STATE }],
    questions: {
      selection: { type: "choice", instructions: "Pick one.", criteria: { choice_1: "Opus" } },
    },
    options: { version: "2.0" },
  },
} as const;

describe("AI Decide records without messages", () => {
  it("removes only the chat content and keeps the explanation", () => {
    for (const data of [STATE, JSON.stringify(STATE)]) {
      const record = {
        ...DECISION,
        presented: { ...DECISION.presented, state: [{ type: "json", data }] },
      };
      const stripped = aiDecideWithoutMessages(record as never) as typeof DECISION;
      const part = stripped.presented.state[0]!;
      const visible = typeof part.data === "string" ? JSON.parse(part.data) : part.data;
      assert.deepEqual(visible, { tier: "frontier", requirements: { tools: true } });
      assert.equal(stripped.explanation, DECISION.explanation);
      assert.deepEqual(stripped.presented.questions, DECISION.presented.questions);
    }
  });

  it("keeps the session upgrade reason", () => {
    const session = {
      session: "s",
      affinities: [],
      upgrade: {
        reason: "The remaining work spans several packages.",
        tier: "frontier",
        fromModel: "databricks-claude-sonnet-5-6",
        minimumLevel: 5,
        turn: "t",
        status: "pending",
        requestedAt: 1,
      },
      decisions: [DECISION],
    } as unknown as AiDecideSessionResponse;
    const stripped = aiDecideSessionWithoutMessages(session);
    assert.equal(stripped.upgrade?.reason, "The remaining work spans several packages.");
    assert.equal(stripped.decisions[0]?.explanation, DECISION.explanation);
    assert.doesNotMatch(JSON.stringify(stripped), /user words|earlier words/);
  });
});
