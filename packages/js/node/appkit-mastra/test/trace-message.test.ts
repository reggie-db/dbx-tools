import assert from "node:assert/strict";
import {
  createMockWorkspaceClient,
  getListeningPort,
  runWithRequestContext,
} from "@databricks/appkit/testing";
import { isRecord } from "@dbx-tools/shared-core";
import {
  MLFLOW_TRACE_ID_HEADER,
  MLFLOW_TRACE_PART_TYPE,
  MODEL_ROUTE_PART_TYPE,
  MODEL_USAGE_PART_TYPE,
} from "@dbx-tools/shared-mastra";
import { Agent } from "@mastra/core/agent";
import { MessageList } from "@mastra/core/agent/message-list";
import { Mastra } from "@mastra/core/mastra";
import type { ProcessOutputResultArgs } from "@mastra/core/processors";
import { RequestContext } from "@mastra/core/request-context";
import { InMemoryStore } from "@mastra/core/storage";
import { createMockModel } from "@mastra/core/test-utils/llm-mock";
import { Memory } from "@mastra/memory";
import { InMemorySpanExporter, SimpleSpanProcessor } from "@opentelemetry/sdk-trace-base";
import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node";
import type { UIMessageChunk } from "ai";
import express from "express";
import { describe, it } from "vitest";
import {
  buildTraceMessageProcessor,
  buildTraceMessageTransform,
  MASTRA_MLFLOW_TRACE_ID_KEY,
  stripUntrustedTraceParts,
} from "../index.ts";
import { attachChatTurnTelemetry } from "../src/_telemetry.ts";
import { MastraServer } from "../src/_server-adapter.ts";
import { clearTrustedRequestContext } from "../src/server.ts";

const traceId = `tr-${"a".repeat(32)}`;

