import assert from "node:assert/strict";
import { it } from "node:test";
import type { UIMessage } from "ai";

import { pendingApprovals } from "../src/react/chat-history.ts";

it("recovers approval and credential suspensions but no other suspension", () => {
  const messages = [{ id: "answer", role: "assistant", parts: [] }] as UIMessage[];
  const call = (toolCallId: string, requiresApproval: boolean, suspendPayload?: unknown) => ({
    toolCallId,
    toolName: "lookup",
    args: {},
    requiresApproval,
    suspendPayload,
  });
  const recovered = pendingApprovals(messages, [
    {
      runId: "run",
      status: "suspended",
      suspendedAt: new Date(0),
      toolCalls: [
        call("approve", true),
        call("continue", false, { reason: "reauth-required", trigger: "rejected" }),
        call("other", false, { reason: "needs-input" }),
      ],
    },
  ] as unknown as Parameters<typeof pendingApprovals>[1]);
  assert.deepEqual(
    recovered.answer?.map(({ toolCallId, reauthorize }) => [toolCallId, reauthorize]),
    [
      ["approve", undefined],
      ["continue", true],
    ],
  );
});
