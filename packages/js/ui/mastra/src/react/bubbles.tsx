import {
  Avatar,
  AvatarFallback,
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Item,
  ItemContent,
  ItemMedia,
  Spinner,
  cn,
} from "@databricks/appkit-ui/react";
import { boundedPayload } from "@dbx-tools/shared-core";
import type { DiagnosticDestination } from "@dbx-tools/shared-mastra";
import { EmailFieldRow, joinAddresses } from "@dbx-tools/ui/email/react";
import {
  CopyButton,
  IconTooltipButton,
  RecordPreview,
  type ActivityPresentation,
} from "@dbx-tools/ui/react";
import type { UIMessage } from "ai";
import {
  BugIcon,
  CheckIcon,
  ChevronDownIcon,
  MessageSquareIcon,
  RefreshCcwIcon,
  UserIcon,
  XIcon,
} from "lucide-react";
import { useContext, useEffect, useState, type ComponentProps, type ReactNode } from "react";
import { assistantActivityItems, type AssistantActivityItem } from "./_assistant-activity.ts";
import {
  AssistantResponseSpinner,
  shouldShowAssistantResponseStatus,
} from "./_assistant-response-status.tsx";
import { CHAT_PROMPT_TEXT_CLASS } from "./_chat-prompt-style.ts";
import { ChatLinkSafetyContext } from "./_link-safety.tsx";
import { AssistantActivity } from "./assistant-activity.tsx";
import { MarkdownWithEmbeds } from "./embed-slots.tsx";
import { ExportMenu } from "./export-menu.tsx";
import { FeedbackControls } from "./feedback-controls.tsx";
import { ToolMarkdown } from "./markdown.tsx";
import {
  SelectedModelPill,
  normalizeChatMetrics,
  type SelectedModelActivity,
} from "./selected-model-pill.tsx";
import { humanizeToolName } from "./tool-pill.tsx";
import {
  isRespondingChatStatus,
  isActiveChatStatus,
  type ApprovalDecision,
  type ChatMetrics,
  type ChatStatus,
  type ChatViewProps,
  type FeedbackSubmission,
  type FeedbackValue,
  type PendingApproval,
  type ToolEvent,
} from "./types.ts";
import { readBrowserMessageTimestamps } from "../support/browser-transcript.ts";
import type { ExportFormat } from "../support/export.ts";
import { assistantTextSections, lastToolPartIndex } from "../support/message-text.ts";
import { isPendingReauthPart } from "../support/reauthorization.ts";
import { mergeToolEvents, toolEventsFromParts } from "../support/tool-events.ts";

// User / assistant message bubbles plus the inline approval card and
// the helpers that surface approval-gated tool calls out of a message's
// parts.

const UserAvatar = () => (
  <Avatar className="size-7">
    <AvatarFallback>
      <UserIcon className="size-4" />
    </AvatarFallback>
  </Avatar>
);

/** A tool-call input shaped like an outbound email (the `send_email` tool). */
type EmailApprovalInput = {
  to?: string | string[];
  cc?: string | string[];
  subject?: string;
  body?: string;
};

/** Normalize one-or-many approval addresses for the shared email formatter. */
const emailAddresses = (value: string | string[] | undefined): string[] | undefined =>
  value === undefined ? undefined : Array.isArray(value) ? value : [value];

/**
 * Recognize an approval input that is an email draft (the `send_email` tool),
 * so its card can render a formatted preview instead of raw JSON. Structural,
 * not name-based, so a renamed email tool still previews.
 */
const asEmailInput = (input: unknown): EmailApprovalInput | null => {
  if (!input || typeof input !== "object") return null;
  const e = input as EmailApprovalInput;
  const hasBody = typeof e.body === "string";
  const hasSubject = typeof e.subject === "string";
  const hasTo = typeof e.to === "string" || Array.isArray(e.to);
  return hasBody && (hasSubject || hasTo) ? e : null;
};

