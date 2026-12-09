import { log, toError, trimToUndefined } from "@dbx-tools/shared-core";
import {
  MLFLOW_TRACE_ID_HEADER,
  MLFLOW_TRACE_PART_TYPE,
  MODEL_ROUTE_PART_TYPE,
  MODEL_USAGE_PART_TYPE,
  ModelRoutePartDataSchema,
  ModelUsagePartDataSchema,
  type ModelRoutePartData,
  type ModelUsagePartData,
  MlflowTracePartDataSchema,
  RESPONSE_COMPLETE_PART_TYPE,
  THREAD_TITLE_PART_TYPE,
  ThreadTitlePartDataSchema,
  isStaleMastraResumeError,
} from "@dbx-tools/shared-mastra";
import { readUIMessageStream, type UIMessage, type UIMessageChunk } from "ai";
import { useCallback } from "react";
import type {
  ThreadMessageWriter,
  ThreadSessionReader,
  ThreadSessionUpdater,
} from "./chat-sessions.ts";
import type { ChatStatus } from "./types.ts";
import { withBrowserMessageTimestamps } from "../support/browser-transcript.ts";
import type { MastraStreamResponse } from "../support/mastra-client.ts";

const logger = log.logger("ui-mastra/chat");

/** Read the MLflow trace id captured by the server on a stream response. */
const readMlflowTraceId = (stream: unknown): string | undefined => {
  const headers = (stream as { headers?: { get?: (name: string) => string | null } })?.headers;
  const parsed = MlflowTracePartDataSchema.safeParse({
    traceId: trimToUndefined(headers?.get?.(MLFLOW_TRACE_ID_HEADER)),
  });
  return parsed.success ? parsed.data.traceId : undefined;
};

/** Read the trace-id fallback carried by one transient AI SDK data part. */
export const readMlflowTracePart = (chunk: UIMessageChunk): string | undefined => {
  if ((chunk as { type?: string }).type !== MLFLOW_TRACE_PART_TYPE) return undefined;
  const parsed = MlflowTracePartDataSchema.safeParse((chunk as { data?: unknown }).data);
  return parsed.success ? parsed.data.traceId : undefined;
};

/** Read a generated title synchronized onto the terminal chat stream. */
export const readThreadTitlePart = (chunk: UIMessageChunk): string | undefined => {
  if ((chunk as { type?: string }).type !== THREAD_TITLE_PART_TYPE) return undefined;
  const parsed = ThreadTitlePartDataSchema.safeParse((chunk as { data?: unknown }).data);
  return parsed.success ? parsed.data.title : undefined;
};

/** Read the resolved model and latest cumulative usage emitted after a model step. */
export const readModelUsagePart = (chunk: UIMessageChunk): ModelUsagePartData | undefined => {
  if ((chunk as { type?: string }).type !== MODEL_USAGE_PART_TYPE) return undefined;
  const parsed = ModelUsagePartDataSchema.safeParse((chunk as { data?: unknown }).data);
  return parsed.success ? parsed.data : undefined;
};

/** Read the concrete model route emitted before response generation begins. */
export const readModelRoutePart = (chunk: UIMessageChunk): ModelRoutePartData | undefined => {
  if ((chunk as { type?: string }).type !== MODEL_ROUTE_PART_TYPE) return undefined;
  const parsed = ModelRoutePartDataSchema.safeParse((chunk as { data?: unknown }).data);
  return parsed.success ? parsed.data : undefined;
};

/** Map lifecycle-only chunks onto the UI's active-turn state. */
export const chatStatusForChunk = (chunk: UIMessageChunk): ChatStatus | undefined => {
  if (chunk.type === "error") return "error";
  if ((chunk as { type?: string }).type === RESPONSE_COMPLETE_PART_TYPE) return "finishing";
  if (chunk.type === "finish" || chunk.type === "abort") return "finishing";
  return undefined;
};

/** Whether this chunk is the earliest authoritative end of the visible answer. */
export const isTurnCompletionChunk = (chunk: UIMessageChunk): boolean =>
  (chunk as { type?: string }).type === RESPONSE_COMPLETE_PART_TYPE ||
  chunk.type === "finish" ||
  chunk.type === "abort";

class StreamAborted extends Error {}

/** Stop reading once the AI SDK has delivered its real terminal chunk. */
export function closeOnTerminalChunk(
  stream: ReadableStream<UIMessageChunk>,
  onTerminal?: () => void,
  onChunk?: (chunk: UIMessageChunk) => void,
): ReadableStream<UIMessageChunk> {
  let reader: ReadableStreamDefaultReader<UIMessageChunk> | undefined;
  let cancelled = false;
  return new ReadableStream<UIMessageChunk>({
    async start(controller) {
      reader = stream.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            controller.error(new Error("Chat stream ended before a terminal AI SDK chunk"));
            return;
          }
          onChunk?.(value);
          controller.enqueue(value);
          if (value.type === "finish" || value.type === "abort" || value.type === "error") {
            onTerminal?.();
            controller.close();
            await reader.cancel("terminal AI SDK chunk received").catch(() => undefined);
            return;
          }
        }
      } catch (error) {
        if (!cancelled) controller.error(error);
      } finally {
        reader.releaseLock();
        reader = undefined;
      }
    },
    cancel(reason) {
      cancelled = true;
      return reader?.cancel(reason);
    },
  });
}

