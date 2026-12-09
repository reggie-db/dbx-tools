import { afterEach, describe, expect, it } from "bun:test";
import { once } from "node:events";
import { createServer } from "node:http";
import { logger } from "@dbx-tools/shared-core";
import { Mastra } from "@mastra/core/mastra";
import { RequestContext } from "@mastra/core/request-context";
import { InMemoryStore } from "@mastra/core/storage";
import { MastraLanguageModelV2Mock } from "@mastra/core/test-utils/llm-mock";
import { createTool, type Tool } from "@mastra/core/tools";
import { MCPServer, type MastraMCPServerDefinition } from "@mastra/mcp";
import { z } from "zod";
import { buildAgents, registerMCP, type MastraMcpProvider } from "../index.ts";
import { MASTRA_APPLICATION_USER_KEY } from "../src/request-context.ts";

const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  for (const close of cleanups.splice(0).reverse()) await close();
});

async function fixture() {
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
            inputSchema: z.object({ value: z.string() }),
            mcp: { annotations: { readOnlyHint: false, destructiveHint: true } },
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
    expect(Object.keys(await loading).sort()).toEqual(["inventory_read", "inventory_write"]);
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
    expect(Object.keys(a).sort()).toEqual(["native_read", "native_write"]);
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

  it("coalesces discovery for simultaneous turns from the same user", async () => {
    const { tools, request, seen } = await fixture();
    const [first, second] = await Promise.all([
      tools.resolve(request("alice")),
      tools.resolve(request("alice")),
    ]);
    expect(Object.keys(first).sort()).toEqual(["native_read", "native_write"]);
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
