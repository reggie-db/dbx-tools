/**
 * Official Mastra AI SDK chat routes for browser-compatible UI streams.
 *
 * @module
 */

import { log, toError, isRecord, sleep } from "@dbx-tools/shared-core";
import {
  MASTRA_ROUTES,
  MODEL_ROUTE_PART_TYPE,
  MODEL_USAGE_PART_TYPE,
  RESPONSE_COMPLETE_PART_TYPE,
  TURN_REPLAY_PART_TYPE,
  type TurnReplayPartData,
  isStaleMastraResumeError,
  STALE_MASTRA_RESUME_STREAM_TEXT,
} from "@dbx-tools/shared-mastra";
import { handleChatStream, toAISdkStream } from "@mastra/ai-sdk";
import type { Agent } from "@mastra/core/agent";
import { AGENT_STREAM_TOPIC, DurableStepIds, isDurableAgent } from "@mastra/core/agent/durable";
import type { DurableAgent } from "@mastra/core/agent/durable";
import type { Mastra } from "@mastra/core/mastra";
import {
  MASTRA_RESOURCE_ID_KEY,
  MASTRA_THREAD_ID_KEY,
  type RequestContext,
} from "@mastra/core/request-context";
import { registerApiRoute } from "@mastra/core/server";
import type { DataChunkType, MastraStreamTransform } from "@mastra/core/stream";
import { createUIMessageStreamResponse } from "ai";

import { developmentChatErrorText } from "./_chat-errors.ts";
import { activeChatTracingOptions } from "./_telemetry.ts";
import { buildToolInputTransform } from "./_tool-input.ts";
import type { MastraPluginConfig } from "./config.ts";
import {
  buildFollowUpSuggestionsTransform,
  FOLLOW_UP_GENERATION_ENABLED_KEY,
  FOLLOW_UP_NATIVE_QUESTIONS_KEY,
  FOLLOW_UP_RUN_ID_KEY,
  FOLLOW_UP_USER_TEXT_KEY,
  resolveFollowUpSuggestionsConfig,
} from "./follow-up-suggestions.ts";
import { requestMemoryScope, withRequestMemoryScope } from "./memory.ts";
import { modelRoutePartData, modelUsagePartData } from "./model-usage.ts";
import { MASTRA_MCP_APPROVAL_RUN_KEY } from "./request-context.ts";
import { buildTraceMessageTransform } from "./trace-message.ts";

const logger = log.logger("mastra/chat");

/** Keep a quiet chat stream below the Databricks Apps ingress idle window. */
export const CHAT_STREAM_KEEPALIVE_MS = 10_000;

/** Bound reconnects to producerless durable-run topics before ingress times out. */
export const CHAT_RUN_OBSERVE_IDLE_TIMEOUT_MS = 15_000;

/** Maximum age for a persisted `running` snapshot without a local producer. */
const CHAT_REMOTE_RUN_FRESHNESS_MS = 60_000;

type ChatStream = Awaited<ReturnType<typeof handleChatStream>>;
type ChatStreamChunk = ChatStream extends ReadableStream<infer Chunk> ? Chunk : never;

const chatStreamHeartbeat = (): ChatStreamChunk =>
  ({
    type: "data-stream-heartbeat",
    data: null,
    transient: true,
  }) as ChatStreamChunk;

/** Mark the answer complete while post-turn processors continue before finish. */
export function buildResponseCompleteTransform(): MastraStreamTransform {
  return () => {
    let emitted = false;
    return new TransformStream({
      transform(chunk, controller) {
        controller.enqueue(chunk);
        if (
          !emitted &&
          chunk.type === "step-finish" &&
          chunk.payload.stepResult.isContinued !== true &&
          (chunk.payload.output.toolCalls?.length ?? 0) === 0
        ) {
          emitted = true;
          const part: DataChunkType = {
            type: RESPONSE_COMPLETE_PART_TYPE,
            data: null,
            transient: true,
          };
          controller.enqueue(part as never);
        }
      },
    });
  };
}

/** Emit the selected route before the first model stream chunk. */
export function buildModelRouteTransform(
  requestContext: RequestContext,
  runId: string,
): MastraStreamTransform {
  return () => {
    let emitted = false;
    return new TransformStream({
      transform(chunk, controller) {
        if (!emitted) {
          const data = modelRoutePartData(requestContext, runId);
          if (data) {
            emitted = true;
            const part: DataChunkType = { type: MODEL_ROUTE_PART_TYPE, data };
            controller.enqueue(part as never);
          }
        }
        controller.enqueue(chunk);
      },
    });
  };
}