/**
 * Labeled To / Cc / Subject / Body preview of an email awaiting approval, with
 * the body rendered as Markdown rather than raw source.
 */
const EmailApprovalPreview = ({ email }: { email: EmailApprovalInput }) => {
  const to = joinAddresses(emailAddresses(email.to));
  const cc = joinAddresses(emailAddresses(email.cc));
  return (
    <div className="space-y-1 rounded bg-background/40 p-2 text-[11px]">
      {to && <EmailFieldRow label="To">{to}</EmailFieldRow>}
      {cc && <EmailFieldRow label="Cc">{cc}</EmailFieldRow>}
      {email.subject && (
        <EmailFieldRow label="Subject" valueClassName="font-medium text-foreground">
          {email.subject}
        </EmailFieldRow>
      )}
      {email.body && (
        <EmailFieldRow label="Body" valueClassName="whitespace-normal break-words text-foreground">
          <ToolMarkdown>{email.body}</ToolMarkdown>
        </EmailFieldRow>
      )}
    </div>
  );
};

/** Use only explicit approval copy before asking a model to explain raw arguments. */
export const approvalDisplayText = (input: unknown): string | undefined => {
  if (!input || typeof input !== "object" || Array.isArray(input)) return undefined;
  const value = (input as Record<string, unknown>).approvalMessage;
  return typeof value === "string" && value.trim() ? value.trim().slice(0, 600) : undefined;
};

const ApprovalDetails = ({ input, defaultOpen }: { input: unknown; defaultOpen: boolean }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger className="mt-2 flex min-h-8 items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <ChevronDownIcon className="size-3.5" />
        Request details
      </CollapsibleTrigger>
      <CollapsibleContent>
        {open ? (
          <div className="mt-1 max-h-64 overflow-auto rounded bg-background/40">
            <ApprovalPreview input={input} />
          </div>
        ) : null}
      </CollapsibleContent>
    </Collapsible>
  );
};

const ApprovalPreview = ({ input }: { input: unknown }) => {
  const preview = boundedPayload(input);
  return (
    <>
      {preview.truncated ? (
        <p className="px-2 py-1 text-xs text-muted-foreground">
          Preview truncated. The original request is unchanged.
        </p>
      ) : null}
      <RecordPreview
        value={preview.value}
        linkSafety={useContext(ChatLinkSafetyContext)}
        className="max-w-full"
      />
    </>
  );
};

const REAUTH_MESSAGE = "Your Databricks sign-in needs to be refreshed before this step can run.";

/**
 * Inline approval prompt rendered when a `requireApproval: true` tool is
 * paused in the agent loop. Approve / deny flows through
 * {@link ApprovalDecision} to the parent resume handler.
 */
