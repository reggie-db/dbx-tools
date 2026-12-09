import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@databricks/appkit-ui/react";
import { capitalize, isRecord, toLabel } from "@dbx-tools/shared-core";
import { GenieMessageSchema, type GenieMessage } from "@dbx-tools/shared-genie";
import { humanizeStatus } from "@dbx-tools/shared-genie";
import { GenieAgentResultSchema, type ActivityPresentationData } from "@dbx-tools/shared-mastra";
import {
  detectCodeLanguage,
  parseNestedJsonText,
  RecordPreview,
  type ActivityItem,
} from "@dbx-tools/ui/react";
import {
  CheckIcon,
  ChevronDownIcon,
  CircleIcon,
  WrenchIcon,
  SearchIcon,
  BookOpenIcon,
  Settings2Icon,
  RouteIcon,
  BrainIcon,
  ListTreeIcon,
  DatabaseIcon,
  Table2Icon,
  BracesIcon,
} from "lucide-react";
import { useState } from "react";
import { thoughtActivityItem } from "./_thought-activity.tsx";
import { DataGrid } from "./data-grid.tsx";
import { CHAT_LINK_SAFETY, SourceBlock, SqlBlock, ToolMarkdown } from "./markdown.tsx";
import type { ToolEvent, ToolProgress } from "./types.ts";

// Consolidated tool-session pill and its Genie progress detail view:
// groups the wire events one assistant turn produced into per-sub-call
// cards (question + numbered queries + prose answers + errors).

/**
 * Mastra registers built-in workspace tools under
 * `WORKSPACE_TOOLS_PREFIX` (`mastra_workspace_*`). The wire id stays
 * that branded name; session pills drop the prefix so labels read as
 * `Execute Command` rather than `Mastra Workspace Execute Command`.
 */
const MASTRA_WORKSPACE_TOOL_PREFIX = "mastra_workspace_";

/**
 * Turn a snake/camel tool id into a Title Cased label the user can
 * read. Genie tools land on this surface as flat ids
 * (`ask_genie`, `get_statement`, `prepare_chart`) plus per-space
 * suffixes for non-default aliases (`ask_genie_sales`). Mastra
 * workspace tools keep their `mastra_workspace_` wire prefix, which
 * this strips before labeling.
 *
 * Examples:
 *   `ask_genie`     -> `Ask Genie`
 *   `ask_genie_sales` -> `Ask Genie Sales`
 *   `mastra_workspace_execute_command` -> `Execute Command`
 *   `myCoolTool`    -> `My Cool Tool`
 */
export const humanizeToolName = (toolName: string): string => {
  const label = toolName.startsWith(MASTRA_WORKSPACE_TOOL_PREFIX)
    ? toolName.slice(MASTRA_WORKSPACE_TOOL_PREFIX.length)
    : toolName;
  const parts = label.split("__").map((part) => toLabel(part));
  const words: string[] = [];
  for (const part of parts) {
    if (part.toLocaleLowerCase() === words.join(" ").toLocaleLowerCase()) continue;
    const next = part.split(" ");
    if (words.at(-1)?.toLocaleLowerCase() === next[0]?.toLocaleLowerCase()) next.shift();
    words.push(...next);
  }
  return words.join(" ");
};

/**
 * Track the freshest status label a running tool has published so the
 * inline pill follows the backend (FETCHING_METADATA -> EXECUTING_QUERY)
 * instead of stalling on a generic "Calling X". The wire event
 * carries the raw status enum; we humanize it here with
 * {@link humanizeStatus} so the pill stays in lock-step with the
 * server-side label generator.
 */
const runningLabelFor = (event: ToolEvent): string => {
  const progress = event.progress ?? [];
  for (let index = progress.length - 1; index >= 0; index--) {
    const update = progress[index];
    if (update?.type === "tool_status" && update.presentation?.phase === "after") continue;
    if (update?.type === "tool_status" && update.message.trim()) return update.message.trim();
    if (update?.type === "status") return capitalize(humanizeStatus(update.status));
  }
  return humanizeToolName(event.toolName);
};

const MAX_PREVIEW_ITEMS = 100;
const MAX_PREVIEW_STRING_LENGTH = 8_000;

