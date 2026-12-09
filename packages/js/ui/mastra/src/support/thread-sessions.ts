import {
  MODEL_ROUTE_PART_TYPE,
  MODEL_USAGE_PART_TYPE,
  ModelRoutePartDataSchema,
  ModelUsagePartDataSchema,
} from "@dbx-tools/shared-mastra";
import type { RequestContext } from "@mastra/client-js";
import type { UIMessage } from "ai";
import {
  isActiveChatStatus,
  type ChatStatus,
  type MessageFeedback,
  type PendingApproval,
  type QueuedSteer,
} from "../react/types.ts";

/** A queued steer plus the application context captured when it was submitted. */
export type SessionQueuedSteer = QueuedSteer & {
  requestContext?: RequestContext;
};

/** UI target and immutable application context captured for one Mastra run. */
export type SessionRun = {
  assistantId: string;
  userMessageId?: string;
  requestedModel?: string;
  requestContext?: RequestContext;
};

/** Source of prior messages supplied to Mastra for a new turn. */
export type ConversationHistorySource = "memory" | "browser";

/** Session-scoped transcript + stream state for one conversation thread. */
export type ThreadSession = {
  messages: UIMessage[];
  status: ChatStatus;
  error: Error | null;
  pendingApprovalsByMessage: Record<string, PendingApproval[]>;
  feedbackByMessage: Record<string, MessageFeedback>;
  abortController: AbortController | null;
  runToken: number;
  assistantId: string | null;
  runId: string | null;
  /** Live runs retained by id so older approval cards resume their own context. */
  runs: Record<string, SessionRun>;
  historyLoaded: boolean;
  hasMoreHistory: boolean;
  historyPage: number;
  /** Context snapshot for the active run and approval continuation. */
  runRequestContext?: RequestContext;
  /** Context snapshot reused when regenerating the last turn. */
  lastRequestContext?: RequestContext;
  /** Steers submitted mid-turn, waiting to run (oldest first). */
  queuedSteers: SessionQueuedSteer[];
};

/** Map key for the classic single-thread chat (no explicit thread id). */
export const DEFAULT_THREAD_SESSION_KEY = "__session__";

/** Create the empty transcript and run state used for a new conversation thread. */
export function createThreadSession(): ThreadSession {
  return {
    messages: [],
    status: "ready",
    error: null,
    pendingApprovalsByMessage: {},
    feedbackByMessage: {},
    abortController: null,
    runToken: 0,
    assistantId: null,
    runId: null,
    runs: {},
    historyLoaded: false,
    hasMoreHistory: false,
    historyPage: 0,
    queuedSteers: [],
  };
}

/** Return whether a thread still owns an active run. */
export function isSessionRunning(session: ThreadSession): boolean {
  return isActiveChatStatus(session.status);
}

/** Return the newest user message in a transcript or turn. */
export function lastUserMessage(messages: readonly UIMessage[]): UIMessage | undefined {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.role === "user") return message;
  }
  return undefined;
}

/** Build a replacement turn that retains the interrupted user request. */
export function interruptedTurnMessages(
  messages: UIMessage[],
  nextMessage: UIMessage,
): UIMessage[] {
  const interrupted = lastUserMessage(messages);
  if (!interrupted || interrupted.id === nextMessage.id) return [nextMessage];
  return [interrupted, nextMessage];
}

/**
 * Build the message payload Mastra recommends for the configured history source.
 * Stored memory remains authoritative when enabled; otherwise the browser sends
 * its full visible transcript and omits an interrupted partial assistant reply.
 */
export function conversationRequestMessages(
  source: ConversationHistorySource,
  messages: readonly UIMessage[],
  latest: UIMessage,
  activeAssistantId?: string | null,
): UIMessage | UIMessage[] {
  if (source === "memory") return latest;
  const retained = activeAssistantId
    ? messages.filter((message) => message.id !== activeAssistantId)
    : [...messages];
  return retained.some((message) => message.id === latest.id) ? retained : [...retained, latest];
}