/** Emit authoritative cumulative model usage after every completed model step. */
export function buildModelUsageTransform(
  requestContext: RequestContext,
  runId: string,
): MastraStreamTransform {
  return () => {
    return new TransformStream({
      transform(chunk, controller) {
        controller.enqueue(chunk);
        if (chunk.type !== "step-finish") return;
        const data = modelUsagePartData(
          requestContext,
          chunk.payload.totalUsage ?? chunk.payload.output.usage,
          runId,
        );
        if (!data) return;
        const part: DataChunkType = { type: MODEL_USAGE_PART_TYPE, data };
        controller.enqueue(part as never);
      },
    });
  };
}

function chatStreamTransforms(
  runId: string,
  generatedFollowUps: boolean,
  startTitle?: () => Promise<string | undefined>,
  requestContext?: RequestContext,
): readonly MastraStreamTransform[] {
  return [
    ...(requestContext ? [buildModelRouteTransform(requestContext, runId)] : []),
    buildResponseCompleteTransform(),
    ...(requestContext ? [buildModelUsageTransform(requestContext, runId)] : []),
    ...(generatedFollowUps ? [buildFollowUpSuggestionsTransform(runId)] : []),
    ...(startTitle ? [buildThreadTitleTransform(startTitle)] : []),
  ];
}

type ThreadTitleAgent = Pick<Agent, "getMemory">;
const THREAD_TITLE_MAX_LENGTH = 80;

function threadTitleFromUserText(userText: string): string | undefined {
  const title = userText.replace(/\s+/gu, " ").trim();
  if (!title) return undefined;
  if (title.length <= THREAD_TITLE_MAX_LENGTH) return title;
  const shortened = title.slice(0, THREAD_TITLE_MAX_LENGTH + 1);
  const boundary = shortened.lastIndexOf(" ");
  return `${shortened.slice(0, boundary > 0 ? boundary : THREAD_TITLE_MAX_LENGTH).trimEnd()}…`;
}

/** Start one title generation and persistence future for a new thread. */
export function startThreadTitle(options: {
  agent: ThreadTitleAgent;
  requestContext: RequestContext;
  userText: string | undefined;
}): Promise<string | undefined> {
  const { agent, requestContext, userText } = options;
  const scope = requestMemoryScope(requestContext);
  if (!scope || !userText) return Promise.resolve(undefined);

  return (async () => {
    const memory = await agent.getMemory({ requestContext });
    if (!memory) return undefined;
    const existing = await memory.getThreadById({ threadId: scope.thread });
    if (existing?.title?.trim()) return undefined;

    const title = threadTitleFromUserText(userText);
    if (!title) return undefined;

    const current = await memory.getThreadById({ threadId: scope.thread });
    if (current?.title?.trim()) return undefined;
    if (current) {
      await memory.updateThread({ id: scope.thread, title });
      return title;
    }
    await memory.createThread({
      threadId: scope.thread,
      resourceId: scope.resource,
      title,
    });
    return title;
  })().catch((error) => {
    logger.warn("thread title generation failed", { error: toError(error) });
    return undefined;
  });
}

/** Start title persistence after the answer completes without delaying the stream. */
export function buildThreadTitleTransform(
  startTitle: () => Promise<string | undefined>,
): MastraStreamTransform {
  return () => {
    let started = false;
    return new TransformStream({
      transform(chunk, controller) {
        controller.enqueue(chunk);
        if (!started && chunk.type === RESPONSE_COMPLETE_PART_TYPE) {
          started = true;
          void startTitle();
        }
      },
    });
  };
}

interface DeferredChatStreamSource {
  stream: ChatStream;
  detach?: () => void;
}

function deferredChatStream(
  open: () => Promise<DeferredChatStreamSource>,
  options: { replay?: boolean } = {},
): Response {
  let reader: ReturnType<ChatStream["getReader"]> | undefined;
  let detach: (() => void) | undefined;
  let settled = false;

  const stream = new ReadableStream<ChatStreamChunk>({
    start(controller) {
      controller.enqueue(chatStreamHeartbeat());

      void (async () => {
        try {
          const source = await open();
          const opened = source.stream;
          detach = source.detach;
          if (settled) {
            detach?.();
            await opened.cancel();
            return;
          }
          reader = opened.pipeThrough(buildToolInputTransform()).getReader();
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            controller.enqueue(value);
          }
        } catch (error) {
          if (!settled) {
            if (options.replay) {
              controller.error(
                new Error("The durable replay is incomplete or no longer available."),
              );
              settled = true;
            } else {
              controller.enqueue({ type: "error", errorText: serializeChatStreamError(error) });
            }
          }
        } finally {
          const shouldClose = !settled;
          settled = true;
          detach?.();
          reader?.releaseLock();
          if (shouldClose) controller.close();
        }
      })();
    },
    async cancel(reason) {
      settled = true;
      detach?.();
      await reader?.cancel(reason);
    },
  });
  return createUIMessageStreamResponse({
    stream,
    keepAliveMs: CHAT_STREAM_KEEPALIVE_MS,
  });
}

