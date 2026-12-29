import { log, toError } from "@dbx-tools/shared-core";
import { MLFLOW_TRACE_PART_TYPE, MlflowTracePartDataSchema } from "@dbx-tools/shared-mastra";
import type { UIMessage } from "ai";
import { useCallback, useEffect, useRef, useState } from "react";
import { toChronologicalUiMessages } from "./_history-messages.ts";
import type {
  ThreadMessageWriter,
  ThreadSessionReader,
  ThreadSessionUpdater,
} from "./chat-sessions.ts";
import { selectedModelRoute } from "./selected-model-pill.tsx";
import type { PendingApproval, MessageFeedback } from "./types.ts";
import type { MastraPluginClient } from "../support/mastra-client.ts";
import { isReauthSuspension } from "../support/reauthorization.ts";
import { isSessionRunning } from "../support/thread-sessions.ts";

const HISTORY_PAGE_SIZE = 20;
const logger = log.logger("ui-mastra/chat");

/** Restore only validated server-persisted trace identities, never visible text. */
export function traceFeedbackFromMessages(messages: UIMessage[]): Record<string, MessageFeedback> {
  const feedback: Record<string, MessageFeedback> = {};
  for (const message of messages) {
    if (message.role !== "assistant") continue;
    for (const part of message.parts) {
      if (part.type !== MLFLOW_TRACE_PART_TYPE) continue;
      const parsed = MlflowTracePartDataSchema.safeParse(part.data);
      if (parsed.success) feedback[message.id] = parsed.data;
    }
  }
  return feedback;
}

interface UseChatHistoryOptions {
  activeKey: string;
  activeThreadId: string;
  agentId: string;
  getSession: ThreadSessionReader;
  availability: "loading" | "present" | "missing";
  mastraClient: MastraPluginClient;
  updateSession: ThreadSessionUpdater;
  writeMessages: ThreadMessageWriter;
}

type SuspendedRuns = Awaited<ReturnType<MastraPluginClient["suspendedRuns"]>>["runs"];

/** Recover actionable approval cards from Mastra's persisted suspended runs. */
export function pendingApprovals(
  messages: UIMessage[],
  runs: SuspendedRuns,
): Record<string, PendingApproval[]> {
  const approvals: Record<string, PendingApproval[]> = {};
  const assistantMessages = messages.filter((message) => message.role === "assistant");
  for (const run of runs) {
    for (const toolCall of run.toolCalls) {
      const reauthorize = isReauthSuspension(toolCall.suspendPayload);
      if (!toolCall.requiresApproval && !reauthorize) continue;
      if (!toolCall.toolCallId || !toolCall.toolName) continue;
      const owner =
        [...assistantMessages]
          .reverse()
          .find((message) =>
            message.parts.some(
              (part) => (part as { toolCallId?: unknown }).toolCallId === toolCall.toolCallId,
            ),
          ) ?? assistantMessages.at(-1);
      if (!owner) continue;
      approvals[owner.id] = [
        ...(approvals[owner.id] ?? []),
        {
          runId: run.runId,
          toolCallId: toolCall.toolCallId,
          toolName: toolCall.toolName,
          input: toolCall.args,
          ...(reauthorize ? { reauthorize } : {}),
        },
      ];
    }
  }
  return approvals;
}

/**
 * The run answering the newest message, when history has no answer yet. The server saves
 * the run's id with the user's message as it starts, so any tab can follow it.
 */
export function unansweredRun(
  messages: UIMessage[],
): { runId: string; userMessage: UIMessage } | undefined {
  const userMessage = messages.at(-1);
  if (userMessage?.role !== "user") return undefined;
  const runId = selectedModelRoute(userMessage)?.runId;
  return runId ? { runId, userMessage } : undefined;
}

