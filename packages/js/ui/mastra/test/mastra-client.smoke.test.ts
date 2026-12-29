import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { MASTRA_ROUTES } from "@dbx-tools/shared-mastra";
import { RequestContext } from "@mastra/client-js";

import { MastraChatRequestError, MastraPluginClient } from "../src/support/mastra-client.ts";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("MastraPluginClient AI SDK transport", () => {
  it("resolves the development workspace indicator from its shared route", async () => {
    let received!: Request;
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async (_target, _receiver, [input, init]: Parameters<typeof originalFetch>) => {
        received = new Request(new URL(String(input), "http://localhost"), init);
        return Response.json({ label: "RaceTrac Development" });
      },
    });
    const client = new MastraPluginClient({
      basePath: "/custom-mastra",
      defaultAgent: "support",
      agents: ["support"],
    });

    assert.equal(await client.workspaceIndicator(), "RaceTrac Development");
    assert.equal(received.url, `http://localhost/custom-mastra${MASTRA_ROUTES.workspaceIndicator}`);
    assert.equal(received.credentials, "include");
  });

  it("checks replay with a scoped, uncached HEAD request and no event download", async () => {
    const received: Request[] = [];
    let status = 200;
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async (_target, _receiver, [input, init]: Parameters<typeof originalFetch>) => {
        received.push(new Request(input, init));
        return new Response(null, { status });
      },
    });
    const client = new MastraPluginClient({
      basePath: "/custom-mastra",
      defaultAgent: "support",
      agents: ["support"],
      backgroundTurns: true,
    });
    const params = { agentId: "support", runId: "run/one", threadId: "thread-1" };
    assert.equal(await client.agentReplayAvailable(params), true);
    assert.equal(received[0]?.method, "HEAD");
    assert.equal(
      received[0]?.url,
      "http://localhost/custom-mastra/chat/support/runs/run%2Fone?snapshot=1",
    );
    assert.equal(received[0]?.headers.get("x-mastra-thread-id"), params.threadId);
    assert.equal(received[0]?.cache, "no-store");
    assert.equal(received[0]?.credentials, "include");
    for (status of [404, 409]) {
      assert.equal(await client.agentReplayAvailable(params), false);
    }
    status = 503;
    await assert.rejects(client.agentReplayAvailable(params), MastraChatRequestError);
  });

  it("cancels an availability check when its export menu closes", async () => {
    const started = Promise.withResolvers<void>();
    globalThis.fetch = new Proxy(originalFetch, {
      apply: (_target, _receiver, [, init]: Parameters<typeof originalFetch>) => {
        const signal = init?.signal;
        assert.ok(signal);
        started.resolve();
        return new Promise<Response>((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason), { once: true });
        });
      },
    });
    const client = new MastraPluginClient({
      basePath: "/api/mastra",
      defaultAgent: "support",
      agents: ["support"],
    });
    const controller = new AbortController();
    const pending = client.agentReplayAvailable({
      agentId: "support",
      runId: "run",
      signal: controller.signal,
    });
    await started.promise;
    controller.abort();
    await assert.rejects(pending, { name: "AbortError" });
  });

  it("finishes consecutive turns while MLflow discovery remains unresolved", async () => {
    const diagnostic = Promise.withResolvers<Response>();
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async (_target, _receiver, [input]: Parameters<typeof originalFetch>) => {
        if (String(input).endsWith(MASTRA_ROUTES.mlflowExperiment)) return diagnostic.promise;
        return new Response(
          'data: {"type":"start","messageId":"answer"}\n\ndata: {"type":"finish"}\n\ndata: [DONE]\n\n',
          {
            headers: { "content-type": "text/event-stream" },
          },
        );
      },
    });
    const client = new MastraPluginClient({
      basePath: "/api/mastra",
      defaultAgent: "support",
      agents: ["support"],
    });
    const pending = client.mlflowExperiment();
    let settled = false;
    void pending.then(() => {
      settled = true;
    });
    for (const runId of ["first", "second"]) {
      const response = await client.streamAgent({
        agentId: client.defaultAgent,
        messages: [{ id: `user-${runId}`, role: "user", parts: [{ type: "text", text: "hello" }] }],
        runId,
        threadId: "same-thread",
      });
      const chunks = [];
      const reader = response.stream.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
      }
      assert.equal(chunks.at(-1)?.type, "finish");
      assert.equal(settled, false);
    }
    diagnostic.resolve(Response.json({ url: null, tracePrefix: null }));
    assert.deepEqual(await pending, { url: null, tracePrefix: null });
  });

  it("reconnects to and aborts a durable run through run-scoped routes", async () => {
    const received: Request[] = [];
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async (_target, _receiver, [input, init]: Parameters<typeof originalFetch>) => {
        const request = new Request(input, init);
        received.push(request);
        if (request.method === "POST") return Response.json({ aborted: true });
        return new Response(": keepalive\n\ndata: [DONE]\n\n", {
          headers: { "content-type": "text/event-stream" },
        });
      },
    });
    const client = new MastraPluginClient({
      basePath: "/api/mastra",
      defaultAgent: "support",
      agents: ["support"],
      backgroundTurns: true,
    });

    const response = await client.observeAgentStream({
      agentId: "support",
      runId: "run-1",
      threadId: "thread-1",
      snapshot: true,
    });
    await response.stream.cancel();
    const aborted = await client.abortAgentRun({
      agentId: "support",
      runId: "run-1",
      threadId: "thread-1",
    });

    assert.equal(received[0]?.method, "GET");
    assert.equal(
      received[0]?.url,
      "http://localhost/api/mastra/chat/support/runs/run-1?snapshot=1",
    );
    assert.equal(received[0]?.headers.get("x-mastra-thread-id"), "thread-1");
    assert.equal(received[1]?.method, "POST");
    assert.equal(received[1]?.url, "http://localhost/api/mastra/chat/support/runs/run-1/abort");
    assert.equal(aborted, true);
  });

  it("uses the official chat route with isolated routing and request context", async () => {
    let received!: Request;
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async (_target, _receiver, [input, init]: Parameters<typeof originalFetch>) => {
        received = new Request(input, init);
        return new Response("data: [DONE]\n\n", {
          headers: { "content-type": "text/event-stream" },
        });
      },
    });
    const client = new MastraPluginClient({
      basePath: "/api/mastra",
      defaultAgent: "support",
      agents: ["support"],
      feedbackModes: [],
      chatAlwaysAvailable: true,
    });

    const response = await client.streamAgent({
      agentId: "support",
      messages: [{ id: "user-1", role: "user", parts: [{ type: "text", text: "hello" }] }],
      runId: "run-1",
      threadId: "thread-1",
      model: "model-1",
      aiDecideObjective: "economy",
      reasoningEffort: "high",
      requestContext: new RequestContext<unknown>([["storeId", "store-1"]]),
    });
    await response.stream.cancel();

    assert.equal(received.url, "http://localhost/api/mastra/chat/support");
    assert.equal(received.headers.get("x-mastra-thread-id"), "thread-1");
    assert.equal(received.headers.get("x-mastra-model"), "model-1");
    assert.equal(received.headers.get("x-dbx-tools-ai-decide-objective"), "economy");
    const body = await received.json();
    assert.equal(body.runId, "run-1");
    assert.deepEqual(body.messages, [
      { id: "user-1", role: "user", parts: [{ type: "text", text: "hello" }] },
    ]);
    assert.deepEqual(body.providerOptions, { openai: { reasoningEffort: "high" } });
    assert.deepEqual(body.requestContext, { storeId: "store-1" });
  });

  it("rejects non-streaming chat errors instead of leaving the turn pending", async () => {
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async () =>
        Response.json(
          { error: { message: "No Databricks Sandbox exists for this user." } },
          { status: 500 },
        ),
    });
    const client = new MastraPluginClient({
      basePath: "/api/mastra",
      defaultAgent: "support",
      agents: ["support"],
    });

    await assert.rejects(
      client.streamAgent({
        agentId: "support",
        messages: [{ id: "user-1", role: "user", parts: [{ type: "text", text: "hello" }] }],
        runId: "run-1",
      }),
      (error) => {
        assert.equal(error instanceof MastraChatRequestError, true);
        assert.equal((error as MastraChatRequestError).status, 500);
        assert.match((error as Error).message, /No Databricks Sandbox exists for this user/);
        return true;
      },
    );
  });

  it("reuses the run context for approval continuation", async () => {
    let received!: Request;
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async (_target, _receiver, [input, init]: Parameters<typeof originalFetch>) => {
        received = new Request(input, init);
        return new Response("data: [DONE]\n\n", {
          headers: { "content-type": "text/event-stream" },
        });
      },
    });
    const client = new MastraPluginClient({
      basePath: "/api/mastra",
      defaultAgent: "support",
      agents: ["support"],
      feedbackModes: [],
      chatAlwaysAvailable: true,
    });

    const response = await client.approveToolCallStream("support", {
      runId: "run-1",
      toolCallId: "tool-1",
      threadId: "thread-1",
      requestContext: new RequestContext<unknown>([["storeId", "store-1"]]),
    });
    await response.stream.cancel();

    assert.equal(received.url, "http://localhost/api/mastra/chat/support");
    assert.equal(received.headers.get("x-mastra-thread-id"), "thread-1");
    const body = await received.json();
    assert.deepEqual(body.resumeData, { approved: true });
    assert.deepEqual(body.requestContext, { storeId: "store-1" });

    const continued = await client.continueToolCallStream("support", {
      runId: "run-2",
      toolCallId: "tool-2",
      threadId: "thread-1",
    });
    await continued.stream.cancel();
    const continuation = await received.json();
    assert.equal(continuation.runId, "run-2");
    assert.equal(continuation.toolCallId, "tool-2");
    assert.deepEqual(continuation.resumeData, { reauthorized: true });
  });

  it("forwards a native tool-decline reason", async () => {
    let received!: Request;
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async (_target, _receiver, [input, init]: Parameters<typeof originalFetch>) => {
        received = new Request(input, init);
        return new Response("data: [DONE]\n\n", {
          headers: { "content-type": "text/event-stream" },
        });
      },
    });
    const client = new MastraPluginClient({
      basePath: "/api/mastra",
      defaultAgent: "support",
      agents: ["support"],
      feedbackModes: [],
      chatAlwaysAvailable: true,
    });

    await client.declineToolCallStream("support", {
      runId: "run-1",
      toolCallId: "tool-1",
      reason: "Not approved for this request.",
    });

    assert.equal(received.url, "http://localhost/api/mastra/chat/support");
    assert.deepEqual((await received.json()).resumeData, {
      approved: false,
      reason: "Not approved for this request.",
    });
  });
});

