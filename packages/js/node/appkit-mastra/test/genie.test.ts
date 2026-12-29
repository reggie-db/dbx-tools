import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { WorkspaceClient } from "@databricks/appkit";
import { MASTRA_USER_KEY } from "@dbx-tools/appkit";
import type { GenieMessage } from "@dbx-tools/shared-genie";
import { RequestContext } from "@mastra/core/request-context";

import { buildGenieTools, GENIE_INSTRUCTIONS } from "../src/genie.ts";

const SPACE_ID = "space-1";
const CONTEXT_KEY = `mastra__genie_conversation__${SPACE_ID}`;

function completedMessage(
  conversationId: string,
  messageId: string,
  content: string,
): GenieMessage {
  return {
    space_id: SPACE_ID,
    conversation_id: conversationId,
    id: messageId,
    message_id: messageId,
    content,
    status: "COMPLETED",
  } as GenieMessage;
}

describe("Genie Mastra tools", () => {
  it("routes Agent Mode inline rows to render_data instead of prepare_chart", () => {
    assert.match(GENIE_INSTRUCTIONS, /Agent Mode does NOT expose a\s+`statement_id`/);
    assert.match(GENIE_INSTRUCTIONS, /call `render_data` with/);
    assert.match(GENIE_INSTRUCTIONS, /Only that real statement id\s+belongs in `prepare_chart`/);
  });

  it("rejects a stamped service-principal context in user identity mode", async () => {
    const context = new RequestContext();
    context.set(MASTRA_USER_KEY, {
      id: "service",
      executionContext: { client: {}, serviceUserId: "service" },
    });
    const tool = buildGenieTools({
      spaces: { default: SPACE_ID },
      config: { genieIdentity: "user" },
    }).get_statement as unknown as {
      execute(
        input: { statement_id: string },
        ctx: { requestContext: RequestContext },
      ): Promise<unknown>;
    };
    await assert.rejects(
      tool.execute({ statement_id: "statement-1" }, { requestContext: context }),
      /Missing user workspace identity/,
    );
  });

  it("isolates parallel calls while preserving sequential conversation reuse", async () => {
    let releaseReusableCall!: () => void;
    let reusableCallStarted!: () => void;
    const reusableCallGate = new Promise<void>((resolve) => {
      releaseReusableCall = resolve;
    });
    const reusableCallSignal = new Promise<void>((resolve) => {
      reusableCallStarted = resolve;
    });
    const calls: Array<{ method: "create" | "start"; conversationId?: string; content: string }> =
      [];

    const client = {
      request: async (request: { path: string; method: string; body?: string }) => {
        const input = request.body ? (JSON.parse(request.body) as { content: string }) : undefined;
        if (request.path.endsWith("/messages") && request.method === "POST" && input) {
          const conversationId = request.path.split("/conversations/")[1]!.split("/")[0]!;
          calls.push({
            method: "create",
            conversationId,
            content: input.content,
          });
          reusableCallStarted();
          await reusableCallGate;
          return Response.json(
            completedMessage(conversationId, `message-${calls.length}`, input.content),
          );
        }
        if (request.path.endsWith("/start-conversation") && request.method === "POST" && input) {
          calls.push({ method: "start", content: input.content });
          const message = completedMessage(
            "isolated-conversation",
            "isolated-message",
            input.content,
          );
          return Response.json({
            conversation_id: message.conversation_id,
            message_id: message.message_id,
            message,
          });
        }
        throw new Error("terminal messages must not be polled again");
      },
    } as unknown as WorkspaceClient;

    const requestContext = new RequestContext();
    requestContext.set(MASTRA_USER_KEY, {
      id: "user-1",
      executionContext: { client, isUserContext: true },
    });
    requestContext.set(CONTEXT_KEY, "reusable-conversation");

    const askGenie = buildGenieTools({
      spaces: { default: SPACE_ID },
      config: { genieAgentMode: false },
    }).ask_genie as unknown as {
      execute(
        input: { question: string },
        ctx: { requestContext: RequestContext },
      ): Promise<unknown>;
    };

    const first = askGenie.execute({ question: "first" }, { requestContext });
    await reusableCallSignal;
    await askGenie.execute({ question: "parallel" }, { requestContext });

    assert.deepEqual(calls.slice(0, 2), [
      {
        method: "create",
        conversationId: "reusable-conversation",
        content: "first",
      },
      { method: "start", content: "parallel" },
    ]);

    releaseReusableCall();
    await first;
    await askGenie.execute({ question: "follow-up" }, { requestContext });

    assert.deepEqual(calls[2], {
      method: "create",
      conversationId: "reusable-conversation",
      content: "follow-up",
    });
  });
});
