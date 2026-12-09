import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { log } from "@dbx-tools/shared-core";
import { isDurableAgent } from "@mastra/core/agent/durable";
import { Mastra } from "@mastra/core/mastra";
import {
  MASTRA_RESOURCE_ID_KEY,
  MASTRA_THREAD_ID_KEY,
  RequestContext,
} from "@mastra/core/request-context";
import { InMemoryStore } from "@mastra/core/storage";
import { MastraLanguageModelV2Mock } from "@mastra/core/test-utils/llm-mock";

import { buildAgents } from "../src/agents.ts";
import { agentChatRoutes } from "../src/chat.ts";
import { MASTRA_MODEL_ROUTE_KEY } from "../src/serving.ts";

describe("native durable Raw Events replay", () => {
  async function fixture(failed = false) {
    const model = new MastraLanguageModelV2Mock({
      doStream: async () => ({
        stream: new ReadableStream({
          start(controller) {
            controller.enqueue({ type: "stream-start", warnings: [] });
            if (failed) {
              controller.enqueue({ type: "error", error: new Error("Native model failure") });
              controller.close();
              return;
            }
            controller.enqueue({ type: "text-start", id: "answer" });
            controller.enqueue({ type: "text-delta", id: "answer", delta: "READY" });
            controller.enqueue({ type: "text-end", id: "answer" });
            controller.enqueue({
              type: "finish",
              finishReason: "stop",
              usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
            });
            controller.close();
          },
        }),
      }),
    });
    const built = await buildAgents({
      config: {
        agentMaxStepsCheck: false,
        agents: {
          assistant: {
            instructions: "Answer directly.",
            ambientTools: false,
            codeMode: false,
            workspace: () => undefined,
            model,
          },
        },
      },
      context: undefined,
      log: log.logger("test/replay"),
    });
    const mastra = new Mastra({
      agents: built.agents,
      storage: new InMemoryStore(),
      logger: false,
    });
    const agent = mastra.getAgent("assistant");
    assert.ok(isDurableAgent(agent));
    const requestContext = new RequestContext();
    requestContext.set(MASTRA_THREAD_ID_KEY, "thread");
    requestContext.set(MASTRA_RESOURCE_ID_KEY, "owner");
    requestContext.set(MASTRA_MODEL_ROUTE_KEY, {
      requestedModel: "auto",
      model: "selected-model",
      selection: "explicit",
    });
    const result = await agent.stream("Print READY.", { requestContext });
    for await (const _chunk of result.fullStream) {
      // Drain the producer before requesting a fresh native observer.
    }
    const route = agentChatRoutes().find((candidate) => candidate.method === "GET");
    assert.ok(route && "handler" in route);
    const response = async () =>
      (await route.handler(
        {
          get: (key: string) =>
            key === "mastra" ? mastra : key === "requestContext" ? requestContext : undefined,
          req: {
            param: (key: string) => (key === "agentId" ? "assistant" : result.runId),
            query: () => "1",
          },
        } as never,
        async () => {},
      )) as Response;
    return { agent, response, requestContext, result };
  }

  it("replays settled turns with native model-selection and route metadata", async () => {
    const test = await fixture();
    const response = await test.response();
    assert.equal(response.status, 200);
    const replay = await response.text();
    assert.match(replay, /READY/);
    assert.match(replay, /Model selected/);
    assert.match(replay, /"requestedModel":"auto"/);
    assert.match(replay, /"model":"selected-model"/);
    assert.match(replay, /"type":"finish"/);
  });

  it("preserves native failed-turn events in a downloadable replay", async () => {
    const test = await fixture(true);
    const response = await test.response();
    assert.equal(response.status, 200);
    const replay = await response.text();
    assert.match(replay, /"type":"error"/);
    assert.match(replay, /"finishReason":"error"/);
  });

  it("refuses a replay belonging to another resource", async () => {
    const test = await fixture();
    test.requestContext.set(MASTRA_RESOURCE_ID_KEY, "another-owner");
    // The native registry retains the original context by reference.
    // Restore that owner separately to represent another incoming request.
    const entry = test.agent.runRegistry.get(test.result.runId);
    assert.ok(entry);
    entry.requestContext = new RequestContext([
      [MASTRA_THREAD_ID_KEY, "thread"],
      [MASTRA_RESOURCE_ID_KEY, "owner"],
    ]);
    assert.equal((await test.response()).status, 404);
  });

  it("rejects observer timeouts instead of exporting a synthetic failed-run event", async () => {
    const test = await fixture();
    const observe = test.agent.observe.bind(test.agent);
    test.agent.observe = async (runId, options) => {
      await options?.onError?.({
        error: new Error("Observation idle"),
        runDead: false,
      } as Parameters<NonNullable<typeof options.onError>>[0]);
      return observe(runId, options);
    };
    const response = await test.response();
    await assert.rejects(response.text(), /incomplete|available/);
  });
});