/** Read a useful question without repeating the service name next to its semantic icon. */
const askGenieQuestion = (event: ToolEvent): string | undefined => {
  for (const update of event.progress ?? []) {
    if (update.type === "started" && update.content) return update.content;
    if (update.type === "question" && update.content) return update.content;
  }
  return undefined;
};

/** Reconcile native Genie snapshots into ordinary rows, scoped by call/message/attachment/kind. */
export function genieActivityItems(
  event: ToolEvent,
  expandReasoning: Parameters<typeof thoughtActivityItem>[3] = "auto",
): ActivityItem[] {
  const rows = new Map<string, ActivityItem>();
  const thoughts = new Map<string, { text: string[]; message: string; attachment: string }>();
  const anonymous = new Map<string, number>();
  const ended = new Map<string, ActivityItem["status"]>();
  const queried = new Set<string>();
  const messageKey = (messageId: string | undefined) => messageId ?? "anonymous-message";
  const attachmentKey = (message: string, attachment: string | undefined, kind: string) =>
    attachment ?? `anonymous-${anonymous.get(`${message}:${kind}`) ?? 0}`;
  const key = (messageId: string | undefined, attachmentId: string | undefined, kind: string) => {
    const message = messageKey(messageId);
    return JSON.stringify([event.id, message, attachmentKey(message, attachmentId, kind), kind]);
  };
  const upsertThought = (
    messageId: string | undefined,
    attachmentId: string | undefined,
    type: string,
    text: string,
  ) => {
    const message = messageKey(messageId);
    const attachment = attachmentKey(message, attachmentId, "thinking");
    const id = `${key(messageId, attachmentId, "thinking")}:${type}`;
    const source = thoughts.get(id) ?? { text: [], message, attachment };
    const previous = source.text.at(-1);
    if (previous && text.startsWith(previous)) source.text[source.text.length - 1] = text;
    else if (!source.text.includes(text) && !previous?.startsWith(text)) source.text.push(text);
    thoughts.set(id, source);
    if (!rows.has(id)) rows.set(id, { id, kind: "thought", title: "Thinking", status: "running" });
  };
  const query = (
    messageId: string | undefined,
    attachmentId: string | undefined,
    sql: string,
    title?: string,
    description?: string,
  ) => {
    queried.add(
      JSON.stringify([
        messageKey(messageId),
        attachmentKey(messageKey(messageId), attachmentId, "query"),
      ]),
    );
    const id = key(messageId, attachmentId, "query");
    rows.set(id, {
      id,
      kind: "event",
      title: title ?? "Query",
      status: "complete",
      icon: <DatabaseIcon aria-hidden="true" />,
      renderDetails: () => (
        <>
          <SqlBlock sql={sql.slice(0, MAX_PREVIEW_STRING_LENGTH)} />
          {description ? (
            <ToolMarkdown>{description.slice(0, MAX_PREVIEW_STRING_LENGTH)}</ToolMarkdown>
          ) : null}
        </>
      ),
    });
  };
  const text = (
    messageId: string | undefined,
    attachmentId: string | undefined,
    content: string,
  ) => {
    const id = key(messageId, attachmentId, "result");
    rows.set(id, {
      id,
      kind: "event",
      title: "Result",
      status: "complete",
      icon: <Table2Icon aria-hidden="true" />,
      renderDetails: () => (
        <ToolMarkdown>{content.slice(0, MAX_PREVIEW_STRING_LENGTH)}</ToolMarkdown>
      ),
    });
  };
  const terminate = (messageId: string | undefined, status: GenieMessage["status"]) => {
    if (!["COMPLETED", "FAILED", "CANCELLED"].includes(status ?? "")) return;
    const outcome =
      status === "FAILED" ? "error" : status === "CANCELLED" ? "cancelled" : "complete";
    ended.set(messageKey(messageId), outcome);
    if (outcome !== "complete") {
      const id = key(messageId, undefined, "error");
      rows.set(id, {
        id,
        kind: "event",
        title: status === "FAILED" ? "Query failed" : "Query cancelled",
        status: outcome,
      });
    }
  };
  const snapshot = (message: GenieMessage) => {
    const messageId = message.message_id ?? message.id;
    for (const [index, attachment] of (message.attachments ?? []).entries()) {
      if (!attachment.attachment_id) {
        for (const kind of ["query", "thinking", "result"]) {
          anonymous.set(`${messageKey(messageId)}:${kind}`, index);
        }
      }
      for (const thought of attachment.query?.thoughts ?? []) {
        upsertThought(messageId, attachment.attachment_id, thought.thought_type, thought.content);
      }
      if (attachment.query?.query) {
        query(
          messageId,
          attachment.attachment_id,
          attachment.query.query,
          attachment.query.title,
          attachment.query.description,
        );
      }
      if (attachment.text?.content) {
        text(messageId, attachment.attachment_id, attachment.text.content);
      }
    }
    terminate(messageId, message.status);
    if (message.error) {
      const id = key(messageId, undefined, "error");
      rows.set(id, {
        id,
        kind: "event",
        title: "Query failed",
        status: "error",
        renderDetails: () => <ToolPayloadPreview value={message.error} label="Error" />,
      });
    }
  };
  for (const update of event.progress ?? []) {
    if (update.type === "message" || update.type === "result") {
      snapshot(update.message);
    } else if (update.type === "attachment" && !update.attachment_id) {
      anonymous.set(
        `${messageKey(update.message_id)}:${update.attachment_type === "text" ? "result" : update.attachment_type}`,
        update.index,
      );
      if (update.attachment_type === "query") {
        anonymous.set(`${messageKey(update.message_id)}:thinking`, update.index);
      }
    } else if (update.type === "thinking") {
      upsertThought(update.message_id, update.attachment_id, update.thought_type, update.text);
    } else if (update.type === "query") {
      query(update.message_id, update.attachment_id, update.sql, update.title, update.description);
    } else if (update.type === "text") {
      text(update.message_id, update.attachment_id, update.text);
    } else if (update.type === "status") {
      terminate(update.message_id, update.status);
    } else if (update.type === "ask_genie_done") {
      terminate(update.messageId, update.status);
    } else if (update.type === "error") {
      const id = key(update.messageId, undefined, "error");
      ended.set(messageKey(update.messageId), "error");
      rows.set(id, { id, kind: "event", title: update.error, status: "error" });
    }
  }
  const nativeOutput = GenieMessageSchema.safeParse(
    isRecord(event.output) && "message" in event.output ? event.output.message : event.output,
  );
  if (nativeOutput.success) snapshot(nativeOutput.data);
  for (const [id, source] of thoughts) {
    const status =
      ended.get(source.message) ??
      (queried.has(JSON.stringify([source.message, source.attachment]))
        ? "complete"
        : event.status === "running"
          ? "running"
          : event.status === "error"
            ? "error"
            : event.status === "cancelled"
              ? "cancelled"
              : "complete");
    rows.set(
      id,
      thoughtActivityItem(
        id,
        {
          variant: "thinking",
          text: source.text.join("\n\n").slice(0, MAX_PREVIEW_STRING_LENGTH),
          streaming: status === "running",
          terminalStatus: status === "error" || status === "cancelled" ? status : undefined,
        },
        status,
        expandReasoning,
      ),
    );
  }
  const agentOutput = GenieAgentResultSchema.safeParse(event.output);
  if (agentOutput.success) {
    for (const item of agentOutput.data.summary) {
      if (item.type !== "visualize") continue;
      const id = key(agentOutput.data.conversationId, item.statementId, "dataset");
      rows.set(id, {
        id,
        kind: "event",
        title: item.title ?? "Result",
        status: "complete",
        icon: <Table2Icon aria-hidden="true" />,
        renderDetails: () => (
          <DataGrid
            {...item.dataset.data}
            rows={item.dataset.data.rows.slice(0, MAX_PREVIEW_ITEMS)}
            truncated={item.dataset.data.rows.length > MAX_PREVIEW_ITEMS}
            humanizeHeaders
          />
        ),
      });
    }
  }
  return [...rows.values()];
}

