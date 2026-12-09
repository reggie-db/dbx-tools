import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@databricks/appkit-ui/react";
import { capitalize, isRecord, toLabel } from "@dbx-tools/shared-core";
import { humanizeStatus } from "@dbx-tools/shared-genie";
import {
  detectCodeLanguage,
  parseNestedJsonText,
  RecordPreview,
  type ActivityItem,
} from "@dbx-tools/ui/react";
import { CheckIcon, ChevronDownIcon, CircleIcon, LoaderCircleIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { CHAT_LINK_SAFETY, SourceBlock, ToolMarkdown } from "./markdown.tsx";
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
    if (update?.type === "tool_status" && update.message.trim()) return update.message.trim();
    if (update?.type === "status") return capitalize(humanizeStatus(update.status));
  }
  return humanizeToolName(event.toolName);
};

/**
 * One Genie attachment's worth of SQL progress. Reasoning and intermediate
 * text attachments render in the assistant bubble's Thoughts panel.
 *
 * The `key` is the wire `attachment_id` when Genie supplied one;
 * for the rare anonymous attachment (Genie's "main answer" text
 * sometimes arrives without an id) we fall back to a synthetic
 * `__anon` bucket. That bucket only ever receives events that
 * weren't tied to a query attachment in the first place, so the
 * conflation is harmless.
 */
type AttachmentBucket = {
  key: string;
  /**
   * Genie emits one SQL string per query attachment. When it
   * rewrites the SQL mid-turn the later event supersedes the
   * earlier one (so the bucket always shows the final SQL).
   */
  query?: Extract<ToolProgress, { type: "query" }>;
};

/**
 * One Genie sub-call's worth of progress, keyed by the assigned
 * `message_id`. Every event coming back from a single
 * `genieEventChat` turn shares the same `message_id` (including
 * the `question` event, which `genieEventChat` defers until
 * the first snapshot so it can carry that id). Grouping by
 * `message_id` keeps each LLM-driven sub-call (question + all its
 * attachments) visually distinct from the next sub-call's
 * sub-question and attachments.
 *
 * `messageId` is optional only to keep the wire flexible: events
 * before Genie assigns one (none expected today, since `question`
 * is emitted from the first snapshot) end up in a leading anon
 * group. The grouping algorithm assigns subsequent events to the
 * group whose id matches their `message_id`, opening a new group
 * the first time a new id appears.
 */
type MessageGroup = {
  messageId?: string;
  /** Prompt this Genie call asked, from the `question` event. */
  question?: string;
  attachments: AttachmentBucket[];
  /** Errors emitted under this `message_id` (turn-scoped). */
  errors: Extract<ToolProgress, { type: "error" }>[];
};

/**
 * Shape of the detail rows we extract from a single tool's progress
 * stream. Pulled out so the pill header can show a one-line summary
 * (e.g. `2 queries`) without expanding the collapsible. Charts and
 * suggested follow-up questions are intentionally excluded: charts
 * are resolved out-of-band via the chart cache; suggestions live at
 * message scope.
 *
 * Genie `thinking` entries render as interleaved Thoughts disclosures in the
 * assistant activity timeline and are intentionally omitted here.
 *
 * `groups` preserves first-seen order so the rendered detail view
 * walks Genie sub-calls in the order the LLM dispatched them.
 * Within a group, `attachments` preserves first-seen order too so
 * queries render in the order Genie produced them.
 */
type ToolDetailSummary = {
  groups: MessageGroup[];
};

const ANON_GROUP_KEY = "__anon-group";
const ANON_ATTACHMENT_KEY = "__anon";
const MAX_PREVIEW_ITEMS = 100;
const MAX_PREVIEW_STRING_LENGTH = 8_000;