/** Append a steer to the queue (oldest first). Returns a new array. */
export function enqueueSteer<T extends QueuedSteer>(queue: T[], steer: T): T[] {
  return [...queue, steer];
}

/** Remove the steer with `id` from the queue. Returns a new array. */
export function removeSteer<T extends QueuedSteer>(queue: T[], id: string): T[] {
  return queue.filter((steer) => steer.id !== id);
}

/**
 * Reorder the queue to match `orderedIds` (a drag-reorder of the pending
 * steers). Ids not present are dropped and unknown ids ignored, so a stale
 * order can't duplicate or resurrect an item; any current steer missing from
 * `orderedIds` is appended in its existing relative order as a safety net.
 */
export function reorderSteers<T extends QueuedSteer>(queue: T[], orderedIds: string[]): T[] {
  const byId = new Map(queue.map((steer) => [steer.id, steer]));
  const seen = new Set<string>();
  const next: T[] = [];
  for (const id of orderedIds) {
    const steer = byId.get(id);
    if (steer && !seen.has(id)) {
      next.push(steer);
      seen.add(id);
    }
  }
  for (const steer of queue) {
    if (!seen.has(steer.id)) next.push(steer);
  }
  return next;
}

/** Resolve an explicit thread id or the shared key used by single-thread chat. */
export function sessionKey(activeThreadId: string | undefined): string {
  return activeThreadId ?? DEFAULT_THREAD_SESSION_KEY;
}

/** Resolve the durable run for every assistant segment belonging to one user turn. */
export function rawEventsTurn(
  session: ThreadSession,
  message?: UIMessage,
):
  | {
      runId: string;
      messageId: string;
      userInput: UIMessage;
    }
  | undefined {
  const selectedIndex = message
    ? session.messages.findIndex((entry) => entry.id === message.id)
    : session.messages.length;
  if (selectedIndex < 0) return undefined;
  let userIndex = Math.min(selectedIndex, session.messages.length - 1);
  while (userIndex >= 0 && session.messages[userIndex]?.role !== "user") userIndex -= 1;
  const userInput = session.messages[userIndex];
  if (!userInput || userInput.role !== "user") return undefined;
  let end = userIndex + 1;
  while (end < session.messages.length && session.messages[end]?.role !== "user") end += 1;
  const segments = session.messages.slice(userIndex + 1, end);
  const selected = message
    ? [message, ...segments.filter((entry) => entry.id !== message.id)]
    : segments;
  // Persisted route/usage parts make historical turns discoverable after reload.
  for (const segment of selected) {
    for (const part of segment.parts) {
      const parsed =
        part.type === MODEL_ROUTE_PART_TYPE
          ? ModelRoutePartDataSchema.safeParse(part.data)
          : part.type === MODEL_USAGE_PART_TYPE
            ? ModelUsagePartDataSchema.safeParse(part.data)
            : undefined;
      if (parsed?.success && parsed.data.runId) {
        return { runId: parsed.data.runId, messageId: segment.id, userInput };
      }
    }
    const approvalRunId = session.pendingApprovalsByMessage[segment.id]?.find(
      (approval) => approval.runId,
    )?.runId;
    if (approvalRunId) return { runId: approvalRunId, messageId: segment.id, userInput };
  }
  // Accepted durable input is saved before model execution. It can be the
  // only stored message after interruption, without any saved assistant step.
  for (const part of userInput.parts) {
    if (part.type !== MODEL_ROUTE_PART_TYPE) continue;
    const parsed = ModelRoutePartDataSchema.safeParse(part.data);
    if (parsed.success && parsed.data.runId) {
      return {
        runId: parsed.data.runId,
        messageId: message?.id ?? segments.at(-1)?.id ?? userInput.id,
        userInput,
      };
    }
  }
  const run = Object.entries(session.runs)
    .reverse()
    .find(
      ([, candidate]) =>
        candidate.userMessageId === userInput.id ||
        segments.some((segment) => segment.id === candidate.assistantId),
    );
  return run ? { runId: run[0], messageId: run[1].assistantId, userInput } : undefined;
}
