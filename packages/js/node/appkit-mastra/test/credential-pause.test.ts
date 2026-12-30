import assert from "node:assert/strict";
import { afterEach, describe, it, setSystemTime } from "bun:test";
import type { WorkspaceClient } from "@databricks/appkit";
import {
  type CallerUser,
  CredentialExpiry,
  MASTRA_AUTH_MODE_KEY,
  MASTRA_USER_KEY,
  withCaller,
} from "@dbx-tools/appkit";
import { log, ReauthResumeDataSchema } from "@dbx-tools/shared-core";
import { deleteRunRegistryEntry, isDurableAgent } from "@mastra/core/agent/durable";
import { Mastra } from "@mastra/core/mastra";
import {
  MASTRA_RESOURCE_ID_KEY,
  MASTRA_THREAD_ID_KEY,
  RequestContext,
} from "@mastra/core/request-context";
import { InMemoryStore } from "@mastra/core/storage";
import { type CodeModeTransport, createTool } from "@mastra/core/tools";
import { z } from "zod";

import {
  CREDENTIAL_PAUSE_TOOL_ID,
  credentialPauseProcessor,
  pausableCodeModeTransport,
} from "../src/_credential-pause.ts";
import { buildAgents } from "../src/agents.ts";
import { agentChatRoutes } from "../src/chat.ts";
import { modelFetch } from "../src/_model-fetch.ts";
import { closeModelCatalogs } from "../src/model.ts";

const MODEL = "databricks-meta-llama-3-3-70b-instruct";
const NOW = 1_800_000_000_000;
const originalFetch = globalThis.fetch;

afterEach(async () => {
  setSystemTime();
  globalThis.fetch = originalFetch;
  await closeModelCatalogs();
});

interface ModelCall {
  token: string | null;
  tools: string[];
  messages: string;
}

function signedIn(host: string, token: string, lifetimeMs: number, userId = "alice") {
  const requestContext = new RequestContext();
  const client = {
    getHost: async () => host,
    authenticate: async (headers: Headers) => headers.set("authorization", `Bearer ${token}`),
    modelServing: {},
  } as unknown as WorkspaceClient;
  requestContext.set(MASTRA_USER_KEY, {
    id: userId,
    executionContext: {
      client,
      principal: { type: "user", userId },
      workspaceId: Promise.resolve("1"),
    },
    expiry: new CredentialExpiry(Date.now() + lifetimeMs),
  } satisfies CallerUser);
  requestContext.set(MASTRA_AUTH_MODE_KEY, "obo");
  requestContext.set(MASTRA_RESOURCE_ID_KEY, userId);
  requestContext.set(MASTRA_THREAD_ID_KEY, "thread");
  return requestContext;
}

/** Serve a workspace whose model calls `read` once and then answers. */
function serveModel(host: string, rejected: ReadonlySet<string>) {
  const calls: ModelCall[] = [];
  let answered = 0;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const call =
      input instanceof Request ? new Request(input, init) : new Request(String(input), init);
    if (!call.url.startsWith(host)) return originalFetch(input, init);
    if (call.method !== "POST" || !call.url.includes("/serving-endpoints")) {
      return Response.json({ endpoints: [{ name: MODEL, task: "llm/v1/chat" }] });
    }
    const body = (await call.json()) as {
      messages: unknown;
      tools?: { function: { name: string } }[];
    };
    const token = call.headers.get("authorization");
    calls.push({
      token,
      tools: (body.tools ?? []).map((tool) => tool.function.name),
      messages: JSON.stringify(body.messages),
    });
    if (token && rejected.has(token)) {
      return Response.json({ message: "Token is expired" }, { status: 401 });
    }
    const frame = (delta: object, finish_reason: string | null) =>
      `data: ${JSON.stringify({ id: "c", object: "chat.completion.chunk", created: 0, model: MODEL, choices: [{ index: 0, delta, finish_reason }] })}\n\n`;
    const toolCall = {
      index: 0,
      id: "read-1",
      type: "function",
      function: { name: "read", arguments: "{}" },
    };
    const frames =
      answered++ === 0
        ? frame({ role: "assistant", tool_calls: [toolCall] }, null) + frame({}, "tool_calls")
        : frame({ role: "assistant", content: "Done." }, null) + frame({}, "stop");
    return new Response(`${frames}data: [DONE]\n\n`, {
      headers: { "content-type": "text/event-stream" },
    });
  }) as typeof fetch;
  return calls;
}

