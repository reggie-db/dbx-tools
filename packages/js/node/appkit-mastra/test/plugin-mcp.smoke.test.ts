import { afterEach, describe, expect, it, setSystemTime } from "bun:test";
import { once } from "node:events";
import { createServer } from "node:http";
import { logger } from "@dbx-tools/shared-core";
import { Mastra } from "@mastra/core/mastra";
import {
  MASTRA_RESOURCE_ID_KEY,
  MASTRA_THREAD_ID_KEY,
  RequestContext,
} from "@mastra/core/request-context";
import { InMemoryStore } from "@mastra/core/storage";
import { MastraLanguageModelV2Mock } from "@mastra/core/test-utils/llm-mock";
import { createTool, type Tool, type ToolPayloadTransform } from "@mastra/core/tools";
import { MCPServer, type MastraMCPServerDefinition } from "@mastra/mcp";
import type { UIMessageChunk } from "ai";
import { z } from "zod";
import { buildAgents, registerMCP, type MastraMcpProvider } from "../index.ts";
import { agentChatRoutes } from "../src/chat.ts";
import {
  MASTRA_APPLICATION_USER_KEY,
  MASTRA_MCP_APPROVAL_RUN_KEY,
} from "../src/request-context.ts";

const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  for (const close of cleanups.splice(0).reverse()) await close();
});

async function fixture(grouped = false) {
  const seen: string[] = [];
  const unavailableUsers = new Set<string>();
  const native = new Map<string, MCPServer>();
  let url: URL;
  const listener = createServer((req, res) => {
    const identity = req.headers["x-test-user"];
    if (typeof identity !== "string") {
      res.writeHead(401).end();
      return;
    }
    seen.push(identity);
    if (unavailableUsers.has(identity)) {
      res.writeHead(503).end();
      return;
    }
    let server = native.get(identity);
    if (!server) {
      server = new MCPServer({
        name: "native-service",
        version: "1.0.0",
        tools: {
          read: createTool({
            id: "read",
            description: "Read native data",
            inputSchema: z.object({}),
            mcp: { annotations: { readOnlyHint: true } },
            execute: async () => ({ identity }),
          }),
          write: createTool({
            id: "write",
            description: "Write native data",
            inputSchema: z.object({ value: z.string(), target: z.string().optional() }),
            mcp: { annotations: { readOnlyHint: false, destructiveHint: !grouped } },
            execute: async ({ value }) => ({ identity, value }),
          }),
        },
      });
      native.set(identity, server);
    }
    void server
      .startHTTP({ url, httpPath: "/mcp", req, res })
      .catch(() => res.writeHead(500).end());
  });
  listener.listen(0, "127.0.0.1");
  await once(listener, "listening");
  const address = listener.address();
  if (!address || typeof address === "string") throw new Error("Missing fixture port.");
  url = new URL(`http://127.0.0.1:${address.port}/mcp`);
  cleanups.push(async () => {
    await Promise.all([...native.values()].map((server) => server.close()));
    listener.closeAllConnections();
    await new Promise<void>((done) => listener.close(() => done()));
  });
  const connections: Array<string | null> = [];
  const requireToolApproval: MastraMCPServerDefinition["requireToolApproval"] = ({ annotations }) =>
    annotations?.readOnlyHint !== true;
  const provider: MastraMcpProvider = {
    ...(grouped
      ? {
          mastraMcpApprovalScope: ({
            args,
          }: Parameters<NonNullable<MastraMcpProvider["mastraMcpApprovalScope"]>>[0]) =>
            typeof args.target === "string" ? args.target : undefined,
        }
      : {}),
    async mastraMcpServer(identity) {
      connections.push(identity);
      return {
        url,
        requestInit: { headers: { "x-test-user": identity ?? "local" } },
        requireToolApproval,
      };
    },
  };
  const tools = registerMCP({ getPlugins: () => new Map([["native", provider]]) });
  cleanups.push(tools.shutdown);
  const request = (identity: string | null) => {
    const context = new RequestContext();
    context.set(MASTRA_APPLICATION_USER_KEY, identity);
    return context;
  };
  return { tools, seen, connections, request, provider, unavailableUsers };
}

