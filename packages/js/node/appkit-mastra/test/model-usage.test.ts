import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { estimateModelTokenPrice } from "@dbx-tools/model";
import { logger } from "@dbx-tools/shared-core";
import {
  MODEL_ROUTE_PART_TYPE,
  MODEL_USAGE_PART_TYPE,
  ModelRoutePartDataSchema,
  ModelUsagePartDataSchema,
} from "@dbx-tools/shared-mastra";
import { Agent } from "@mastra/core/agent";
import { createDurableAgent } from "@mastra/core/agent/durable";
import { MessageList, convertMessages } from "@mastra/core/agent/message-list";
import { Mastra } from "@mastra/core/mastra";
import { RequestContext } from "@mastra/core/request-context";
import { InMemoryStore } from "@mastra/core/storage";
import { MastraLanguageModelV2Mock } from "@mastra/core/test-utils/llm-mock";
import { createTool } from "@mastra/core/tools";
import { Memory } from "@mastra/memory";
import { z } from "zod";
// oxlint-disable-next-line dbx-tools/no-relative-packages -- Reuse the model package's deterministic catalog fixture.
import { fixtureCatalogRecord } from "../../model/test/fixtures/model-catalog/record.ts";

import { buildAgents } from "../src/agents.ts";
import { FOLLOW_UP_RUN_ID_KEY } from "../src/follow-up-suggestions.ts";
import { MemoryBuilder } from "../src/memory.ts";
import {
  buildModelUsageMessageProcessor,
  modelRoutePartData,
  modelUsagePartData,
} from "../src/model-usage.ts";
import { MASTRA_MODEL_ROUTE_KEY } from "../src/serving.ts";

const GPT_5_4_CATALOG = fixtureCatalogRecord("databricks-gpt-5-4");
const GPT_5_4_PRICE = GPT_5_4_CATALOG.average_price.DBU;
assert.ok(GPT_5_4_PRICE);

