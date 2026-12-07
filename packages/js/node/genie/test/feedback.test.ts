import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { WorkspaceClient } from "@databricks/appkit";
import { sendGenieMessageFeedback } from "../src/feedback.ts";

describe("Genie message feedback", () => {
  it("posts rating and comment to the targeted Agent Mode message", async () => {
    const requests: unknown[] = [];
    const client = {
      request: async (request: unknown) => {
        requests.push(request);
        return Response.json({});
      },
    };
    await sendGenieMessageFeedback(
      {
        space_id: "space-1",
        conversation_id: "conversation-1",
        message_id: "message-1",
        rating: "NEGATIVE",
        comment: "The answer missed the date filter.",
      },
      { workspaceClient: client as never },
    );
    assert.deepEqual(requests, [
      {
        path: "/api/2.0/genie/spaces/space-1/conversations/conversation-1/messages/message-1/feedback",
        method: "POST",
        body: JSON.stringify({
          rating: "NEGATIVE",
          comment: "The answer missed the date filter.",
        }),
        headers: new Headers({ "content-type": "application/json" }),
        signal: undefined,
      },
    ]);
  });

  it("posts a comment without a positive or negative vote", async () => {
    let body: unknown;
    await sendGenieMessageFeedback(
      {
        space_id: "space-1",
        conversation_id: "conversation-1",
        message_id: "message-1",
        rating: "NONE",
        comment: " More detail. ",
      },
      {
        workspaceClient: {
          request: async (request: Parameters<WorkspaceClient["request"]>[0]) => {
            body = JSON.parse(String(request.body));
            return Response.json({});
          },
        } as never,
      },
    );
    assert.deepEqual(body, { rating: "NONE", comment: "More detail." });
  });
});
