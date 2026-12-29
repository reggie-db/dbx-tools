/**
 * Genie chat driver.
 *
 * Drives a single turn against a Genie space from one `content` string;
 * multi-turn conversations are the caller's job (thread the `conversation_id`
 * returned on each `GenieMessage` back into the next turn's
 * `options.conversationId`).
 *
 * Agent Mode SSE is the default transport. Its Responses-style reasoning, SQL,
 * query output, and final answer items are projected into `GenieMessage`
 * snapshots; `agentMode: false` retains the Conversation API polling path.
 *
 * Two layers serve two kinds of consumer. The low-level layer yields every
 * observed `GenieMessage` (validated against `GenieMessageSchema`, falling back
 * to the raw snapshot on a schema miss) and owns cancellation, conversation
 * seeding, distinct-filtering, and SDK quirks; reach for it when you want the
 * raw stream. The
 * high-level layer wraps it and emits semantic, deduplicated `{ type, payload }`
 * events (see {@link GenieChatEvent}), always closing a successful turn with a
 * terminal `result` event carrying the final `GenieMessage`; errors propagate
 * by throwing, with no `error` variant. Iterating UI / agent code that wants
 * every message verbatim takes the low-level stream; subscribers reacting to
 * "Genie is thinking about X" or "Genie produced text Y" take the event layer.
 *
 * @module
 */

import { getExecutionContext, type WorkspaceClient } from "@databricks/appkit";
import { createWorkspaceClient } from "@dbx-tools/appkit";
import { type ContextLike, toContext } from "@dbx-tools/databricks";
import { isRecord, log, type PollContext, poll, toError } from "@dbx-tools/shared-core";
import {
  type GenieChatEvent,
  type GenieMessage,
  eventsFromMessage,
  GenieMessageSchema,
  isTerminalStatus,
} from "@dbx-tools/shared-genie";

import { genieAgentModeChat, isAgentModeUnavailable } from "./agent-mode.ts";

const logger = log.logger("genie/chat");

/**
 * Validate a polled wire snapshot against {@link GenieMessageSchema}
 * and return the schema-normalized message. Genie's wire occasionally ships a
 * shape the (SDK-derived) schema doesn't model exactly - e.g. an early poll
 * that omits the SDK-required `message_id` - so a miss degrades to the raw
 * snapshot rather than throwing, keeping a single odd poll from aborting the
 * whole turn.
 */
function validateMessage(raw: GenieMessage): GenieMessage {
  const result = GenieMessageSchema.safeParse(raw);
  if (result.success) return result.data;
  logger.debug("wire-message:schema-miss", {
    message_id: raw.message_id ?? raw.id,
    issues: result.error.issues.length,
  });
  return raw;
}

/* -------------------------- shared options -------------------------- */

/** Options accepted by both {@link genieChat} and {@link genieEventChat}. */
export interface GenieChatOptions {
  /**
   * Use the streaming Genie Agent Mode API. Defaults to `true`; set `false` to
   * force the legacy start/create/get-message polling flow.
   */
  agentMode?: boolean;
  /**
   * Fall back to Conversation API polling when Agent Mode is unavailable.
   * Defaults to `true`; set `false` when the caller requires Agent Mode.
   */
  agentModeFallback?: boolean;
  /** Ask Agent Mode to generate visualizations when appropriate. */
  enableVisualization?: boolean;
  /** Original user text projected into Agent Mode snapshots when `content` is augmented. */
  displayContent?: string;
  /**
   * Continue an existing conversation. Agent Mode sends it as
   * `conversation_id`; legacy polling passes it to `createMessage`. Read the id
   * from the prior turn's terminal `GenieMessage` or `result` event.
   */
  conversationId?: string;
  /**
   * Follow a message Genie already accepted in `conversationId` instead of
   * sending `content`. Works for messages started in either mode.
   */
  messageId?: string;
  /**
   * Explicit `WorkspaceClient`. Defaults to AppKit's per-request
   * execution-context client when AppKit is installed and we're inside a
   * request; falls back to `createWorkspaceClient()` (default auth)
   * otherwise.
   */
  workspaceClient?: WorkspaceClient;
  /** Legacy fallback cadence between successive `getMessage` calls (default 500ms). */
  pollIntervalMs?: number;
  /**
   * External cancellation. Accepts a WHATWG `AbortSignal` or a fully-built SDK
   * `Context` (see `databricks.ContextLike`). Aborting it cancels every in-flight
   * Agent Mode stream, SDK call, and the next inter-poll sleep.
   */
  context?: ContextLike;
}

/* ----------------------- low-level: genieChat ----------------------- */

