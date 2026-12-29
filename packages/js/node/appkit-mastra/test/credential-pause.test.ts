import assert from "node:assert/strict";
import { afterEach, describe, it, setSystemTime } from "bun:test";
import type { WorkspaceClient } from "@databricks/appkit";
import {
  type CallerUser,
  CredentialExpiry,
  MASTRA_AUTH_MODE_KEY,
  MASTRA_USER_KEY,
} from "@dbx-tools/appkit";
import { log } from "@dbx-tools/shared-core";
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

function signedIn(host: string, token: string, lifetimeMs: number) {
  const requestContext = new RequestContext();
  const client = {
    getHost: async () => host,
    authenticate: async (headers: Headers) => headers.set("authorization", `Bearer ${token}`),
    modelServing: {},
  } as unknown as WorkspaceClient;
  requestContext.set(MASTRA_USER_KEY, {
    id: "alice",
    executionContext: {
      client,
      principal: { type: "user", userId: "alice" },
      workspaceId: Promise.resolve("1"),
    },
    expiry: new CredentialExpiry(Date.now() + lifetimeMs),
  } satisfies CallerUser);
  requestContext.set(MASTRA_AUTH_MODE_KEY, "obo");
  requestContext.set(MASTRA_RESOURCE_ID_KEY, "alice");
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

async function assistant(durable: boolean, onRead: () => void) {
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
              execute: async () => {
                onRead();
                return "record";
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
  return mastra.getAgent("assistant");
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

describe("model steps without a usable user credential", () => {
  for (const durable of [false, true]) {
    const kind = durable ? "durable" : "plain";

    for (const trigger of ["expiring", "rejected"] as const) {
      it(`pauses a ${kind} run when the credential is ${trigger} before the next step`, async () => {
        setSystemTime(new Date(NOW));
        const host = `https://${crypto.randomUUID()}.cloud.databricks.com`;
        const rejected = new Set<string>();
        const calls = serveModel(host, rejected);
        const agent = await assistant(durable, () => {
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

    it(`fails a ${kind} run instead of pausing again when the new credential is rejected`, async () => {
      setSystemTime(new Date(NOW));
      const host = `https://${crypto.randomUUID()}.cloud.databricks.com`;
      const rejected = new Set(["Bearer first", "Bearer second"]);
      const calls = serveModel(host, rejected);
      const agent = await assistant(durable, () => {});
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