describe("Mastra model usage events", () => {
  it("retains accepted-input diagnostics without enabling blocking per-step saves", async () => {
    const toolEntered = Promise.withResolvers<void>();
    const finishTool = Promise.withResolvers<void>();
    let step = 0;
    const model = new MastraLanguageModelV2Mock({
      doStream: async () => ({
        stream: new ReadableStream({
          start(controller) {
            controller.enqueue({ type: "stream-start", warnings: [] });
            if (step++ === 0) {
              controller.enqueue({
                type: "tool-call",
                toolName: "read",
                toolCallId: "read",
                input: "{}",
              });
            } else {
              controller.enqueue({ type: "text-start", id: "reply" });
              controller.enqueue({ type: "text-delta", id: "reply", delta: "Hello." });
              controller.enqueue({ type: "text-end", id: "reply" });
            }
            controller.enqueue({
              type: "finish",
              finishReason: step === 1 ? "tool-calls" : "stop",
              usage: { inputTokens: 2, outputTokens: 1, totalTokens: 3 },
            });
            controller.close();
          },
        }),
      }),
    });
    const memory = new Memory({
      storage: new InMemoryStore(),
      options: { generateTitle: false, lastMessages: 10 },
    });
    const built = await buildAgents({
      config: {
        agentMaxStepsCheck: false,
        agents: {
          diagnostics: {
            instructions: "Answer directly.",
            ambientTools: false,
            codeMode: false,
            workspace: () => undefined,
            model: ({ requestContext }) => {
              requestContext.set(MASTRA_MODEL_ROUTE_KEY, {
                requestedModel: "auto",
                model: "selected-model",
                selection: "explicit",
              });
              return model;
            },
            tools: {
              read: createTool({
                id: "read",
                description: "Read.",
                inputSchema: z.object({}),
                execute: async () => {
                  toolEntered.resolve();
                  await finishTool.promise;
                  return { read: true };
                },
              }),
            },
          },
        },
      },
      memoryBuilder: Object.assign(new MemoryBuilder({}), { forAgent: () => memory }),
      context: undefined,
      log: logger("test/model-usage"),
    });
    const agent = built.agents.diagnostics;
    assert.ok(agent);
    const requestContext = new RequestContext();
    const runId = crypto.randomUUID();
    requestContext.setRaw(FOLLOW_UP_RUN_ID_KEY, runId);
    const options = await agent.getDefaultOptions({ requestContext });
    assert.equal(options.savePerStep, undefined);
    const mastra = new Mastra({
      agents: built.agents,
      storage: new InMemoryStore(),
      logger: false,
    });
    const result = await mastra.getAgent("diagnostics").stream("Read.", {
      runId,
      requestContext,
      memory: { thread: "thread", resource: "owner" },
    });
    const drain = async () => {
      for await (const _chunk of result.fullStream) {
        /* Consume the real durable producer. */
      }
    };
    const drained = drain();
    try {
      await toolEntered.promise;
      const history = await memory.recall({ threadId: "thread", resourceId: "owner" });
      const user = [...history.messages].reverse().find((message) => message.role === "user");
      const part = user?.content.parts.find((part) => part.type === MODEL_ROUTE_PART_TYPE);
      const route = ModelRoutePartDataSchema.parse(part && "data" in part ? part.data : undefined);
      assert.equal(route.runId, runId);
      assert.equal(route.model, "selected-model");
      assert.equal(route.requestedModel, "auto");
      const reloaded = convertMessages(JSON.parse(JSON.stringify(history.messages))).to("AIV5.UI");
      assert.ok(
        reloaded.some((message) =>
          message.parts?.some((part) => part.type === MODEL_ROUTE_PART_TYPE),
        ),
      );
    } finally {
      finishTool.resolve();
      await drained;
      await built.disconnectMcpClients();
    }
  });

  it("updates one persisted cumulative snapshot without dropping tool calls or other data parts", () => {
    const messageList = new MessageList();
    messageList.add(
      {
        id: "assistant",
        role: "assistant",
        createdAt: new Date("2026-01-01T00:00:00.000Z"),
        content: {
          format: 2,
          parts: [
            { type: "text", text: "Working." },
            { type: "reasoning", reasoning: "Retained context.", details: [] },
            {
              type: "tool-invocation",
              toolInvocation: {
                state: "result",
                toolCallId: "saved",
                toolName: "write",
                args: {},
                result: { saved: true },
              },
            },
          ],
        },
      },
      "response",
    );
    const requestContext = new RequestContext();
    requestContext.setRaw(FOLLOW_UP_RUN_ID_KEY, "run");
    requestContext.setRaw(MASTRA_MODEL_ROUTE_KEY, {
      requestedModel: "auto",
      model: "selected-model",
      selection: "explicit",
    });
    const processStep = buildModelUsageMessageProcessor().processOutputStep!;
    type StepArgs = Parameters<typeof processStep>[0];
    const steps: StepArgs["steps"] = [];
    for (let index = 0; index < 3; index++) {
      steps.push({
        usage: { inputTokens: 10, outputTokens: 2, totalTokens: 12 },
      } as StepArgs["steps"][number]);
      processStep({
        messageList,
        requestContext,
        steps,
        stepNumber: index,
        usage: steps[index]!.usage,
      } as StepArgs);
    }
    const messages = messageList.get.response.db();
    assert.equal(messages.length, 1);
    const parts = messages[0]!.content.parts;
    assert.equal(parts.filter((part) => part.type === MODEL_USAGE_PART_TYPE).length, 1);
    const snapshot = parts.find((part) => part.type === MODEL_USAGE_PART_TYPE);
    const data = ModelUsagePartDataSchema.parse(
      snapshot && "data" in snapshot ? snapshot.data : undefined,
    );
    assert.equal(data.runId, "run");
    assert.equal(data.usage.totalTokens, 36);
    assert.ok(parts.some((part) => part.type === "text" && part.text === "Working."));
    assert.ok(parts.some((part) => part.type === "reasoning"));
    assert.ok(parts.some((part) => part.type === "tool-invocation"));
  });

  it("persists run and model diagnostics before approval suspension and retains them after a later model failure", async () => {
    let step = 0;
    const model = new MastraLanguageModelV2Mock({
      doStream: async () => ({
        stream: new ReadableStream({
          start(controller) {
            step++;
            controller.enqueue({ type: "stream-start", warnings: [] });
            if (step === 1) {
              controller.enqueue({
                type: "tool-call",
                toolName: "write",
                toolCallId: "write",
                input: "{}",
              });
              controller.enqueue({
                type: "finish",
                finishReason: "tool-calls",
                usage: { inputTokens: 10, outputTokens: 2, totalTokens: 12 },
              });
            } else {
              controller.enqueue({ type: "error", error: new Error("Later model failure") });
            }
            controller.close();
          },
        }),
      }),
    });
    const storage = new InMemoryStore();
    const memory = new Memory({ storage, options: { generateTitle: false, lastMessages: 10 } });
    const native = createDurableAgent({
      agent: new Agent({
        id: "diagnostics",
        name: "diagnostics",
        instructions: "Save.",
        model,
        memory,
        outputProcessors: [buildModelUsageMessageProcessor()],
        tools: {
          write: createTool({
            id: "write",
            description: "Save.",
            requireApproval: true,
            inputSchema: z.object({}),
            execute: async () => ({ saved: true }),
          }),
        },
      }),
    });
    const mastra = new Mastra({ agents: { diagnostics: native }, storage, logger: false });
    const agent = mastra.getAgent("diagnostics");
    const requestContext = new RequestContext();
    const runId = crypto.randomUUID();
    requestContext.setRaw(FOLLOW_UP_RUN_ID_KEY, runId);
    requestContext.setRaw(MASTRA_MODEL_ROUTE_KEY, {
      requestedModel: "auto",
      model: "selected-model",
      selection: "explicit",
    });
    const result = await agent.stream("Save.", {
      runId,
      requestContext,
      memory: { thread: "thread", resource: "owner" },
      closeOnSuspend: true,
    });
    for await (const _chunk of result.fullStream) {
      /* Drain the native producer. */
    }
    const diagnostics = async () => {
      const history = await memory.recall({ threadId: "thread", resourceId: "owner" });
      const persisted = history.messages
        .filter((message) => message.role === "assistant")
        .flatMap((message) => message.content.parts)
        .filter((part) => part.type === MODEL_USAGE_PART_TYPE)
        .map((part) => ModelUsagePartDataSchema.parse("data" in part ? part.data : undefined));
      // Exercise the HTTP serialization and native UI conversion used when a
      // fresh browser session reloads memory, not the still-live stream parts.
      const reloaded = convertMessages(JSON.parse(JSON.stringify(history.messages)))
        .to("AIV5.UI")
        .filter((message) => message.role === "assistant")
        .flatMap((message) => message.parts ?? [])
        .filter((part) => part.type === MODEL_USAGE_PART_TYPE)
        .map((part) => ModelUsagePartDataSchema.parse("data" in part ? part.data : undefined));
      assert.deepEqual(reloaded, persisted);
      return persisted;
    };
    const suspended = await diagnostics();
    assert.equal(suspended.length, 1);
    assert.equal(suspended[0]?.runId, runId);
    assert.equal(suspended[0]?.model, "selected-model");
    assert.equal(suspended[0]?.requestedModel, "auto");
    assert.equal(suspended[0]?.usage.totalTokens, 12);
    const resumed = await agent.approveToolCall({
      runId,
      toolCallId: "write",
      requestContext,
      closeOnSuspend: true,
    });
    for await (const _chunk of resumed.fullStream) {
      /* Drain the failed continuation. */
    }
    const failed = await diagnostics();
    assert.equal(failed.length, 1);
    assert.equal(failed[0]?.runId, runId);
    assert.equal(failed[0]?.usage.totalTokens, 12);
  });

  it("retains the requested model alongside the concrete selected model", () => {
    const context = new RequestContext();
    context.set(MASTRA_MODEL_ROUTE_KEY, {
      requestedModel: "auto",
      model: "databricks-gpt-5-4",
      selection: "ai-decide",
    });
    assert.equal(modelRoutePartData(context)?.requestedModel, "auto");
    assert.equal(modelUsagePartData(context, { totalTokens: 1 })?.requestedModel, "auto");
  });

  it("publishes routing, cumulative tokens, and estimated cost", () => {
    const requestContext = new RequestContext();
    requestContext.set(MASTRA_MODEL_ROUTE_KEY, {
      model: "databricks-gpt-5-4",
      selection: "ai-decide",
      catalog: GPT_5_4_CATALOG,
      aiDecide: {
        selectedModel: "databricks-gpt-5-4",
        route: "mastra-language-model",
        tier: "auto",
        source: "router",
        preparationMs: 1,
        routerMs: 2,
      },
    });

    assert.deepEqual(modelRoutePartData(requestContext, "run-1"), {
      runId: "run-1",
      model: "databricks-gpt-5-4",
      selection: "ai-decide",
      aiDecide: {
        selectedModel: "databricks-gpt-5-4",
        route: "mastra-language-model",
        tier: "auto",
        source: "router",
        preparationMs: 1,
        routerMs: 2,
      },
      pricing: GPT_5_4_PRICE,
    });
    const usage = modelUsagePartData(
      requestContext,
      { inputTokens: 800, outputTokens: 200, totalTokens: 1_000 },
      "run-1",
    );
    const expectedCost = estimateModelTokenPrice(GPT_5_4_CATALOG, {
      inputTokens: 800,
      outputTokens: 200,
      cacheReadTokens: 0,
    })?.price.dbu;
    assert.deepEqual(usage, {
      runId: "run-1",
      model: "databricks-gpt-5-4",
      selection: "ai-decide",
      aiDecide: {
        selectedModel: "databricks-gpt-5-4",
        route: "mastra-language-model",
        tier: "auto",
        source: "router",
        preparationMs: 1,
        routerMs: 2,
      },
      pricing: GPT_5_4_PRICE,
      usage: { inputTokens: 800, outputTokens: 200, totalTokens: 1_000 },
      estimatedCostDbu: expectedCost,
    });
  });

  it("does not emit before a model route resolves", () => {
    assert.equal(modelUsagePartData(new RequestContext(), { totalTokens: 10 }), undefined);
  });
});