/** Pretty-print a complete tool payload without slicing or summarizing it. */
export function formatRawToolPayload(value: unknown): string {
  if (typeof value === "string") return value;
  return JSON.stringify(value, null, 2) ?? String(value);
}

/** Return structured JSON from an object value or a complete JSON string. */
export function structuredToolPayload(value: unknown): unknown | undefined {
  if (typeof value === "object" && value !== null) return value;
  return parseNestedJsonText(value);
}

/** Only an actual empty JSON object is an empty request/result, not null, arrays or text. */
export const isEmptyToolObject = (value: unknown): boolean =>
  isRecord(value) && Object.keys(value).length === 0;

const RawToolPayload = ({
  label,
  value,
}: {
  label: "Request" | "Response" | "Output";
  value: unknown;
}) =>
  isEmptyToolObject(value) ? (
    <p className="px-1 py-1 text-xs text-muted-foreground">
      {label === "Request" ? "Request" : "Empty response"}
    </p>
  ) : (
    <ToolPayloadPreview value={value} label={label === "Request" ? "Input" : "Output"} />
  );

/** Bound recursive tool payloads before mounting the table/Markdown renderers. */
export function boundedToolPayload(
  value: unknown,
  budget: { remaining: number; characters: number } = {
    remaining: MAX_PREVIEW_ITEMS,
    characters: MAX_PREVIEW_STRING_LENGTH * 2,
  },
  seen = new WeakSet<object>(),
): { value: unknown; truncated: boolean } {
  if (budget.remaining <= 0) return { value: "[Preview truncated]", truncated: true };
  budget.remaining -= 1;
  if (typeof value === "string") {
    const length = Math.min(budget.characters, MAX_PREVIEW_STRING_LENGTH);
    budget.characters -= Math.min(length, value.length);
    return value.length > length
      ? {
          value: `${value.slice(0, length)}\n\n[Preview truncated]`,
          truncated: true,
        }
      : { value, truncated: false };
  }
  if (value === null || typeof value !== "object") return { value, truncated: false };
  if (seen.has(value)) return { value: "[Repeated reference]", truncated: true };
  seen.add(value);
  let truncated = false;
  if (Array.isArray(value)) {
    const result: unknown[] = [];
    for (const item of value) {
      if (budget.remaining <= 0) {
        truncated = true;
        break;
      }
      const bounded = boundedToolPayload(item, budget, seen);
      result.push(bounded.value);
      truncated ||= bounded.truncated;
    }
    if (result.length < value.length) {
      result.push(`[${value.length - result.length} more items]`);
      truncated = true;
    }
    return { value: result, truncated };
  }
  const result: Record<string, unknown> = Object.create(null);
  for (const key in value) {
    if (!Object.prototype.hasOwnProperty.call(value, key)) continue;
    if (budget.remaining <= 0) {
      truncated = true;
      break;
    }
    const bounded = boundedToolPayload((value as Record<string, unknown>)[key], budget, seen);
    result[key.slice(0, 120)] = bounded.value;
    truncated ||= key.length > 120;
    truncated ||= bounded.truncated;
  }
  if (truncated) result.__preview = "Additional fields or nested values may be omitted";
  return { value: result, truncated };
}

