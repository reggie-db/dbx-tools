import { afterEach, describe, expect, it } from "bun:test";
import { once } from "node:events";
import { createServer } from "node:http";
import { logger } from "@dbx-tools/shared-core";
import { Mastra } from "@mastra/core/mastra";
import { RequestContext } from "@mastra/core/request-context";
import { MastraLanguageModelV2Mock } from "@mastra/core/test-utils/llm-mock";
import { createTool, type Tool } from "@mastra/core/tools";
import { MCPServer, type MastraMCPServerDefinition } from "@mastra/mcp";
import { z } from "zod";
import { buildAgents } from "../index.ts";
import { registerMCP } from "../src/_plugin-mcp.ts";
import type { MastraMcpProvider } from "../src/mcp.ts";
import { MASTRA_APPLICATION_USER_KEY } from "../src/request-context.ts";

const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  for (const close of cleanups.splice(0).reverse()) await close();
});

async function fixture() {
  const seen: string[] = [];
  const native = new Map<string, MCPServer>();
  let url: URL;
  const listener = createServer((req, res) => {
    const identity = req.headers["x-test-user"];
    if (typeof identity !== "string") {
      res.writeHead(401).end();
      return;
    }
    seen.push(identity);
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
  return { tools, seen, connections, request, provider };
}

describe("native Mastra MCP service discovery", () => {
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

  it("resolves through the native agent on two turns without eager discovery or repeated handshakes", async () => {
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
        backgroundTurns: false,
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
    const mastra = new Mastra({ agents: built.agents, logger: false });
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
  });
});