/**
 * One turn against a Genie space, yielded as a stream of `GenieMessage`
 * snapshots.
 *
 * Turn lifecycle:
 *
 *   - Agent Mode (default): POST one Responses-style message to
 *     `/api/2.0/genie/agents/{id}/responses` and yield projected snapshots from
 *     its SSE events.
 *   - Legacy polling (`agentMode: false`): start/create a Conversation API
 *     message and poll `getMessage` until terminal.
 *   - A pre-stream `FEATURE_DISABLED` or preview-toggle response falls back to
 *     legacy polling automatically.
 *
 * Cancellation: a single internal `AbortController` covers the whole turn.
 * `options.context` is tied into that controller so an external abort tears
 * down the Agent Mode SSE connection, SDK calls, and any inter-poll sleep.
 * Breaking out of the `for await` also invokes the Agent Mode server-side
 * cancel endpoint before the generator closes.
 *
 * @example
 * // Single turn.
 * for await (const m of genieChat(spaceId, "Top 5 stores?")) {
 *   render(m);
 * }
 *
 * @example
 * // Multi-turn: caller threads the conversation id.
 * let conversationId: string | undefined;
 * for (const question of questions) {
 *   for await (const m of genieChat(spaceId, question, { conversationId })) {
 *     conversationId = m.conversation_id ?? conversationId;
 *     render(m);
 *   }
 * }
 */
export async function* genieChat(
  space_id: string,
  content: string,
  options?: GenieChatOptions,
): AsyncGenerator<GenieMessage, void, void> {
  const controller = new AbortController();
  try {
    const client = await getWorkspaceClient(options);
    // Build the SDK Context ONCE. Building it inside the poll producer would
    // re-attach an abort listener to `options.context` on every poll iteration
    // (via `databricks.toContext` -> `async.tieAbortSignal`), eventually tripping
    // Node's `MaxListenersExceededWarning`.
    const ctx = toContext(controller, options?.context);
    if (options?.messageId && !options.conversationId) {
      throw new TypeError("Following a Genie message requires its conversationId");
    }
    if (options?.agentMode !== false && !options?.messageId) {
      let yielded = false;
      try {
        for await (const message of genieAgentModeChat(client, space_id, content, {
          ...(options?.conversationId ? { conversationId: options.conversationId } : {}),
          ...(options?.enableVisualization ? { enableVisualization: true } : {}),
          ...(options?.displayContent ? { displayContent: options.displayContent } : {}),
          context: ctx,
        })) {
          yielded = true;
          yield validateMessage(message);
        }
        return;
      } catch (err) {
        if (options?.agentModeFallback === false || yielded || !isAgentModeUnavailable(err)) {
          throw err;
        }
        logger.warn("agent-mode:unavailable, falling back to polling", {
          space_id,
          error: toError(err),
        });
      }
    }
    let conversationId = options?.conversationId;
    let messageId = options?.messageId;

    const pollProducer = async (pollCtx: PollContext<GenieMessage>): Promise<GenieMessage> => {
      if (!conversationId) {
        // First poll: open the conversation. Refuse to retry: if
        // `startConversation` returned a response without a `conversation_id`,
        // retrying would just open conversation after conversation.
        if (pollCtx.attempt > 0) {
          throw new Error("Genie did not return a conversation id; refusing to retry");
        }
        const startResponse = await genieRequest(client, {
          path: `/api/2.0/genie/spaces/${encodeURIComponent(space_id)}/start-conversation`,
          method: "POST",
          body: { content },
          signal: controller.signal,
        });
        if (!isRecord(startResponse)) throw new TypeError("Genie returned an invalid response");
        conversationId = stringField(startResponse, "conversation_id");
        messageId = stringField(startResponse, "message_id");
        return GenieMessageSchema.parse(startResponse.message);
      }
      if (!messageId) {
        // First poll of a follow-up turn: append to the seeded conversation.
        const createResponse = GenieMessageSchema.parse(
          await genieRequest(client, {
            path: `/api/2.0/genie/spaces/${encodeURIComponent(space_id)}/conversations/${encodeURIComponent(conversationId)}/messages`,
            method: "POST",
            body: { content },
            signal: controller.signal,
          }),
        );
        messageId = createResponse.message_id;
        return createResponse;
      }
      // Subsequent polls: re-fetch the current message until its status becomes
      // terminal.
      return GenieMessageSchema.parse(
        await genieRequest(client, {
          path: `/api/2.0/genie/spaces/${encodeURIComponent(space_id)}/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}`,
          method: "GET",
          signal: controller.signal,
        }),
      );
    };

    yield* poll(
      async (pollCtx: PollContext<GenieMessage>) => validateMessage(await pollProducer(pollCtx)),
      {
        intervalMs: options?.pollIntervalMs ?? 500,
        // Skip yielding identical consecutive snapshots; Genie often returns
        // the exact same payload twice during quiet periods. `poll` does a deep
        // equal on the previous yield.
        filter: "distinct",
        // Stop after the terminal message is yielded. `poll` checks the
        // predicate AFTER yielding, so the terminal message still reaches the
        // consumer.
        predicate: (m) => !isTerminalStatus(m.status),
        // Wake the inter-poll sleep on abort so a `for await` break (or
        // external abort) tears down promptly instead of waiting out the
        // interval.
        signal: controller.signal,
      },
    );
  } finally {
    // Cancels any still-pending SDK call and the inter-poll sleep whether we're
    // unwinding from a normal return, a consumer break, or a thrown error.
    // Idempotent.
    controller.abort();
  }
}

