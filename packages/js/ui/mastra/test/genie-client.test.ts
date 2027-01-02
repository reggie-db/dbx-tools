import { afterEach, describe, expect, test } from "bun:test";
import {
  GENIE_CONVERSATION_PART_TYPE,
  MASTRA_ROUTES,
  genieRoutePath,
  MLFLOW_TRACE_PART_TYPE,
} from "@dbx-tools/shared-mastra";
import { MemoryFileSystem } from "@dbx-tools/shared-fs";
import { RequestContext } from "@mastra/client-js";
import type { UIMessage } from "ai";
import { GenieChatClient } from "../src/support/genie-client.ts";
import { browserGenieConversations } from "../src/support/genie-conversations.ts";
import { MastraPluginClient } from "../src/support/mastra-client.ts";

const CONFIG = { basePath: "/api/mastra", defaultAgent: "support", agents: ["support"] };
const originalFetch = globalThis.fetch;

/** Encode AI SDK UI chunks as the SSE body the chat routes return. */
function sseResponse(chunks: object[]): Response {
  const body = [...chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`), "data: [DONE]\n\n"];
  return new Response(body.join(""), { headers: { "content-type": "text/event-stream" } });
}

const question = (text: string): UIMessage => ({
  id: `user-${text}`,
  role: "user",
  parts: [{ type: "text", text }],
});

async function drain(stream: ReadableStream<unknown>): Promise<unknown[]> {
  const chunks: unknown[] = [];
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return chunks;
    chunks.push(value);
  }
}

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("GenieChatClient", () => {
  test("keeps diagnostic ownership independent of enabled feedback and tools", () => {
    expect(new GenieChatClient(CONFIG, "default").diagnosticOwner).toBe("genie");
    expect(new MastraPluginClient(CONFIG).diagnosticOwner).toBe("mlflow");
    expect(new MastraPluginClient({ ...CONFIG, feedbackModes: ["genie"] }).diagnosticOwner).toBe(
      "mlflow",
    );
  });

  test("finishes consecutive turns and cancellation while diagnostic discovery is unresolved", async () => {
    const diagnostic = Promise.withResolvers<Response>();
    const client = new GenieChatClient(CONFIG, "sales/east");
    let requested = "";
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async (_target, _receiver, [input]: Parameters<typeof originalFetch>) => {
        const url = String(input);
        if (url.endsWith(MASTRA_ROUTES.diagnostic)) {
          requested = url;
          return diagnostic.promise;
        }
        return sseResponse([
          { type: "start", messageId: "answer" },
          {
            type: GENIE_CONVERSATION_PART_TYPE,
            data: { conversationId: "chat-1" },
            transient: true,
          },
          { type: "finish" },
        ]);
      },
    });
    expect(client.diagnosticConversationId("fresh-local")).toBeUndefined();
    const pending = client.diagnosticLink("chat-1");
    let settled = false;
    void pending.then(() => {
      settled = true;
    });
    for (const runId of ["first", "second"]) {
      const response = await client.streamAgent({
        messages: [question("hello")],
        runId,
        threadId: "fresh-local",
      });
      const chunks = await drain(response.stream);
      expect(chunks.at(-1)).toEqual({ type: "finish" });
      expect(
        chunks.some((chunk) => (chunk as { type: string }).type === MLFLOW_TRACE_PART_TYPE),
      ).toBe(false);
      expect(settled).toBe(false);
    }
    const canceled = await client.streamAgent({
      messages: [question("cancel")],
      runId: "cancel",
      threadId: "fresh-local",
    });
    await canceled.stream.cancel();
    expect(settled).toBe(false);
    expect(client.diagnosticConversationId("fresh-local")).toBe("chat-1");
    expect(requested).toBe(
      `${CONFIG.basePath}${genieRoutePath(client.alias, MASTRA_ROUTES.threads, "chat-1", MASTRA_ROUTES.diagnostic)}`,
    );
    diagnostic.resolve(Response.json({ url: null }));
    expect(await pending).toEqual({ url: null });
  });
  test("preserves only the server-enabled Genie feedback destination", () => {
    expect(
      new GenieChatClient({ ...CONFIG, feedbackModes: ["genie", "mlflow"] }, "default")
        .feedbackModes,
    ).toEqual(["genie"]);
    expect(
      new GenieChatClient({ ...CONFIG, feedbackModes: ["mlflow"] }, "default").feedbackModes,
    ).toEqual([]);
    expect(new GenieChatClient(CONFIG, "default").feedbackModes).toEqual([]);
  });

  test("adopts the announced conversation and continues it on the next turn", async () => {
    const bodies: unknown[] = [];
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async (_target, _receiver, [_input, init]: Parameters<typeof originalFetch>) => {
        bodies.push(JSON.parse(String(init?.body)));
        return sseResponse([
          { type: "start" },
          {
            type: GENIE_CONVERSATION_PART_TYPE,
            data: { conversationId: "conv-1", messageId: "msg-1" },
            transient: true,
          },
          { type: "finish" },
        ]);
      },
    });
    const client = new GenieChatClient(CONFIG, "default");
    const requestContext = new RequestContext<unknown>([["storeId", "store-1"]]);

    const first = await client.streamAgent({
      messages: [question("Top stores?")],
      runId: "run-1",
      threadId: "local-1",
      requestContext,
    });
    await drain(first.stream);
    expect(first.threadId?.()).toBe("conv-1");
    expect(bodies[0]).toMatchObject({
      question: "Top stores?",
      requestContext: { storeId: "store-1" },
    });
    expect(bodies[0]).not.toHaveProperty("conversationId");

    const second = await client.streamAgent({
      messages: [question("And last year?")],
      runId: "run-2",
      threadId: "conv-1",
    });
    await drain(second.stream);
    expect(bodies[1]).toMatchObject({ question: "And last year?", conversationId: "conv-1" });
  });

  test("passes the selected visualization renderer through turns and history", async () => {
    const requests: Request[] = [];
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async (_target, _receiver, [input, init]: Parameters<typeof originalFetch>) => {
        const request = new Request(new URL(String(input), "http://localhost"), init);
        requests.push(request);
        if (request.method === "POST") {
          return sseResponse([{ type: "start" }, { type: "finish" }]);
        }
        return Response.json({
          messages: [
            { id: "assistant-1", role: "assistant", parts: [{ type: "text", text: "Answer" }] },
          ],
        });
      },
    });
    const client = new GenieChatClient(CONFIG, "default", "image");

    const turn = await client.streamAgent({
      messages: [question("Top stores?")],
      runId: "run-1",
      threadId: "conv-1",
    });
    await drain(turn.stream);
    await client.history({ threadId: "conv-1" });

    expect(await requests[0]?.json()).toMatchObject({
      question: "Top stores?",
      visualization: "image",
    });
    expect(requests[1]?.url).toBe(
      "http://localhost/api/mastra/genie/default/threads/conv-1/messages?visualization=image",
    );
  });

  test("keeps the default renderer implicit", async () => {
    let body: unknown;
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async (_target, _receiver, [_input, init]: Parameters<typeof originalFetch>) => {
        body = JSON.parse(String(init?.body));
        return sseResponse([{ type: "start" }, { type: "finish" }]);
      },
    });
    const client = new GenieChatClient(CONFIG, "default");

    const turn = await client.streamAgent({
      messages: [question("Top stores?")],
      runId: "run-1",
      threadId: "conv-1",
    });
    await drain(turn.stream);

    expect(body).toMatchObject({ question: "Top stores?" });
    expect(body).not.toHaveProperty("visualization");
  });

  test("continues an announced conversation before the local thread id is adopted", async () => {
    const bodies: unknown[] = [];
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async (_target, _receiver, [_input, init]: Parameters<typeof originalFetch>) => {
        bodies.push(JSON.parse(String(init?.body)));
        return sseResponse([
          { type: "start" },
          {
            type: GENIE_CONVERSATION_PART_TYPE,
            data: { conversationId: "conv-1", messageId: "msg-1" },
            transient: true,
          },
          { type: "finish" },
        ]);
      },
    });
    const client = new GenieChatClient(CONFIG, "default");
    const first = await client.streamAgent({
      messages: [question("Top stores?")],
      runId: "run-1",
      threadId: "local-1",
    });
    const reader = first.stream.getReader();
    await reader.read();
    await reader.read();
    expect(first.threadId?.()).toBe("conv-1");

    const steer = await client.streamAgent({
      messages: [question("And last year?")],
      runId: "run-2",
      threadId: "local-1",
    });
    await drain(steer.stream);
    await reader.cancel();

    expect(bodies[1]).toMatchObject({ question: "And last year?", conversationId: "conv-1" });
  });

  test("keeps browser-history conversations out of memory and the conversation list", async () => {
    const bodies: unknown[] = [];
    const deleted: string[] = [];
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async (_target, _receiver, [input, init]: Parameters<typeof originalFetch>) => {
        const url = String(input);
        if (init?.method === "DELETE") {
          deleted.push(url);
          return new Response(null, { status: 204 });
        }
        if (url.endsWith("/threads")) {
          return Response.json({
            threads: ["conv-1", "other"].map((id) => ({
              id,
              title: id,
              createdAt: "2026-10-14T00:00:00Z",
            })),
          });
        }
        bodies.push(JSON.parse(String(init?.body)));
        return sseResponse([
          {
            type: GENIE_CONVERSATION_PART_TYPE,
            data: { conversationId: "conv-1", messageId: "msg-1" },
            transient: true,
          },
          { type: "finish" },
        ]);
      },
    });
    const filesystem = new MemoryFileSystem();
    const client = (browserHistory: boolean) =>
      new GenieChatClient(CONFIG, "default", undefined, {
        browserHistory,
        conversations: browserGenieConversations("genie", filesystem),
      });
    const listed = async () => (await client(false).threads()).threads.map(({ id }) => id);
    const send = async (chat: GenieChatClient, threadId: string) =>
      drain(
        (await chat.streamAgent({ messages: [question("Top stores?")], runId: "run", threadId }))
          .stream,
      );

    await send(client(true), "local-1");
    expect(bodies[0]).toMatchObject({ memory: false });
    expect(bodies[0]).not.toHaveProperty("conversationId");
    expect(await listed()).toEqual(["other"]);

    // A reloaded pane knows only its stored thread id.
    const reloaded = client(true);
    await send(reloaded, "conv-1");
    expect(bodies[1]).toMatchObject({ memory: false, conversationId: "conv-1" });
    await client(true).clearHistory({ threadId: "conv-1" });
    expect(deleted).toEqual(["/api/mastra/genie/default/threads/conv-1"]);
    expect(await listed()).toEqual(["conv-1", "other"]);

    await send(client(false), "local-2");
    expect(bodies[2]).not.toHaveProperty("memory");
    expect(await listed()).toEqual(["conv-1", "other"]);
  });

  test("records conversations started by several panes at once", async () => {
    const filesystem = new MemoryFileSystem();
    await Promise.all(
      ["a", "b", "c"].map((id) => browserGenieConversations("panes", filesystem).add(id)),
    );
    expect([...(await browserGenieConversations("panes", filesystem).list())]).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  test("deletes only Genie messages it can map", async () => {
    const urls: string[] = [];
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async (_target, _receiver, [input, init]: Parameters<typeof originalFetch>) => {
        if (init?.method === "DELETE") {
          urls.push(String(input));
          return new Response(null, { status: 204 });
        }
        return sseResponse([
          {
            type: GENIE_CONVERSATION_PART_TYPE,
            data: { conversationId: "conv-1", messageId: "msg-1" },
            transient: true,
          },
          { type: "finish" },
        ]);
      },
    });
    const client = new GenieChatClient(CONFIG, "default");
    const turn = await client.streamAgent({
      messages: [question("Top stores?")],
      runId: "run-1",
      threadId: "local-1",
    });
    await drain(turn.stream);

    await client.deleteMessages("conv-1", ["user-Top stores?", "assistant-unknown"]);
    expect(urls).toEqual(["/api/mastra/genie/default/threads/conv-1/messages/msg-1"]);
  });

  test("validates projected history with the AI SDK", async () => {
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async (_target, _receiver, [input]: Parameters<typeof originalFetch>) => {
        const url = String(input);
        if (url.endsWith("/threads")) {
          return Response.json({
            threads: [{ id: "conv-1", title: "Conversation", createdAt: "2026-10-14T00:00:00Z" }],
          });
        }
        return Response.json({
          messages: [{ id: "bad", role: "invalid", parts: [] }],
        });
      },
    });
    const client = new GenieChatClient(CONFIG, "default");
    await client.threads();

    await expect(client.history({ threadId: "conv-1" })).rejects.toThrow();
  });

  test("loads a deep-linked conversation that is absent from the first thread page", async () => {
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async () =>
        Response.json({
          messages: [
            { id: "user-1", role: "user", parts: [{ type: "text", text: "Question" }] },
            { id: "assistant-1", role: "assistant", parts: [{ type: "text", text: "Answer" }] },
          ],
        }),
    });
    const client = new GenieChatClient(CONFIG, "default");

    const history = await client.history({ threadId: "older-conversation" });

    expect(history.uiMessages?.map((message) => (message as UIMessage).id)).toEqual([
      "assistant-1",
      "user-1",
    ]);
  });
});
