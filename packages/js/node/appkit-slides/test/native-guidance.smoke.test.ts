import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { it } from "node:test";
import {
  buildAgents,
  registerMCP,
  MASTRA_APPLICATION_USER_KEY,
  type MastraMcpProvider,
} from "@dbx-tools/appkit-mastra";
import { logger } from "@dbx-tools/shared-core";
import { RequestContext } from "@mastra/core/request-context";
import { MastraLanguageModelV2Mock } from "@mastra/core/test-utils/llm-mock";
import { createTool, type Tool } from "@mastra/core/tools";
import { MCPServer } from "@mastra/mcp";
import { SlidesPlugin, SLIDES_MCP_INSTRUCTIONS_MAX_LENGTH } from "../index.ts";
import { nativeInput } from "./fixtures/native-contract.ts";

it("preserves complete native guidance on cold discovery, warm hydration and deferred model messages", async () => {
  const instructions = (
    await readFile(new URL("./fixtures/native-instructions.txt", import.meta.url), "utf8")
  ).trim();
  assert.ok(instructions.length > 512);
  assert.ok(instructions.length <= SLIDES_MCP_INSTRUCTIONS_MAX_LENGTH);
  const server = new MCPServer({
    name: "slides-fixture",
    version: "1",
    instructions,
    tools: {
      deck_get_info: createTool({
        id: "deck_get_info",
        description: "Read the bound native deck.",
        inputSchema: nativeInput("deck_get_info"),
        execute: async () => ({ id: "neutral", revision: 3 }),
      }),
    },
  });
  let url: URL;
  let requests = 0;
  const listener = createServer((req, res) => {
    requests++;
    void server
      .startHTTP({ url, httpPath: "/mcp", req, res })
      .catch(() => res.writeHead(500).end());
  });
  listener.listen(0, "127.0.0.1");
  await once(listener, "listening");
  const address = listener.address();
  assert.ok(address && typeof address !== "string");
  url = new URL(`http://127.0.0.1:${address.port}/mcp`);
  const plugin = new SlidesPlugin({
    serviceUrl: new URL(url.origin),
    mcpUrl: url,
    agentTools: true,
  });
  const context = { getPlugins: () => new Map([["slides", plugin as MastraMcpProvider]]) };
  const registration = registerMCP(context);
  const requestContext = new RequestContext();
  // Trusted application identity, not a durable resource id.
  requestContext.set(MASTRA_APPLICATION_USER_KEY, null);
  const selected = await plugin.mastraMcpServer(null);
  assert.equal(selected?.instructionsMaxLength, SLIDES_MCP_INSTRUCTIONS_MAX_LENGTH);
  assert.equal(selected?.forwardInstructions, true);
  let closeAgent: (() => Promise<void>) | undefined;
  try {
    const cold = await registration.resolve(requestContext);
    const afterCold = requests;
    const warm = await registration.resolve(requestContext);
    assert.equal(requests, afterCold);
    for (const tools of [cold, warm]) {
      const tool = tools.slides_deck_get_info as Tool;
      assert.equal(tool.mcpMetadata?.serverInstructions, instructions);
      assert.equal(tool.mcpMetadata?.instructionsMaxLength, SLIDES_MCP_INSTRUCTIONS_MAX_LENGTH);
    }
    const prompts: string[] = [];
    const model = new MastraLanguageModelV2Mock({
      doStream: async (args) => {
        prompts.push(JSON.stringify(args.prompt));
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
        backgroundTurns: false,
        codeMode: "quickjs",
        agentMaxStepsCheck: false,
        styleInstructions: false,
        workspaceSkills: false,
        genieOne: false,
        agents: { author: { model, instructions: "Read slides.", workspace: () => undefined } },
      },
      context,
      log: logger("test/native-slides-guidance"),
    });
    closeAgent = built.disconnectMcpClients;
    for (let turn = 0; turn < 2; turn++) {
      const result = await built.agents.author!.stream("Read the deck.", { requestContext });
      await result.consumeStream();
    }
    assert.equal(prompts.length, 2);
    for (const prompt of prompts) {
      assert.ok(
        prompt.includes(instructions),
        "Native model messages retain the entire owner guidance",
      );
      assert.match(prompt, /slides_deck_get_info/);
    }
  } finally {
    await closeAgent?.();
    await registration.shutdown();
    await server.close();
    listener.closeAllConnections();
    await new Promise<void>((done) => listener.close(() => done()));
  }
});
