import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { estimateModelTokenPrice } from "@dbx-tools/model";
import { logger } from "@dbx-tools/shared-core";
import {
  MODEL_ROUTE_PART_TYPE,
  MODEL_USAGE_PART_TYPE,
  RESPONSE_COMPLETE_PART_TYPE,
  THREAD_TITLE_PART_TYPE,
  ModelUsagePartDataSchema,
} from "@dbx-tools/shared-mastra";
import { isDurableAgent } from "@mastra/core/agent/durable";
import {
  MASTRA_RESOURCE_ID_KEY,
  MASTRA_THREAD_ID_KEY,
  RequestContext,
} from "@mastra/core/request-context";
import { ChunkFrom, type ChunkType } from "@mastra/core/stream";
import { MastraLanguageModelV2Mock } from "@mastra/core/test-utils/llm-mock";
import { Memory } from "@mastra/memory";
// eslint-disable-next-line import/no-relative-packages -- Reuse the model package's deterministic catalog fixture.
import { fixtureCatalogRecord } from "../../model/test/fixtures/model-catalog/record.ts";

import { buildAgents } from "../src/agents.ts";
import {
  agentAbortSignal,
  agentChatRoutes,
  backgroundRunAccess,
  buildModelRouteTransform,
  buildModelUsageTransform,
  buildResponseCompleteTransform,
  buildThreadTitleTransform,
  CHAT_RUN_OBSERVE_IDLE_TIMEOUT_MS,
  startThreadTitle,
} from "../src/chat.ts";
import { withRequestMemoryScope, MemoryBuilder } from "../src/memory.ts";
import { MASTRA_MODEL_ROUTE_KEY } from "../src/serving.ts";

const GPT_5_4_CATALOG = fixtureCatalogRecord("databricks-gpt-5-4");
const GPT_5_4_PRICE = GPT_5_4_CATALOG.average_price.DBU;
assert.ok(GPT_5_4_PRICE);

async function transformResponseChunks(chunks: ChunkType[]): Promise<ChunkType[]> {
  const stream = new ReadableStream<ChunkType>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  }).pipeThrough(buildResponseCompleteTransform()());
  const transformed: ChunkType[] = [];
  for await (const chunk of stream) transformed.push(chunk);
  return transformed;
}

