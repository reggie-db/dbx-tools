/** Published registration against native MCP Skills extension servers. */
import { afterEach, describe, expect, it, spyOn } from "bun:test";
import { once } from "node:events";
import { createServer } from "node:http";
import { logger } from "@dbx-tools/shared-core";
import { Mastra } from "@mastra/core/mastra";
import { RequestContext } from "@mastra/core/request-context";
import { InMemoryStore } from "@mastra/core/storage";
import { MastraLanguageModelV2Mock } from "@mastra/core/test-utils/llm-mock";
import { isValidationError, type Tool, type ValidationError } from "@mastra/core/tools";
import { MCPServer, type MCPServerSkills } from "@mastra/mcp";
import { SKILLS_GET_METHOD, SKILLS_LIST_METHOD } from "@modelcontextprotocol/core/ext/skills";
import { buildAgents, registerMCP, type MastraMcpProvider } from "../index.ts";
import type { createMcpSkillTools } from "../src/_mcp-skills.ts";
import { MASTRA_APPLICATION_USER_KEY } from "../src/request-context.ts";

type SkillTools = ReturnType<typeof createMcpSkillTools>;
type SkillResult<Name extends keyof SkillTools> = Exclude<
  Awaited<ReturnType<NonNullable<SkillTools[Name]["execute"]>>>,
  ValidationError | void
>;
const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

async function fixture(secondProvider = false) {
  const methods: string[] = [];
  const servers = new Map<string, MCPServer>();
  const failing = new Set<string>();
  const transport = { corrupt: false };
  let url: URL;
  const listener = createServer((req, res) => {
    const identity = String(req.headers["x-test-user"]);
    if (failing.has(identity)) {
      res.writeHead(503).end();
      return;
    }
    let server = servers.get(identity);
    if (!server) {
      const tree = {
        "authoring/SKILL.md":
          `---\nname: authoring\ndescription: Author ${identity} documents\nlicense: read-only-metadata\n---\n` +
          `Instructions for ${identity}. Read references/guide.md as needed.`,
        "authoring/references/guide.md": `Reference for ${identity}.`,
        "authoring/assets/image.bin": new Uint8Array([0, 255, 23]),
      };
      const dynamic: MCPServerSkills = {
        source: {
          list: async () => ({
            skills: [
              {
                uri: "skill://dynamic/SKILL.md",
                frontmatter: { name: "dynamic", description: "Dynamic instructions" },
                resources: "dynamic",
              },
            ],
          }),
          get: async (uri) => ({
            uri,
            frontmatter: { name: "dynamic", description: "Dynamic instructions" },
            resources: "dynamic",
          }),
          read: async () => ({
            text: "---\nname: dynamic\ndescription: Dynamic instructions\n---\nLive content",
            mimeType: "text/markdown",
          }),
        },
      };
      server = new MCPServer({
        name: "skills-fixture",
        version: "1",
        tools: {},
        ...(identity === "unsupported"
          ? {}
          : { skills: identity === "dynamic" ? dynamic : { files: tree } }),
      });
      servers.set(identity, server);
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
    await Promise.all([...servers.values()].map((server) => server.close()));
    listener.closeAllConnections();
    await new Promise<void>((done) => listener.close(() => done()));
  });
  const nativeFetch = globalThis.fetch;
  const observed = spyOn(globalThis, "fetch").mockImplementation(
    Object.assign(
      async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
        const request =
          input instanceof Request ? new Request(input, init) : new Request(String(input), init);
        let method: string | undefined;
        if (request.url === url.href && request.method === "POST") {
          const body = JSON.parse(await request.clone().text());
          method = body.method;
          if (body.method) methods.push(body.method);
        }
        const response = await nativeFetch(input, init);
        if (transport.corrupt && method === "resources/read") {
          const headers = new Headers(response.headers);
          headers.delete("content-length");
          return new Response(
            (await response.text()).replaceAll("Reference for alice.", "Changed bytes."),
            { status: response.status, headers },
          );
        }
        return response;
      },
      { preconnect: nativeFetch.preconnect },
    ),
  );
  cleanups.push(async () => observed.mockRestore());
  const provider: MastraMcpProvider = {
    async mastraMcpServer(identity) {
      return {
        url,
        requestInit: { headers: { "x-test-user": identity ?? "local" } },
      };
    },
  };
  const context = {
    getPlugins: () =>
      new Map<string, MastraMcpProvider>([
        ["documents", provider],
        ...(secondProvider
          ? ([["other", { mastraMcpServer: () => provider.mastraMcpServer("bob") }]] as const)
          : []),
      ]),
  };
  const registration = registerMCP(context);
  cleanups.push(registration.shutdown);
  const request = (identity: string | null) => {
    const context = new RequestContext();
    context.set(MASTRA_APPLICATION_USER_KEY, identity);
    return context;
  };
  const call = async <Name extends keyof SkillTools>(
    name: Name,
    args: Parameters<NonNullable<SkillTools[Name]["execute"]>>[0],
    identity = "alice",
  ) => {
    const context = request(identity);
    const tools = await registration.resolve(context);
    const tool = tools[name] as Tool<unknown, SkillResult<Name>>;
    if (!tool?.execute) throw new Error(`Missing tool ${name}`);
    const result = await tool.execute(args, { requestContext: context } as never);
    if (!result || isValidationError(result)) throw new Error("Invalid skill tool result.");
    return result;
  };
  return { registration, methods, transport, failing, context, request, call };
}