describe("MastraPluginClient memory history", () => {
  it("requests one native page with descending message order", async () => {
    let received!: Request;
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async (_target, _receiver, [input, init]: Parameters<typeof originalFetch>) => {
        received = new Request(input, init);
        return Response.json({
          messages: [],
          uiMessages: null,
          total: 45,
          page: 2,
          perPage: 20,
          hasMore: true,
        });
      },
    });
    const client = new MastraPluginClient({
      basePath: "/api/mastra",
      defaultAgent: "support",
      agents: ["support"],
      feedbackModes: [],
      chatAlwaysAvailable: true,
    });

    const response = await client.history({
      agentId: "support",
      threadId: "thread-1",
      page: 2,
      perPage: 20,
    });

    const url = new URL(received.url);
    assert.equal(url.pathname, "/api/mastra/memory/threads/thread-1/messages");
    assert.equal(url.searchParams.get("agentId"), "support");
    assert.equal(url.searchParams.get("page"), "2");
    assert.equal(url.searchParams.get("perPage"), "20");
    assert.deepEqual(JSON.parse(url.searchParams.get("orderBy") ?? "null"), {
      field: "createdAt",
      direction: "DESC",
    });
    assert.equal(response.hasMore, true);
  });

  it("retries the thread list through transient gateway 502s", async () => {
    let attempts = 0;
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async () => {
        attempts += 1;
        if (attempts <= 2) return new Response("<html>Bad Gateway</html>", { status: 502 });
        return Response.json({
          threads: [
            {
              id: "thread-1",
              resourceId: "user-1",
              title: "Stored conversation",
              metadata: null,
              createdAt: "2026-12-10T03:04:56.959Z",
              updatedAt: "2026-12-10T03:43:33.656Z",
            },
          ],
          total: 1,
          page: 0,
          perPage: 30,
          hasMore: false,
        });
      },
    });
    const client = new MastraPluginClient({
      basePath: "/api/mastra",
      defaultAgent: "support",
      agents: ["support"],
      feedbackModes: [],
      chatAlwaysAvailable: true,
    });

    const response = await client.threads();

    assert.equal(attempts, 3);
    assert.deepEqual(
      response.threads.map((thread) => thread.id),
      ["thread-1"],
    );
  });

  it("does not retry a thread list rejected with a 4xx", async () => {
    let attempts = 0;
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async () => {
        attempts += 1;
        return Response.json({ error: "forbidden" }, { status: 403 });
      },
    });
    const client = new MastraPluginClient({
      basePath: "/api/mastra",
      defaultAgent: "support",
      agents: ["support"],
      feedbackModes: [],
      chatAlwaysAvailable: true,
    });

    await assert.rejects(client.threads());
    assert.equal(attempts, 1);
  });
});

describe("MastraPluginClient embeds", () => {
  it("keeps a missing embed local by returning undefined for 404", async () => {
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async () => Response.json({ error: "chart not found" }, { status: 404 }),
    });
    const client = new MastraPluginClient({
      basePath: "/api/mastra",
      defaultAgent: "support",
      agents: ["support"],
    });

    assert.equal(await client.chart("missing-chart"), undefined);
  });

  it("loads native Genie visualization data from its OBO-only embed type", async () => {
    let received = "";
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async (_target, _receiver, [input]: Parameters<typeof originalFetch>) => {
        received = String(input);
        return Response.json({
          columns: ["value"],
          rows: [{ value: 1 }],
          rowCount: 1,
          truncated: false,
          visualization: {
            manifest: { schema: { columns: [{ name: "value", type_name: "BIGINT" }] } },
            result: { data_array: [["1"]] },
          },
        });
      },
    });
    const client = new MastraPluginClient({
      basePath: "/api/mastra",
      defaultAgent: "support",
      agents: ["support"],
    });

    const result = await client.visualization("statement-1");

    assert.equal(received, "/api/mastra/embed/visualization/statement-1");
    assert.deepEqual(result?.visualization.result.data_array, [["1"]]);
  });
});