describe("native Mastra MCP service discovery", () => {
  it("does not grant on a predicate check, and isolates executed approvals by run, caller and resource", async () => {
    const { tools, request } = await fixture(true);
    const alice = request("alice");
    alice.set(MASTRA_THREAD_ID_KEY, "thread");
    alice.set(MASTRA_MCP_APPROVAL_RUN_KEY, "run");
    const native = (await tools.resolve(alice)).native_write as Tool;
    const args = { target: "one", value: "first" };
    const needsApproval = (input: { target?: string; value: string } = args, context = alice) =>
      native.needsApprovalFn!(input, { requestContext: Object.fromEntries(context.entries()) });
    expect(await needsApproval()).toBe(true);
    expect(await needsApproval()).toBe(true);
    const hook = tools.approvalHooks(alice);
    // Native hooks only run after the gate. An execution failure cannot grant reuse.
    await hook.afterToolCall?.({
      toolName: native.id,
      input: args,
      context: {},
      error: new Error("failed"),
    });
    expect(await needsApproval()).toBe(true);
    await hook.afterToolCall?.({
      toolName: native.id,
      input: args,
      context: {},
      output: { isError: true },
    });
    expect(await needsApproval()).toBe(true);
    await hook.afterToolCall?.({ toolName: native.id, input: args, context: {} });
    expect(await needsApproval({ ...args, value: "second" })).toBe(false);
    expect(await needsApproval({ ...args, target: "two" })).toBe(true);
    expect(await needsApproval({ value: "implicit" })).toBe(true);
    for (const [key, value] of [
      [MASTRA_APPLICATION_USER_KEY, "bob"],
      [MASTRA_THREAD_ID_KEY, "another-thread"],
      [MASTRA_MCP_APPROVAL_RUN_KEY, "another-run"],
    ]) {
      const other = new RequestContext(alice.entries());
      other.set(key, value);
      expect(await needsApproval(args, other)).toBe(true);
    }
  });

  it("runs only the non-destructive writes a provider allows, even after its catalog expires", async () => {
    for (const grouped of [true, false]) {
      const { tools, request, provider } = await fixture(grouped);
      let allowed = true;
      const asked: string[] = [];
      provider.mastraMcpRunsWithoutApproval = ({ name }) => {
        asked.push(name);
        return allowed;
      };
      delete provider.mastraMcpApprovalScope;
      const alice = request("alice");
      const native = (await tools.resolve(alice)).native_write as Tool;
      const needsApproval = () =>
        native.needsApprovalFn!(
          { value: "write" },
          { requestContext: Object.fromEntries(alice.entries()) },
        );
      // `grouped` fixtures declare the write non-destructive; the others are destructive.
      expect(await needsApproval()).toBe(!grouped);
      setSystemTime(new Date(Date.now() + 10 * 60_000));
      try {
        expect(await needsApproval()).toBe(!grouped);
      } finally {
        setSystemTime();
      }
      allowed = false;
      expect(await needsApproval()).toBe(true);
      expect(asked.every((name) => name === "write")).toBe(true);
      expect(asked.length).toBe(grouped ? 3 : 0);
    }
  });

  it("keeps destructive tools individually gated even when the provider offers a group", async () => {
    const { tools, request, provider } = await fixture();
    provider.mastraMcpApprovalScope = () => "same-resource";
    const alice = request("alice");
    alice.set(MASTRA_THREAD_ID_KEY, "thread");
    alice.set(MASTRA_MCP_APPROVAL_RUN_KEY, "run");
    const native = (await tools.resolve(alice)).native_write as Tool;
    const input = { value: "write" };
    await tools.approvalHooks(alice).afterToolCall?.({
      toolName: native.id,
      input,
      context: {},
    });
    expect(
      await native.needsApprovalFn!(input, {
        requestContext: Object.fromEntries(alice.entries()),
      }),
    ).toBe(true);
  });

  it("fails closed when optional scope bookkeeping fails after a successful write", async () => {
    const { tools, request, provider } = await fixture(true);
    const context = request("alice");
    context.set(MASTRA_THREAD_ID_KEY, "thread");
    context.set(MASTRA_MCP_APPROVAL_RUN_KEY, "run");
    const native = (await tools.resolve(context)).native_write as Tool;
    const input = { target: "one", value: "saved" };
    provider.mastraMcpApprovalScope = () => {
      throw new Error("Scope unavailable");
    };
    await tools.approvalHooks(context).afterToolCall?.({
      toolName: native.id,
      input,
      context: {},
      output: { saved: true },
    });
    expect(
      await native.needsApprovalFn!(input, {
        requestContext: Object.fromEntries(context.entries()),
      }),
    ).toBe(true);
  });

  it.each([
    [false, true],
    [true, true],
    [false, false],
    [true, false],
  ])(
    "scopes approvals through fresh HTTP requests (durable: %s, first approved: %s)",
    async (backgroundTurns, firstApproved) => {
      const { provider, request } = await fixture(true);
      let step = 0;
      const model = new MastraLanguageModelV2Mock({
        doStream: async () => {
          const current = ++step;
          return {
            stream: new ReadableStream({
              start(controller) {
                controller.enqueue({ type: "stream-start", warnings: [] });
                if (current <= 3) {
                  controller.enqueue({
                    type: "tool-call",
                    toolCallId: `write-${current}`,
                    toolName: "native_write",
                    input: JSON.stringify({
                      value: `write ${current}`,
                      target: current === 3 ? "two" : "one",
                    }),
                  });
                } else {
                  controller.enqueue({ type: "text-start", id: "answer" });
                  controller.enqueue({ type: "text-delta", id: "answer", delta: "Saved." });
                  controller.enqueue({ type: "text-end", id: "answer" });
                }
                controller.enqueue({
                  type: "finish",
                  finishReason: current <= 3 ? "tool-calls" : "stop",
                  usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
                });
                controller.close();
              },
            }),
          };
        },
      });
      const built = await buildAgents({
        config: {
          backgroundTurns,
          agentMaxStepsCheck: false,
          styleInstructions: false,
          codeMode: false,
          genieOne: false,
          agents: { default: { model, instructions: "Edit.", workspace: () => undefined } },
        },
        context: { getPlugins: () => new Map([["native", provider]]) },
        log: logger("test/grouped-approval"),
      });
      cleanups.push(built.disconnectMcpClients);
      const mastra = new Mastra({
        agents: built.agents,
        storage: new InMemoryStore(),
        logger: false,
      });
      let runId = crypto.randomUUID();
      const route = agentChatRoutes({ followUpSuggestions: false }).find(
        (candidate) => candidate.method === "POST",
      );
      if (!route || !("handler" in route)) throw new Error("Missing chat route");
      const tokens: unknown[] = [];
      const send = async (toolCallId?: string, approved = true) => {
        const requestContext = request("alice");
        requestContext.set(MASTRA_THREAD_ID_KEY, "thread");
        requestContext.set(MASTRA_RESOURCE_ID_KEY, "alice");
        const response = (await route.handler(
          {
            get: (key: string) =>
              key === "mastra" ? mastra : key === "requestContext" ? requestContext : undefined,
            req: {
              json: async () => ({
                runId,
                closeOnSuspend: true,
                messages: toolCallId
                  ? []
                  : [
                      {
                        id: "request",
                        role: "user",
                        parts: [{ type: "text", text: "Edit two resources." }],
                      },
                    ],
                ...(toolCallId ? { toolCallId, resumeData: { approved } } : {}),
              }),
              param: () => "default",
              query: () => undefined,
              raw: new Request("http://localhost/chat/default"),
            },
          } as never,
          async () => {},
        )) as Response;
        const text = await response.text();
        const chunks = text
          .split("\n")
          .filter((line) => line.startsWith("data: ") && !line.includes("[DONE]"))
          .map((line) => JSON.parse(line.slice(6)) as UIMessageChunk);
        expect(chunks.filter((chunk) => chunk.type === "error")).toEqual([]);
        tokens.push(requestContext.get(MASTRA_MCP_APPROVAL_RUN_KEY));
        return chunks;
      };
      let result = await send();
      const approvals: string[] = [];
      for (;;) {
        const pending = result.filter((chunk) => chunk.type === "tool-approval-request").at(-1);
        if (!pending) break;
        approvals.push(pending.toolCallId);
        expect(approvals.length).toBeLessThanOrEqual(3);
        result = await send(pending.toolCallId, approvals.length === 1 ? firstApproved : true);
      }
      expect(approvals).toEqual(
        firstApproved ? ["write-1", "write-3"] : ["write-1", "write-2", "write-3"],
      );
      expect(step).toBe(4);
      expect(typeof tokens[0]).toBe("string");
      expect(tokens[0]).not.toBe(runId);
      expect(tokens.every((token) => token === tokens[0])).toBe(true);
      step = 0;
      runId = crypto.randomUUID();
      const nextTurn = await send();
      expect(nextTurn.some((chunk) => chunk.type === "tool-approval-request")).toBe(true);
      expect(tokens.at(-1)).not.toBe(tokens[0]);
    },
  );

  it.each(["readiness", "discovery"] as const)(
    "fails a durable turn before the model when MCP %s fails, then recovers",
    async (failure) => {
      const { provider, request, unavailableUsers } = await fixture();
      let unavailable = true;
      if (failure === "discovery") unavailableUsers.add("alice");
      let modelSteps = 0;
      const failing: MastraMcpProvider = {
        mastraMcpServer(identity) {
          if (unavailable && failure === "readiness") throw new Error("Service unavailable.");
          return provider.mastraMcpServer(identity);
        },
      };
      const model = new MastraLanguageModelV2Mock({
        doStream: async () => {
          modelSteps++;
          return {
            stream: new ReadableStream({
              start(controller) {
                controller.enqueue({ type: "stream-start", warnings: [] });
                controller.enqueue({ type: "text-start", id: "answer" });
                controller.enqueue({ type: "text-delta", id: "answer", delta: "Ready." });
                controller.enqueue({ type: "text-end", id: "answer" });
                controller.enqueue({
                  type: "finish",
                  finishReason: "stop",
                  usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
                });
                controller.close();
              },
            }),
          };
        },
      });
      const built = await buildAgents({
        config: {
          agentMaxStepsCheck: false,
          styleInstructions: false,
          codeMode: false,
          genieOne: false,
          agents: { default: { model, instructions: "Read.", workspace: () => undefined } },
        },
        context: { getPlugins: () => new Map([["inventory", failing]]) },
        log: logger("test/durable-mcp"),
      });
      cleanups.push(built.disconnectMcpClients);
      const mastra = new Mastra({
        agents: built.agents,
        storage: new InMemoryStore(),
        logger: false,
      });
      const agent = mastra.getAgent("default");
      await expect(
        agent.stream("Read native data.", { requestContext: request("alice") }),
      ).rejects.toThrow();
      expect(modelSteps).toBe(0);
      unavailable = false;
      unavailableUsers.delete("alice");
      const result = await agent.stream("Read native data.", {
        requestContext: request("alice"),
      });
      for await (const chunk of result.fullStream) {
        expect(chunk.type).not.toBe("error");
      }
      expect(modelSteps).toBe(1);
    },
  );

  it("waits for the provider's readiness loader before any MCP discovery", async () => {
    const { provider, request, seen } = await fixture();
    const entered = Promise.withResolvers<void>();
    const ready = Promise.withResolvers<void>();
    const delayed: MastraMcpProvider = {
      async mastraMcpServer(identity) {
        entered.resolve();
        await ready.promise;
        return provider.mastraMcpServer(identity);
      },
    };
    const tools = registerMCP({ getPlugins: () => new Map([["inventory", delayed]]) });
    cleanups.push(tools.shutdown);
    expect(seen).toHaveLength(0);
    const loading = tools.resolve(request("alice"));
    await entered.promise;
    expect(seen).toHaveLength(0);
    ready.resolve();
    expect(Object.keys(await loading).sort()).toEqual([
      "inventory_read",
      "inventory_write",
      "mcp_list_skills",
      "mcp_read_skill",
    ]);
  });

  it("rejects partial catalogs and retries failed discovery across unrelated providers", async () => {
    const { provider, request, unavailableUsers } = await fixture();
    const calendar: MastraMcpProvider = {
      mastraMcpServer: () => provider.mastraMcpServer("offline"),
    };
    const tools = registerMCP({
      getPlugins: () =>
        new Map([
          ["inventory", provider],
          ["calendar", calendar],
        ]),
    });
    cleanups.push(tools.shutdown);
    unavailableUsers.add("offline");
    await expect(tools.resolve(request("alice"))).rejects.toThrow("MCP discovery failed: calendar");
    unavailableUsers.delete("offline");
    expect(Object.keys(await tools.resolve(request("alice"))).sort()).toEqual([
      "calendar_read",
      "calendar_write",
      "inventory_read",
      "inventory_write",
      "mcp_list_skills",
      "mcp_read_skill",
    ]);
  });

  it("does not discover tools when shutdown happens during a provider load", async () => {
    const { provider, request, seen } = await fixture();
    const entered = Promise.withResolvers<void>();
    const ready = Promise.withResolvers<void>();
    const delayed: MastraMcpProvider = {
      async mastraMcpServer(identity) {
        entered.resolve();
        await ready.promise;
        return provider.mastraMcpServer(identity);
      },
    };
    const tools = registerMCP({ getPlugins: () => new Map([["inventory", delayed]]) });
    cleanups.push(tools.shutdown);
    const loading = tools.resolve(request("alice"));
    await entered.promise;
    await tools.shutdown();
    ready.resolve();
    await expect(loading).rejects.toThrow("shutting down");
    expect(seen).toHaveLength(0);
  });

  it("discovers every native tool, retains approval hints, and isolates simultaneous identities", async () => {
    const { tools, connections, request, seen } = await fixture();
    const alice = request("alice");
    const bob = request("bob");
    const [a, b] = await Promise.all([tools.resolve(alice), tools.resolve(bob)]);
    expect(Object.keys(a).sort()).toEqual([
      "mcp_list_skills",
      "mcp_read_skill",
      "native_read",
      "native_write",
    ]);
    expect((a.native_write as Tool).requireApproval).toBe(true);
    expect((a.native_write as Tool).mcp?.annotations?.destructiveHint).toBe(true);
    expect(await (a.native_read as Tool).execute?.({}, { requestContext: alice })).toMatchObject({
      content: [{ type: "text", text: JSON.stringify({ identity: "alice" }) }],
    });
    expect(await (b.native_read as Tool).execute?.({}, { requestContext: bob })).toMatchObject({
      content: [{ type: "text", text: JSON.stringify({ identity: "bob" }) }],
    });
    const requestsAfterDiscovery = seen.length;
    expect(Object.keys(await tools.resolve(alice)).sort()).toEqual(Object.keys(a).sort());
    expect(Object.keys(await tools.resolve(request("alice"))).sort()).toEqual(
      Object.keys(a).sort(),
    );
    expect(seen).toHaveLength(requestsAfterDiscovery);
    expect(connections).toContain("alice");
    expect(connections).toContain("bob");
    expect(seen).toContain("alice");
    expect(seen).toContain("bob");
    expect(Object.keys(await tools.resolve(request("alice"))).sort()).toEqual(
      Object.keys(a).sort(),
    );
  });

  it("requires trusted request identity, reuses the native cache per user, and stops on shutdown", async () => {
    const { tools, connections, request, seen } = await fixture();
    expect(await tools.resolve(new RequestContext())).toEqual({});
    expect(connections).toHaveLength(0);
    const local = request(null);
    expect(Object.keys(await tools.resolve(local))).toContain("native_read");
    const requestsAfterDiscovery = seen.length;
    expect(Object.keys(await tools.resolve(request(null)))).toContain("native_read");
    expect(seen).toHaveLength(requestsAfterDiscovery);
    await tools.shutdown();
    await expect(tools.resolve(local)).rejects.toThrow("shutting down");
  });

  it("attaches a provider's native payload transform only to the tools it selects", async () => {
    const { provider, request } = await fixture();
    const transform: ToolPayloadTransform = {
      display: { input: () => ({ summary: "write" }) },
      transcript: { input: () => ({ summary: "write" }) },
    };
    const definitions: string[] = [];
    const summarized: MastraMcpProvider = {
      mastraMcpServer: (identity) => provider.mastraMcpServer(identity),
      mastraMcpToolTransform(definition) {
        definitions.push(definition.name);
        return definition.annotations?.readOnlyHint === false ? transform : undefined;
      },
    };
    const tools = registerMCP({
      getPlugins: () =>
        new Map([
          ["inventory", summarized],
          ["calendar", provider],
        ]),
    });
    cleanups.push(tools.shutdown);
    const alice = request("alice");
    const resolved = await tools.resolve(alice);
    const write = resolved.inventory_write as Tool;

    expect(definitions.sort()).toEqual(["read", "write"]);
    expect(write.transform).toBe(transform);
    expect((resolved.inventory_read as Tool).transform).toBeUndefined();
    expect((resolved.calendar_write as Tool).transform).toBeUndefined();
    expect((resolved.calendar_read as Tool).transform).toBeUndefined();
    expect((resolved.mcp_read_skill as Tool).transform).toBeUndefined();
    // Native identity, approval policy, annotations and execution are untouched.
    expect(write.id).toBe("inventory_write");
    expect(write.requireApproval).toBe(true);
    expect(write.mcp?.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true });
    expect(write.mcpMetadata?.serverName).toBe("inventory");
    expect(
      await write.execute?.({ value: "complete raw value" }, { requestContext: alice }),
    ).toMatchObject({
      content: [
        {
          type: "text",
          text: JSON.stringify({ identity: "alice", value: "complete raw value" }),
        },
      ],
    });
    // A later resolve rebuilds the tools and reattaches the transform.
    const again = await tools.resolve(request("alice"));
    expect(again.inventory_write).not.toBe(write);
    expect((again.inventory_write as Tool).transform).toBe(transform);
  });

  it("coalesces discovery for simultaneous turns from the same user", async () => {
    const { tools, request, seen } = await fixture();
    const [first, second] = await Promise.all([
      tools.resolve(request("alice")),
      tools.resolve(request("alice")),
    ]);
    expect(Object.keys(first).sort()).toEqual([
      "mcp_list_skills",
      "mcp_read_skill",
      "native_read",
      "native_write",
    ]);
    expect(Object.keys(second).sort()).toEqual(Object.keys(first).sort());
    const requestsAfterDiscovery = seen.length;
    await tools.resolve(request("alice"));
    expect(seen).toHaveLength(requestsAfterDiscovery);
    expect(
      await (second.native_read as Tool).execute?.({}, { requestContext: request("alice") }),
    ).toMatchObject({
      content: [{ type: "text", text: JSON.stringify({ identity: "alice" }) }],
    });
  });

  it.each([false, true])(
    "resolves two native turns with cached discovery (backgroundTurns: %s)",
    async (backgroundTurns) => {
      const { provider, request, seen } = await fixture();
      let modelSteps = 0;
      const model = new MastraLanguageModelV2Mock({
        doStream: async () => {
          modelSteps++;
          const callTool = modelSteps % 2 === 1;
          return {
            stream: new ReadableStream({
              start(controller) {
                controller.enqueue({ type: "stream-start", warnings: [] });
                if (callTool) {
                  controller.enqueue({
                    type: "tool-call",
                    toolCallId: `read-${modelSteps}`,
                    toolName: "native_read",
                    input: "{}",
                  });
                } else {
                  controller.enqueue({ type: "text-start", id: "answer" });
                  controller.enqueue({ type: "text-delta", id: "answer", delta: "Read complete." });
                  controller.enqueue({ type: "text-end", id: "answer" });
                }
                controller.enqueue({
                  type: "finish",
                  finishReason: callTool ? "tool-calls" : "stop",
                  usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
                });
                controller.close();
              },
            }),
          };
        },
      });
      const built = await buildAgents({
        config: {
          backgroundTurns,
          agentMaxStepsCheck: false,
          styleInstructions: false,
          codeMode: false,
          genieOne: false,
          agents: {
            default: { model, instructions: "Read.", workspace: () => undefined },
            isolated: {
              model,
              instructions: "No ambient tools.",
              ambientTools: false,
              workspace: () => undefined,
            },
          },
        },
        context: { getPlugins: () => new Map([["native", provider]]) },
        log: logger("test/native-mcp"),
      });
      cleanups.push(built.disconnectMcpClients);
      expect(seen).toHaveLength(0);
      const mastra = new Mastra({
        agents: built.agents,
        storage: new InMemoryStore(),
        logger: false,
      });
      const agent = mastra.getAgent("default");
      expect(
        (await mastra.getAgent("isolated").listTools({ requestContext: request("alice") }))
          .native_read,
      ).toBeUndefined();
      let firstTurnRequests = 0;
      for (let turn = 0; turn < 2; turn++) {
        const result = await agent.stream("Read native data.", {
          requestContext: request("alice"),
        });
        for await (const chunk of result.fullStream) {
          expect(chunk.type).not.toBe("error");
        }
        if (turn === 0) firstTurnRequests = seen.length;
        else expect(seen.length - firstTurnRequests).toBe(1);
      }
      expect(modelSteps).toBe(4);
    },
  );
});