async function backgroundRunAvailable(agent: DurableAgent, runId: string): Promise<boolean> {
  if (agent.runRegistry.has(runId)) return true;
  const active = await agent.listActiveRuns();
  const run = active.runs.find((candidate) => candidate.runId === runId);
  if (!run) return false;
  const updatedAt =
    run.updatedAt instanceof Date ? run.updatedAt.getTime() : Date.parse(String(run.updatedAt));
  return Number.isFinite(updatedAt) && Date.now() - updatedAt <= CHAT_REMOTE_RUN_FRESHNESS_MS;
}

async function observeBackgroundRun(agent: DurableAgent, runId: string) {
  const available = await Promise.race([
    backgroundRunAvailable(agent, runId),
    sleep(CHAT_RUN_OBSERVE_IDLE_TIMEOUT_MS).then(() => false),
  ]);
  if (!available) throw new Error(`Run ${runId} is no longer available`);

  const pending = agent.observe(runId, {
    idleTimeoutMs: CHAT_RUN_OBSERVE_IDLE_TIMEOUT_MS,
    isAlive: () =>
      Promise.race([
        backgroundRunAvailable(agent, runId),
        sleep(CHAT_RUN_OBSERVE_IDLE_TIMEOUT_MS).then(() => false),
      ]),
  });
  return Promise.race([
    pending,
    sleep(CHAT_RUN_OBSERVE_IDLE_TIMEOUT_MS).then(() => {
      throw new Error(`Run ${runId} is no longer available`);
    }),
  ]);
}

/** Replay one durable run from native server cache for an on-demand raw export. */
async function replayBackgroundRun(agent: DurableAgent, runId: string) {
  let unavailable = false;
  let suspended = false;
  const observed = await agent.observe(runId, {
    closeOnSuspend: true,
    idleTimeoutMs: CHAT_RUN_OBSERVE_IDLE_TIMEOUT_MS,
    onSuspended() {
      suspended = true;
    },
    onError(event) {
      // Native observation timeouts carry runDead, unlike persisted run errors.
      // Preserve genuine failed-run events but never export an observer timeout
      // as if it were part of the original turn.
      if ("runDead" in event) unavailable = true;
    },
  });
  return {
    ...observed,
    unavailable: () => unavailable,
    /** A terminal event means every earlier suspension in the log was resumed. */
    settled() {
      suspended = false;
    },
    completeness(): TurnReplayPartData {
      return unavailable
        ? { complete: false, reason: "unavailable" }
        : suspended
          ? { complete: false, reason: "suspended" }
          : { complete: true };
    },
  };
}

/**
 * Authorize native run observation against trusted routing, not a supplied run ID.
 * The native observer checks agent identity but reuses the original run context.
 * Read its existing registry/snapshot owners; never keep a parallel access cache.
 */
export async function backgroundRunAccess(
  agent: DurableAgent,
  mastra: Pick<Mastra, "getStorage">,
  runId: string,
  requestContext: RequestContext | undefined,
): Promise<boolean> {
  const scope = requestMemoryScope(requestContext);
  if (!scope) return false;
  const matches = (resource: unknown, thread: unknown) =>
    resource === scope.resource && thread === scope.thread;
  const entry = agent.runRegistry.get(runId);
  if (entry?.requestContext) {
    return matches(
      entry.requestContext.get(MASTRA_RESOURCE_ID_KEY),
      entry.requestContext.get(MASTRA_THREAD_ID_KEY),
    );
  }
  const memory = agent.runRegistry.getMemoryInfo(runId);
  if (memory?.resourceId && memory.threadId) return matches(memory.resourceId, memory.threadId);
  const store = await mastra.getStorage()?.getStore("workflows");
  for (const workflowName of [DurableStepIds.AGENTIC_LOOP, DurableStepIds.AGENTIC_EXECUTION]) {
    const run = await store?.getWorkflowRunById({ runId, workflowName });
    if (!run) continue;
    const snapshot: unknown =
      typeof run.snapshot === "string" ? JSON.parse(run.snapshot) : run.snapshot;
    if (!isRecord(snapshot) || !isRecord(snapshot.context)) continue;
    const input = snapshot.context.input;
    if (
      !isRecord(input) ||
      input.__workflowKind !== "durable-agent" ||
      input.agentId !== agent.id
    ) {
      continue;
    }
    const entries = input.requestContextEntries;
    if (!isRecord(entries)) return false;
    return matches(entries[MASTRA_RESOURCE_ID_KEY], entries[MASTRA_THREAD_ID_KEY]);
  }
  return false;
}

