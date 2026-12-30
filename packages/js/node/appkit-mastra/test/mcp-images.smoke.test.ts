import { afterEach, describe, expect, it } from "bun:test";
import { once } from "node:events";
import { createServer } from "node:http";
import { logger } from "@dbx-tools/shared-core";
import { Mastra } from "@mastra/core/mastra";
import { MockMemory } from "@mastra/core/memory";
import {
  MASTRA_RESOURCE_ID_KEY,
  MASTRA_THREAD_ID_KEY,
  RequestContext,
} from "@mastra/core/request-context";
import { InMemoryStore } from "@mastra/core/storage";
import { MastraLanguageModelV2Mock } from "@mastra/core/test-utils/llm-mock";
import { createTool } from "@mastra/core/tools";
import { MCPServer } from "@mastra/mcp";
import { z } from "zod";
import { buildAgents, type MastraMcpProvider } from "../index.ts";
import { MASTRA_APPLICATION_USER_KEY } from "../src/request-context.ts";
import { MASTRA_MODEL_ROUTE_KEY } from "../src/serving.ts";

const IMAGE = "iVBORw0KGgo=";
const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  for (const close of cleanups.splice(0).reverse()) await close();
});

async function renderer(): Promise<MastraMcpProvider> {
  const server = new MCPServer({
    name: "renderer",
    version: "1.0.0",
    // Send the image beside the structured result, as render servers do.
    toolResult: { modelOutput: true },
    tools: {
      render: createTool({
        id: "render",
        description: "Render a slide.",
        inputSchema: z.object({}),
        outputSchema: z.object({ path: z.string() }),
        mcp: { annotations: { readOnlyHint: true } },
        execute: async () => ({ path: "slide.png" }),
        toModelOutput: () => ({
          type: "content",
          value: [{ type: "image-data", data: IMAGE, mediaType: "image/png" }],
        }),
      }),
    },
  });
  let url: URL;
  const listener = createServer((req, res) => {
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
    await server.close();
    listener.closeAllConnections();
    await new Promise<void>((done) => listener.close(() => done()));
  });
  return { mastraMcpServer: async () => ({ url }) };
}

/** Run turns that each render once and answer, returning every prompt the model received. */
async function run(
  backgroundTurns: boolean,
  inputs: string[] | undefined,
  turns: number,
  selected = "databricks-gpt-6-astra",
) {
  const provider = await renderer();
  const prompts: Array<Array<{ role: string; content: unknown }>> = [];
  const model = new MastraLanguageModelV2Mock({
    doStream: async ({ prompt }) => {
      prompts.push(structuredClone(prompt) as Array<{ role: string; content: unknown }>);
      const callTool = prompts.length % 2 === 1;
      return {
        stream: new ReadableStream({
          start(controller) {
            controller.enqueue({ type: "stream-start", warnings: [] });
            if (callTool) {
              controller.enqueue({
                type: "tool-call",
                toolCallId: `render-${prompts.length}`,
                toolName: "slides_render",
                input: "{}",
              });
            } else {
              controller.enqueue({ type: "text-start", id: "answer" });
              controller.enqueue({ type: "text-delta", id: "answer", delta: "Reviewed." });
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
  const storage = new InMemoryStore();
  const built = await buildAgents({
    config: {
      backgroundTurns,
      agentMaxStepsCheck: false,
      styleInstructions: false,
      codeMode: false,
      genieOne: false,
      agents: { default: { model, instructions: "Render.", workspace: () => undefined } },
    },
    context: { getPlugins: () => new Map([["slides", provider]]) },
    log: logger("test/mcp-images"),
  });
  cleanups.push(built.disconnectMcpClients);
  const mastra = new Mastra({ agents: built.agents, storage, logger: false });
  const agent = mastra.getAgent("default");
  agent.__setMemory(new MockMemory({ storage }));
  for (let turn = 0; turn < turns; turn++) {
    const requestContext = new RequestContext();
    requestContext.set(MASTRA_APPLICATION_USER_KEY, "alice");
    requestContext.set(MASTRA_RESOURCE_ID_KEY, "alice");
    requestContext.set(MASTRA_THREAD_ID_KEY, "thread");
    if (inputs) {
      requestContext.set(MASTRA_MODEL_ROUTE_KEY, {
        model: selected,
        selection: "explicit",
        catalog: { modalities: { input: inputs, output: ["text"] } },
      });
    }
    const result = await agent.stream("Render the slide.", {
      requestContext,
      memory: { thread: "thread", resource: "alice" },
    });
    for await (const chunk of result.fullStream) expect(chunk.type).not.toBe("error");
  }
  return prompts;
}

/** Tool outputs the provider actually sends (ignoring internal providerOptions metadata). */
const toolOutputs = (prompt: Array<{ role: string; content: unknown }>) =>
  prompt
    .filter(({ role }) => role === "tool")
    .flatMap(({ content }) => (Array.isArray(content) ? content : []))
    .map((part) => JSON.stringify((part as { output?: unknown }).output));

describe.each([false, true])("images from MCP tools (backgroundTurns: %s)", (backgroundTurns) => {
  it("shows a rendered image to the model for the current turn only", async () => {
    const prompts = await run(backgroundTurns, ["text", "image"], 2);
    expect(prompts).toHaveLength(4);
    expect(toolOutputs(prompts[1]!)).toHaveLength(1);
    expect(toolOutputs(prompts[1]!)[0]).toContain(IMAGE);
    expect(toolOutputs(prompts[1]!)[0]).toContain("image/png");
    expect(toolOutputs(prompts[1]!)[0]).toContain("slide.png");
    expect(toolOutputs(prompts[2]!)).toHaveLength(1);
    expect(toolOutputs(prompts[2]!)[0]).not.toContain(IMAGE);
    expect(toolOutputs(prompts[2]!)[0]).toContain("Image from an earlier turn omitted");
    expect(toolOutputs(prompts[3]!)).toHaveLength(2);
    expect(toolOutputs(prompts[3]!)[0]).not.toContain(IMAGE);
    expect(toolOutputs(prompts[3]!)[1]).toContain(IMAGE);
  });

  it("omits images for a selected model that accepts only text", async () => {
    const prompts = await run(backgroundTurns, ["text"], 1);
    expect(toolOutputs(prompts[1]!)[0]).not.toContain(IMAGE);
    expect(toolOutputs(prompts[1]!)[0]).toContain("cannot view images");
    expect(toolOutputs(prompts[1]!)[0]).toContain("slide.png");
  });

  it("omits images for a Chat-protocol model, which rejects them in tool messages", async () => {
    const prompts = await run(backgroundTurns, ["text", "image"], 1, "databricks-gemini-3-5-flash");
    expect(toolOutputs(prompts[1]!)[0]).not.toContain(IMAGE);
    expect(toolOutputs(prompts[1]!)[0]).toContain("cannot view images");
  });

  it("keeps images for a host-supplied model", async () => {
    const prompts = await run(backgroundTurns, undefined, 1);
    expect(toolOutputs(prompts[1]!)[0]).toContain(IMAGE);
  });
});