/** Hydrate and page the active thread while other thread sessions keep running. */
export function useChatHistory({
  activeKey,
  activeThreadId,
  agentId,
  getSession,
  availability,
  mastraClient,
  updateSession,
  writeMessages,
}: UseChatHistoryOptions) {
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);
  const [loadingMoreThreads, setLoadingMoreThreads] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const historyInFlightRef = useRef(new Set<string>());

  useEffect(() => {
    const threadId = activeKey;
    const session = getSession(threadId);
    if (session.historyLoaded) {
      setIsLoadingHistory(false);
      return;
    }
    if (availability === "loading") {
      setIsLoadingHistory(true);
      return;
    }
    if (availability === "missing") {
      updateSession(threadId, (current) => ({
        ...current,
        historyLoaded: true,
        hasMoreHistory: false,
      }));
      setIsLoadingHistory(false);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    historyInFlightRef.current.add(threadId);
    setIsLoadingHistory(true);
    mastraClient
      .history({
        agentId,
        threadId: activeThreadId,
        page: 0,
        perPage: HISTORY_PAGE_SIZE,
        signal: controller.signal,
      })
      .then(async (response) => {
        const suspended = await mastraClient
          .suspendedRuns(agentId, activeThreadId, controller.signal)
          .catch((error: unknown) => {
            if ((error as { name?: string }).name === "AbortError") throw error;
            logger.warn("suspended-run discovery error", {
              error: toError(error),
            });
            return { runs: [], total: 0 };
          });
        return [response, suspended] as const;
      })
      .then(([response, suspended]) => {
        if (cancelled) return;
        const messages = toChronologicalUiMessages(response);
        updateSession(threadId, (current) => ({
          ...current,
          messages: isSessionRunning(current)
            ? mergeCurrentMessages(messages, current.messages)
            : messages,
          historyLoaded: true,
          hasMoreHistory: response.hasMore ?? false,
          historyPage: 1,
          pendingApprovalsByMessage: pendingApprovals(messages, suspended.runs),
          feedbackByMessage: {
            ...(mastraClient.diagnosticOwner === "mlflow"
              ? traceFeedbackFromMessages(messages)
              : {}),
            ...(isSessionRunning(current) ? current.feedbackByMessage : {}),
          },
        }));
      })
      .catch((error: unknown) => {
        if (cancelled || (error as { name?: string }).name === "AbortError") return;
        logger.error("history load error", {
          error: toError(error),
        });
        updateSession(threadId, (current) => ({
          ...current,
          historyLoaded: true,
          hasMoreHistory: false,
        }));
      })
      .finally(() => {
        historyInFlightRef.current.delete(threadId);
        if (!cancelled) setIsLoadingHistory(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [activeKey, activeThreadId, agentId, availability, getSession, mastraClient, updateSession]);

  const loadOlderHistory = useCallback(() => {
    const threadId = activeKey;
    const session = getSession(threadId);
    if (historyInFlightRef.current.has(threadId) || !session.hasMoreHistory) return;
    historyInFlightRef.current.add(threadId);
    setLoadingMoreThreads((current) => new Set(current).add(threadId));
    const page = session.historyPage;
    updateSession(threadId, (current) => ({ ...current, historyPage: page + 1 }));
    mastraClient
      .history({ agentId, threadId: activeThreadId, page, perPage: HISTORY_PAGE_SIZE })
      .then((response) => {
        const uiMessages = toChronologicalUiMessages(response);
        if (uiMessages.length > 0) {
          writeMessages(threadId, [...uiMessages, ...getSession(threadId).messages]);
        }
        updateSession(threadId, (current) => ({
          ...current,
          hasMoreHistory: response.hasMore ?? false,
          feedbackByMessage: {
            ...(mastraClient.diagnosticOwner === "mlflow"
              ? traceFeedbackFromMessages(uiMessages)
              : {}),
            ...current.feedbackByMessage,
          },
        }));
      })
      .catch((error: unknown) => {
        logger.error("history load-more error", {
          page,
          error: toError(error),
        });
        updateSession(threadId, (current) => ({
          ...current,
          historyPage: page,
          hasMoreHistory: false,
        }));
      })
      .finally(() => {
        historyInFlightRef.current.delete(threadId);
        setLoadingMoreThreads((current) => {
          if (!current.has(threadId)) return current;
          const next = new Set(current);
          next.delete(threadId);
          return next;
        });
      });
  }, [activeKey, activeThreadId, agentId, getSession, mastraClient, updateSession, writeMessages]);

  return {
    isLoadingHistory,
    isLoadingMore: loadingMoreThreads.has(activeKey),
    loadOlderHistory,
  };
}

function mergeCurrentMessages(history: UIMessage[], current: UIMessage[]): UIMessage[] {
  const ids = new Set(history.map((message) => message.id));
  return [...history, ...current.filter((message) => !ids.has(message.id))];
}
