import type {
  FeedbackDestination,
  FollowUpSuggestionMode,
  ToolProgressEvent,
  DiagnosticDestination,
  MlflowTracePartData,
  StatementData,
} from "@dbx-tools/shared-mastra";
import type { ReasoningEffort, ServingEndpointSummary } from "@dbx-tools/shared-model";
import type { ActivityPresentation } from "@dbx-tools/ui/react";
import type { FileUIPart, UIMessage } from "ai";
import type { ReactNode } from "react";
import type { ExportFormat } from "../support/export.ts";

// Public types for the chat UI: the controlled `ChatView` props plus
// the supporting tool-event / approval shapes a host transport feeds
// it. Kept dependency-free of the components so both the presentational
// layer and the `useMastraChat` driver can share them.

/** User-visible lifecycle state of the active chat turn. */
export type ChatStatus = "submitted" | "streaming" | "finishing" | "ready" | "error";

/** Per-turn metric available in the compact assistant activity row. */
export type ChatMetric = "tokens" | "time" | "dbu" | "usd";

/** One or more per-turn metrics shown beside the selected model. */
export type ChatMetrics = ChatMetric | readonly ChatMetric[];

/** Whether a turn still owns its session and queues new messages. */
export const isActiveChatStatus = (status: ChatStatus): boolean =>
  status === "submitted" || status === "streaming" || status === "finishing";

/** Whether the assistant is still visibly producing its response. */
export const isRespondingChatStatus = (status: ChatStatus): boolean =>
  status === "submitted" || status === "streaming";

/**
 * Lifecycle of a single tool invocation surfaced inline in the assistant
 * bubble. `running` while we wait for the backend, `done` on `tool-result`,
 * `error` on `tool-error`. `progress` is an in-order log of mid-flight
 * events the tool itself pushed through Mastra's `ctx.writer`.
 */
export type ToolEvent = {
  id: string;
  toolName: string;
  status: "running" | "done" | "error" | "cancelled";
  /** Complete tool-call arguments as emitted by Mastra. */
  input?: unknown;
  /** Complete tool result/error as emitted by Mastra. */
  output?: unknown;
  progress?: ToolProgress[];
  /** Calls made inside this one, such as a delegated agent's tools, in the order they started. */
  children?: ToolEvent[];
};

/**
 * Normalised progress event shape. Aliases {@link GenieWriterEvent}
 * from `@dbx-tools/appkit-mastra-shared` so the Genie agent
 * (server) and the chat UI (client) stay in lock-step on the
 * unified flat `{type, ...}` events the `tool-output` chunks
 * carry. New variants should be added there.
 */
export type ToolProgress = ToolProgressEvent;

/**
 * Subset of a Model Serving endpoint surfaced in the model picker. `name`
 * is the invoke id; `displayName` is the optional human-readable label the
 * `/models` endpoint derives (Databricks-provided name, else a title-cased
 * rendering of `name`). The picker shows `displayName ?? name`.
 */
export type ChatModelOption = Pick<
  ServingEndpointSummary,
  "name" | "displayName" | "family" | "profile" | "reasoningEfforts"
>;

/**
 * A text and/or image message submitted while a turn was already streaming.
 * It waits in a per-thread queue until the running turn ends (auto-sent
 * oldest-first) or the user fires it early with "send now". `id` is a stable
 * key for rendering / removal.
 */
export type ChatInputMessage = { text?: string; files?: FileUIPart[] };

/** Queued chat input with the stable identifier used for ordering and removal. */
export type QueuedSteer = ChatInputMessage & { id: string };

/** Thumbs reaction a user can leave on an assistant turn. */
export type FeedbackValue = "up" | "down";

/**
 * One feedback action from the user: a thumbs `value`, a freeform
 * `comment`, or both. Emitted by {@link ChatViewProps.onFeedback}.
 */
export type FeedbackSubmission = {
  value?: FeedbackValue;
  comment?: string;
};

/**
 * Feedback state for a single assistant message. `traceId` is the
 * MLflow trace the feedback attaches to (captured from the stream
 * response); its presence is what makes a bubble eligible for feedback
 * controls. `value` mirrors the last thumbs the user chose so the
 * active thumb stays highlighted.
 */
export type MessageFeedback = Partial<MlflowTracePartData> & {
  value?: FeedbackValue;
};

/**
 * One conversation thread surfaced in the {@link ChatViewProps}
 * sidebar. A trimmed view of the wire `MastraThread`: only what the
 * list needs to render and reference a conversation.
 */