const ToolApprovalCard = ({
  messageId,
  toolName,
  toolCallId,
  runId,
  input,
  providedMessage,
  reauthorize = false,
  onResolve,
  summarizeApproval,
  disabled,
}: {
  messageId: string;
  toolName: string;
  toolCallId: string;
  runId?: string;
  input: unknown;
  providedMessage?: string;
  /** Waits for the user's current credential, so Continue replaces approve and deny. */
  reauthorize?: boolean;
  onResolve?: (decision: ApprovalDecision) => void | Promise<void>;
  summarizeApproval?: (toolName: string, input: unknown, signal?: AbortSignal) => Promise<string>;
  disabled?: boolean;
}) => {
  const [pending, setPending] = useState(false);
  const [decision, setDecision] = useState<"approved" | "denied" | null>(null);
  const [expired, setExpired] = useState(false);
  const providedSummary = reauthorize
    ? REAUTH_MESSAGE
    : providedMessage?.trim() || approvalDisplayText(input);
  const [generatedSummary, setGeneratedSummary] = useState<string>();
  const [summaryLoading, setSummaryLoading] = useState(
    !providedSummary && !asEmailInput(input) && Boolean(summarizeApproval),
  );
  useEffect(() => {
    if (providedSummary || asEmailInput(input) || !summarizeApproval) {
      setSummaryLoading(false);
      return;
    }
    const controller = new AbortController();
    setSummaryLoading(true);
    setGeneratedSummary(undefined);
    void summarizeApproval(toolName, input, controller.signal)
      .then((summary) => {
        if (!controller.signal.aborted) setGeneratedSummary(summary.trim() || undefined);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!controller.signal.aborted) setSummaryLoading(false);
      });
    return () => controller.abort();
  }, [input, providedSummary, summarizeApproval, toolName]);
  const summary = providedSummary ?? generatedSummary;
  const handle = (approved: boolean) => {
    if (!onResolve || pending || decision || summaryLoading) return;
    setPending(true);
    setDecision(approved ? "approved" : "denied");
    Promise.resolve(
      approved
        ? onResolve({
            approved: true,
            messageId,
            toolName,
            toolCallId,
            runId,
            input,
            ...(reauthorize ? { reauthorized: true } : {}),
          })
        : onResolve({
            approved: false,
            messageId,
            toolName,
            toolCallId,
            runId,
            input,
            reason: "User denied the request from the chat UI.",
          }),
    )
      .catch(() => setExpired(true))
      .finally(() => setPending(false));
  };

  return (
    <div className="not-prose mb-2 mt-1 rounded-md border border-warning/40 bg-warning/5 p-3">
      <div
        className="flex items-center gap-2 text-xs font-medium text-warning"
        aria-busy={summaryLoading}
      >
        {summaryLoading ? (
          <span role="status" className="inline-flex shrink-0">
            <Spinner className="size-3.5" />
            <span className="sr-only">Loading approval description</span>
          </span>
        ) : (
          <MessageSquareIcon className="size-3.5 shrink-0" />
        )}
        <span>
          {reauthorize ? "Paused" : "Approval needed"}: {humanizeToolName(toolName)}
        </span>
      </div>
      {!summaryLoading && summary ? (
        <p className="mt-2 text-sm leading-relaxed break-words text-muted-foreground">{summary}</p>
      ) : null}
      {!summaryLoading &&
        !reauthorize &&
        (asEmailInput(input) ? (
          <div className="mt-2">
            <EmailApprovalPreview email={asEmailInput(input)!} />
          </div>
        ) : (
          // Without an explanation the arguments are all there is to decide on.
          <ApprovalDetails input={input} defaultOpen={!summary} />
        ))}
      {expired ? (
        <div className="mt-3 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <MessageSquareIcon className="size-3.5" />
          <span>This {reauthorize ? "step" : "approval"} is no longer available.</span>
        </div>
      ) : decision ? (
        <div className="mt-3 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          {decision === "approved" ? (
            <CheckIcon className="size-3.5 text-success" />
          ) : (
            <XIcon className="size-3.5 text-destructive" />
          )}
          <span>
            {decision === "approved"
              ? pending
                ? reauthorize
                  ? "Continuing…"
                  : "Approving…"
                : reauthorize
                  ? "Continued"
                  : "Approved"
              : pending
                ? "Denying…"
                : "Denied"}
          </span>
        </div>
      ) : !summaryLoading ? (
        <div className="mt-3 flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="default"
            disabled={disabled || pending || !onResolve}
            onClick={() => handle(true)}
          >
            {!reauthorize && <CheckIcon className="size-3" />}
            {reauthorize ? "Continue" : "Approve"}
          </Button>
          {!reauthorize && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={disabled || pending || !onResolve}
              onClick={() => handle(false)}
            >
              <XIcon className="size-3" />
              Deny
            </Button>
          )}
          {!onResolve && (
            <span className="ml-1 text-[11px] text-muted-foreground">
              (approval handler not wired on this page)
            </span>
          )}
        </div>
      ) : null}
    </div>
  );
};

/**
 * Pull every tool call waiting for an approval or a fresh credential out of an
 * assistant message's native suspension parts.
 */