async function assistant(
  durable: boolean,
  onRead: (client: WorkspaceClient) => void,
  storage = new InMemoryStore(),
) {
  const built = await buildAgents({
    config: {
      agentMaxStepsCheck: false,
      backgroundTurns: durable ? undefined : false,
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
              execute: (_, context) =>
                withCaller(
                  context,
                  { tool: "read", policy: "obo-required", budgetMs: 120_000 },
                  ({ client }) => {
                    onRead(client);
                    return "record";
                  },
                ),
            }),
          }),
        },
      },
    },
    context: undefined,
    log: log.logger("test/credential-pause"),
  });
  const mastra = new Mastra({
    agents: built.agents,
    storage,
    logger: false,
  });
  return { mastra, agent: mastra.getAgent("assistant") };
}

type Chunk = { type: string; payload?: Record<string, unknown> };
async function read(stream: { fullStream: AsyncIterable<unknown> }): Promise<Chunk[]> {
  const chunks: Chunk[] = [];
  for await (const chunk of stream.fullStream) chunks.push(chunk as Chunk);
  return chunks;
}
const text = (chunks: Chunk[]) =>
  chunks
    .filter(({ type }) => type === "text-delta")
    .map(({ payload }) => payload?.text)
    .join("");

/**
 * Drop what a process restart drops: the instance and its entries in Mastra's
 * process-wide run registry. Snapshots go through JSON, as a database keeps them.
 */
async function restart(mastra: Mastra, storage: InMemoryStore) {
  await mastra.shutdown();
  await closeModelCatalogs();
  const workflows = (await storage.getStore("workflows"))!;
  const { runs } = await workflows.listWorkflowRuns();
  assert.ok(runs.length > 0);
  for (const { workflowName, runId, resourceId, snapshot } of runs) {
    deleteRunRegistryEntry(runId, mastra);
    await workflows.persistWorkflowSnapshot({
      workflowName,
      runId,
      ...(resourceId ? { resourceId } : {}),
      snapshot: JSON.parse(JSON.stringify(snapshot)),
    });
  }
}

/** Continue a paused call the way the chat client does. */
async function continueThroughChat(
  mastra: Mastra,
  requestContext: RequestContext,
  runId: string,
  toolCallId: string,
): Promise<Response> {
  const route = agentChatRoutes()[0]!;
  assert.ok("handler" in route);
  return (await route.handler(
    {
      get: (key: string) => (key === "mastra" ? mastra : requestContext),
      req: {
        raw: new Request("https://localhost/chat/assistant"),
        param: () => "assistant",
        query: () => undefined,
        json: async () => ({
          runId,
          toolCallId,
          messages: [],
          resumeData: { reauthorized: true },
        }),
      },
    } as never,
    async () => {},
  )) as Response;
}

