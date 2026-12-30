import { setSystemTime } from "bun:test";
import assert from "node:assert/strict";
import { it } from "node:test";
import { getCallerContext, type WorkspaceClient } from "@databricks/appkit";
import {
  type CallerUser,
  CredentialExpiry,
  MASTRA_AUTH_MODE_KEY,
  MASTRA_USER_KEY,
  withCaller,
} from "@dbx-tools/appkit";
import { log, ReauthResumeDataSchema } from "@dbx-tools/shared-core";
import { Agent } from "@mastra/core/agent";
import { createDurableAgent } from "@mastra/core/agent/durable";
import { Mastra } from "@mastra/core/mastra";
import {
  MASTRA_RESOURCE_ID_KEY,
  MASTRA_THREAD_ID_KEY,
  RequestContext,
} from "@mastra/core/request-context";
import { InMemoryStore } from "@mastra/core/storage";
import { MastraLanguageModelV2Mock } from "@mastra/core/test-utils/llm-mock";
import { createTool } from "@mastra/core/tools";
import { z } from "zod";

import { buildAgents } from "../src/agents.ts";
import { agentChatRoutes } from "../src/chat.ts";
import { closeModelCatalogs } from "../src/model.ts";

const MODEL = "databricks-meta-llama-3-3-70b-instruct";

const now = () => 1_700_000_000_000;
function request(userId: string, lifetime: number) {
  const requestContext = new RequestContext();
  const client = { authenticate: async () => {} } as unknown as WorkspaceClient;
  requestContext.set(MASTRA_USER_KEY, {
    id: userId,
    executionContext: {
      client,
      principal: { type: "user", userId },
      workspaceId: Promise.resolve("1"),
    },
    expiry: new CredentialExpiry(now() + lifetime),
  } satisfies CallerUser);
  requestContext.set(MASTRA_AUTH_MODE_KEY, "obo");
  requestContext.set(MASTRA_RESOURCE_ID_KEY, userId);
  requestContext.set(MASTRA_THREAD_ID_KEY, "thread");
  return { requestContext, client };
}

for (const durable of [false, true]) {
  it(`uses the fresh request on ${durable ? "durable" : "plain"} resume and keeps parallel calls independent`, async () => {
    const calls: WorkspaceClient[] = [];
    const makeRead = (id: string, budgetMs: number) =>
      createTool({
        id,
        description: "Read a record.",
        inputSchema: z.object({}),
        resumeSchema: ReauthResumeDataSchema,
        execute: async (_, context) => {
          assert.equal(getCallerContext(), undefined);
          if (context?.agent?.resumeData) {
            assert.deepEqual(context.agent.suspendPayload, {
              reason: "reauth-required",
              trigger: "expiring",
            });
          }
          return withCaller(
            context,
            { tool: id, policy: "obo-required", budgetMs, now },
            ({ client }) => {
              assert.equal(getCallerContext()?.client, client);
              calls.push(client);
              return "ok";
            },
          );
        },
      });
    let first = true;
    const model = new MastraLanguageModelV2Mock({
      doStream: async () => ({
        stream: new ReadableStream({
          start(controller) {
            controller.enqueue({ type: "stream-start", warnings: [] });
            if (first) {
              for (const toolName of ["short", "long"]) {
                controller.enqueue({
                  type: "tool-call",
                  toolName,
                  toolCallId: toolName,
                  input: "{}",
                });
              }
            }
            controller.enqueue({
              type: "finish",
              finishReason: first ? "tool-calls" : "stop",
              usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
            });
            first = false;
            controller.close();
          },
        }),
      }),
    });
    const base = new Agent({
      id: "assistant",
      name: "assistant",
      instructions: "Read records.",
      model,
      tools: { short: makeRead("short", 10_000), long: makeRead("long", 120_000) },
    });
    const mastra = new Mastra({
      agents: { assistant: durable ? createDurableAgent({ agent: base }) : base },
      storage: new InMemoryStore(),
      logger: false,
    });
    const agent = mastra.getAgent("assistant");
    const initial = request("alice", 90_000);
    const run = await agent.stream("Read", {
      requestContext: initial.requestContext,
      closeOnSuspend: true,
    });
    for await (const chunk of run.fullStream) {
      if (chunk.type === "error") throw chunk.payload.error;
    }
    assert.equal(calls.length, 1);
    assert.equal(calls[0], initial.client);
    const { runs } = await agent.listSuspendedRuns({ resourceId: "alice", threadId: "thread" });
    const pending = runs
      .find((entry) => entry.runId === run.runId)
      ?.toolCalls.find((call) => call.toolCallId === "long");
    assert.deepEqual(pending?.suspendPayload, { reason: "reauth-required", trigger: "expiring" });
    assert.equal(pending?.requiresApproval, false);
    const fresh = request("alice", 600_000);
    const route = agentChatRoutes()[0]!;
    assert.ok("handler" in route);
    const resume = async (
      requestContext: RequestContext,
      resumeData: unknown = { reauthorized: true },
    ) =>
      (await route.handler(
        {
          get: (key: string) => (key === "mastra" ? mastra : requestContext),
          req: {
            raw: new Request("https://localhost/chat/assistant"),
            param: () => "assistant",
            query: () => undefined,
            json: async () => ({ runId: run.runId, toolCallId: "long", messages: [], resumeData }),
          },
        } as never,
        async () => {},
      )) as Response;
    assert.equal((await resume(request("bob", 600_000).requestContext)).status, 404);
    assert.equal(
      (await resume(fresh.requestContext, { approved: true, reauthorized: true })).status,
      403,
    );
    const resumed = await resume(fresh.requestContext);
    assert.equal(resumed.status, 200);
    assert.doesNotMatch(await resumed.text(), /"type":"error"/);
    assert.equal(calls.length, 2);
    assert.equal(calls[1], fresh.client);
  });
}