const collectPendingApprovals = (parts: UIMessage["parts"]): PendingApproval[] => {
  const resolvedToolCallIds = new Set<string>();
  for (const part of parts ?? []) {
    const p = part as { toolCallId?: unknown; state?: unknown };
    if (typeof p.toolCallId !== "string") continue;
    if (p.state === "output-available" || p.state === "output-error") {
      resolvedToolCallIds.add(p.toolCallId);
    }
  }

  const out: PendingApproval[] = [];
  for (const part of parts ?? []) {
    const type = (part as { type?: unknown }).type;
    const reauthorize = isPendingReauthPart(part as { type: string; data?: unknown });
    if (type !== "data-tool-call-approval" && !reauthorize) continue;
    const data = (part as { data?: unknown }).data;
    if (!data || typeof data !== "object") continue;
    const d = data as {
      toolName?: unknown;
      toolCallId?: unknown;
      runId?: unknown;
      args?: unknown;
      summary?: unknown;
      description?: unknown;
    };
    if (typeof d.toolName !== "string") continue;
    if (typeof d.toolCallId !== "string") continue;
    if (resolvedToolCallIds.has(d.toolCallId)) continue;
    out.push({
      toolName: d.toolName,
      toolCallId: d.toolCallId,
      runId: typeof d.runId === "string" ? d.runId : undefined,
      summary:
        typeof d.summary === "string"
          ? d.summary
          : typeof d.description === "string"
            ? d.description
            : undefined,
      input: d.args,
      ...(reauthorize ? { reauthorize } : {}),
    });
  }
  return out;
};

/**
 * Merge inline approvals (from `message.parts`) with out-of-band
 * approvals supplied by the parent (used by the `/stream` page,
 * which doesn't store approvals as data parts). De-dupes by
 * `toolCallId` so a card never appears twice.
 */
const mergePendingApprovals = (
  fromParts: PendingApproval[],
  fromExternal: PendingApproval[] | undefined,
): PendingApproval[] => {
  if (!fromExternal || fromExternal.length === 0) return fromParts;
  const seen = new Set(fromParts.map((a) => a.toolCallId));
  return [...fromParts, ...fromExternal.filter((a) => !seen.has(a.toolCallId))];
};

const bubbleActivityItems = (
  message: UIMessage,
  events: ToolEvent[] | undefined,
  terminalState: "done" | "error" | undefined,
) =>
  assistantActivityItems(
    message.parts,
    mergeToolEvents(toolEventsFromParts(message.parts), events, terminalState),
  );

/** Collect one activity root for each assistant turn without merging answer or approval messages. */
export function assistantTurnActivities(
  messages: UIMessage[],
  toolEventsByMessage: Record<string, ToolEvent[]>,
  pendingApprovalsByMessage: Record<string, PendingApproval[]>,
  status: ChatStatus,
): Map<string, AssistantActivityItem[]> {
  const turns = new Map<string, AssistantActivityItem[]>();
  let turn: UIMessage[] = [];
  const appendTurn = () => {
    const root = turn[0];
    if (!root) return;
    const parts = turn.flatMap((message) => message.parts);
    const approvals = mergePendingApprovals(
      collectPendingApprovals(parts),
      turn.flatMap((message) => pendingApprovalsByMessage[message.id] ?? []),
    );
    const last = turn.at(-1) === messages.at(-1);
    const terminalState =
      last && status === "error"
        ? "error"
        : !approvals.length && (!last || status === "ready")
          ? "done"
          : undefined;
    turns.set(
      root.id,
      bubbleActivityItems(
        { ...root, parts },
        turn.flatMap((message) => toolEventsByMessage[message.id] ?? []),
        terminalState,
      ),
    );
    turn = [];
  };
  for (const message of messages) {
    if (message.role !== "assistant") {
      appendTurn();
    } else {
      turn.push(message);
    }
  }
  appendTurn();
  return turns;
}

