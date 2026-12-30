import assert from "node:assert/strict";
import { describe, it } from "bun:test";
import { handleChatStream, toAISdkStream } from "@mastra/ai-sdk";
import type { DurableAgent } from "@mastra/core/agent/durable";
import { convertMessages } from "@mastra/core/agent";
import { logger } from "@dbx-tools/shared-core";
import { TOOL_PROGRESS_PART_TYPE, ToolProgressPartDataSchema } from "@dbx-tools/shared-mastra";
import { Mastra } from "@mastra/core/mastra";
import { RequestContext } from "@mastra/core/request-context";
import { InMemoryStore } from "@mastra/core/storage";
import { MastraLanguageModelV2Mock } from "@mastra/core/test-utils/llm-mock";
import { createTool } from "@mastra/core/tools";
import { Memory } from "@mastra/memory";
import { z } from "zod";
import { buildAgents } from "../index.ts";
import type { AnyMastraAgentDefinition } from "../src/agents.ts";
import { MASTRA_APPLICATION_USER_KEY } from "../src/request-context.ts";

function scripted(...replies: Array<{ text: string } | { tool: string; input: object }>) {
  let call = 0;
  return new MastraLanguageModelV2Mock({
    doStream: async () => {
      const reply = replies[call++] ?? { text: "Done." };
      return {
        stream: new ReadableStream({
          start(controller) {
            controller.enqueue({ type: "stream-start", warnings: [] });
            if ("tool" in reply) {
              controller.enqueue({
                type: "tool-call",
                toolCallId: `${reply.tool}-${call}`,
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
}

/** Stands in for a rendered slide, which must not reach the delegating chat again. */
const PAYLOAD = "x".repeat(50_000);

const callsIn = (parts: Array<{ type: string; data?: unknown }>) =>
  parts
    .filter((part) => part.type === TOOL_PROGRESS_PART_TYPE)
    .map((part) => ToolProgressPartDataSchema.parse(part.data))
    .flatMap(({ toolCallId, event }) =>
      event.type === "tool_call" ? [[toolCallId, event.toolName, event.status]] : [],
    );

describe("delegated activity", () => {
  for (const backgroundTurns of [false, true]) {
    it(`reports child tool calls under the delegating call (backgroundTurns: ${backgroundTurns})`, async () => {
      const storage = new InMemoryStore();
      const memory = new Memory({ storage, options: { generateTitle: false, lastMessages: 10 } });
      const base = { ambientTools: false, backgroundTurns, workspace: () => undefined };
      const agents: Record<string, AnyMastraAgentDefinition> = {
        main: {
          ...base,
          instructions: "Delegate.",
          agents: ["builder"],
          // The calling model's guess at a limit must not cut the child short.
          model: scripted({ tool: "agent-builder", input: { prompt: "Build.", maxSteps: 3 } }),
        },
        builder: {
          ...base,
          description: "Builds.",
          instructions: "Build.",
          tools: {
            render: createTool({
              id: "render",
              description: "Render.",
              inputSchema: z.object({}),
              execute: async () => ({ image: PAYLOAD }),
            }),
          },
          model: scripted(
            { tool: "render", input: {} },
            { tool: "render", input: {} },
            { tool: "render", input: {} },
          ),
        },
      };
      const built = await buildAgents({
        config: {
          agentMaxStepsCheck: false,
          genieOne: false,
          workspaceSkills: false,
          styleInstructions: false,
          agents,
        },
        context: { getPlugins: () => new Map() },
        log: logger("test/delegated-activity"),
      });
      const main = built.agents.main!;
      main.__setMemory(memory);
      const mastra = new Mastra({ agents: built.agents, storage, logger: false });
      const requestContext = new RequestContext();
      requestContext.set(MASTRA_APPLICATION_USER_KEY, "alice");
      const stream = await handleChatStream({
        mastra,
        agentId: "main",
        includeSubAgentMetadata: false,
        version: "v7",
        params: {
          messages: [{ id: "u", role: "user", parts: [{ type: "text", text: "Go" }] }],
          memory: { thread: "thread", resource: "alice" },
          requestContext,
        },
      });
      const chunks: Array<{ type: string; data?: unknown }> = [];
      for await (const chunk of stream as unknown as AsyncIterable<(typeof chunks)[number]>) {
        chunks.push(chunk);
      }
      const expected = Array.from({ length: 3 }, () => [
        ["agent-builder-1", "render", "running"],
        ["agent-builder-1", "render", "done"],
      ]).flat();
      assert.deepEqual(callsIn(chunks), expected);
      const result = chunks.find((chunk) => chunk.type === "tool-output-available") as unknown as {
        output: { text: string };
      };
      assert.equal(result.output.text, "Done.");
      assert.equal(
        chunks.some((chunk) => chunk.type.startsWith("data-tool-agent")),
        false,
      );
      // A saved turn keeps a bounded copy of each payload.
      const progress = chunks.filter((chunk) => chunk.type === TOOL_PROGRESS_PART_TYPE);
      assert.ok(JSON.stringify(progress).length < 40_000);

      const history = await memory.recall({ threadId: "thread", resourceId: "alice" });
      const saved = convertMessages(JSON.parse(JSON.stringify(history.messages)))
        .to("AIV5.UI")
        .flatMap((message) => message.parts ?? []) as Array<{ type: string; data?: unknown }>;
      assert.deepEqual(callsIn(saved), expected);
    });
  }

  for (const backgroundTurns of [false, true]) {
    it(`tells the calling agent what a failed child saved (backgroundTurns: ${backgroundTurns})`, async () => {
      const base = { ambientTools: false, backgroundTurns, workspace: () => undefined };
      const saving = scripted({ tool: "save", input: { name: "q4" } });
      let steps = 0;
      const failing = new MastraLanguageModelV2Mock({
        doStream: async (options) => {
          if (steps++ > 0) throw new Error("model unavailable");
          return saving.doStream(options);
        },
      });
      const seen: string[] = [];
      const calling = scripted({ tool: "agent-builder", input: { prompt: "Build." } });
      const main = new MastraLanguageModelV2Mock({
        doStream: async (options) => {
          seen.push(JSON.stringify(options.prompt));
          return calling.doStream(options);
        },
      });
      const built = await buildAgents({
        config: {
          agentMaxStepsCheck: false,
          genieOne: false,
          workspaceSkills: false,
          agents: {
            main: { ...base, instructions: "Delegate.", agents: ["builder"], model: main },
            builder: {
              ...base,
              description: "Builds.",
              instructions: "Build.",
              tools: {
                save: createTool({
                  id: "save",
                  description: "Save.",
                  inputSchema: z.object({ name: z.string() }),
                  execute: async () => ({ ok: true }),
                }),
              },
              model: failing,
              savedWork: (results) =>
                `Saved ${results.map(({ args }) => (args as { name: string }).name).join()}.`,
            },
          },
        },
        context: { getPlugins: () => new Map() },
        log: logger("test/delegated-activity"),
      });
      const mastra = new Mastra({
        agents: built.agents,
        storage: new InMemoryStore(),
        logger: false,
      });
      const run = await mastra.getAgent("main").stream("Go", {
        requestContext: new RequestContext(),
      });
      for await (const _ of run.fullStream);
      assert.match(seen.at(-1)!, /model unavailable/);
      assert.match(seen.at(-1)!, /Saved q4\./);
    });
  }

  for (const backgroundTurns of [false, true]) {
    it(`ends the call of a child tool that threw with its error (backgroundTurns: ${backgroundTurns})`, async () => {
      const base = { ambientTools: false, backgroundTurns, workspace: () => undefined };
      const built = await buildAgents({
        config: {
          agentMaxStepsCheck: false,
          genieOne: false,
          workspaceSkills: false,
          agents: {
            main: {
              ...base,
              instructions: "Delegate.",
              agents: ["builder"],
              model: scripted({ tool: "agent-builder", input: { prompt: "Build." } }),
            },
            builder: {
              ...base,
              description: "Builds.",
              instructions: "Build.",
              tools: {
                publish: createTool({
                  id: "publish",
                  description: "Publish.",
                  inputSchema: z.object({}),
                  execute: async () => {
                    throw new Error("unavailable");
                  },
                }),
              },
              model: scripted({ tool: "publish", input: {} }),
            },
          },
        },
        context: { getPlugins: () => new Map() },
        log: logger("test/delegated-activity"),
      });
      const mastra = new Mastra({
        agents: built.agents,
        storage: new InMemoryStore(),
        logger: false,
      });
      const requestContext = new RequestContext();
      requestContext.set(MASTRA_APPLICATION_USER_KEY, "alice");
      const stream = await handleChatStream({
        mastra,
        agentId: "main",
        includeSubAgentMetadata: false,
        version: "v7",
        params: {
          messages: [{ id: "u", role: "user", parts: [{ type: "text", text: "Go" }] }],
          requestContext,
        },
      });
      const chunks: Array<{ type: string; data?: unknown }> = [];
      for await (const chunk of stream as unknown as AsyncIterable<(typeof chunks)[number]>) {
        chunks.push(chunk);
      }
      assert.deepEqual(callsIn(chunks), [
        ["agent-builder-1", "publish", "running"],
        ["agent-builder-1", "publish", "error"],
      ]);
      const failed = chunks
        .map((chunk) => ToolProgressPartDataSchema.safeParse(chunk.data).data?.event)
        .find((event) => event?.type === "tool_call" && event.status === "error");
      assert.match(JSON.stringify(failed), /unavailable/);
    });
  }

  it("applies an agent's own delegation hook along with the child's step budget", async () => {
    const base = { ambientTools: false, backgroundTurns: false, workspace: () => undefined };
    const child = scripted({ text: "Built." });
    const built = await buildAgents({
      config: {
        agentMaxStepsCheck: false,
        genieOne: false,
        workspaceSkills: false,
        agents: {
          main: {
            ...base,
            instructions: "Delegate.",
            agents: ["builder"],
            defaultOptions: {
              delegation: { onDelegationStart: () => ({ modifiedInstructions: "" }) },
            },
            model: scripted({
              tool: "agent-builder",
              input: { prompt: "Build.", instructions: "LABEL_IT_FICTIONAL" },
            }),
          },
          builder: { ...base, description: "Builds.", instructions: "OWN_RULES", model: child },
        },
      },
      context: { getPlugins: () => new Map() },
      log: logger("test/delegated-activity"),
    });
    const requestContext = new RequestContext();
    requestContext.set(MASTRA_APPLICATION_USER_KEY, "alice");
    await (await built.agents.main!.stream("Go", { requestContext })).consumeStream();
    const prompt = JSON.stringify(child.doStreamCalls);
    assert.match(prompt, /OWN_RULES/);
    assert.doesNotMatch(prompt, /LABEL_IT_FICTIONAL/);
  });

  it("keeps a nested delegation's calls under the call that made them and replays them", async () => {
    const base = { ambientTools: false, backgroundTurns: true, workspace: () => undefined };
    const delegate = (agent: string) => ({
      ...base,
      description: "Delegates.",
      instructions: "Delegate.",
      agents: [agent],
      model: scripted({ tool: `agent-${agent}`, input: { prompt: "Go." } }),
    });
    const built = await buildAgents({
      config: {
        agentMaxStepsCheck: false,
        genieOne: false,
        workspaceSkills: false,
        agents: {
          main: delegate("builder"),
          builder: delegate("artist"),
          artist: {
            ...base,
            description: "Draws.",
            instructions: "Draw.",
            tools: {
              render: createTool({
                id: "render",
                description: "Render.",
                inputSchema: z.object({}),
                execute: async () => ({ ok: true }),
              }),
            },
            model: scripted({ tool: "render", input: {} }),
          },
        },
      },
      context: { getPlugins: () => new Map() },
      log: logger("test/delegated-activity"),
    });
    const mastra = new Mastra({
      agents: built.agents,
      storage: new InMemoryStore(),
      logger: false,
    });
    const requestContext = new RequestContext();
    requestContext.set(MASTRA_APPLICATION_USER_KEY, "alice");
    const main = mastra.getAgent("main") as unknown as DurableAgent;
    const run = await main.stream("Go", { requestContext });
    for await (const chunk of run.output.fullStream) assert.notEqual(chunk.type, "error");
    const replay = await main.observe(run.runId);
    const chunks: Array<{ type: string; data?: unknown }> = [];
    for await (const chunk of toAISdkStream(replay.output, {
      from: "agent",
      version: "v7",
    }) as unknown as AsyncIterable<(typeof chunks)[number]>) {
      chunks.push(chunk);
    }
    assert.deepEqual(callsIn(chunks), [
      ["agent-builder-1", "agent-artist", "running"],
      ["agent-artist-1", "render", "running"],
      ["agent-artist-1", "render", "done"],
      ["agent-builder-1", "agent-artist", "done"],
    ]);
  });
});