/** Drain a run observation until its terminal finish or abort chunk arrives. */
export async function waitForTerminalChunk(stream: ReadableStream<UIMessageChunk>): Promise<void> {
  const reader = closeOnTerminalChunk(stream).getReader();
  try {
    while (!(await reader.read()).done) {
      // Draining is the synchronization point; the replacement turn does not replay this output.
    }
  } finally {
    reader.releaseLock();
  }
}

/** Replace or append one assistant message without disturbing the transcript. */
function upsertAssistant(messages: UIMessage[], assistant: UIMessage): UIMessage[] {
  const next = [...messages];
  const index = next.findIndex((message) => message.id === assistant.id);
  if (index === -1) next.push(assistant);
  else next[index] = assistant;
  return next;
}

interface UseChatStreamOptions {
  getSession: ThreadSessionReader;
  onModelRoute?: (route: ModelRoutePartData) => void;
  onModelUsage?: (usage: ModelUsagePartData) => void;
  updateSession: ThreadSessionUpdater;
  writeMessages: ThreadMessageWriter;
}

/** Project one Mastra stream through the native AI SDK UI message converter. */
export function useChatStream({
  getSession,
  onModelRoute,
  onModelUsage,
  updateSession,
  writeMessages,
}: UseChatStreamOptions) {
  return useCallback(
    async (
      threadId: string,
      stream: MastraStreamResponse,
      assistantId: string,
      runIdRef: { current: string | null },
      signal: AbortSignal,
      turnStartedAt: string,
      onVisibleComplete?: () => void,
    ) => {
      const recordTraceId = (traceId: string | undefined): void => {
        if (!traceId) return;
        updateSession(threadId, (session) =>
          session.feedbackByMessage[assistantId]?.traceId === traceId
            ? session
            : {
                ...session,
                feedbackByMessage: {
                  ...session.feedbackByMessage,
                  [assistantId]: {
                    ...session.feedbackByMessage[assistantId],
                    traceId,
                  },
                },
              },
        );
      };
      recordTraceId(readMlflowTraceId(stream));

      try {
        let terminalReceived = false;
        let completedAt: string | undefined;
        let completionNotified = false;
        let threadTitle: string | undefined;
        const existing = getSession(threadId).messages.find(
          (message) => message.id === assistantId,
        );
        // The wire log is an append-only session buffer, not rendered message
        // state. Copy once per stream rather than copying every prior chunk.
        const rawEvents = [...(getSession(threadId).rawEventsByMessage[assistantId] ?? [])];
        updateSession(threadId, (current) => ({
          ...current,
          rawEventsByMessage: { ...current.rawEventsByMessage, [assistantId]: rawEvents },
        }));
        const markTurnComplete = (): void => {
          if (completedAt) return;
          completedAt = new Date().toISOString();
          const messages = getSession(threadId).messages;
          const assistant = messages.find((message) => message.id === assistantId);
          if (!assistant) return;
          writeMessages(
            threadId,
            upsertAssistant(
              messages,
              withBrowserMessageTimestamps(assistant, {
                createdAt: turnStartedAt,
                completedAt,
              }),
            ),
          );
        };
        const notifyVisibleComplete = (): void => {
          if (completionNotified || !completedAt) return;
          const assistant = getSession(threadId).messages.find(
            (message) => message.id === assistantId,
          );
          if (!assistant) return;
          completionNotified = true;
          onVisibleComplete?.();
        };
        for await (const message of readUIMessageStream({
          ...(existing ? { message: existing } : {}),
          stream: closeOnTerminalChunk(
            stream.stream,
            () => {
              terminalReceived = true;
            },
            (chunk) => {
              rawEvents.push(chunk);
              recordTraceId(readMlflowTracePart(chunk));
              const modelRoute = readModelRoutePart(chunk);
              if (modelRoute) onModelRoute?.(modelRoute);
              const modelUsage = readModelUsagePart(chunk);
              if (modelUsage) onModelUsage?.(modelUsage);
              threadTitle = readThreadTitlePart(chunk) ?? threadTitle;
              if (isTurnCompletionChunk(chunk)) markTurnComplete();
              const status = chatStatusForChunk(chunk);
              if (!status) return;
              updateSession(threadId, (current) => ({
                ...current,
                status,
              }));
            },
          ),
          terminateOnError: true,
        })) {
          if (signal.aborted) throw new StreamAborted();
          const assistant = withBrowserMessageTimestamps(
            message.id === assistantId ? message : { ...message, id: assistantId },
            {
              createdAt: turnStartedAt,
              ...(completedAt ? { completedAt } : {}),
            },
          );
          writeMessages(threadId, upsertAssistant(getSession(threadId).messages, assistant));
          notifyVisibleComplete();
          updateSession(threadId, (current) => ({
            ...current,
            runId: runIdRef.current,
            status: terminalReceived || current.status === "finishing" ? "finishing" : "streaming",
          }));
        }
        if (terminalReceived) {
          markTurnComplete();
          const messages = getSession(threadId).messages;
          const assistant = messages.find((message) => message.id === assistantId);
          if (assistant && completedAt) {
            writeMessages(
              threadId,
              upsertAssistant(
                messages,
                withBrowserMessageTimestamps(assistant, {
                  createdAt: turnStartedAt,
                  completedAt,
                }),
              ),
            );
          }
          notifyVisibleComplete();
        }
        return threadTitle;
      } catch (error) {
        if (error instanceof StreamAborted || signal.aborted) return undefined;
        if (isStaleMastraResumeError(error)) {
          logger.warn("ignored stale mastra resume", {
            error: toError(error),
          });
          return undefined;
        }
        throw error;
      }
    },
    [getSession, onModelRoute, onModelUsage, updateSession, writeMessages],
  );
}