/**
 * Text before the last tool in a turn is commentary even when AI SDK split
 * that turn across several assistant messages. Return each segment's first
 * answer-part index; messages with no later tool start at zero.
 */
export function assistantTurnAnswerStarts(messages: UIMessage[]): Map<string, number> {
  const starts = new Map<string, number>();
  let turn: UIMessage[] = [];
  const appendTurn = () => {
    if (!turn.length) return;
    let lastTool = -1;
    let totalParts = 0;
    for (const message of turn) {
      const localTool = lastToolPartIndex(message.parts);
      if (localTool !== -1) lastTool = totalParts + localTool;
      totalParts += message.parts.length;
    }
    let offset = 0;
    for (const message of turn) {
      starts.set(message.id, Math.min(message.parts.length, Math.max(0, lastTool - offset + 1)));
      offset += message.parts.length;
    }
    turn = [];
  };
  for (const message of messages) {
    if (message.role !== "assistant") appendTurn();
    else turn.push(message);
  }
  appendTurn();
  return starts;
}

type AssistantBubbleProps = {
  message: UIMessage;
  isLast: boolean;
  /** This segment belongs to a turn that has not reached terminal completion. */
  turnActive?: boolean;
  status: ChatStatus;
  /** Tighten the transcript gap when this is another segment of the same assistant turn. */
  continuation?: boolean;
  events?: ToolEvent[];
  /** Host-provided turn-level activity; null suppresses per-message activity. */
  activity?: ReactNode;
  /** Suppress the footer indicator when another segment owns the active turn's activity. */
  suppressResponseStatus?: boolean;
  /** Shared activity density and reasoning placement. */
  activityPresentation?: ActivityPresentation;
  expandReasoning?: ChatViewProps["expandReasoning"];
  resultTitle?: ChatViewProps["resultTitle"];
  /** First answer part after turn-level pre-tool commentary. */
  answerStartIndex?: number;
  regenerate?: () => void;
  /** Approve / deny handler for inline {@link ToolApprovalCard}s. */
  onResolveToolApproval?: (decision: ApprovalDecision) => void | Promise<void>;
  summarizeApproval?: (toolName: string, input: unknown, signal?: AbortSignal) => Promise<string>;
  /**
   * Out-of-band approvals for this specific message (Stream page).
   * Merged with inline `data-tool-call-approval` parts.
   */
  externalApprovals?: PendingApproval[];
  /**
   * Export this message in the chosen format. When set, the bubble's
   * action row shows a per-message export menu (charts / tables inlined).
   */
  onExport?: (format: ExportFormat) => void;
  onExportRawEvents?: () => void;
  checkRawEventsAvailable?: ComponentProps<typeof ExportMenu>["checkRawEventsAvailable"];
  /**
   * Submit thumbs / comment feedback for this message. When set, the
   * action row shows the feedback controls; only wired by the parent
   * when MLflow logging is enabled and the turn has a captured trace id.
   */
  onFeedback?: (submission: FeedbackSubmission) => void | Promise<void>;
  /** Last thumbs the user left on this message, for highlighting. */
  feedbackValue?: FeedbackValue;
  /** MLflow trace link shown only to viewers with `CAN_READ` or higher. */
  diagnosticDestination?: DiagnosticDestination;
  /** Selected route and usage rendered in the assistant footer. */
  selectedModelActivity?: SelectedModelActivity;
  /** Whether this selected route belongs to the active streaming turn. */
  selectedModelActive?: boolean;
  /** Show the selected model's friendly name in the assistant footer. */
  showSelectedModel?: boolean;
  /** Per-turn metrics pinned to the right side of the assistant footer. */
  metrics?: ChatMetrics;
};