/* ---------------------- high-level: genieEventChat ------------------ */

/**
 * One turn against a Genie space, yielded as a typed {@link GenieChatEvent}
 * stream. Drives {@link genieChat} underneath and decorates each snapshot with
 * the derived events the field-level diff produced. Stream order:
 *
 *   1. `{ type: "message", message }` - the raw `GenieMessage`, once per poll
 *      yield.
 *   2. `{ type: "question", content, message_id, ... }` fires exactly once, on
 *      the FIRST `message` yield. We read `content` and `message_id` straight
 *      off the snapshot so every downstream event for this turn shares the same
 *      `message_id` (the question included) - subscribers can group everything
 *      for one Genie call under that one key.
 *   3. Any of `status` / `attachment` / `thinking` / `text` / `query` /
 *      `statement` / `rows` / `suggested_questions` the diff against the prior
 *      snapshot produced.
 *   4. On the terminal snapshot, `{ type: "result", ... }` as the final yield.
 *
 * Errors propagate by the generator throwing - there's no `"error"` variant.
 * Wrap the `for await` in `try/catch` if you need to handle failures.
 *
 * @example
 * for await (const evt of genieEventChat(spaceId, "Top stores?")) {
 *   switch (evt.type) {
 *     case "thinking":
 *       console.log("[thinking]", evt.thought_type, evt.text);
 *       break;
 *     case "text":
 *       console.log("[text]", evt.text);
 *       break;
 *     case "result":
 *       console.log("[done]", evt.status);
 *       break;
 *   }
 * }
 */
export async function* genieEventChat(
  space_id: string,
  content: string,
  options?: GenieChatOptions,
): AsyncGenerator<GenieChatEvent, void, void> {
  // Diff source for the current turn. Always `undefined` on the first snapshot
  // so the initial status / attachments emit fresh; updated to the most recent
  // snapshot after each yield.
  let previous: GenieMessage | undefined;
  // The `question` event is deferred to the first `message` yield so it can
  // carry the assigned `message_id` (subscribers use it as the grouping key for
  // every event in this turn). The first snapshot is the earliest point that id
  // exists.
  let questionEmitted = false;
  for await (const rawMessage of genieChat(space_id, content, options)) {
    // Normalize `message_id` from the legacy `id` field when Genie's wire
    // response only populates one of them. The SDK schema marks both as
    // required, but in practice the `startConversation` / `createMessage` inner
    // `message` payload sometimes ships only `id` while the new `message_id`
    // field lands undefined. Every downstream event detector keys grouping off
    // `message_id`; the fallback keeps one Genie turn's events from splitting
    // across an anon group + the real-id group when subscribers bucket by
    // `message_id`.
    const message: GenieMessage = rawMessage.message_id
      ? rawMessage
      : { ...rawMessage, message_id: rawMessage.id };
    yield {
      type: "message",
      space_id: message.space_id,
      message_id: message.message_id,
      message,
    };
    if (!questionEmitted) {
      yield {
        type: "question",
        space_id: message.space_id,
        ...(message.conversation_id ? { conversation_id: message.conversation_id } : {}),
        ...(message.message_id ? { message_id: message.message_id } : {}),
        content: message.content,
      };
      questionEmitted = true;
    }
    yield* eventsFromMessage(message, previous, message.space_id);
    const status = message.status;
    if (isTerminalStatus(status)) {
      yield {
        type: "result",
        space_id: message.space_id,
        conversation_id: message.conversation_id,
        message_id: message.message_id,
        status,
        message,
      };
    }
    previous = message;
  }
}

/* ---------------------- workspace client helper --------------------- */

/**
 * Resolve a `WorkspaceClient` in this preference order:
 *
 *   1. Caller-supplied `options.workspaceClient`.
 *   2. AppKit's per-request execution-context client inside a request scope.
 *   3. Fresh auth-backed AppKit `createWorkspaceClient()`.
 *
 */
async function getWorkspaceClient(options?: GenieChatOptions): Promise<WorkspaceClient> {
  if (options?.workspaceClient) return options.workspaceClient;
  try {
    return getExecutionContext().client;
  } catch {
    // Not inside an AppKit request context; fall through to default auth.
  }
  return createWorkspaceClient();
}

async function genieRequest(
  client: WorkspaceClient,
  options: {
    path: string;
    method: "GET" | "POST";
    body?: unknown;
    signal: AbortSignal;
  },
): Promise<unknown> {
  const response = await client.request({
    path: options.path,
    method: options.method,
    headers: new Headers({
      accept: "application/json",
      ...(options.body === undefined ? {} : { "content-type": "application/json" }),
    }),
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    signal: options.signal,
  });
  return response.json();
}

function stringField(value: Record<string, unknown>, name: string): string {
  const field = value[name];
  if (typeof field !== "string" || !field) {
    throw new TypeError(`Genie response did not include ${name}`);
  }
  return field;
}
