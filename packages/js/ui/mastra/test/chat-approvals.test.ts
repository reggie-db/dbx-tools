import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { RequestContext } from "@mastra/client-js";

import { resolveApprovalContinuation } from "../src/react/chat-approvals.ts";
import { createThreadSession } from "../src/support/thread-sessions.ts";

describe("approval continuation context", () => {
  it("uses the context captured by the approval run instead of the latest run", () => {
    const oldContext = new RequestContext<unknown>([["storeId", "store-old"]]);
    const newContext = new RequestContext<unknown>([["storeId", "store-new"]]);
    const session = {
      ...createThreadSession(),
      assistantId: "assistant-new",
      runId: "run-new",
      runRequestContext: newContext,
      runs: {
        "run-old": {
          assistantId: "assistant-old",
          requestContext: oldContext,
        },
        "run-new": {
          assistantId: "assistant-new",
          requestContext: newContext,
        },
      },
    };

    assert.deepEqual(
      resolveApprovalContinuation(session, {
        approved: true,
        messageId: "assistant-old",
        runId: "run-old",
        toolCallId: "tool-old",
        toolName: "send_email",
        input: {},
      }),
      {
        assistantId: "assistant-old",
        runId: "run-old",
        requestContext: oldContext,
      },
    );
  });

  it("omits browser context when restoring a persisted run", () => {
    const session = createThreadSession();
    assert.deepEqual(
      resolveApprovalContinuation(session, {
        approved: false,
        messageId: "assistant-old",
        runId: "run-old",
        toolCallId: "tool-old",
        toolName: "send_email",
        input: {},
        reason: "Denied",
      }),
      {
        assistantId: "assistant-old",
        runId: "run-old",
        requestContext: undefined,
      },
    );
  });
});