const summarizeProgress = (progress: ToolProgress[]): ToolDetailSummary => {
  const groupByMessageId = new Map<string, MessageGroup>();
  const bucketByGroup = new WeakMap<MessageGroup, Map<string, AttachmentBucket>>();
  const groups: MessageGroup[] = [];

  // Resolve the group an event belongs to. When the event carries a
  // `message_id` we trust it as the canonical key; we open a new
  // group the first time a new id appears so out-of-order arrivals
  // (or `question` re-emits, currently impossible but the union
  // allows it) all converge. When there's no `message_id` (e.g. an
  // anonymous status event before the first snapshot lands) we
  // funnel into a single anon group keyed by ANON_GROUP_KEY.
  const groupFor = (messageId: string | undefined): MessageGroup => {
    const key = messageId ?? ANON_GROUP_KEY;
    let group = groupByMessageId.get(key);
    if (!group) {
      group = {
        ...(messageId ? { messageId } : {}),
        attachments: [],
        errors: [],
      };
      groupByMessageId.set(key, group);
      groups.push(group);
    }
    return group;
  };

  // Per-group attachment bucket resolution. Attachments scoped to
  // different `message_id`s can collide on `attachment_id` (Genie
  // restarts numbering per message), so the bucket map is owned by
  // the group, not the summary.
  const bucketFor = (group: MessageGroup, attachmentId: string | undefined): AttachmentBucket => {
    const key = attachmentId ?? ANON_ATTACHMENT_KEY;
    let index = bucketByGroup.get(group);
    if (!index) {
      index = new Map();
      bucketByGroup.set(group, index);
    }
    let bucket = index.get(key);
    if (!bucket) {
      bucket = { key };
      index.set(key, bucket);
      group.attachments.push(bucket);
    }
    return bucket;
  };

  for (const p of progress) {
    switch (p.type) {
      case "question": {
        // Latest question wins (today's emitter only fires once per
        // turn, but the union allows future re-emits to update the
        // displayed prompt without orphaning attachments).
        const g = groupFor(p.message_id);
        g.question = p.content;
        break;
      }
      case "thinking": {
        // Reasoning is rendered once in the assistant activity timeline.
        break;
      }
      case "query": {
        const g = groupFor(p.message_id);
        bucketFor(g, p.attachment_id).query = p;
        break;
      }
      case "text": {
        // Intermediate answers render in the assistant bubble's Thoughts panel.
        break;
      }
      case "error": {
        // Mastra's error event is camelCase (`messageId`) where the
        // wire-derived events are snake_case (`message_id`); align
        // here so an errored Genie call still files under its group.
        const g = groupFor(p.messageId);
        g.errors.push(p);
        break;
      }
      default:
        break;
    }
  }
  return { groups };
};

/**
 * Read the question text for an `ask_genie` tool event. Prefers
 * the `started` event (emitted by `ask_genie` the instant it
 * runs, before any Genie round-trip) so the question appears in
 * the UI immediately; falls back to the wire `question` event
 * for transports that don't carry `started`. Returns `undefined`
 * for non-`ask_genie` tools so callers can skip rendering the
 * inline question line.
 */
const askGenieQuestion = (event: ToolEvent): string | undefined => {
  for (const p of event.progress ?? []) {
    if (p.type === "started" && p.content) return p.content;
  }
  for (const p of event.progress ?? []) {
    if (p.type === "question" && p.content) return p.content;
  }
  return undefined;
};

/**
 * Genie attaches one of three payload kinds per attachment slot:
 * `query` (SQL), `text` (prose answer), or `suggested_questions`.
 * `isQueryAttachment` true means this bucket got a SQL query, so
 * it earns a numbered "Query N" card in the UI.
 */
const isQueryAttachment = (b: AttachmentBucket): boolean => Boolean(b.query);

/** True when a bucket has SQL not already shown in the Thoughts panel. */
const isAttachmentRenderable = (b: AttachmentBucket): boolean => Boolean(b.query);

/** True when a group has any renderable content (question, attachments, or errors). */
const isGroupRenderable = (g: MessageGroup): boolean =>
  Boolean(g.question) || g.attachments.some(isAttachmentRenderable) || g.errors.length > 0;

