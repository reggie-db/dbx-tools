import assert from "node:assert/strict";
import { once } from "node:events";
import { describe, it } from "node:test";
import { log } from "@dbx-tools/shared-core";
import { Agent } from "@mastra/core/agent";
import { AGENT_STREAM_TOPIC, createDurableAgent, isDurableAgent } from "@mastra/core/agent/durable";
import { Mastra } from "@mastra/core/mastra";
import {
  MASTRA_RESOURCE_ID_KEY,
  MASTRA_THREAD_ID_KEY,
  RequestContext,
} from "@mastra/core/request-context";
import { InMemoryStore } from "@mastra/core/storage";
import { MastraLanguageModelV2Mock } from "@mastra/core/test-utils/llm-mock";
import { createTool } from "@mastra/core/tools";
import { MastraServer } from "@mastra/express";
import express from "express";
import { z } from "zod";

import { buildAgents } from "../src/agents.ts";
import { agentChatRoutes } from "../src/chat.ts";
import { MASTRA_MODEL_ROUTE_KEY } from "../src/serving.ts";

describe("native durable Raw Events replay", () => {
  /** `writes` is the number of approval-gated tool calls made before the answer. */
  async function fixture(failed = false, writes = 0) {
    const suspended = writes > 0;
    let calls = 0;
    const model = new MastraLanguageModelV2Mock({
      doStream: async () => ({
        stream: new ReadableStream({
          start(controller) {
            controller.enqueue({ type: "stream-start", warnings: [] });
            if (failed) {
              controller.enqueue({
                type: "error",
                error: new Error("Native model failure", {
                  cause: Object.assign(new Error("Provider throttled"), {
                    statusCode: 429,
                    requestId: "provider-request-17",
                    responseBody: '{"error":{"code":"rate_limit","access_token":"private-token"}}',
                  }),
                }),
              });
              controller.close();
              return;
            }
            if (calls < writes) {
              calls += 1;
              controller.enqueue({
                type: "tool-call",
                toolCallId: `pending-write-${calls}`,
                toolName: "write",
                input: "{}",
              });
              controller.enqueue({
                type: "finish",
                finishReason: "tool-calls",
                usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
              });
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
    // Configure the native durable tool gate on the owner directly; this fixture
    // uses native in-memory storage rather than the plugin's Postgres composition.
    const agents = suspended
      ? {
          assistant: createDurableAgent({
            agent: new Agent({
              id: "assistant",
              name: "assistant",
              instructions: "Save a change.",
              model,
              tools: {
                write: createTool({
                  id: "write",
                  description: "Save a change.",
                  requireApproval: true,
                  inputSchema: z.object({}),
                  execute: async () => ({ saved: true }),
                }),
              },
            }),
          }),
        }
      : built.agents;
    const mastra = new Mastra({
      agents,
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
    const result = await agent.stream("Print READY.", { requestContext, closeOnSuspend: true });
    for await (const _chunk of result.fullStream) {
      // Drain the producer before requesting a fresh native observer.
    }
    const route = agentChatRoutes().find((candidate) => candidate.method === "GET");
    assert.ok(route && "handler" in route);
    const response = async (method = "GET") =>
      (await route.handler(
        {
          get: (key: string) =>
            key === "mastra" ? mastra : key === "requestContext" ? requestContext : undefined,
          req: {
            method,
            param: (key: string) => (key === "agentId" ? "assistant" : result.runId),
            query: () => "1",
          },
        } as never,
        async () => {},
      )) as Response;
    const approve = async (toolCallId: string) => {
      const resumed = await agent.approveToolCall({
        runId: result.runId,
        toolCallId,
        requestContext,
        closeOnSuspend: true,
      });
      for await (const _chunk of resumed.fullStream) {
        // Drain the resumed run before replaying it.
      }
    };
    return { agent, approve, mastra, response, requestContext, result };
  }

  it("replays settled turns with native model-selection and route metadata", async () => {
    const test = await fixture();
    const response = await test.response();
    assert.equal(response.status, 200);
    const replay = await response.text();
    assert.match(replay, /READY/);
    assert.doesNotMatch(replay, /Model selected/);
    assert.match(replay, /"requestedModel":"auto"/);
    assert.match(replay, /"model":"selected-model"/);
    assert.match(replay, /"type":"finish"/);
    assert.match(replay, /"type":"data-turn-replay","data":\{"complete":true\}/);
  });

  it("checks replay availability without opening an observer or returning events", async () => {
    const test = await fixture();
    test.agent.observe = async () => {
      throw new Error("Availability must not open an observer");
    };
    const response = await test.response("HEAD");
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(await response.text(), "");

    // A persisted workflow can outlive the native event log.
    await test.agent.pubsub.clearTopic(AGENT_STREAM_TOPIC(test.result.runId));
    assert.equal((await test.response("HEAD")).status, 404);
  });

  it("serves lightweight HEAD probes through native Express and Hono registration", async () => {
    const test = await fixture();
    test.agent.observe = async () => {
      throw new Error("Availability must not open an observer");
    };
    const app = express();
    app.use((_req, res, next) => {
      res.locals.requestContext = test.requestContext;
      next();
    });
    const adapter = new MastraServer({
      app,
      mastra: test.mastra,
      customApiRoutes: agentChatRoutes(),
    });
    await adapter.registerCustomApiRoutes();
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const address = server.address();
      assert.ok(address && typeof address !== "string");
      const url = `http://127.0.0.1:${address.port}/chat/assistant/runs/${test.result.runId}?snapshot=1`;
      const available = await fetch(url, { method: "HEAD" });
      assert.equal(available.status, 200);
      assert.equal(available.headers.get("cache-control"), "no-store");
      assert.equal(await available.text(), "");
      await test.agent.pubsub.clearTopic(AGENT_STREAM_TOPIC(test.result.runId));
      assert.equal((await fetch(url, { method: "HEAD" })).status, 404);
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
  });

  it("preserves native failed-turn events in a downloadable replay", async () => {
    const test = await fixture(true);
    const response = await test.response();
    assert.equal(response.status, 200);
    const replay = await response.text();
    assert.match(replay, /"type":"error"/);
    assert.match(replay, /"finishReason":"error"/);
    assert.match(replay, /model rate limit was reached/);
    assert.doesNotMatch(replay, /Provider throttled|provider-request-17|private-token/);
  });

  it("replays the original provider error details in development mode", async () => {
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = "development";
    try {
      const test = await fixture(true);
      const history = await test.agent.pubsub.getHistory(AGENT_STREAM_TOPIC(test.result.runId));
      assert.match(JSON.stringify(history), /Native model failure/);
      const response = await test.response();
      const replay = await response.text();
      assert.match(replay, /Native model failure/);
      assert.match(replay, /Provider throttled/);
      assert.match(replay, /provider-request-17/);
      assert.match(replay, /rate_limit/);
      assert.match(replay, /stack/);
      assert.match(replay, /REDACTED/);
      assert.doesNotMatch(replay, /private-token/);
      assert.match(replay, /"complete":true/);
    } finally {
      if (previous === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previous;
    }
  });

  it("downloads a suspended turn with approval events and explicit incomplete status", async () => {
    const test = await fixture(false, 1);
    const response = await test.response();
    assert.equal(response.status, 200);
    const replay = await response.text();
    assert.match(replay, /"type":"tool-approval-request"/);
    assert.match(replay, /"toolCallId":"pending-write-1"/);
    assert.match(replay, /"complete":false,"reason":"suspended"/);
  });

  it("reports a turn complete only after its last approval is resumed", async () => {
    const test = await fixture(false, 2);
    await test.approve("pending-write-1");
    const paused = await (await test.response()).text();
    assert.match(paused, /"toolCallId":"pending-write-2"/);
    assert.match(paused, /"complete":false,"reason":"suspended"/);

    await test.approve("pending-write-2");
    const finished = await (await test.response()).text();
    assert.match(finished, /READY/);
    assert.match(finished, /"type":"data-turn-replay","data":\{"complete":true\}/);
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
    test.agent.pubsub.getHistory = async () => {
      throw new Error("Do not inspect another caller's replay");
    };
    assert.equal((await test.response("HEAD")).status, 404);
  });

  it("marks observer timeouts incomplete instead of exporting a synthetic failed-run event", async () => {
    const test = await fixture();
    const observe = test.agent.observe.bind(test.agent);
    test.agent.observe = async (runId, options) => {
      await options?.onError?.({
        error: new Error("Durable agent stream idle for 15000ms with no live producer"),
      } as Parameters<NonNullable<typeof options.onError>>[0]);
      return observe(runId, options);
    };
    const response = await test.response();
    const replay = await response.text();
    assert.match(replay, /READY/);
    assert.match(replay, /"complete":false,"reason":"unavailable"/);
    assert.doesNotMatch(replay, /stream idle/);
  });
});