/** Client request cancellation is detached only for durable background agents. */
export function agentAbortSignal(agent: unknown, signal: AbortSignal): AbortSignal | undefined {
  return isDurableAgent(agent) ? undefined : signal;
}

function latestUserText(value: unknown): string | undefined {
  if (!Array.isArray(value)) return undefined;
  for (let index = value.length - 1; index >= 0; index -= 1) {
    const message = value[index];
    if (!isRecord(message) || message.role !== "user") continue;
    if (typeof message.content === "string" && message.content.trim()) {
      return message.content.trim();
    }
    if (!Array.isArray(message.parts)) continue;
    const text = message.parts
      .flatMap((part) =>
        isRecord(part) && part.type === "text" && typeof part.text === "string" ? [part.text] : [],
      )
      .join("\n")
      .trim();
    if (text) return text;
  }
  return undefined;
}

/** Register detached chat, durable observation, and explicit abort routes. */
export function agentChatRoutes(config: MastraPluginConfig = {}) {
  const followUps = resolveFollowUpSuggestionsConfig(config.followUpSuggestions);
  const sendReasoning = config.sendReasoning !== false;
  const chatPath = `${MASTRA_ROUTES.chat}/:agentId` as `${string}:agentId`;
  const runPath =
    `${MASTRA_ROUTES.chat}/:agentId${MASTRA_ROUTES.runs}/:runId` as `${string}:agentId${string}:runId`;
  const abortPath =
    `${runPath}${MASTRA_ROUTES.abort}` as `${string}:agentId${string}:runId${string}`;
  return [
    registerApiRoute(chatPath, {
      method: "POST",
      handler: async (context) => {
        const params = await context.req.json();
        const mastra = context.get("mastra");
        const agentId = context.req.param("agentId");
        if (!agentId) throw new Error("Agent ID is required");
        const middlewareRequestContext = context.get("requestContext");
        const requestContext = middlewareRequestContext || params.requestContext;
        if (middlewareRequestContext && params.requestContext) {
          mastra
            .getLogger()
            ?.warn('Multiple "requestContext" sources provided. Using middleware context.');
        }
        const versionId = context.req.query("versionId");
        const rawStatus = context.req.query("status");
        if (versionId && rawStatus) {
          throw new Error('Query parameters "versionId" and "status" are mutually exclusive');
        }
        if (rawStatus && rawStatus !== "draft" && rawStatus !== "published") {
          throw new Error('Query parameter "status" must be "draft" or "published"');
        }
        const status = rawStatus as "draft" | "published" | undefined;
        const agent = mastra.getAgentById(agentId);
        const abortSignal = agentAbortSignal(agent, context.req.raw.signal);
        const runId =
          typeof params.runId === "string" && params.runId ? params.runId : crypto.randomUUID();
        // A fresh server token prevents a caller from reusing an old run id to
        // inherit its approvals. Resumes retain the original trusted native context.
        if (params.resumeData === undefined) {
          requestContext.setRaw(MASTRA_MCP_APPROVAL_RUN_KEY, crypto.randomUUID());
        }
        const userText = latestUserText(params.messages);
        if (userText) requestContext.setRaw(FOLLOW_UP_USER_TEXT_KEY, userText);
        requestContext.setRaw(
          FOLLOW_UP_GENERATION_ENABLED_KEY,
          params.generateFollowUpSuggestions !== false,
        );
        requestContext.setRaw(FOLLOW_UP_NATIVE_QUESTIONS_KEY, []);
        requestContext.setRaw(FOLLOW_UP_RUN_ID_KEY, runId);
        const startTitle = () => startThreadTitle({ agent, requestContext, userText });
        const tracingOptions = activeChatTracingOptions(undefined);
        return deferredChatStream(async () => {
          return {
            stream: (
              await handleChatStream({
                mastra,
                agentId,
                ...(versionId
                  ? { agentVersion: { versionId } }
                  : status
                    ? { agentVersion: { status } }
                    : {}),
                params: withRequestMemoryScope(
                  {
                    ...params,
                    runId,
                    requestContext,
                    ...(tracingOptions ? { tracingOptions } : {}),
                    ...(abortSignal ? { abortSignal } : {}),
                  },
                  requestContext,
                ),
                experimentalTransform: chatStreamTransforms(
                  runId,
                  Boolean(followUps && followUps.mode !== "genie"),
                  startTitle,
                  requestContext,
                ),
                version: "v7",
                sendReasoning,
                sendSources: true,
                onError: serializeChatStreamError,
              })
            ).pipeThrough(buildTraceMessageTransform(requestContext)),
          };
        });
      },
    }),
    registerApiRoute(runPath, {
      method: "GET",
      handler: async (context) => {
        const mastra = context.get("mastra");
        const agentId = context.req.param("agentId");
        const runId = context.req.param("runId");
        if (!agentId || !runId) throw new Error("Agent ID and run ID are required");
        const agent = mastra.getAgentById(agentId);
        if (!isDurableAgent(agent)) {
          return Response.json(
            { error: `Agent ${agentId} does not support background turns` },
            { status: 409 },
          );
        }
        const snapshot = context.req.query("snapshot");
        if (snapshot !== undefined && snapshot !== "1") {
          return Response.json(
            { error: 'Query parameter "snapshot" must be "1"' },
            { status: 400 },
          );
        }
        if (!(await backgroundRunAccess(agent, mastra, runId, context.get("requestContext")))) {
          return Response.json({ error: "Run not found or no longer available" }, { status: 404 });
        }
        // Hono dispatches HEAD through the GET route while preserving req.method.
        // Do not open a replay observer for an availability probe.
        if (context.req.method === "HEAD") {
          const history = await agent.pubsub.getHistory(AGENT_STREAM_TOPIC(runId));
          return new Response(null, {
            status: history.length > 0 ? 200 : 404,
            headers: { "Cache-Control": "no-store" },
          });
        }
        const observedSnapshot =
          snapshot === "1" ? await replayBackgroundRun(agent, runId) : undefined;
        return deferredChatStream(
          async () => {
            const observed = observedSnapshot ?? (await observeBackgroundRun(agent, runId));
            return {
              stream: toAISdkStream(observed.output, {
                from: "agent",
                experimentalTransform: chatStreamTransforms(
                  runId,
                  Boolean(followUps && followUps.mode !== "genie"),
                ),
                version: "v7",
                sendReasoning,
                sendSources: true,
                onError: serializeChatStreamError,
              }).pipeThrough(
                new TransformStream({
                  transform(chunk, controller) {
                    // Observer liveness failures are not events from the original run.
                    if (
                      observedSnapshot?.unavailable() &&
                      (chunk.type === "error" || chunk.type === "finish")
                    ) {
                      return;
                    }
                    if (chunk.type === "finish" || chunk.type === "abort") {
                      observedSnapshot?.settled();
                    }
                    controller.enqueue(chunk);
                  },
                  flush(controller) {
                    if (observedSnapshot) {
                      controller.enqueue({
                        type: TURN_REPLAY_PART_TYPE,
                        data: observedSnapshot.completeness(),
                        transient: true,
                      });
                    }
                  },
                }),
              ),
              detach: observed.detach,
            };
          },
          { replay: snapshot === "1" },
        );
      },
    }),
    registerApiRoute(abortPath, {
      method: "POST",
      handler: async (context) => {
        const mastra = context.get("mastra");
        const agentId = context.req.param("agentId");
        const runId = context.req.param("runId");
        if (!agentId || !runId) throw new Error("Agent ID and run ID are required");
        const agent = mastra.getAgentById(agentId);
        if (!isDurableAgent(agent)) {
          return Response.json(
            { error: `Agent ${agentId} does not support background turns` },
            { status: 409 },
          );
        }
        if (!(await backgroundRunAccess(agent, mastra, runId, context.get("requestContext")))) {
          return Response.json({ error: "Run not found or no longer available" }, { status: 404 });
        }
        return Response.json({ aborted: agent.abortRunStream(runId) });
      },
    }),
  ];
}

/**
 * Keep a late or duplicate resume from failing the UI stream. Mastra's
 * resume path can surface a workflow error after another client already
 * resolved the same approval.
 */
function serializeChatStreamError(error: unknown): string {
  if (isStaleMastraResumeError(error)) {
    logger.warn("ignored stale mastra resume", {
      error: toError(error),
    });
    return STALE_MASTRA_RESUME_STREAM_TEXT;
  }
  logger.warn("chat stream failed", { error });
  if (process.env.NODE_ENV === "development") return developmentChatErrorText(error);
  return "The response could not be completed.";
}