const ToolPayloadPreview = ({
  value,
  label,
  defaultRaw,
}: {
  value: unknown;
  label?: string;
  defaultRaw?: boolean;
}) => {
  const nested =
    typeof value === "string" && value.length <= MAX_PREVIEW_STRING_LENGTH
      ? structuredToolPayload(value)
      : undefined;
  const preview = boundedToolPayload(nested ?? value);
  return (
    <div className="max-h-48 max-w-full overflow-auto overscroll-contain sm:max-h-64">
      {preview.truncated ? (
        <p className="sticky top-0 z-10 bg-background/95 px-2 py-1 text-[11px] text-muted-foreground">
          Preview truncated. The original event payload is unchanged.
        </p>
      ) : null}
      <RecordPreview
        value={preview.value}
        defaultRaw={defaultRaw}
        header={label}
        linkSafety={CHAT_LINK_SAFETY}
        className="max-w-full bg-transparent text-foreground [&_pre]:rounded-none [&_pre]:bg-transparent"
      />
    </div>
  );
};

/** Compact source-code preview extracted from a tool request payload. */
export type ToolInputPresentation = {
  label: "Code" | "Command" | "Output";
  language: "typescript" | "javascript" | "python" | "sql" | "json" | "bash" | "text";
  source: string;
};