it("calls the model with the resuming request's credential", async () => {
  const host = `https://${crypto.randomUUID()}.cloud.databricks.com`;
  const modelCalls: { token: string | null; model: string }[] = [];
  setSystemTime(new Date(now()));
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const call =
      input instanceof Request ? new Request(input, init) : new Request(String(input), init);
    if (!call.url.startsWith(host)) return originalFetch(input, init);
    if (call.method !== "POST" || !call.url.includes("/serving-endpoints")) {
      return Response.json({ endpoints: [{ name: MODEL, task: "llm/v1/chat" }] });
    }
    const body = (await call.json()) as { model: string };
    modelCalls.push({ token: call.headers.get("authorization"), model: body.model });
    const chunk = (delta: object, finish_reason: string | null) =>
      `data: ${JSON.stringify({ id: "c", object: "chat.completion.chunk", created: 0, model: MODEL, choices: [{ index: 0, delta, finish_reason }] })}\n\n`;
    const frames =
      modelCalls.length === 1
        ? chunk(
            {
              role: "assistant",
              tool_calls: [
                {
                  index: 0,
                  id: "read-1",
                  type: "function",
                  function: { name: "read", arguments: "{}" },
                },
              ],
            },
            null,
          ) + chunk({}, "tool_calls")
        : chunk({ role: "assistant", content: "Done." }, null) + chunk({}, "stop");
    return new Response(`${frames}data: [DONE]\n\n`, {
      headers: { "content-type": "text/event-stream" },
    });
  }) as typeof fetch;

  const signedIn = (token: string, lifetime: number) => {
    const { requestContext } = request("alice", lifetime);
    const user = requestContext.get(MASTRA_USER_KEY) as CallerUser;
    const client = {
      getHost: async () => host,
      authenticate: async (headers: Headers) => headers.set("authorization", `Bearer ${token}`),
      modelServing: {},
    } as unknown as WorkspaceClient;
    requestContext.set(MASTRA_USER_KEY, {
      ...user,
      executionContext: { ...user.executionContext, client },
    });
    return requestContext;
  };
  try {
    const built = await buildAgents({
      config: {
        agentMaxStepsCheck: false,
        agents: {
          assistant: {
            instructions: "Read records.",
            ambientTools: false,
            codeMode: false,
            workspace: () => undefined,
            model: MODEL,
            tools: () => ({
              read: createTool({
                id: "read",
                description: "Read a record.",
                inputSchema: z.object({}),
                resumeSchema: ReauthResumeDataSchema,
                execute: async (_, context) =>
                  withCaller(context, { tool: "read", policy: "obo-required", now }, () => "ok"),
              }),
            }),
          },
        },
      },
      context: undefined,
      log: log.logger("test/reauthorization"),
    });
    const mastra = new Mastra({
      agents: built.agents,
      storage: new InMemoryStore(),
      logger: false,
    });
    const agent = mastra.getAgent("assistant");
    const run = await agent.stream("Read", {
      // Long enough for the model step, too short for the tool's budget.
      requestContext: signedIn("first", 60_000),
      closeOnSuspend: true,
    });
    for await (const chunk of run.fullStream) {
      if (chunk.type === "error") throw chunk.payload.error;
    }
    const resumed = await agent.resumeStream(
      { reauthorized: true },
      {
        runId: run.runId,
        toolCallId: "read-1",
        requestContext: signedIn("second", 600_000),
      },
    );
    for await (const chunk of resumed.fullStream) {
      if (chunk.type === "error") throw chunk.payload.error;
    }
    assert.deepEqual(modelCalls, [
      { token: "Bearer first", model: MODEL },
      { token: "Bearer second", model: MODEL },
    ]);
  } finally {
    setSystemTime();
    globalThis.fetch = originalFetch;
    await closeModelCatalogs();
  }
});