describe("model steps without a usable user credential", () => {
  for (const durable of [false, true]) {
    const kind = durable ? "durable" : "plain";

    for (const trigger of ["expiring", "rejected"] as const) {
      it(`pauses a ${kind} run when the credential is ${trigger} before the next step`, async () => {
        setSystemTime(new Date(NOW));
        const host = `https://${crypto.randomUUID()}.cloud.databricks.com`;
        const rejected = new Set<string>();
        const calls = serveModel(host, rejected);
        const { agent } = await assistant(durable, () => {
          // The credential fails after the first model step has succeeded.
          if (trigger === "expiring") setSystemTime(new Date(NOW + 590_000));
          else rejected.add("Bearer first");
        });
        const run = await agent.stream("Read", {
          requestContext: signedIn(host, "first", 600_000),
          closeOnSuspend: true,
        });
        const chunks = await read(run);
        assert.deepEqual(
          chunks.filter(({ type }) => type === "error"),
          [],
        );
        const { runs } = await agent.listSuspendedRuns({ resourceId: "alice", threadId: "thread" });
        const [pending] = runs.find((entry) => entry.runId === run.runId)?.toolCalls ?? [];
        assert.equal(pending?.toolName, CREDENTIAL_PAUSE_TOOL_ID);
        assert.deepEqual(pending?.suspendPayload, { reason: "reauth-required", trigger });

        const resumed = await agent.resumeStream(
          { reauthorized: true },
          {
            runId: run.runId,
            toolCallId: pending!.toolCallId,
            requestContext: signedIn(host, "second", 600_000),
          },
        );
        const after = await read(resumed);
        assert.deepEqual(
          after.filter(({ type }) => type === "error" || type === "tool-error"),
          [],
        );
        assert.match(text(after), /Done\./);
        assert.deepEqual(
          calls.map(({ token }) => token),
          trigger === "expiring"
            ? ["Bearer first", "Bearer second"]
            : ["Bearer first", "Bearer first", "Bearer second"],
        );
        // The earlier tool result survives, and the model never learns about the pause.
        assert.match(calls.at(-1)!.messages, /record/);
        for (const call of calls) {
          assert.deepEqual(call.tools, ["read"]);
          assert.doesNotMatch(call.messages, new RegExp(CREDENTIAL_PAUSE_TOOL_ID));
        }
      });
    }

    for (const paused of ["model step", "tool"] as const) {
      it(`continues a ${kind} run paused before a ${paused} after the app restarts`, async () => {
        setSystemTime(new Date(NOW));
        const host = `https://${crypto.randomUUID()}.cloud.databricks.com`;
        const calls = serveModel(host, new Set());
        const storage = new InMemoryStore();
        const reads: WorkspaceClient[] = [];
        const before = await assistant(
          durable,
          (client) => {
            reads.push(client);
            // The credential runs out before the step that follows this tool.
            setSystemTime(new Date(NOW + 610_000));
          },
          storage,
        );
        // 90 seconds is enough for a model step but not for the tool's budget.
        const first = signedIn(host, "first", paused === "tool" ? 90_000 : 600_000);
        const run = await before.agent.stream("Read", {
          requestContext: first,
          closeOnSuspend: true,
        });
        await read(run);
        await restart(before.mastra, storage);

        const { mastra, agent } = await assistant(durable, (client) => reads.push(client), storage);
        assert.notEqual(agent, before.agent);
        assert.equal(isDurableAgent(agent), durable);
        const { runs } = await agent.listSuspendedRuns({ resourceId: "alice", threadId: "thread" });
        const pending = runs.find((entry) => entry.runId === run.runId)!.toolCalls[0]!;
        assert.equal(pending.toolName, paused === "tool" ? "read" : CREDENTIAL_PAUSE_TOOL_ID);
        assert.deepEqual(pending.suspendPayload, {
          reason: "reauth-required",
          trigger: "expiring",
        });
        const resume = (requestContext: RequestContext) =>
          continueThroughChat(mastra, requestContext, run.runId, pending.toolCallId!);
        const stranger = await resume(signedIn(host, "other", 3_600_000, "bob"));
        assert.equal(stranger.status, 404);
        assert.equal(calls.length, 1);
        const second = signedIn(host, "second", 3_600_000);
        const response = await resume(second);
        assert.equal(response.status, 200);
        const body = await response.text();
        assert.doesNotMatch(body, /"type":"(?:error|tool-output-error)"/);
        assert.match(body, /Done\./);
        // The tool ran once, with the credential of the request that let it run.
        const reader = (paused === "tool" ? second : first).get(MASTRA_USER_KEY) as CallerUser;
        assert.equal(reads.length, 1);
        assert.equal(reads[0], reader.executionContext.client);
        assert.deepEqual(
          calls.map(({ token }) => token),
          ["Bearer first", "Bearer second"],
        );
        assert.match(calls[1]!.messages, /record/);
        await mastra.shutdown();
      });
    }

    it(`fails a ${kind} run instead of pausing again when the new credential is rejected`, async () => {
      setSystemTime(new Date(NOW));
      const host = `https://${crypto.randomUUID()}.cloud.databricks.com`;
      const rejected = new Set(["Bearer first", "Bearer second"]);
      const calls = serveModel(host, rejected);
      const { agent } = await assistant(durable, () => {});
      const run = await agent.stream("Read", {
        requestContext: signedIn(host, "first", 600_000),
        closeOnSuspend: true,
      });
      await read(run);
      const { runs } = await agent.listSuspendedRuns({ resourceId: "alice", threadId: "thread" });
      const pending = runs.find((entry) => entry.runId === run.runId)!.toolCalls[0]!;
      const resumed = await agent.resumeStream(
        { reauthorized: true },
        {
          runId: run.runId,
          toolCallId: pending.toolCallId,
          requestContext: signedIn(host, "second", 600_000),
        },
      );
      const after = await read(resumed);
      assert.equal(
        after.some(({ type }) => type === "error"),
        true,
      );
      assert.equal(
        after.some(({ type }) => type === "tool-call-suspended"),
        false,
      );
      assert.equal(calls.at(-1)!.token, "Bearer second");
    });
  }
});