describe("background chat routes", () => {
  it("emits caller-facing model routing and cumulative usage", async () => {
    const requestContext = new RequestContext();
    requestContext.set(MASTRA_MODEL_ROUTE_KEY, {
      model: "databricks-gpt-5-4",
      selection: "smart-router",
      catalog: GPT_5_4_CATALOG,
    });
    const finalStep = {
      type: "step-finish",
      runId: "run-1",
      from: ChunkFrom.AGENT,
      payload: {
        totalUsage: { inputTokens: 400, outputTokens: 100, totalTokens: 500 },
        stepResult: { reason: "stop" },
        output: { usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 }, toolCalls: [] },
        metadata: {},
      },
    } satisfies ChunkType;
    const stream = new ReadableStream<ChunkType>({
      start(controller) {
        controller.enqueue(finalStep);
        controller.close();
      },
    })
      .pipeThrough(buildModelRouteTransform(requestContext, "run-1")())
      .pipeThrough(buildModelUsageTransform(requestContext, "run-1")());
    const transformed: ChunkType[] = [];
    for await (const chunk of stream) transformed.push(chunk);
    const expectedCost = estimateModelTokenPrice(GPT_5_4_CATALOG, {
      inputTokens: 400,
      outputTokens: 100,
      cacheReadTokens: 0,
    })?.price.dbu;

    assert.deepEqual(transformed[0], {
      type: MODEL_ROUTE_PART_TYPE,
      data: {
        runId: "run-1",
        model: "databricks-gpt-5-4",
        selection: "smart-router",
        pricing: GPT_5_4_PRICE,
      },
    });
    assert.equal(transformed[2]?.type, MODEL_USAGE_PART_TYPE);
    assert.deepEqual(transformed[2], {
      type: MODEL_USAGE_PART_TYPE,
      data: {
        runId: "run-1",
        model: "databricks-gpt-5-4",
        selection: "smart-router",
        pricing: GPT_5_4_PRICE,
        usage: { inputTokens: 400, outputTokens: 100, totalTokens: 500 },
        estimatedCostDbu: expectedCost,
      },
    });
  });

  it("emits updated cumulative usage after tool and response steps", async () => {
    const requestContext = new RequestContext();
    requestContext.set(MASTRA_MODEL_ROUTE_KEY, {
      model: "databricks-gpt-5-4",
      selection: "explicit",
      catalog: GPT_5_4_CATALOG,
    });
    const toolStep = {
      type: "step-finish",
      runId: "run-1",
      from: ChunkFrom.AGENT,
      payload: {
        totalUsage: { inputTokens: 200, outputTokens: 50, totalTokens: 250 },
        stepResult: { reason: "tool-calls" },
        output: {
          usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
          toolCalls: [{ type: "tool-call", toolCallId: "tool-1", toolName: "lookup", input: {} }],
        },
        metadata: {},
      },
    } satisfies ChunkType;
    const responseStep = {
      type: "step-finish",
      runId: "run-1",
      from: ChunkFrom.AGENT,
      payload: {
        totalUsage: { inputTokens: 500, outputTokens: 150, totalTokens: 650 },
        stepResult: { reason: "stop" },
        output: { usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 }, toolCalls: [] },
        metadata: {},
      },
    } satisfies ChunkType;
    const stream = new ReadableStream<ChunkType>({
      start(controller) {
        controller.enqueue(toolStep);
        controller.enqueue(responseStep);
        controller.close();
      },
    }).pipeThrough(buildModelUsageTransform(requestContext, "run-1")());
    const transformed: ChunkType[] = [];
    for await (const chunk of stream) transformed.push(chunk);

    const usageParts = transformed.filter((chunk) => chunk.type === MODEL_USAGE_PART_TYPE);
    assert.equal(usageParts.length, 2);
    assert.deepEqual(
      usageParts.map((chunk) => {
        assert.ok("data" in chunk);
        return ModelUsagePartDataSchema.parse(chunk.data).usage.totalTokens;
      }),
      [250, 650],
    );
  });

  it("marks only the final non-tool response step complete", async () => {
    const toolStep = {
      type: "step-finish",
      runId: "run-1",
      from: ChunkFrom.AGENT,
      payload: {
        stepResult: { reason: "tool-calls" },
        output: {
          usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
          toolCalls: [{ type: "tool-call", toolCallId: "tool-1", toolName: "lookup", input: {} }],
        },
        metadata: {},
      },
    } satisfies ChunkType;
    const finalStep = {
      type: "step-finish",
      runId: "run-1",
      from: ChunkFrom.AGENT,
      payload: {
        stepResult: { reason: "stop" },
        output: { usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 }, toolCalls: [] },
        metadata: {},
      },
    } satisfies ChunkType;

    const transformed = await transformResponseChunks([toolStep, finalStep]);

    assert.deepEqual(
      transformed.map((chunk) => chunk.type),
      ["step-finish", "step-finish", RESPONSE_COMPLETE_PART_TYPE],
    );
    assert.deepEqual(transformed[2], {
      type: RESPONSE_COMPLETE_PART_TYPE,
      data: null,
      transient: true,
    });
  });

  it("does not mark a continued text step complete", async () => {
    const continuedStep = {
      type: "step-finish",
      runId: "run-1",
      from: ChunkFrom.AGENT,
      payload: {
        stepResult: { reason: "stop", isContinued: true },
        output: { usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 }, toolCalls: [] },
        metadata: {},
      },
    } satisfies ChunkType;

    const transformed = await transformResponseChunks([continuedStep]);

    assert.deepEqual(
      transformed.map((chunk) => chunk.type),
      ["step-finish"],
    );
  });

  it("publishes the thread title while the answer is still running", async () => {
    let source!: ReadableStreamDefaultController<ChunkType>;
    let settleTitle!: (title: string) => void;
    let started = 0;
    const reader = new ReadableStream<ChunkType>({
      start(controller) {
        source = controller;
      },
    })
      .pipeThrough(
        buildThreadTitleTransform(() => {
          started += 1;
          return new Promise((resolve) => (settleTitle = resolve));
        })(),
      )
      .getReader();

    source.enqueue({ type: "start" } as ChunkType);
    source.enqueue({ type: "step-start" } as ChunkType);
    assert.equal((await reader.read()).value?.type, "start");
    assert.equal((await reader.read()).value?.type, "step-start");
    assert.equal(started, 1);

    settleTitle("Fast Model Routing");
    assert.deepEqual((await reader.read()).value, {
      type: THREAD_TITLE_PART_TYPE,
      data: { title: "Fast Model Routing" },
      transient: true,
    });
    await reader.cancel();
  });

  it("finishes the answer without waiting for the thread title", async () => {
    let settleTitle!: (title: string) => void;
    const reader = new ReadableStream<ChunkType>({
      start(controller) {
        controller.enqueue({ type: "start" } as ChunkType);
        controller.enqueue({ type: "finish" } as ChunkType);
        controller.close();
      },
    })
      .pipeThrough(
        buildThreadTitleTransform(() => new Promise((resolve) => (settleTitle = resolve)))(),
      )
      .getReader();

    assert.equal((await reader.read()).value?.type, "start");
    assert.equal((await reader.read()).value?.type, "finish");
    settleTitle("Too Late");
    assert.equal((await reader.read()).done, true);
  });

  for (const [name, generate, expected] of [
    ["the generated title", async () => "Fast Model\n Routing", "Fast Model Routing"],
    ["the first message when the model returns nothing", async () => "", "explain routing pls"],
    [
      "the first message when the model fails",
      async () => {
        throw new Error("rate limited");
      },
      "explain routing pls",
    ],
  ] as const) {
    it(`names an untitled thread with ${name}`, async () => {
      const requestContext = new RequestContext();
      requestContext.set(MASTRA_THREAD_ID_KEY, "thread-7");
      requestContext.set(MASTRA_RESOURCE_ID_KEY, "resource-7");
      const created: unknown[] = [];
      const inputs: { message?: unknown; requestContext?: unknown }[] = [];

      const title = await startThreadTitle({
        agent: {
          getMemory: async () => ({
            getThreadById: async () => null,
            createThread: async (input: unknown) => created.push(input),
          }),
          generateTitleFromUserMessage: async (input: (typeof inputs)[number]) => {
            inputs.push(input);
            return generate();
          },
        } as never,
        config: {},
        requestContext,
        userText: "explain routing pls",
      });

      assert.equal(title, expected);
      assert.deepEqual(created, [
        { threadId: "thread-7", resourceId: "resource-7", title: expected },
      ]);
      assert.equal(inputs[0]?.message, "explain routing pls");
      assert.notEqual(inputs[0]?.requestContext, requestContext);
    });
  }

  it("does not regenerate or overwrite an existing thread title", async () => {
    const requestContext = new RequestContext();
    requestContext.set(MASTRA_THREAD_ID_KEY, "thread-7");
    requestContext.set(MASTRA_RESOURCE_ID_KEY, "resource-7");
    const agent = {
      getMemory: async () => ({
        getThreadById: async () => ({
          id: "thread-7",
          resourceId: "resource-7",
          title: "Existing title",
        }),
      }),
      generateTitleFromUserMessage: async () => {
        throw new Error("unexpected title generation");
      },
    };

    await startThreadTitle({
      agent: agent as never,
      config: {},
      requestContext,
      userText: "Another turn",
    });
  });

  it("registers chat, observe, and abort endpoints", () => {
    assert.deepEqual(
      agentChatRoutes().map((route) => [route.method, route.path]),
      [
        ["POST", "/chat/:agentId"],
        ["GET", "/chat/:agentId/runs/:runId"],
        ["POST", "/chat/:agentId/runs/:runId/abort"],
      ],
    );
  });

  it("detaches request cancellation only for durable agents", async () => {
    const durable = await buildAgents({
      config: { agents: { analyst: { instructions: "Answer directly." } } },
      context: undefined,
      log: logger("test/chat"),
    });
    const attached = await buildAgents({
      config: {
        backgroundTurns: false,
        agents: { analyst: { instructions: "Answer directly." } },
      },
      context: undefined,
      log: logger("test/chat"),
    });
    const signal = new AbortController().signal;

    assert.equal(agentAbortSignal(durable.agents.analyst, signal), undefined);
    assert.equal(agentAbortSignal(attached.agents.analyst, signal), signal);
  });

  it("bounds producerless run observation and preserves live runs", async () => {
    const built = await buildAgents({
      config: { agents: { analyst: { instructions: "Answer directly." } } },
      context: undefined,
      log: logger("test/chat"),
    });
    const agent = built.agents.analyst;
    assert.ok(isDurableAgent(agent));
    let observeOptions: Parameters<typeof agent.observe>[1];
    let detached = 0;
    let markSourceReady!: () => void;
    const sourceReady = new Promise<void>((resolve) => {
      markSourceReady = resolve;
    });
    agent.observe = (async (_runId, options) => {
      observeOptions = options;
      return {
        runId: "run-7",
        output: new ReadableStream({
          pull() {
            markSourceReady();
            // Leave the observation open until the request is cancelled.
          },
        }),
        detach: () => {
          detached += 1;
        },
      } as never;
    }) as typeof agent.observe;
    agent.listActiveRuns = (async () => ({
      runs: [
        {
          runId: "run-7",
          status: "running",
          updatedAt: new Date(),
        },
      ],
      total: 1,
    })) as typeof agent.listActiveRuns;
    const requestContext = new RequestContext();
    requestContext.set(MASTRA_THREAD_ID_KEY, "thread-7");
    requestContext.set(MASTRA_RESOURCE_ID_KEY, "resource-7");
    assert.ok(isDurableAgent(agent));
    agent.runRegistry.getMemoryInfo = () => ({ threadId: "thread-7", resourceId: "resource-7" });
    const route = agentChatRoutes().find(
      (candidate) => candidate.method === "GET" && candidate.path.includes("/runs/"),
    );
    assert.ok(route && "handler" in route);

    const response = (await route.handler(
      {
        get: (key: string) =>
          key === "mastra"
            ? { getAgentById: () => agent }
            : key === "requestContext"
              ? requestContext
              : undefined,
        req: {
          param: (key: string) => (key === "agentId" ? "analyst" : "run-7"),
          query: () => undefined,
        },
      } as never,
      async () => {},
    )) as Response;
    const reader = response.body!.getReader();
    const first = new TextDecoder().decode((await reader.read()).value);
    const second = new TextDecoder().decode((await reader.read()).value);
    assert.match(`${first}${second}`, /data-stream-heartbeat/);

    assert.equal(observeOptions?.idleTimeoutMs, CHAT_RUN_OBSERVE_IDLE_TIMEOUT_MS);
    assert.equal(await observeOptions?.isAlive?.(), true);
    const pending = reader.read();
    await sourceReady;
    await reader.cancel();
    await pending;
    assert.equal(detached, 1);
  });

  it("keeps Mastra's shared stability processors enabled", async () => {
    const built = await buildAgents({
      config: { agents: { analyst: { instructions: "Answer directly." } } },
      context: undefined,
      log: logger("test/chat"),
    });

    assert.deepEqual(
      (await built.agents.analyst.listErrorProcessors()).map((processor) => processor.id),
      [
        "provider-history-compat",
        "prefill-error-handler",
        "unsupported-file-handler",
        "stream-error-retry-processor",
      ],
    );
  });

  it("logs tool errors through Mastra's chunk callback without an output processor", async () => {
    const errors: unknown[][] = [];
    const log = logger("test/chat");
    log.error = (...args) => errors.push(args);
    const built = await buildAgents({
      // A fixed model keeps this offline; the default one is chosen by calling the workspace.
      config: {
        agents: {
          analyst: { instructions: "Answer directly.", model: new MastraLanguageModelV2Mock({}) },
        },
      },
      context: undefined,
      log,
    });
    const agent = built.agents.analyst;
    const options = await agent.getDefaultOptions();
    const error = new Error("tool failed");

    await options.onChunk?.({
      type: "tool-error",
      runId: "run-1",
      from: "AGENT",
      payload: { toolName: "failing_tool", toolCallId: "call-1", error },
    } as ChunkType<undefined>);

    assert.deepEqual(errors, [
      ["tool execution failed", { toolName: "failing_tool", toolCallId: "call-1", error }],
    ]);
    assert.equal(
      (await agent.listOutputProcessors()).some(
        (processor) => processor.id === "tool-error-logger",
      ),
      false,
    );
  });

  it("rejects orphaned persisted runs even when their snapshot still says running", async () => {
    const built = await buildAgents({
      config: { agents: { analyst: { instructions: "Answer directly." } } },
      context: undefined,
      log: logger("test/chat"),
    });
    const agent = built.agents.analyst;
    agent.listActiveRuns = (async () => ({
      runs: [
        {
          runId: "run-orphaned",
          status: "running",
          updatedAt: new Date(0),
        },
      ],
      total: 1,
    })) as typeof agent.listActiveRuns;
    const requestContext = new RequestContext();
    requestContext.set(MASTRA_THREAD_ID_KEY, "thread-7");
    requestContext.set(MASTRA_RESOURCE_ID_KEY, "resource-7");
    assert.ok(isDurableAgent(agent));
    agent.runRegistry.getMemoryInfo = () => ({ threadId: "thread-7", resourceId: "resource-7" });
    const route = agentChatRoutes().find(
      (candidate) => candidate.method === "GET" && candidate.path.includes("/runs/"),
    );
    assert.ok(route && "handler" in route);

    const response = (await route.handler(
      {
        get: (key: string) =>
          key === "mastra"
            ? { getAgentById: () => agent }
            : key === "requestContext"
              ? requestContext
              : undefined,
        req: {
          param: (key: string) => (key === "agentId" ? "analyst" : "run-orphaned"),
          query: () => undefined,
        },
      } as never,
      async () => {},
    )) as Response;
    const body = await response.text();

    assert.match(body, /data-stream-heartbeat/);
    assert.match(body, /The response could not be completed/);
    assert.doesNotMatch(body, /run-orphaned/);
  });

  it("authorizes native replay only for the run's trusted thread and resource", async () => {
    const built = await buildAgents({
      config: { agents: { analyst: { instructions: "Answer directly." } } },
      context: undefined,
      log: logger("test/chat"),
    });
    const agent = built.agents.analyst;
    assert.ok(isDurableAgent(agent));
    const caller = new RequestContext();
    caller.set(MASTRA_THREAD_ID_KEY, "thread-7");
    caller.set(MASTRA_RESOURCE_ID_KEY, "resource-7");
    const storage = {
      getStorage: () => ({
        getStore: async () => ({
          getWorkflowRunById: async () => ({
            snapshot: {
              context: {
                input: {
                  __workflowKind: "durable-agent",
                  agentId: agent.id,
                  requestContextEntries: {
                    [MASTRA_THREAD_ID_KEY]: "thread-7",
                    [MASTRA_RESOURCE_ID_KEY]: "resource-7",
                  },
                },
              },
            },
          }),
        }),
      }),
    };
    assert.equal(await backgroundRunAccess(agent, storage as never, "run-7", caller), true);
    caller.set(MASTRA_THREAD_ID_KEY, "another-thread");
    assert.equal(await backgroundRunAccess(agent, storage as never, "run-7", caller), false);
    caller.set(MASTRA_THREAD_ID_KEY, "thread-7");
    caller.set(MASTRA_RESOURCE_ID_KEY, "another-resource");
    assert.equal(await backgroundRunAccess(agent, storage as never, "run-7", caller), false);
    assert.equal(await backgroundRunAccess(agent, storage as never, "run-7", undefined), false);
  });

  it("pins durable agent memory to the AppKit request context", async () => {
    const requestContext = new RequestContext();
    requestContext.set(MASTRA_THREAD_ID_KEY, "thread-7");
    requestContext.set(MASTRA_RESOURCE_ID_KEY, "resource-7");
    const built = await buildAgents({
      config: {
        agents: { analyst: { instructions: "Answer directly." } },
        agentMaxStepsCheck: false,
      },
      context: undefined,
      memoryBuilder: Object.assign(new MemoryBuilder({}), { forAgent: () => new Memory() }),
      log: logger("test/chat"),
    });

    const options = await built.agents.analyst.getDefaultOptions({ requestContext });
    assert.equal(options.maxSteps, 25);
    assert.deepEqual(options.memory, { thread: "thread-7", resource: "resource-7" });
    assert.equal(typeof options.onFinish, "function");
  });

  it("overrides request-body memory ids with trusted AppKit routing", () => {
    const requestContext = new RequestContext();
    requestContext.set(MASTRA_THREAD_ID_KEY, "thread-7");
    requestContext.set(MASTRA_RESOURCE_ID_KEY, "resource-7");

    assert.deepEqual(
      withRequestMemoryScope(
        { memory: { thread: "untrusted-thread", resource: "untrusted-resource" } },
        requestContext,
      ),
      { memory: { thread: "thread-7", resource: "resource-7" } },
    );
  });
});