export type ThreadSummary = {
  /** Thread id. Passed back out via {@link ChatViewProps.onSelectThread}. */
  id: string;
  /** Human-readable title; falls back to a placeholder when absent (new threads). */
  title?: string;
  /** Optional secondary context shown only while this thread is selected. */
  preview?: string;
  /** ISO-8601 last-activity timestamp, used to render a relative "time ago" hint. */
  updatedAt?: string;
};

/**
 * Where conversation management lives in the chat's layout, and whether it
 * exists at all:
 *
 * - `disabled` - no thread UI (the classic single-thread chat).
 * - `auto` - a left conversation panel, collapsing to an overlay drawer when
 *   narrow. Measured off the chat's own width, not the viewport's.
 * - `left` / `right` - a conversation list docked to that edge, collapsing to
 *   an overlay drawer on the same edge when the chat is narrow.
 * - `top` - a tab strip of open conversations above the transcript, with a
 *   history menu listing every other conversation.
 */
export type ThreadPlacement = "disabled" | "auto" | "left" | "right" | "top";

/** Controlled transcript, composer, thread, model, approval, export, and feedback state. */
export type ChatViewProps = {
  messages: UIMessage[];
  status: ChatStatus;
  /**
   * The error from the last failed turn, surfaced as a destructive
   * Alert when `status` is `"error"`. When omitted, the Alert shows a
   * generic message. `useMastraChat` populates it on the drop-in path;
   * a host driving `ChatView` itself supplies its own.
   */
  error?: Error | null;
  /**
   * Send a message on the active thread. Submitting while a turn is streaming
   * ENQUEUES the message as a steer (it waits, no interrupt); the queue drains
   * oldest-first when the turn ends. An idle submit starts a turn immediately.
   */
  sendMessage: (message: ChatInputMessage) => void;
  /**
   * Steers submitted mid-turn that are waiting to run (oldest first). When
   * non-empty the composer shows them as chips above the input, each with a
   * "send now" and a remove action.
   */
  queuedSteers?: QueuedSteer[];
  /**
   * Fire a queued steer immediately, out of order: interrupt the current turn
   * and start a fresh turn with that steer (removing it from the queue).
   */
  onSendSteerNow?: (steerId: string) => void;
  /** Drop a queued steer without sending it. */
  onRemoveSteer?: (steerId: string) => void;
  /**
   * Reorder the pending steers to match `orderedIds` (a drag-reorder). The
   * queue then drains - and "send now" fires - in the new order. When
   * provided, queued steer chips become drag-reorderable.
   */
  onReorderSteers?: (orderedIds: string[]) => void;
  regenerate?: () => void;
  /**
   * Abort the in-flight response. When provided and the chat is running
   * (`status` is `"submitted"` or `"streaming"`), the composer swaps the
   * Send button for a Stop button that calls this. The handler should
   * cancel the active generation and return the chat to `"ready"`. Omit
   * to hide the Stop affordance (the Send button just disables while a
   * response streams).
   */
  onStop?: (threadId?: string) => void;
  /** Extra classes merged onto the root layout container. */
  className?: string;
  /** Render the built-in composer. Defaults to true for standalone chat surfaces. */
  showComposer?: boolean;
  /**
   * Starter questions shown as one-tap buttons on the empty state.
   * Defaults to none - nothing renders when omitted or empty, so the
   * component carries no built-in example prompts. The drop-in
   * `MastraChat` fills this from the agent's Genie space sample
   * questions when the caller doesn't pass an explicit list.
   */
  suggestions?: string[];
  /**
   * Empty transcript content rendered above starter suggestions. Omit for the
   * built-in welcome, pass a React node to replace it, or `false` to render no
   * welcome block while retaining suggestions and the composer.
   */
  emptyState?: ReactNode | false;
  /** Enabled post-turn follow-up sources published by the server. */
  followUpSuggestions?: FollowUpSuggestionMode;
  /** Maximum post-turn follow-up questions shown under one response. */
  followUpSuggestionLimit?: number;
  /**
   * Show the friendly name of the model selected for each assistant turn. Off by default.
   * The compact assistant footer appears as soon as the streamed model-route part
   * arrives; the concrete endpoint id is available on hover or keyboard focus.
   */
  showSelectedModel?: boolean;
  /**
   * Handle a link in the transcript, for example with the app's router. Return true once
   * handled. Otherwise a link within the app opens in a new tab and any other asks first.
   */
  onLinkClick?: (url: URL) => boolean | void;
  /** Density of the ordered native activity stream. */
  activityPresentation?: ActivityPresentation;
  /** Reasoning disclosure within an open parent: defaults to auto, opens during native streaming, then collapses at completion or answer start. Never opens a closed parent. Manual choices take precedence. */
  expandReasoning?: boolean | "auto";
  /**
   * Title for the toolbar of a statement result table in an answer. Return
   * nothing to leave a table untitled.
   */
  resultTitle?: (result: { statementId: string; data: StatementData }) => ReactNode;
  /**
   * Per-turn metrics shown at the right edge of the assistant footer.
   * Pass one metric or an array containing `tokens`, `time`, `dbu`, and/or
   * `usd`. Omit to hide metrics. Hovering or focusing the group shows all four.
   */
  metrics?: ChatMetrics;
  toolEventsByMessage?: Record<string, ToolEvent[]>;
  /** Available model endpoints. Pass an empty array (or omit) to hide the picker. */
  models?: ChatModelOption[];
  /** Currently selected model name; empty string means "use server default". */
  model?: string;
  onModelChange?: (model: string) => void;
  /** Optional reasoning effort applied to the next turn. Undefined uses the provider default. */
  reasoningEffort?: ReasoningEffort;
  /** Update the per-turn reasoning effort. */
  onReasoningEffortChange?: (effort: ReasoningEffort | undefined) => void;
  /**
   * The serving-endpoint fallback the server uses when no model is pinned,
   * already humanized (the server's `displayName`, e.g. "Claude Sonnet 4.6").
   * When set, the picker's default option shows this name; otherwise it shows
   * a neutral "Default". Never a raw endpoint id.
   */
  defaultModelName?: string;
  /** Endpoint id behind the unpinned default, used to resolve family and reasoning metadata. */
  defaultModelId?: string;
  /** True while the server resolves the unpinned agent's live default model. */
  defaultModelLoading?: boolean;
  /**
   * Best-effort development workspace or profile label rendered independently
   * of the model picker. Omit to hide the indicator.
   */
  workspaceLabel?: string;
  /**
   * Host-owned controls rendered in the composer footer immediately before the
   * model selector. Use this for per-turn options that belong beside model
   * routing without forking the chat surface.
   */
  composerActions?: ReactNode;
  /**
   * Host-owned controls rendered inside the model selector after the endpoint
   * choices. Omit when the active agent has no matching model-adjacent option.
   */
  modelSelectorActions?: ReactNode;
  /**
   * Host-owned actions rendered on the left side of the composer's fixed
   * footer, after Upload and before Export and Clear.
   */
  composerLeadingActions?: ReactNode;
  /** Whether the composer accepts image attachments. Defaults to true. */
  allowAttachments?: boolean;
  /**
   * Optional infinite-scroll-up handler. Fired when the user scrolls
   * within `TOP_LOAD_MORE_THRESHOLD_PX` of the top of the
   * transcript. The parent is expected to fetch the next older page
   * and prepend it to `messages`; the view preserves the visual
   * scroll position across the prepend so the reveal feels like
   * paging up through history rather than a layout jump.
   */
  onLoadMore?: () => void;
  /** True while a {@link ChatViewProps.onLoadMore} fetch is in flight. */
  isLoadingMore?: boolean;
  /** True when more history is still available (drives the trigger). */
  hasMore?: boolean;
  /** True while the *initial* history page is loading. */
  isLoadingHistory?: boolean;
  /**
   * Resolve an approval-gated tool call. Fired when the user clicks
   * Approve or Deny on the inline approval card. The handler must
   * resume the suspended Mastra workflow on its own: with
   * `mastraClient.getAgent(...).stream()`, call
   * `agent.approveToolCall({ runId, toolCallId })` /
   * `agent.declineToolCall({ runId, toolCallId })` to get a fresh
   * stream Response and pipe it through the same chunk handler
   * (this is exactly what `useMastraChat` does).
   *
   * It requires the `runId` Mastra emitted with the approval chunk.
   * `useMastraChat` also restores run ids from native suspended-run
   * storage when history is reloaded.
   */
  onResolveToolApproval?: (args: ApprovalDecision) => void | Promise<void>;
  /**
   * Explain a raw approval input when the tool did not publish human-readable
   * display content. `useMastraChat` supplies the plugin's model-backed service.
   */
  summarizeApproval?: (toolName: string, input: unknown, signal?: AbortSignal) => Promise<string>;
  /**
   * Approval requests keyed by assistant message id. This restores
   * persisted suspended runs after a reload and also supports transports
   * that do not surface approvals as `UIMessage` parts. Entries merge with
   * approvals discovered in `message.parts`.
   */
  pendingApprovalsByMessage?: Record<string, PendingApproval[]>;
  /**
   * Show a Clear action with a confirmation dialog. Delete stored history
   * before resetting the transcript. Reject on failure to keep the dialog
   * open and let the user retry. Omit to hide the action.
   */
  onClear?: () => void | Promise<void>;
  /**
   * The caller's conversation threads, newest first. When provided
   * together with {@link onSelectThread}, the view renders a
   * collapsible sidebar listing them so the user can switch between
   * conversations. Omit (or pass without `onSelectThread`) to render
   * the classic single-thread chat with no sidebar.
   */
  threads?: ThreadSummary[];
  /**
   * Where the conversation list renders (or `"disabled"` to hide it even when
   * {@link threads} and {@link onSelectThread} are wired). Defaults to
   * `"auto"`: a left side panel while the chat is wide, a conversation drawer
   * once it is too narrow for one. See {@link ThreadPlacement}.
   */
  threadPlacement?: ThreadPlacement;
  /**
   * Render a shared chat header, placing its conversation-navigation control
   * inline. The layout reports whether it has switched to the narrow
   * conversation drawer so hosts can keep mobile-only chrome off desktop.
   */
  renderHeader?: (navigation: ReactNode, layout: { isNarrow: boolean }) => ReactNode;
  /**
   * Browser-storage key for the ordered open tabs in the `top` placement.
   * Conversation history remains independent: only explicitly opened tabs are
   * restored. `useMastraChat` provides a resource-scoped key automatically.
   */
  threadTabsStorageKey?: string;
  /**
   * Host-owned controls appended after the top tab strip's New and History
   * actions. The persistent assistant uses this for its panel Close button.
   */
  threadBarActions?: ReactNode;
  /** Host controls rendered immediately before the top-row History action. */
  threadHistoryLeadingActions?: ReactNode;
  /** Host controls rendered in the docked or drawer conversation-list header. */
  threadSidebarHeaderActions?: ReactNode;
  /** Whether the top tab row renders its built-in New/History controls. */
  showThreadBarActions?: boolean;
  /** Replacement icon for the top tab row's New action. */
  threadNewIcon?: ReactNode;
  /** Replacement icon for the top tab row's History action. */
  threadHistoryIcon?: ReactNode;
  /** Id of the currently-active thread, highlighted in the sidebar. */
  activeThreadId?: string;
  /**
   * Thread ids with an in-flight generation (`submitted` or `streaming`).
   * Drives a per-row streaming indicator in the sidebar while a turn
   * continues after the user switches away.
   */
  streamingThreadIds?: string[];
  /** True while the initial thread list is loading (drives a sidebar spinner). */
  isLoadingThreads?: boolean;
  /** Last conversation list failure. Previously loaded rows remain selectable. */
  threadsError?: Error | null;
  /** Request another conversation list fetch after a failure. */
  onRetryThreads?: () => void;
  /**
   * Switch the conversation to `threadId`. The handler reloads that
   * thread's history and points subsequent turns at it. Providing this
   * (with {@link threads}) is what turns the sidebar on.
   */
  onSelectThread?: (threadId: string) => void;
  /**
   * Start a fresh conversation. The handler mints a new thread id,
   * clears the transcript, and points subsequent turns at it. When
   * provided, the sidebar shows a "New chat" affordance.
   */
  onNewThread?: () => void;
  /**
   * Delete a conversation by id. The handler removes it server-side and
   * refreshes the list; deleting the active thread starts a new one.
   * When provided, each sidebar row shows a delete affordance.
   */
  onDeleteThread?: (threadId: string) => void;
  /**
   * Rename a conversation by id. The handler persists the new title
   * server-side and updates the list (optimistically, so the new name
   * shows immediately). When provided, each sidebar row shows a rename
   * affordance that swaps the title into an inline text field.
   */
  onRenameThread?: (threadId: string, title: string) => void;
  /**
   * Cancel a thread's in-flight run by id, without switching to it. When
   * provided, each running sidebar row shows a stop affordance next to its
   * streaming indicator (see {@link streamingThreadIds}). Isolated to that
   * thread - other threads keep streaming.
   */
  onCancelThread?: (threadId: string) => void;
  /**
   * Controlled open/closed state for the conversation sidebar. When
   * omitted the view manages its own (session-only) open state; pass
   * this together with {@link onToggleSidebar} to control and persist
   * the show/hide choice from the host (the driver does this so the
   * choice survives reloads). The header toggle is shown whenever the
   * sidebar is enabled, regardless of who owns the state. Only applies to
   * the `left` / `right` placements; the `top` tab strip is always visible.
   */
  sidebarOpen?: boolean;
  /**
   * Toggle the conversation sidebar's visibility. Provided alongside
   * {@link sidebarOpen} for controlled mode; when omitted the view
   * flips its own internal open state.
   */
  onToggleSidebar?: () => void;
  /**
   * Export the whole conversation in the chosen {@link ExportFormat}
   * (PDF via the browser print dialog, or a Markdown download). When
   * provided, the header shows an Export menu. Charts and data tables are
   * inlined into the export. Omit to hide conversation-level export.
   */
  onExportConversation?: (format: ExportFormat) => void | Promise<void>;
  /**
   * Export a single message in the chosen {@link ExportFormat}. When
   * provided, each assistant bubble shows a per-message export menu.
   */
  onExportMessage?: (message: UIMessage, format: ExportFormat) => void | Promise<void>;
  /** Fetch and download the native durable replay for one turn on demand. */
  onExportRawEvents?: (message: UIMessage) => void | Promise<void>;
  /** Whether a durable run can be resolved for this assistant segment. */
  canExportRawEvents?: (message: UIMessage) => boolean;
  /** Confirm native replay availability before offering the Raw Events action. */
  checkRawEventsAvailable?: (
    message: UIMessage | undefined,
    signal: AbortSignal,
  ) => Promise<boolean>;
  /** Export the latest failed or incomplete durable turn without a saved assistant message. */
  onExportFailedTurnRawEvents?: () => void | Promise<void>;
  /** Visible download failure, separate from the turn's original error. */
  rawEventsExportError?: string;
  /** Native replay is being read for a requested download. */
  rawEventsExporting?: boolean;
  /**
   * Feedback state keyed by assistant message id. Only messages with an
   * entry (i.e. a captured MLflow trace id) show feedback controls, so
   * this doubles as the "is feedback available for this message" gate.
   * `useMastraChat` populates it from each streamed turn's trace-id
   * response header when MLflow logging is enabled.
   */
  feedbackByMessage?: Record<string, MessageFeedback>;
  /** Feedback destinations the server can accept for per-message routing. */
  feedbackModes?: readonly FeedbackDestination[];
  /**
   * Submit thumbs / comment feedback for an assistant message. When
   * provided (and the message has a {@link feedbackByMessage} entry),
   * the bubble shows thumbs up/down plus a comment affordance. The
   * handler logs the feedback to MLflow via the plugin's feedback route.
   */
  onFeedback?: (message: UIMessage, submission: FeedbackSubmission) => void | Promise<void>;
  /**
   * Configured MLflow experiment URL for viewers with effective
   * `CAN_READ`. When present, assistant action rows show a debug link.
   */
  mlflowExperimentUrl?: string;
  /** Unity Catalog trace prefix used to open the exact trace in MLflow. */
  mlflowTracePrefix?: string;
  /** Owner-specific conversation destination; a null URL omits its action. */
  diagnosticDestination?: DiagnosticDestination;
};