describe("trusted trace message persistence", () => {
  it("removes forged input parts and context while retaining application data", () => {
    const part = { type: MLFLOW_TRACE_PART_TYPE, data: { traceId } };
    const text = { type: "text", text: "hello" };
    assert.deepEqual(
      stripUntrustedTraceParts([
        {
          parts: [
            part,
            { type: MODEL_ROUTE_PART_TYPE, data: {} },
            { type: MODEL_USAGE_PART_TYPE, data: {} },
            text,
          ],
        },
        { content: [part, text] },
        { content: { format: 2, parts: [part, text] } },
      ]),
      [{ parts: [text] }, { content: [text] }, { content: { format: 2, parts: [text] } }],
    );
    const requestContext = new RequestContext();
    requestContext.setRaw(MASTRA_MLFLOW_TRACE_ID_KEY, traceId);
    requestContext.setRaw("storeId", "store-1");
    clearTrustedRequestContext(requestContext);
    assert.equal(requestContext.hasRaw(MASTRA_MLFLOW_TRACE_ID_KEY), false);
    assert.equal(requestContext.getRaw("storeId"), "store-1");
  });

  it("deduplicates the native persisted part and ignores malformed identity", async () => {
    const messageList = new MessageList().add(
      { id: "answer", role: "assistant", parts: [{ type: "text", text: "answer" }] },
      "response",
    );
    const requestContext = new RequestContext();
    const args: ProcessOutputResultArgs = {
      messageList,
      messages: messageList.get.response.db(),
      requestContext,
      state: {},
      retryCount: 0,
      abort: () => {
        throw new Error("unexpected abort");
      },
      result: {
        text: "answer",
        finishReason: "stop",
        steps: [],
        usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
      },
    };
    const processor = buildTraceMessageProcessor();
    requestContext.setRaw(MASTRA_MLFLOW_TRACE_ID_KEY, "forged");
    await processor.processOutputResult?.(args);
    assert.equal(messageList.get.response.db()[0]?.content.parts.length, 1);
    requestContext.setRaw(MASTRA_MLFLOW_TRACE_ID_KEY, traceId);
    await processor.processOutputResult?.(args);
    await processor.processOutputResult?.(args);
    const parts = messageList.get.response
      .db()[0]
      ?.content.parts.filter((part) => part.type === MLFLOW_TRACE_PART_TYPE);
    assert.equal(parts?.length, 1);
    const part = parts?.[0];
    assert.ok(part && "data" in part);
    assert.deepEqual(part.data, { traceId });
  });

  it("persists through public native agent registration and memory recall", async () => {
    const storage = new InMemoryStore({ id: "trace-memory" });
    const memory = new Memory({ storage, options: { generateTitle: false, lastMessages: 10 } });
    const agent = new Agent({
      id: "trace-agent",
      name: "Trace agent",
      instructions: "Reply briefly.",
      model: createMockModel({ mockText: "hello", version: "v2" }),
      memory,
      outputProcessors: [buildTraceMessageProcessor()],
    });
    const requestContext = new RequestContext();
    requestContext.setRaw(MASTRA_MLFLOW_TRACE_ID_KEY, traceId);
    const result = await agent.stream("hello", {
      requestContext,
      memory: { thread: "trace-thread", resource: "viewer-1" },
    });
    await result.consumeStream();
    const history = await memory.recall({ threadId: "trace-thread", resourceId: "viewer-1" });
    const parts = history.messages
      .filter((message) => message.role === "assistant")
      .flatMap((message) => message.content.parts);
    assert.equal(parts.filter((part) => part.type === MLFLOW_TRACE_PART_TYPE).length, 1);
  });

  it("delivers the durable copy before finish without network work", async () => {
    const requestContext = new RequestContext();
    requestContext.setRaw(MASTRA_MLFLOW_TRACE_ID_KEY, traceId);
    const chunks: UIMessageChunk[] = [];
    const stream = new ReadableStream<UIMessageChunk>({
      start(controller) {
        controller.enqueue({ type: "start", messageId: "answer" });
        controller.enqueue({ type: "finish" });
        controller.close();
      },
    }).pipeThrough(buildTraceMessageTransform(requestContext));
    for await (const chunk of stream) chunks.push(chunk);
    assert.deepEqual(
      chunks.map((chunk) => chunk.type),
      ["start", MLFLOW_TRACE_PART_TYPE, "finish"],
    );
    assert.deepEqual(chunks[1], { type: MLFLOW_TRACE_PART_TYPE, data: { traceId } });
  });

  it("sanitizes inference inputs in the common native auth middleware", async () => {
    const exporter = new InMemorySpanExporter();
    const provider = new NodeTracerProvider({
      spanProcessors: [new SimpleSpanProcessor(exporter)],
    });
    provider.register();
    const app = express();
    app.use(express.json());
    attachChatTurnTelemetry(app);
    const observedTraceIds: unknown[] = [];
    const agent = new Agent({
      id: "boundary",
      name: "Boundary",
      instructions: "Reply briefly.",
      model: createMockModel({ mockText: "hello", version: "v2" }),
      outputProcessors: [
        {
          id: "inspect-boundary",
          processOutputResult({ messageList, requestContext }) {
            observedTraceIds.push(requestContext?.getRaw(MASTRA_MLFLOW_TRACE_ID_KEY));
            const users = messageList.get.all.db().filter((message) => message.role === "user");
            assert.ok(users.length > 0);
            assert.ok(
              users.every((message) =>
                message.content.parts.every((part) => part.type !== MLFLOW_TRACE_PART_TYPE),
              ),
            );
            return messageList;
          },
        },
        buildTraceMessageProcessor(),
      ],
    });
    const adapter = new MastraServer(
      {},
      { mlflowFeedback: false },
      { app, mastra: new Mastra({ logger: false, agents: { boundary: agent } }), prefix: "" },
    );
    await adapter.init();
    app.post("/chat/boundary", (req, res) =>
      res.json({
        messages: req.body.messages,
        tracingOptions: req.body.tracingOptions,
        traceId: res.locals.requestContext.getRaw(MASTRA_MLFLOW_TRACE_ID_KEY),
      }),
    );
    const server = app.listen(0, "127.0.0.1");
    const port = await getListeningPort(server);
    const client = createMockWorkspaceClient();
    try {
      await runWithRequestContext(
        async () => {
          const response = await fetch(`http://127.0.0.1:${port}/chat/boundary`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              requestContext: { [MASTRA_MLFLOW_TRACE_ID_KEY]: traceId },
              tracingOptions: { traceId: "a".repeat(32) },
              messages: [
                {
                  role: "user",
                  parts: [
                    { type: "text", text: "hello" },
                    { type: MLFLOW_TRACE_PART_TYPE, data: { traceId } },
                  ],
                },
              ],
            }),
          });
          assert.equal(response.status, 200);
          const body = await response.json();
          assert.ok(isRecord(body) && isRecord(body.tracingOptions));
          assert.deepEqual(body.messages, [
            { role: "user", parts: [{ type: "text", text: "hello" }] },
          ]);
          assert.notEqual(body.traceId, traceId);
          assert.equal(body.traceId, response.headers.get(MLFLOW_TRACE_ID_HEADER));
          assert.equal(body.traceId, `tr-${body.tracingOptions.traceId}`);
          for (const operation of ["stream", "generate"]) {
            const native = await fetch(`http://127.0.0.1:${port}/agents/boundary/${operation}`, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                requestContext: { [MASTRA_MLFLOW_TRACE_ID_KEY]: traceId },
                tracingOptions: { traceId: "a".repeat(32) },
                messages: [
                  {
                    id: "question",
                    role: "user",
                    parts: [
                      { type: "text", text: "hello" },
                      { type: MLFLOW_TRACE_PART_TYPE, data: { traceId } },
                    ],
                  },
                ],
              }),
            });
            assert.equal(native.status, 200, await native.text());
            assert.notEqual(observedTraceIds.at(-1), traceId);
            assert.equal(observedTraceIds.at(-1), native.headers.get(MLFLOW_TRACE_ID_HEADER));
          }
          assert.equal(observedTraceIds.length, 2);
        },
        { userDatabricksClient: client, serviceDatabricksClient: client, userId: "viewer-1" },
      );
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
      await provider.shutdown();
    }
  });
});