const inputRecord = (value: unknown): Record<string, unknown> | undefined =>
  isRecord(value) ? value : undefined;

/** Detect the most useful syntax grammar for a code-like tool request. */
function detectToolSourceLanguage(
  source: string,
  fallback: ToolInputPresentation["language"],
): ToolInputPresentation["language"] {
  return detectCodeLanguage(source.slice(0, MAX_PREVIEW_STRING_LENGTH)) ?? fallback;
}

/** Extract a compact code or command preview from a tool request payload. */
export function toolInputPresentation(
  toolName: string,
  input: unknown,
): ToolInputPresentation | undefined {
  const record = inputRecord(input);
  if (!record) return undefined;
  if (typeof record.command === "string" && toolName.endsWith("execute_command")) {
    return {
      label: "Command",
      language: detectToolSourceLanguage(record.command, "bash"),
      source: record.command,
    };
  }
  if (typeof record.code === "string") {
    return {
      label: "Code",
      language: detectToolSourceLanguage(record.code, "typescript"),
      source: record.code,
    };
  }
  return undefined;
}

/** Extract Code Mode's completed result into its own compact output panel. */
export function toolOutputPresentation(
  toolName: string,
  output: unknown,
): ToolInputPresentation | undefined {
  if (toolName !== "execute_typescript") return undefined;
  const record = inputRecord(output);
  if (!record || record.success !== true || !("result" in record)) return undefined;
  const result = record.result;
  const source = typeof result === "string" ? result : formatRawToolPayload(result);
  return {
    label: "Output",
    language: typeof result === "string" ? detectToolSourceLanguage(result, "text") : "json",
    source,
  };
}

const ToolInputSource = ({ presentation }: { presentation: ToolInputPresentation }) => {
  const [open, setOpen] = useState(false);
  const truncated = presentation.source.length > MAX_PREVIEW_STRING_LENGTH;
  const source = presentation.source.slice(0, MAX_PREVIEW_STRING_LENGTH);
  const lineCount = source.split("\n").length;
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="min-w-0 max-w-full overflow-hidden">
      <CollapsibleTrigger className="group flex min-h-10 w-full min-w-0 items-center gap-1.5 px-2 py-1 text-left text-xs text-muted-foreground hover:text-foreground sm:min-h-7">
        <ChevronDownIcon className="size-3 shrink-0 transition-transform group-data-[state=closed]:-rotate-90" />
        <span className="font-medium text-foreground/80">{presentation.label}</span>
        <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase leading-none tracking-wide">
          {presentation.language}
        </span>
        <span className="ml-auto text-[10px] tabular-nums">
          {lineCount}
          {truncated ? "+" : ""} {lineCount === 1 ? "line" : "lines"}
        </span>
      </CollapsibleTrigger>
      <CollapsibleContent className="min-w-0 max-w-full overflow-hidden">
        {open ? (
          <>
            {truncated ? (
              <p className="px-2 py-1 text-[11px] text-muted-foreground">
                Preview truncated. The original tool input is unchanged.
              </p>
            ) : null}
            <SourceBlock
              source={source}
              language={presentation.language}
              className="max-h-48 overflow-auto overscroll-contain px-2 py-1.5 text-foreground sm:max-h-64"
            />
          </>
        ) : null}
      </CollapsibleContent>
    </Collapsible>
  );
};

type ToolStatusProgress = Extract<ToolProgress, { type: "tool_status" }>;

/** One native web-search request and the result progress events associated with it. */
export type WebSearchProgressGroup = {
  key: string;
  search?: ToolStatusProgress;
  results: ToolStatusProgress[];
};