/** Render one assistant message with tool progress, actions, and optional feedback. */
export const AssistantBubble = ({
  message,
  isLast,
  turnActive,
  status,
  continuation = false,
  events,
  activity,
  suppressResponseStatus = false,
  activityPresentation,
  expandReasoning,
  resultTitle,
  answerStartIndex,
  regenerate,
  onResolveToolApproval,
  summarizeApproval,
  externalApprovals,
  onExport,
  onExportRawEvents,
  checkRawEventsAvailable,
  onFeedback,
  feedbackValue,
  diagnosticDestination,
  selectedModelActivity,
  selectedModelActive = false,
  showSelectedModel = false,
  metrics,
}: AssistantBubbleProps) => {
  const pendingApprovals = mergePendingApprovals(
    collectPendingApprovals(message.parts),
    externalApprovals,
  );
  const terminalToolState =
    isLast && status === "error"
      ? "error"
      : pendingApprovals.length === 0 && (!isLast || status === "ready")
        ? "done"
        : undefined;
  const activityItems = bubbleActivityItems(message, events, terminalToolState);
  const fullText = assistantTextSections(message.parts.slice(answerStartIndex ?? 0)).answer;
  const hasText = fullText.length > 0;
  // Suggestions are deferred until the turn is settled so they don't
  // pop in mid-stream. A bubble is "settled" if it isn't the active
  // streaming target - either the agent has returned to `ready` /
  // `error`, or a newer message has taken over the `isLast` slot.
  const isStreamingThisBubble = isLast && isRespondingChatStatus(status);
  const showResponseStatus =
    !suppressResponseStatus &&
    !(activity === undefined && activityItems.length > 0) &&
    shouldShowAssistantResponseStatus(
      isLast,
      status,
      hasText || activityItems.length > 0 || pendingApprovals.length > 0,
    );
  const hasFooterActions =
    (isLast && Boolean(regenerate)) ||
    Boolean(diagnosticDestination?.url) ||
    (hasText && (isLast || Boolean(onExport) || Boolean(onFeedback))) ||
    Boolean(onExportRawEvents);
  const showTurnActivity =
    selectedModelActivity !== undefined &&
    (showSelectedModel || normalizeChatMetrics(metrics).length > 0);
  const showFooter =
    !(turnActive ?? (isLast && isActiveChatStatus(status))) &&
    (hasFooterActions || showTurnActivity);
  const footerActions = (
    <>
      {isLast && regenerate && (
        <IconTooltipButton tooltip="Retry" onClick={() => regenerate()} aria-label="Retry response">
          <RefreshCcwIcon className="size-3" />
        </IconTooltipButton>
      )}
      {hasText && isLast && <CopyButton value={fullText} iconClassName="size-3" />}
      {((hasText && onExport) || onExportRawEvents) && (
        <ExportMenu
          onExport={hasText ? onExport : undefined}
          onExportRawEvents={onExportRawEvents}
          checkRawEventsAvailable={checkRawEventsAvailable}
          iconOnly
          tooltip="Export message"
        />
      )}
      {hasText && onFeedback && (
        <FeedbackControls
          onSubmit={onFeedback}
          {...(feedbackValue ? { value: feedbackValue } : {})}
        />
      )}
      {diagnosticDestination?.url && (
        <IconTooltipButton
          tooltip={
            diagnosticDestination.owner === "genie"
              ? "Open Genie conversation"
              : "Open MLflow trace"
          }
          asChild
        >
          <a
            href={diagnosticDestination.url}
            aria-label={
              diagnosticDestination.owner === "genie"
                ? "Open Genie conversation"
                : "Open MLflow trace"
            }
            target="_blank"
            rel="noreferrer noopener"
          >
            <BugIcon className="size-3" />
          </a>
        </IconTooltipButton>
      )}
    </>
  );
  const footer =
    showTurnActivity && selectedModelActivity ? (
      <SelectedModelPill
        activity={selectedModelActivity}
        message={message}
        showModel={showSelectedModel}
        metrics={metrics}
        active={selectedModelActive}
      >
        {footerActions}
      </SelectedModelPill>
    ) : (
      <div className="flex min-h-7 flex-nowrap items-center gap-1">{footerActions}</div>
    );
  // Charts and tables are placed at inline marker positions in
  // the assistant's prose. `prepare_chart` / `render_data` mint
  // a `chartId` and the model embeds `[chart:<chartId>]`; for raw
  // data the model embeds `[data:<statement_id>]` and the host UI fetches the
  // rows on its own. {@link MarkdownWithEmbeds} splits the text
  // on both markers and renders {@link ChartSlot} /
  // {@link DataSlot} inline; unknown / expired ids resolve as
  // nothing so the prose flows unaffected. Suggested questions
  // stay gated on settle to avoid pop-in mid-stream.
  return (
    <Item
      className={cn(
        "min-w-0 max-w-full items-start gap-0 overflow-hidden border-none bg-transparent p-0",
        continuation && "-mt-1.5",
      )}
    >
      {/*
       * `min-w-0` is required so wide content (markdown tables, long
       * code blocks) can shrink to fit instead of pushing the whole
       * bubble past the chat's `max-w-4xl`. Flex children default to
       * `min-width: auto`, which sizes to content and overflows.
       */}
      <ItemContent className="min-w-0 max-w-full overflow-hidden gap-1.5">
        {/* Tool calls and their thought events stay in arrival order above the answer text. */}
        {activity !== undefined ? (
          activity
        ) : (
          <AssistantActivity
            items={activityItems}
            timestamps={readBrowserMessageTimestamps(message)}
            status={
              isLast && status === "error"
                ? "error"
                : isStreamingThisBubble
                  ? "running"
                  : "complete"
            }
            presentation={activityPresentation}
            expandReasoning={expandReasoning}
          />
        )}
        {/*
         * AI SDK providers may split one Markdown document across adjacent
         * text parts. Parse their concatenated value once so a boundary in
         * the middle of a fenced code block cannot truncate the rendered code.
         */}
        {hasText && (
          <MarkdownWithEmbeds
            text={fullText}
            streaming={isStreamingThisBubble}
            resultTitle={resultTitle}
          />
        )}
        {pendingApprovals.map((p) => (
          <ToolApprovalCard
            key={p.toolCallId}
            messageId={message.id}
            toolName={p.toolName}
            toolCallId={p.toolCallId}
            runId={p.runId}
            input={p.input}
            providedMessage={p.summary}
            reauthorize={p.reauthorize}
            onResolve={onResolveToolApproval}
            summarizeApproval={summarizeApproval}
          />
        ))}
        {showResponseStatus && (
          <div className="flex h-7 items-center text-muted-foreground">
            <AssistantResponseSpinner />
          </div>
        )}
        {showFooter ? footer : null}
      </ItemContent>
    </Item>
  );
};

/** Render one user message, including text and image attachments. */
export const UserBubble = ({ message }: { message: UIMessage }) => {
  const text = message.parts
    .filter((p): p is { type: "text"; text: string } => p.type === "text")
    .map((p) => p.text)
    .join("");
  const files = message.parts.filter((part) => part.type === "file");
  return (
    <Item className="items-start gap-2.5 border-none bg-transparent p-0">
      <ItemMedia>
        <UserAvatar />
      </ItemMedia>
      <ItemContent className="min-w-0">
        <div className={cn("max-w-full rounded-lg bg-muted p-2", CHAT_PROMPT_TEXT_CLASS)}>
          {files.length > 0 && (
            <div className={cn("grid gap-1.5", files.length > 1 && "grid-cols-2")}>
              {files.map((file, index) => (
                <img
                  key={`${file.filename ?? "image"}-${index}`}
                  src={file.url}
                  alt={file.filename || "Attached image"}
                  className="max-h-64 max-w-full rounded-md object-contain"
                />
              ))}
            </div>
          )}
          {text && (
            <div className={cn("whitespace-pre-wrap break-words px-1", files.length > 0 && "pt-2")}>
              {text}
            </div>
          )}
        </div>
      </ItemContent>
    </Item>
  );
};
