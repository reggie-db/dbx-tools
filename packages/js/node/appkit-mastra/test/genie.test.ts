import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { spyOn } from "bun:test";
import type { WorkspaceClient } from "@databricks/appkit";
import { MASTRA_AUTH_MODE_KEY, MASTRA_USER_KEY } from "@dbx-tools/appkit";
import type { GenieMessage } from "@dbx-tools/shared-genie";
import { RequestContext } from "@mastra/core/request-context";

import { buildGenieTools, GENIE_INSTRUCTIONS } from "../src/genie.ts";

const SPACE_ID = "space-1";
const CONTEXT_KEY = `mastra__genie_conversation__${SPACE_ID}`;

/** An idle reusable conversation, as an earlier call in the same request leaves it. */
const conversation = (conversationId: string) => ({
  conversationId,
  reusableConversationInFlight: false,
});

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
    requestContext.set(CONTEXT_KEY, conversation("reusable-conversation"));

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

  describe("credential rejection", () => {
    const unauthorized = () => Object.assign(new Error("Token expired"), { statusCode: 401 });
    const userContext = (client: unknown) => {
      const requestContext = new RequestContext();
      requestContext.set(MASTRA_USER_KEY, {
        id: "user-1",
        executionContext: {
          client,
          principal: { type: "user", userId: "user-1" },
          workspaceId: Promise.resolve("1"),
        },
      });
      requestContext.set(MASTRA_AUTH_MODE_KEY, "obo");
      return requestContext;
    };
    /** Genie server shared by both credentials, recording every request. */
    const genie = (options: { rejectQuestion?: boolean } = {}) => {
      const requests: string[] = [];
      const client = (fresh: boolean) => ({
        request: async ({
          path,
          method,
          body,
        }: {
          path: string;
          method: string;
          body?: string;
        }) => {
          const label = `${fresh ? "second" : "first"} ${method} ${path.split("/spaces/space-1/")[1]}`;
          requests.push(label);
          if (!fresh && (options.rejectQuestion || method === "GET")) throw unauthorized();
          const content = body ? (JSON.parse(body) as { content: string }).content : "question";
          const message = {
            ...completedMessage("conversation-1", "message-1", content),
            status: fresh ? "COMPLETED" : "EXECUTING_QUERY",
          };
          return Response.json(
            path.endsWith("/start-conversation")
              ? { conversation_id: "conversation-1", message_id: "message-1", message }
              : message,
          );
        },
      });
      return { requests, first: client(false), second: client(true) };
    };
    type Context = { requestContext: RequestContext; agent: Record<string, unknown> };
    const askGenie = () =>
      buildGenieTools({ spaces: { default: SPACE_ID }, config: { genieAgentMode: false } })
        .ask_genie as unknown as {
        execute(input: { question: string }, ctx: Context): Promise<unknown>;
      };
    const ask = async (requestContext: RequestContext, agent: Record<string, unknown> = {}) => {
      const suspensions: unknown[] = [];
      // Poll without waiting for the real interval.
      const timer = spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void) => {
        queueMicrotask(fn);
        return 0;
      }) as never);
      try {
        const output = await askGenie().execute(
          { question: "question" },
          {
            requestContext,
            agent: {
              suspend: async (payload: unknown) => void suspensions.push(payload),
              ...agent,
            },
          },
        );
        return { output: output as { message: GenieMessage } | undefined, suspensions };
      } finally {
        timer.mockRestore();
      }
    };

    for (const seeded of [false, true]) {
      it(`reads an accepted question after Continue instead of asking again${seeded ? " in a reused conversation" : ""}`, async () => {
        const { requests, first, second } = genie();
        const context = userContext(first);
        if (seeded) context.set(CONTEXT_KEY, conversation("conversation-1"));
        const paused = await ask(context);
        const accepted = { conversationId: "conversation-1", messageId: "message-1" };
        assert.deepEqual(paused, {
          output: undefined,
          suspensions: [{ reason: "reauth-required", trigger: "rejected", accepted }],
        });
        const continued = await ask(userContext(second), {
          resumeData: { reauthorized: true },
          suspendPayload: paused.suspensions[0],
        });
        assert.equal(continued.output?.message.status, "COMPLETED");
        assert.deepEqual(continued.suspensions, []);
        assert.deepEqual(requests, [
          `first POST ${seeded ? "conversations/conversation-1/messages" : "start-conversation"}`,
          "first GET conversations/conversation-1/messages/message-1",
          "second GET conversations/conversation-1/messages/message-1",
        ]);
      });
    }

    it("asks once after Continue when Genie never accepted the question", async () => {
      const { requests, first, second } = genie({ rejectQuestion: true });
      const context = userContext(first);
      context.set(CONTEXT_KEY, conversation("conversation-1"));
      const paused = await ask(context);
      assert.deepEqual(paused.suspensions, [{ reason: "reauth-required", trigger: "rejected" }]);
      const continued = await ask(userContext(second), {
        resumeData: { reauthorized: true },
        suspendPayload: paused.suspensions[0],
      });
      assert.equal(continued.output?.message.status, "COMPLETED");
      assert.deepEqual(requests, [
        "first POST conversations/conversation-1/messages",
        "second POST start-conversation",
      ]);
    });

    it("does not read an accepted question as the service principal", async () => {
      const { requests, second } = genie();
      const service = new RequestContext();
      service.set(MASTRA_USER_KEY, {
        id: "service",
        executionContext: { client: second, serviceUserId: "service" },
      });
      await assert.rejects(
        ask(service, {
          resumeData: { reauthorized: true },
          suspendPayload: {
            reason: "reauth-required",
            trigger: "rejected",
            accepted: { conversationId: "conversation-1", messageId: "message-1" },
          },
        }),
        /user/,
      );
      assert.deepEqual(requests, []);
    });
  });
});