/** Group each native search action with the result events that follow it. */
export function webSearchProgressGroups(event: ToolEvent): WebSearchProgressGroup[] {
  const groups = new Map<string, WebSearchProgressGroup>();
  const ordered: WebSearchProgressGroup[] = [];
  for (const progress of event.progress ?? []) {
    if (progress.type !== "tool_status") continue;
    if (progress.status !== "search" && progress.status !== "result") continue;
    const key = progress.groupId ?? `ungrouped-${ordered.length}`;
    let group = groups.get(key);
    if (!group) {
      group = { key, results: [] };
      groups.set(key, group);
      ordered.push(group);
    }
    if (progress.status === "search") group.search = progress;
    if (progress.status === "result") group.results.push(progress);
  }
  return ordered;
}

/** Query text for one search group, without a "Searching" prefix. */
export function webSearchQueryLabel(group: WebSearchProgressGroup): string {
  const raw = group.search?.message?.trim() ?? "";
  const stripped = raw.replace(/^Searching:\s*/i, "").replace(/^Searching\s+the\s+web$/i, "");
  return stripped || "the web";
}

/** Grey suffix shown after a search finishes, e.g. `4 results`. */
export function webSearchResultLabel(group: WebSearchProgressGroup): string | undefined {
  const detail = group.results.at(-1)?.detail?.trim();
  if (!detail) return undefined;
  const count = detail.match(/(\d+)/)?.[1];
  if (!count) return detail;
  const n = Number(count);
  return `${n} ${n === 1 ? "result" : "results"}`;
}

/** One-line search rows rendered between a web-search request and response. */
const WebSearchProgressDetails = ({ event }: { event: ToolEvent }) => {
  const groups = webSearchProgressGroups(event);
  if (groups.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      {groups.slice(-40).map((group) => {
        const query = webSearchQueryLabel(group);
        const results = webSearchResultLabel(group);
        const done = group.results.length > 0 || event.status !== "running";
        return (
          <div
            key={group.key}
            className="flex min-w-0 items-center gap-1.5 text-xs leading-4"
            aria-label={done ? [query, results].filter(Boolean).join(", ") : `Searching ${query}`}
          >
            {done ? (
              <CheckIcon className="size-3 shrink-0 text-muted-foreground" aria-hidden />
            ) : (
              <CircleIcon className="size-3 shrink-0 text-primary" aria-hidden />
            )}
            <span className="min-w-0 truncate text-foreground/90">{query}</span>
            {results ? <span className="shrink-0 text-muted-foreground">- {results}</span> : null}
          </div>
        );
      })}
    </div>
  );
};

/** Latest cumulative detail emitted by a non-search tool. */
const toolStatusProgressDetail = (event: ToolEvent): string | undefined => {
  if (
    event.progress?.some(
      (progress) =>
        progress.type === "tool_status" &&
        (progress.status === "search" || progress.status === "result"),
    )
  ) {
    return undefined;
  }
  return [...(event.progress ?? [])]
    .reverse()
    .find(
      (progress): progress is ToolStatusProgress =>
        progress.type === "tool_status" && Boolean(progress.detail?.trim()),
    )?.detail;
};

const conciseEventText = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;
  const text = value.replace(/\s+/gu, " ").trim();
  if (!text) return undefined;
  return text.length > 120 ? `${text.slice(0, 117)}...` : text;
};

/** Prefer producer-authored labels before falling back to the event discriminator. */
export function progressEventLabel(update: ToolProgress): string {
  const record = update as unknown as Record<string, unknown>;
  for (const field of ["message", "title", "label"] as const) {
    const value = conciseEventText(record[field]);
    if (value) return value;
  }
  if (update.type === "error") return conciseEventText(update.error) ?? "Error";
  if (update.type === "thinking") {
    return typeof record.thought_type === "string" ? toLabel(record.thought_type) : "Thought";
  }
  if (update.type === "status") return capitalize(humanizeStatus(update.status));
  for (const field of ["content", "detail"] as const) {
    const value = conciseEventText(record[field]);
    if (value) return value;
  }
  return toLabel(update.type);
}

const progressEventStatus = (update: ToolProgress): ActivityItem["status"] =>
  update.type === "error" ||
  (update.type === "tool_status" && (update.status === "error" || update.status === "warning"))
    ? update.type === "tool_status" && update.status === "warning"
      ? "warning"
      : "error"
    : "complete";

