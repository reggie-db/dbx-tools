import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { agentChatRoutePath, MASTRA_ROUTES } from "../src/routes.ts";

describe("agentChatRoutePath", () => {
  it("encodes agent and run identifiers while preserving owned segments", () => {
    assert.equal(
      agentChatRoutePath("support agent", MASTRA_ROUTES.runs, "run/1", MASTRA_ROUTES.abort),
      "/chat/support%20agent/runs/run%2F1/abort",
    );
  });
});