/**
 * Body of one Genie sub-call (one `message_id` group). Pulled out
 * so the same render can live either inline (when there's only one
 * group) or wrapped in a Collapsible sub-pill (when there are
 * multiple). Default-quiet layout: only the question stays visible
 * without interaction; every other lane is a Collapsible that
 * starts closed.
 *
 *   1. The LLM's sub-question for this Genie call, always
 *      visible, styled as a blockquote so it reads as provenance.
 *   2. One numbered "Query N" Collapsible per query attachment
 *      (or just "Query" when there's one). Opens directly to the SQL.
 *   3. Errors that landed under this `message_id`, always
 *      visible (red text - users need to see failures, not click
 *      to find them).
 *
 * `omitQuestion` skips the question blockquote when the surrounding
 * sub-pill already shows it in its trigger so we don't render the
 * same text twice.
 */
const MessageGroupBody = ({
  group,
  omitQuestion,
}: {
  group: MessageGroup;
  omitQuestion?: boolean;
}) => {
  const renderableAttachments = group.attachments.filter(isAttachmentRenderable);
  // Query cards remain attached to their originating Genie sub-call.
  const queryBuckets = renderableAttachments.filter(isQueryAttachment);
  return (
    <div className="flex flex-col gap-1.5">
      {!omitQuestion && group.question && (
        <div className="rounded border-l-2 border-primary/40 bg-background/40 px-2 py-1 text-xs italic leading-tight text-muted-foreground sm:leading-snug">
          {group.question}
        </div>
      )}
      {queryBuckets.length > 40 ? (
        <p className="text-xs text-muted-foreground">
          {queryBuckets.length - 40} earlier queries in the event log
        </p>
      ) : null}
      {queryBuckets.slice(-40).map((bucket, i) => (
        // Each query bucket is a single Collapsible (default
        // closed) so the expanded group reads as just the
        // question + a short stack of "Query N" rows. The query
        // opens directly to its SQL instead of adding a redundant
        // second "SQL" pill around the only child.
        <Collapsible key={bucket.key} className="rounded border border-border/60 bg-background/40">
          <CollapsibleTrigger className="group flex min-h-10 w-full items-center gap-1.5 py-1 pl-0 pr-1 text-left text-xs uppercase tracking-wide text-muted-foreground hover:text-foreground sm:min-h-7">
            <ChevronDownIcon className="size-3 shrink-0 transition-transform group-data-[state=closed]:-rotate-90" />
            <span>
              {queryBuckets.length > 1
                ? `Query ${queryBuckets.length - Math.min(40, queryBuckets.length) + i + 1}`
                : "Query"}
            </span>
            {bucket.query?.title ? (
              <span className="min-w-0 flex-1 truncate normal-case">{bucket.query.title}</span>
            ) : null}
          </CollapsibleTrigger>
          <CollapsibleContent>
            {bucket.query && (
              <>
                <SourceBlock
                  source={bucket.query.sql.slice(0, MAX_PREVIEW_STRING_LENGTH)}
                  language="sql"
                  className="max-h-48 overflow-auto overscroll-contain border-t border-border/50 px-2 py-1.5 text-foreground sm:max-h-64"
                />
                {bucket.query.description && (
                  <div className="border-t border-border/50 px-2 py-1.5">
                    <ToolMarkdown>
                      {bucket.query.description.slice(0, MAX_PREVIEW_STRING_LENGTH)}
                    </ToolMarkdown>
                  </div>
                )}
              </>
            )}
          </CollapsibleContent>
        </Collapsible>
      ))}
      {group.errors.slice(-40).map((p, i) => (
        <p key={`err-${i}`} className="text-xs text-destructive">
          {p.error}
        </p>
      ))}
    </div>
  );
};