const progressEventItems = (event: ToolEvent): ActivityItem[] => {
  const progress = (event.progress ?? []).filter(
    (update) => update.type !== "tool_status" || !update.presentation,
  );
  return progress.map((update, index): ActivityItem => ({
    id: `${event.id}-${index}`,
    kind: "event",
    title: progressEventLabel(update),
    status: progressEventStatus(update),
    renderDetails: () => (
      <RecordPreview value={boundedToolPayload(update).value} linkSafety={CHAT_LINK_SAFETY} />
    ),
  }));
};

const ToolStatusProgressDetails = ({ event }: { event: ToolEvent }) => {
  const detail = toolStatusProgressDetail(event);
  if (!detail) return null;
  return (
    <SourceBlock
      source={detail.slice(0, MAX_PREVIEW_STRING_LENGTH)}
      language="text"
      className="max-h-48 overflow-auto overscroll-contain whitespace-pre-wrap break-words rounded border border-border/50 bg-background/40 p-2 text-foreground sm:max-h-64"
    />
  );
};

/**
 * True when a tool event has anything worth expanding for. The
 * question text already rides on the row header (see
 * {@link askGenieQuestion}) so we deliberately don't count it -
 * a row whose only content is the question stays non-expandable.
 */
const hasExpandableDetails = (event: ToolEvent): boolean => {
  if (!askGenieQuestion(event) && event.input !== undefined) return true;
  if (event.output !== undefined) return true;
  return (event.progress ?? []).some(
    (progress) =>
      progress.type === "query" ||
      progress.type === "error" ||
      (progress.type === "tool_status" && Boolean(progress.groupId || progress.detail?.trim())),
  );
};

/** Bounded native request/response details; raw inspection never duplicates semantic Genie rows. */
export const ToolCallDetails = ({
  event,
  showQuestion = false,
  rawOutput = false,
}: {
  event: ToolEvent;
  showQuestion?: boolean;
  rawOutput?: boolean;
}) => {
  const question = askGenieQuestion(event);
  const inputPresentation =
    "input" in event ? toolInputPresentation(event.toolName, event.input) : undefined;
  const outputPresentation =
    event.toolName === "execute_typescript" && "output" in event
      ? toolOutputPresentation(event.toolName, boundedToolPayload(event.output).value)
      : undefined;
  const hasQuestion = Boolean(question);

  return (
    <div className="flex flex-col gap-0.5">
      {showQuestion && question ? (
        <p className="break-words px-0.5 text-[11px] leading-tight text-muted-foreground sm:leading-snug">
          {question}
        </p>
      ) : null}
      {inputPresentation ? (
        <ToolInputSource presentation={inputPresentation} />
      ) : "input" in event && (rawOutput || !hasQuestion) ? (
        <RawToolPayload label="Request" value={event.input} />
      ) : null}
      <WebSearchProgressDetails event={event} />
      <ToolStatusProgressDetails event={event} />
      {rawOutput && event.output !== undefined ? (
        <ToolPayloadPreview value={event.output} label="Output" defaultRaw />
      ) : outputPresentation?.language === "json" ? (
        <RawToolPayload label="Output" value={outputPresentation.source} />
      ) : outputPresentation ? (
        <ToolInputSource presentation={outputPresentation} />
      ) : "output" in event ? (
        <RawToolPayload label="Response" value={event.output} />
      ) : null}
    </div>
  );
};

/** Latest producer-authored semantics; generic renderers never classify tool names or result prose. */
export function toolEventPresentation(event: ToolEvent): ActivityPresentationData | undefined {
  for (let index = (event.progress?.length ?? 0) - 1; index >= 0; index--) {
    const update = event.progress?.[index];
    if (update?.type !== "tool_status" || !update.presentation) continue;
    if (event.status === "running" && update.presentation.phase === "after") continue;
    return update.presentation;
  }
  return undefined;
}

/** Render the shared wire semantic vocabulary at the Mastra presentation boundary. */
export function activitySemanticIcon(kind: ActivityPresentationData["kind"]) {
  const Icon =
    kind === "search"
      ? SearchIcon
      : kind === "skill"
        ? BookOpenIcon
        : kind === "setup"
          ? Settings2Icon
          : kind === "model"
            ? RouteIcon
            : kind === "thinking"
              ? BrainIcon
              : kind === "reasoning"
                ? ListTreeIcon
                : kind === "genie"
                  ? DatabaseIcon
                  : WrenchIcon;
  return <Icon aria-hidden="true" />;
}

