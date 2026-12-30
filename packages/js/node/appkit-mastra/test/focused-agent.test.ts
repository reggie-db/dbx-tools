import { describe, expect, it } from "bun:test";
import { logger } from "@dbx-tools/shared-core";
import { createScorer } from "@mastra/core/evals";
import { Mastra } from "@mastra/core/mastra";
import { RequestContext } from "@mastra/core/request-context";
import { InMemoryStore } from "@mastra/core/storage";
import { MastraLanguageModelV2Mock } from "@mastra/core/test-utils/llm-mock";
import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { buildAgents, resolveFileReference } from "../index.ts";
import type { AnyMastraAgentDefinition } from "../src/agents.ts";
import { MASTRA_APPLICATION_USER_KEY } from "../src/request-context.ts";

const IMAGE = "iVBORw0KGgo=";

type Reply = { text: string } | { tool: string; input: object };
interface ModelCall {
  tools?: Array<{ name: string }>;
  prompt: Array<{ role: string; content: unknown }>;
}

/** A model that gives one scripted reply per call and records what it was sent. */
function scripted(...replies: Reply[]) {
  const calls: ModelCall[] = [];
  const model = new MastraLanguageModelV2Mock({
    doStream: async ({ prompt, tools }) => {
      const reply = replies[calls.length] ?? { text: "Done." };
      calls.push({ prompt: structuredClone(prompt), tools } as ModelCall);
      return {
        stream: new ReadableStream({
          start(controller) {
            controller.enqueue({ type: "stream-start", warnings: [] });
            if ("tool" in reply) {
              controller.enqueue({
                type: "tool-call",
                toolCallId: `call-${calls.length}`,
                toolName: reply.tool,
                input: JSON.stringify(reply.input),
              });
            } else {
              controller.enqueue({ type: "text-start", id: "answer" });
              controller.enqueue({ type: "text-delta", id: "answer", delta: reply.text });
              controller.enqueue({ type: "text-end", id: "answer" });
            }
            controller.enqueue({
              type: "finish",
              finishReason: "tool" in reply ? "tool-calls" : "stop",
              usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
            });
            controller.close();
          },
        }),
      };
    },
  });
  return { model, calls };
}

const read = (id: string) =>
  createTool({
    id,
    description: `Run ${id}.`,
    inputSchema: z.object({}),
    execute: async () => ({ id }),
  });

const context = { getPlugins: () => new Map() };
async function build(agents: Record<string, AnyMastraAgentDefinition>) {
  const built = await buildAgents({
    config: { agentMaxStepsCheck: false, genieOne: false, workspaceSkills: false, agents },
    context,
    log: logger("test/focused-agent"),
  });
  return new Mastra({ agents: built.agents, storage: new InMemoryStore(), logger: false });
}

async function run(mastra: Mastra, agentId: string, input: unknown, user = "alice") {
  const requestContext = new RequestContext();
  requestContext.set(MASTRA_APPLICATION_USER_KEY, user);
  const result = await mastra.getAgent(agentId).stream(input as string, { requestContext });
  for await (const chunk of result.fullStream) expect(chunk.type).not.toBe("error");
}

const attached = [
  {
    role: "user",
    content: [
      { type: "text", text: "Use this logo." },
      { type: "file", data: IMAGE, mimeType: "image/png", filename: "logo.png" },
    ],
  },
];
const referenceIn = (call: ModelCall) =>
  /file-ref:attachment\/[0-9a-f]+/.exec(JSON.stringify(call.prompt))?.[0];