/**
 * Expanded detail view for one tool call. Walks the message
 * groups Genie produced (question + attachments + errors) and
 * renders each as a Collapsible card via {@link MessageGroupBody}.
 *
 * `omitQuestion` strips the inline question blockquote when the
 * caller already surfaces the question in the row header (the
 * typical case under {@link ToolCallRow}, since the question
 * is the most useful thing to keep always-visible).
 *
 * Charts produced by `prepare_chart` / `render_data` render at
 * message scope (alongside suggested questions), not inside the
 * pill.
 */
const ToolProgressDetails = ({
  summary,
  omitQuestion,
}: {
  summary: ToolDetailSummary;
  omitQuestion?: boolean;
}) => {
  const renderableGroups = summary.groups.filter(isGroupRenderable);
  if (renderableGroups.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      {renderableGroups.slice(-40).map((group, gi) => (
        <MessageGroupBody
          key={group.messageId ?? `anon-${gi}`}
          group={group}
          omitQuestion={omitQuestion}
        />
      ))}
    </div>
  );
};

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

const RawToolPayload = ({
  label,
  value,
}: {
  label: "Request" | "Response" | "Output";
  value: unknown;
}) => {
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!open) {
      setReady(false);
      return;
    }
    const frame = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(frame);
  }, [open]);
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="min-w-0 max-w-full overflow-hidden">
      <CollapsibleTrigger className="group flex min-h-10 w-full min-w-0 items-center gap-1.5 py-1 text-left text-xs uppercase tracking-wide text-muted-foreground hover:text-foreground sm:min-h-7">
        <ChevronDownIcon className="size-3 shrink-0 transition-transform group-data-[state=closed]:-rotate-90" />
        <span>{label}</span>
      </CollapsibleTrigger>
      <CollapsibleContent className="min-w-0 max-w-full overflow-hidden">
        {open && ready ? (
          <ToolPayloadPreview value={value} />
        ) : open ? (
          <div className="flex h-10 items-center gap-2 px-2 text-xs text-muted-foreground">
            <LoaderCircleIcon className="size-3 animate-spin" aria-hidden />
            Preparing preview
          </div>
        ) : null}
      </CollapsibleContent>
    </Collapsible>
  );
};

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

const ToolPayloadPreview = ({ value }: { value: unknown }) => {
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
  const progress = event.progress ?? [];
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

const ToolCallDetails = ({
  event,
  showQuestion = false,
}: {
  event: ToolEvent;
  showQuestion?: boolean;
}) => {
  const question = askGenieQuestion(event);
  const summary = summarizeProgress(event.progress ?? []);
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
      ) : "input" in event && !hasQuestion ? (
        <RawToolPayload label="Request" value={event.input} />
      ) : null}
      <WebSearchProgressDetails event={event} />
      <ToolStatusProgressDetails event={event} />
      <ToolProgressDetails summary={summary} omitQuestion />
      {outputPresentation?.language === "json" ? (
        <RawToolPayload label="Output" value={outputPresentation.source} />
      ) : outputPresentation ? (
        <ToolInputSource presentation={outputPresentation} />
      ) : "output" in event ? (
        <RawToolPayload label="Response" value={event.output} />
      ) : null}
    </div>
  );
};

/** Adapt a native tool call and its complete event log to the shared activity presenter. */
export function toolActivityItem(event: ToolEvent): ActivityItem {
  const progress = event.progress ?? [];
  let headline: string | undefined;
  let issueCount = 0;
  for (const update of progress) {
    if (update.type === "tool_status" && update.message.trim()) {
      headline = update.message.trim();
    }
    if (progressEventStatus(update) === "error" || progressEventStatus(update) === "warning") {
      issueCount += 1;
    }
  }
  return {
    id: `tool-${event.id}`,
    kind: "call",
    title: event.status === "running" ? runningLabelFor(event) : humanizeToolName(event.toolName),
    status: event.status === "done" ? "complete" : event.status,
    description: askGenieQuestion(event),
    headline,
    ...(hasExpandableDetails(event)
      ? { renderDetails: () => <ToolCallDetails event={event} /> }
      : {}),
    getChildren: progress.length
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