/** Adapt a native tool call and its complete event log to the shared activity presenter. */
export function toolActivityItem(
  event: ToolEvent,
  expandReasoning: Parameters<typeof thoughtActivityItem>[3] = "auto",
): ActivityItem {
  const progress = (event.progress ?? []).filter(
    (update) => update.type !== "tool_status" || !update.presentation,
  );
  const presentation = toolEventPresentation(event);
  const outputMessage = GenieMessageSchema.safeParse(
    isRecord(event.output) && "message" in event.output ? event.output.message : event.output,
  );
  const genie =
    (event.progress ?? []).some((update) =>
      ["thinking", "query", "message", "result", "ask_genie_done", "question"].includes(
        update.type,
      ),
    ) ||
    GenieAgentResultSchema.safeParse(event.output).success ||
    outputMessage.success;
  let headline: string | undefined;
  const issues = new Set<string>();
  for (const update of progress) {
    if (
      (update.type === "message" || update.type === "result") &&
      (update.message.status === "FAILED" ||
        update.message.status === "CANCELLED" ||
        update.message.error)
    ) {
      issues.add(update.message.message_id ?? update.message.id ?? "genie-error");
    }
    if (update.type === "status" && (update.status === "FAILED" || update.status === "CANCELLED")) {
      issues.add(update.message_id ?? "genie-error");
    }
    if (update.type === "tool_status" && update.message.trim()) {
      headline = update.message.trim();
    }
    if (progressEventStatus(update) === "error" || progressEventStatus(update) === "warning") {
      issues.add(
        update.type === "error" ? (update.messageId ?? update.error) : progressEventLabel(update),
      );
    }
  }
  if (
    outputMessage.success &&
    (["FAILED", "CANCELLED"].includes(outputMessage.data.status ?? "") || outputMessage.data.error)
  ) {
    issues.add(outputMessage.data.message_id ?? outputMessage.data.id ?? "genie-error");
  }
  const issueCount = issues.size;
  return {
    id: `tool-${event.id}`,
    kind: "call",
    title:
      genie && askGenieQuestion(event)
        ? askGenieQuestion(event)!
        : event.status === "error" || event.status === "cancelled"
          ? humanizeToolName(event.toolName)
          : (presentation?.label ??
            (event.status === "running"
              ? runningLabelFor(event)
              : humanizeToolName(event.toolName))),
    ...(genie
      ? { icon: <DatabaseIcon aria-hidden="true" /> }
      : presentation
        ? { icon: activitySemanticIcon(presentation.kind) }
        : {}),
    status:
      event.status === "error"
        ? "error"
        : event.status === "cancelled"
          ? "cancelled"
          : (presentation?.status ?? (event.status === "done" ? "complete" : event.status)),
    description: presentation?.detail ?? (genie ? undefined : askGenieQuestion(event)),
    headline,
    ...(!genie && presentation?.details !== "none" && hasExpandableDetails(event)
      ? { renderDetails: () => <ToolCallDetails event={event} /> }
      : {}),
    getChildren: genie
      ? () => [
          ...genieActivityItems(event, expandReasoning),
          ...("input" in event || event.output !== undefined
            ? [
                {
                  id: `payload-${event.id}`,
                  kind: "event" as const,
                  title: "Raw request / response",
                  status: "complete" as const,
                  icon: <BracesIcon aria-hidden="true" />,
                  defaultOpen: false,
                  renderDetails: () => <ToolCallDetails event={event} rawOutput />,
                },
              ]
            : []),
        ]
      : progress.length
        ? () => [
            {
              id: `log-${event.id}`,
              kind: "event",
              title: "Events",
              status: "complete",
              meta: progress.length > 1 ? `${progress.length}` : undefined,
              getChildren: () => progressEventItems(event),
              issueCount,
            },
          ]
        : undefined,
    issueCount,
  };
}