describe("focused agents", () => {
  it("reaches undeclared tools only from Code Mode", async () => {
    const { model, calls } = scripted();
    const mastra = await build({
      builder: {
        model,
        instructions: "Build.",
        ambientTools: false,
        backgroundTurns: false,
        workspace: () => undefined,
        codeMode: { transport: "quickjs", direct: ["look"] },
        // Plugin tools carry a longer id than their key, and Code Mode names functions by id.
        tools: { look: read("plugin__look"), write: read("write") },
      },
    });
    await run(mastra, "builder", "Go.");
    expect(calls[0]!.tools!.map(({ name }) => name).sort()).toEqual(["execute_typescript", "look"]);
    const system = JSON.stringify(calls[0]!.prompt[0]);
    expect(system).toContain("external_write");
    expect(system).not.toContain("external_plugin__look");
    expect(system).not.toContain("search_tools");
  });

  it("names an attached image for its own user only", async () => {
    const { model, calls } = scripted();
    const mastra = await build({
      reader: {
        model,
        instructions: "Read.",
        attachmentReferences: true,
        ambientTools: false,
        workspace: () => undefined,
      },
    });
    await run(mastra, "reader", attached);
    const reference = referenceIn(calls[0]!);
    expect(reference).toBeDefined();
    expect(await resolveFileReference(context, reference!, "alice")).toBe(
      `data:image/png;base64,${IMAGE}`,
    );
    expect(await resolveFileReference(context, reference!, "bob")).toBeUndefined();
    expect(await resolveFileReference(context, reference!, null)).toBeUndefined();
  });

  for (const backgroundTurns of [false, true]) {
    it(`delegates natively and passes attachments on (backgroundTurns: ${backgroundTurns})`, async () => {
      const parent = scripted({ tool: "agent-builder", input: { prompt: "Build the deck." } });
      const child = scripted({ text: "Built deck one." });
      const mastra = await build({
        main: {
          model: parent.model,
          instructions: "Delegate.",
          agents: ["builder"],
          ambientTools: false,
          backgroundTurns,
          workspace: () => undefined,
        },
        builder: {
          model: child.model,
          description: "Builds decks.",
          instructions: "Build.",
          attachmentReferences: true,
          ambientTools: false,
          backgroundTurns,
          workspace: () => undefined,
        },
      });
      await run(mastra, "main", attached);
      expect(parent.calls[0]!.tools!.map(({ name }) => name)).toContain("agent-builder");
      expect(child.calls).toHaveLength(1);
      const reference = referenceIn(child.calls[0]!);
      expect(await resolveFileReference(context, reference!, "alice")).toContain(IMAGE);
      const received = JSON.stringify(child.calls[0]!.prompt);
      expect(received).toContain("Use this logo.");
      // The calling agent's own prompt names tools the builder does not have.
      expect(received).not.toContain("Delegate.");
      expect(JSON.stringify(parent.calls[1]!.prompt)).toContain("Built deck one.");
    });
  }

  for (const backgroundTurns of [false, true]) {
    it(`finishes a delegated agent's completion check (backgroundTurns: ${backgroundTurns})`, async () => {
      const parent = scripted({ tool: "agent-builder", input: { prompt: "Build the deck." } });
      const child = scripted({ text: "Draft." }, { text: "Finished." });
      const scorer = createScorer({ id: "finished", description: "The reply is finished." })
        .generateScore(({ run }) => (String(run.output).includes("Finished") ? 1 : 0))
        .generateReason(() => "Finish the reply.");
      const agent = { instructions: "Act.", ambientTools: false, backgroundTurns };
      const mastra = await build({
        main: { ...agent, model: parent.model, agents: ["builder"], workspace: () => undefined },
        builder: {
          ...agent,
          model: child.model,
          description: "Builds decks.",
          workspace: () => undefined,
          isTaskComplete: () => ({ scorers: [scorer] }),
        },
      });
      await run(mastra, "main", "Build a deck.");
      expect(child.calls).toHaveLength(2);
      expect(JSON.stringify(child.calls[1]!.prompt)).toContain("Finish the reply.");
      expect(JSON.stringify(parent.calls[1]!.prompt)).toContain("Finished.");
    });
  }

  it("keeps delegated agents in the deferred tool catalog", async () => {
    const parent = scripted();
    const mastra = await build({
      main: {
        model: parent.model,
        instructions: "Delegate.",
        agents: ["builder"],
        ambientTools: false,
        backgroundTurns: false,
        workspace: () => undefined,
        codeMode: "quickjs",
        tools: { look: read("look") },
      },
      builder: {
        model: scripted().model,
        description: "Builds decks.",
        instructions: "Build.",
        ambientTools: false,
        backgroundTurns: false,
        workspace: () => undefined,
      },
    });
    await run(mastra, "main", "Build a deck.");
    expect(JSON.stringify(parent.calls[0]!.prompt)).toContain("`agent-builder`: Builds decks.");
    expect(parent.calls[0]!.tools!.map(({ name }) => name)).toContain("load_tool");
  });

  it("rejects delegation to an agent that does not exist", async () => {
    expect(build({ main: { instructions: "Delegate.", agents: ["missing"] } })).rejects.toThrow(
      /unknown missing/,
    );
  });
});