describe("Mastra tools whose credential is rejected partway", () => {
  const unauthorized = () => Object.assign(new Error("denied"), { statusCode: 401 });
  const step = async (name: string, execute: () => Promise<unknown>) => {
    const suspensions: unknown[] = [];
    const processed = (await credentialPauseProcessor("execute_typescript").processInputStep!({
      tools: { [name]: { execute } },
    } as never)) as {
      tools: Record<string, { execute(input: unknown, context: unknown): Promise<unknown> }>;
    };
    const output = processed.tools[name]!.execute(
      {},
      {
        requestContext: signedIn("https://example.cloud.databricks.com", "first", 600_000),
        suspend: async (payload: unknown) => void suspensions.push(payload),
      },
    );
    return { output, suspensions };
  };

  it("offers Continue for a repeatable workspace read", async () => {
    // Mastra filesystem errors carry the HTTP failure as their cause.
    const { output, suspensions } = await step("mastra_workspace_read_file", async () => {
      throw new Error("Permission denied", { cause: unauthorized() });
    });
    assert.equal(await output, undefined);
    assert.deepEqual(suspensions, [{ reason: "reauth-required", trigger: "rejected" }]);
  });

  it("fails a write, and a read that failed for another reason", async () => {
    const write = await step("mastra_workspace_write_file", async () => {
      throw unauthorized();
    });
    await assert.rejects(write.output, /denied/);
    const forbidden = await step("mastra_workspace_read_file", async () => {
      throw Object.assign(new Error("no access"), { statusCode: 403 });
    });
    await assert.rejects(forbidden.output, /no access/);
    assert.deepEqual([...write.suspensions, ...forbidden.suspensions], []);
  });

  it("repeats a Code Mode program only when every call it made was read-only", async () => {
    const requestContext = signedIn("https://example.cloud.databricks.com", "first", 600_000);
    const readOnly = { mcp: { annotations: { readOnlyHint: true } } };
    const program = (calls: string[], handled = false): CodeModeTransport => ({
      requiresSandbox: false,
      async run({ dispatch }) {
        for (const call of calls) {
          try {
            await dispatch(call, {});
          } catch (error) {
            if (handled) continue;
            return { success: false, logs: [], error: { message: (error as Error).message } };
          }
        }
        return { success: true, logs: [], result: "ok" };
      },
    });
    const run = (transport: CodeModeTransport) =>
      pausableCodeModeTransport(transport, { lookup: readOnly, save: {} }, requestContext).run({
        dispatch: async (tool: string) => {
          if (tool === "lookup") throw unauthorized();
          return "saved";
        },
      } as never);
    await assert.rejects(run(program(["lookup"])), /denied/);
    assert.equal((await run(program(["save", "lookup"]))).success, false);
    assert.equal((await run(program(["lookup"], true))).success, true);
  });
});

/** The endpoint's answer to an expired user token, which the AI SDK keeps as response fields. */
const expiredToken = () =>
  new Response("Invalid Token", {
    status: 403,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "www-authenticate":
        'Bearer error="invalid_token", error_description="The access token expired"',
    },
  });