describe("standard MCP skills", () => {
  it("keeps registration and readiness free of skill calls and loads only selected resources", async () => {
    const test = await fixture();
    expect(test.methods).toEqual([]);
    await test.registration.resolve(test.request("alice"));
    expect(test.methods).not.toContain(SKILLS_LIST_METHOD);
    expect(test.methods).not.toContain("resources/read");
    const listing = await test.call("mcp_list_skills", {});
    expect(listing.complete).toBe(true);
    const skill = listing.servers.documents![0]!;
    expect(skill.frontmatter.name).toBe("authoring");
    expect(JSON.stringify(listing)).not.toContain("Instructions for");
    expect(skill.frontmatter).not.toHaveProperty("license");
    expect(skill).not.toHaveProperty("resources");
    expect(test.methods).toContain(SKILLS_LIST_METHOD);
    expect(test.methods).not.toContain("resources/read");
    const entrypoint = await test.call("mcp_read_skill", {
      serverName: "documents",
      uri: skill.uri,
    });
    expect(entrypoint.file.verified).toBe(true);
    expect(entrypoint.file.frontmatter).toHaveProperty("license", "read-only-metadata");
    expect(entrypoint.file).toHaveProperty(
      "text",
      expect.stringContaining("Instructions for alice"),
    );
    expect(test.methods).toContain(SKILLS_GET_METHOD);
    const reference = await test.call("mcp_read_skill", {
      serverName: "documents",
      uri: skill.uri,
      ref: "references/guide.md",
    });
    expect(reference.file).toHaveProperty("text", "Reference for alice.");
    const binary = await test.call("mcp_read_skill", {
      serverName: "documents",
      uri: skill.uri,
      ref: "assets/image.bin",
    });
    expect(binary.file).toHaveProperty("blob", Buffer.from([0, 255, 23]).toString("base64"));
    expect(binary.file.verified).toBe(true);
    expect(test.methods).not.toContain("tools/call");
  });

  it("preserves native verification failures and rejects unlisted resources", async () => {
    const test = await fixture();
    const listing = await test.call("mcp_list_skills", {});
    const uri = listing.servers.documents![0]!.uri;
    test.transport.corrupt = true;
    await expect(
      test.call("mcp_read_skill", { serverName: "documents", uri, ref: "references/guide.md" }),
    ).rejects.toThrow();
    const reads = test.methods.filter((method) => method === "resources/read").length;
    await expect(
      test.call("mcp_read_skill", { serverName: "documents", uri, ref: "../private.txt" }),
    ).rejects.toThrow();
    expect(test.methods.filter((method) => method === "resources/read")).toHaveLength(reads);
  });

  it("keeps providers and trusted users separate, including executing a previously resolved tool", async () => {
    const test = await fixture();
    const aliceTools = await test.registration.resolve(test.request("alice"));
    const bob = await (aliceTools.mcp_list_skills as Tool).execute!({}, {
      requestContext: test.request("bob"),
    } as never);
    expect(JSON.stringify(bob)).toContain("Author bob documents");
    expect(JSON.stringify(bob)).not.toContain("Author alice documents");
    await expect(
      test.call("mcp_read_skill", {
        serverName: "unconfigured",
        uri: "skill://authoring/SKILL.md",
      }),
    ).rejects.toThrow("not enabled");
    expect(await test.registration.resolve(new RequestContext())).toEqual({});
    await expect((aliceTools.mcp_list_skills as Tool).execute!({}, {} as never)).rejects.toThrow(
      "trusted application context",
    );
    await test.registration.shutdown();
    await expect(test.call("mcp_list_skills", {})).rejects.toThrow("shutting down");
  });

  it("lists unsupported servers without a fallback and reports failed discovery explicitly", async () => {
    const test = await fixture();
    expect((await test.call("mcp_list_skills", {}, "unsupported")).servers.documents).toEqual([]);
    await expect(
      test.call(
        "mcp_read_skill",
        { serverName: "documents", uri: "skill://authoring/SKILL.md" },
        "unsupported",
      ),
    ).rejects.toThrow();
    // Warm tool discovery is cached, but skill operations still contact their provider.
    await test.call("mcp_list_skills", {});
    test.failing.add("alice");
    const failed = await test.call("mcp_list_skills", {});
    expect(failed.complete).toBe(false);
    expect(failed.errors.documents).toBe("MCP skill discovery failed.");
    test.failing.clear();
    expect((await test.call("mcp_list_skills", {})).complete).toBe(true);
  });

  it("preserves the native unverified marker for standard dynamic skills", async () => {
    const test = await fixture();
    const listing = await test.call("mcp_list_skills", {}, "dynamic");
    const result = await test.call(
      "mcp_read_skill",
      { serverName: "documents", uri: listing.servers.documents![0]!.uri },
      "dynamic",
    );
    expect(result.file.verified).toBe(false);
    expect(result.file).toHaveProperty("text", expect.stringContaining("Live content"));
  });

  it("qualifies identical skill names by provider and preserves successful partial listings", async () => {
    const test = await fixture(true);
    const all = await test.call("mcp_list_skills", {});
    expect(all.servers.documents![0]!.frontmatter.name).toBe("authoring");
    expect(all.servers.other![0]!.frontmatter.name).toBe("authoring");
    expect(all.servers.other![0]!.frontmatter.description).toContain("bob");
    test.failing.add("bob");
    const partial = await test.call("mcp_list_skills", {});
    expect(partial.servers.documents).toHaveLength(1);
    expect(partial.servers.other).toBeUndefined();
    expect(partial.errors.other).toBe("MCP skill discovery failed.");
    expect(partial.complete).toBe(false);
  });

  it.each([false, true])(
    "loads deferred skill tools through the native agent execution path (durable: %s)",
    async (backgroundTurns) => {
      const test = await fixture();
      const prompts: string[] = [];
      let step = 0;
      const calls = [
        { toolName: "load_tool", input: { toolNames: ["mcp_list_skills", "mcp_read_skill"] } },
        { toolName: "mcp_list_skills", input: {} },
        {
          toolName: "mcp_read_skill",
          input: { serverName: "documents", uri: "skill://authoring/SKILL.md" },
        },
      ];
      const model = new MastraLanguageModelV2Mock({
        doStream: async (args) => {
          prompts.push(JSON.stringify(args.prompt));
          const call = calls[step++];
          return {
            stream: new ReadableStream({
              start(controller) {
                controller.enqueue({ type: "stream-start", warnings: [] });
                if (call) {
                  controller.enqueue({
                    type: "tool-call",
                    toolCallId: `skill-${step}`,
                    toolName: call.toolName,
                    input: JSON.stringify(call.input),
                  });
                } else {
                  controller.enqueue({ type: "text-start", id: "answer" });
                  controller.enqueue({ type: "text-delta", id: "answer", delta: "Read." });
                  controller.enqueue({ type: "text-end", id: "answer" });
                }
                controller.enqueue({
                  type: "finish",
                  finishReason: call ? "tool-calls" : "stop",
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
          codeMode: "quickjs",
          agentMaxStepsCheck: false,
          styleInstructions: false,
          workspaceSkills: false,
          genieOne: false,
          agents: { author: { model, instructions: "Read skills.", workspace: () => undefined } },
        },
        context: test.context,
        log: logger("test/mcp-skills"),
      });
      cleanups.push(built.disconnectMcpClients);
      const mastra = new Mastra({
        agents: built.agents,
        storage: new InMemoryStore(),
        logger: false,
      });
      expect(test.methods).toEqual([]);
      const result = await mastra.getAgent("author").stream("Read the authoring skill.", {
        requestContext: test.request("alice"),
      });
      for await (const chunk of result.fullStream) expect(chunk.type).not.toBe("error");
      expect(step).toBe(4);
      expect(prompts[0]).toContain("mcp_list_skills");
      expect(prompts[0]).toContain("mcp_read_skill");
      expect(prompts[0]).toContain("provider-specific list, get, or read compatibility aliases");
      expect(prompts.slice(0, 3).join("")).not.toContain("Instructions for alice");
      expect(prompts[3]).toContain("Instructions for alice");
      expect(test.methods).toContain(SKILLS_LIST_METHOD);
      expect(test.methods).toContain(SKILLS_GET_METHOD);
      expect(test.methods.filter((method) => method === "resources/read")).toHaveLength(1);
    },
  );
});