/** Payload {@link ChatViewProps.onResolveToolApproval} receives. */
export type ApprovalDecision =
  | {
      approved: true;
      toolName: string;
      toolCallId: string;
      /** Assistant UI message that owns the approval card. */
      messageId?: string;
      /**
       * Mastra run id required to resume the suspended workflow. Native
       * suspended-run discovery restores it for persisted approvals.
       */
      runId?: string;
      input: unknown;
      /** Set by Continue on a tool waiting for a fresh user credential. */
      reauthorized?: true;
    }
  | {
      approved: false;
      toolName: string;
      toolCallId: string;
      /** Assistant UI message that owns the approval card. */
      messageId?: string;
      runId?: string;
      input: unknown;
      reason: string;
    };

/**
 * One tool call paused mid-turn for an approval or a fresh user credential. `runId` is the
 * Mastra workflow id needed to resume; it's always present when the
 * card came from a live approval part or native suspended-run storage.
 * It remains optional for controlled transports that cannot provide it.
 */
export type PendingApproval = {
  toolName: string;
  toolCallId: string;
  /** Mastra run id from the approval chunk. */
  runId?: string;
  /** Optional human-readable display copy supplied by the tool or host. */
  summary?: string;
  /** The tool needs the user's current credential, not an approval decision. */
  reauthorize?: true;
  input: unknown;
};