describe("a delegated agent whose credential expires mid-run", () => {
  const FALLBACK = "databricks-meta-llama-3-1-8b-instruct";

  for (const durable of [false, true]) {
    const kind = durable ? "durable" : "plain";

    it(`pauses the ${kind} main run without trying fallback models, then finishes it`, async () => {
      const host = `https://${crypto.randomUUID()}.cloud.databricks.com`;
      const calls: string[] = [];
      let expired = false;
      let answered = 0;
      globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
        const call = new Request(input as string, init);
        if (!call.url.startsWith(host)) return originalFetch(input, init);
        if (call.method !== "POST") {
          return Response.json({
            endpoints: [MODEL, FALLBACK].map((name) => ({ name, task: "llm/v1/chat" })),
          });
        }
        const body = (await call.json()) as { model?: string; messages: unknown };
        const child = JSON.stringify(body.messages).includes("Build the deck.");
        const token = call.headers.get("authorization")!;
        calls.push(`${child ? "child" : "parent"} ${token}`);
        if (expired && token === "Bearer first") return expiredToken();
        const frame = (delta: object, finish_reason: string | null) =>
          `data: ${JSON.stringify({ id: "c", object: "chat.completion.chunk", created: 0, model: MODEL, choices: [{ index: 0, delta, finish_reason }] })}\n\n`;
        const [name, args] = child ? ["save", "{}"] : ["agent-builder", '{"prompt":"go"}'];
        const toolCall = { index: 0, id: `call-${answered}`, type: "function" };
        const wantsTool = child ? token === "Bearer first" : answered === 0;
        answered += 1;
        const frames = wantsTool
          ? frame(
              {
                role: "assistant",
                tool_calls: [{ ...toolCall, function: { name, arguments: args } }],
              },
              null,
            ) + frame({}, "tool_calls")
          : frame({ role: "assistant", content: "Done." }, null) + frame({}, "stop");
        return new Response(`${frames}data: [DONE]\n\n`, {
          headers: { "content-type": "text/event-stream" },
        });
      }) as typeof fetch;
      const plain = { ambientTools: false, codeMode: false as const, workspace: () => undefined };
      const built = await buildAgents({
        config: {
          agentMaxStepsCheck: false,
          backgroundTurns: durable ? undefined : false,
          agents: {
            support: { ...plain, instructions: "Delegate.", model: MODEL, agents: ["builder"] },
            builder: {
              ...plain,
              description: "Builds a deck.",
              instructions: "Build the deck.",
              model: [MODEL, FALLBACK],
              modelOverride: false,
              tools: () => ({
                save: createTool({
                  id: "save",
                  description: "Save the deck.",
                  inputSchema: z.object({}),
                  execute: async () => {
                    expired = true;
                    return "saved";
                  },
                }),
              }),
            },
          },
        },
        context: undefined,
        log: log.logger("test/credential-pause"),
      });
      const mastra = new Mastra({
        agents: built.agents,
        storage: new InMemoryStore(),
        logger: false,
      });
      const agent = mastra.getAgent("support");
      const run = await agent.stream("Make a deck", {
        requestContext: signedIn(host, "first", 600_000),
        closeOnSuspend: true,
      });
      const chunks = await read(run);
      assert.deepEqual(
        chunks.filter(({ type }) => type === "error" || type === "tool-error"),
        [],
      );
      // The expired token is tried once on the child's first model, never on its fallback.
      assert.deepEqual(calls, ["parent Bearer first", "child Bearer first", "child Bearer first"]);
      const { runs } = await agent.listSuspendedRuns({ resourceId: "alice", threadId: "thread" });
      const pending = runs.find((entry) => entry.runId === run.runId)!.toolCalls[0]!;
      assert.deepEqual(pending.suspendPayload, { reason: "reauth-required", trigger: "rejected" });

      const resumed = await agent.resumeStream(
        { reauthorized: true },
        {
          runId: run.runId,
          toolCallId: pending.toolCallId,
          requestContext: signedIn(host, "second", 600_000),
        },
      );
      const after = await read(resumed);
      assert.deepEqual(
        after.filter(({ type }) => type === "error" || type === "tool-error"),
        [],
      );
      assert.match(text(after), /Done\./);
      assert.deepEqual(calls.slice(3), ["child Bearer second", "parent Bearer second"]);
      await mastra.shutdown();
    });
  }
});

describe("a run that uses the app's own credential", () => {
  it("sends each model call with the client's current token", async () => {
    const host = `https://${crypto.randomUUID()}.cloud.databricks.com`;
    const requestContext = signedIn(host, "first", 600_000);
    const user = requestContext.get(MASTRA_USER_KEY) as CallerUser;
    // The SDK renews the app's token, so a later step of a long run needs the new one.
    let token = "first";
    const client = {
      ...user.executionContext.client,
      authenticate: async (headers: Headers) => headers.set("authorization", `Bearer ${token}`),
    } as unknown as WorkspaceClient;
    const calls = serveModel(host, new Set());
    const built = await buildAgents({
      config: {
        agentMaxStepsCheck: false,
        backgroundTurns: false,
        modelWorkspaceClient: client,
        agents: {
          assistant: {
            ambientTools: false,
            codeMode: false,
            workspace: () => undefined,
            instructions: "Read, then answer.",
            model: MODEL,
            tools: () => ({
              read: createTool({
                id: "read",
                description: "Read.",
                inputSchema: z.object({}),
                execute: async () => {
                  token = "second";
                  return "read";
                },
              }),
            }),
          },
        },
      },
      context: undefined,
      log: log.logger("test/credential-pause"),
    });
    const mastra = new Mastra({
      agents: built.agents,
      storage: new InMemoryStore(),
      logger: false,
    });
    const run = await mastra.getAgent("assistant").stream("Go", { requestContext });
    assert.match(text(await read(run)), /Done\./);
    assert.deepEqual(
      calls.map((call) => call.token),
      ["Bearer first", "Bearer second"],
    );
    await mastra.shutdown();
  });

  it("keeps the token from other hosts", async () => {
    const host = "https://workspace.cloud.databricks.com";
    const user = signedIn(host, "app", 600_000).get(MASTRA_USER_KEY) as CallerUser;
    const sent: Array<string | null> = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      sent.push(new Request(input as string, init).headers.get("authorization"));
      return new Response();
    }) as typeof fetch;
    const send = modelFetch(user.executionContext.client as WorkspaceClient, host);
    await send(`${host}/serving-endpoints/responses`, { method: "POST", body: "{}" });
    await send("https://images.example.com/logo.png");
    assert.deepEqual(sent, ["Bearer app", null]);
  });
});
