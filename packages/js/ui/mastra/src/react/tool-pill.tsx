import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@databricks/appkit-ui/react";
import { capitalize, isRecord, toLabel } from "@dbx-tools/shared-core";
import {
  GenieAgentTextMetadataSchema,
  GenieMessageSchema,
  type GenieAgentTextMetadata,
  type GenieMessage,
} from "@dbx-tools/shared-genie";
import { humanizeStatus } from "@dbx-tools/shared-genie";
import { GenieAgentResultSchema, type ActivityPresentationData } from "@dbx-tools/shared-mastra";
import {
  detectCodeLanguage,
  parseNestedJsonText,
  RecordPreview,
  RecordPreviewToggle,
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
  FileTextIcon,
} from "lucide-react";
import { useState } from "react";
import { GenieLauncherIcon } from "./_genie-launcher-icon.tsx";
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
  const progress = withoutSteps(event.progress);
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

/** Adapt native preview rows to the existing interactive statement grid without fetching. */
const geniePreviewData = (metadata: GenieAgentTextMetadata | undefined) => {
  if (!metadata?.columns || !metadata.preview_rows) return undefined;
  const previewColumns = metadata.columns.slice(0, MAX_PREVIEW_ITEMS);
  const columns = previewColumns.map((column) => column.name);
  const sourceRows = metadata.preview_rows;
  let shortenedCell = false;
  const rows = sourceRows.slice(0, MAX_PREVIEW_ITEMS).map((cells) =>
    Object.fromEntries(
      previewColumns.map((column, index) => {
        const value = cells[index] ?? null;
        if (typeof value === "string" && value.length > MAX_PREVIEW_STRING_LENGTH) {
          shortenedCell = true;
        }
        return [column.name, value];
      }),
    ),
  );
  const rowCount = Math.max(
    metadata.total_row_count ?? metadata.row_count ?? sourceRows.length,
    sourceRows.length,
  );
  return {
    columns,
    rows,
    rowCount,
    truncated: rowCount > rows.length,
    limitedColumns: metadata.columns.length > previewColumns.length ? metadata.columns.length : 0,
    shortenedCell,
  };
};

/** Read a useful question without repeating the service name next to its semantic icon. */
const askGenieQuestion = (event: ToolEvent): string | undefined => {
  for (const update of event.progress ?? []) {
    if (update.type === "started" && update.content) return update.content;
    if (update.type === "question" && update.content) return update.content;
  }
  const input = isRecord(event.input) ? event.input : undefined;
  if (typeof input?.question === "string") return input.question;
  const output =
    isRecord(event.output) && isRecord(event.output.message) ? event.output.message : event.output;
  if (isRecord(output) && typeof output.content === "string") return output.content;
  return undefined;
};

/** Reconcile native Genie snapshots by message, attachment and statement relationships. */
export function genieActivityItems(
  event: ToolEvent,
  expandReasoning: Parameters<typeof thoughtActivityItem>[3] = "auto",
): ActivityItem[] {
  const rows = new Map<string, ActivityItem>();
  const thoughts = new Map<
    string,
    { text: string[]; message: string; closed: boolean; status?: ActivityItem["status"] }
  >();
  const queries = new Map<
    string,
    {
      message: string;
      attachment: string;
      sql: string;
      executing: boolean;
      status?: ActivityItem["status"];
      statementId?: string;
    }
  >();
  const results = new Map<
    string,
    {
      message: string;
      content: string;
      metadata?: GenieAgentTextMetadata;
      queryOutput: boolean;
      status?: ActivityItem["status"];
    }
  >();
  const resultStatements = new Map<string, Set<string>>();
  const resultAliases = new Map<string, string>();
  const queryReferences = new Map<
    string,
    { attachment: string; sql: string; statementId?: string }[]
  >();
  const textIndices = new Map<string, number[]>();
  const textSlots = new Map<string, number>();
  const registerTextSlot = (
    messageId: string | undefined,
    attachmentId: string | undefined,
    index: number,
  ) => {
    const scope = JSON.stringify([messageId, attachmentId]);
    const indices = textIndices.get(scope) ?? [];
    if (!indices.includes(index)) indices.push(index);
    textIndices.set(scope, indices);
    textSlots.set(scope, indices.indexOf(index));
  };
  const anonymous = new Map<string, number>();
  const ended = new Map<string, ActivityItem["status"]>();
  const messageKey = (messageId: string | undefined) => messageId ?? "anonymous-message";
  const attachmentKey = (message: string, attachment: string | undefined, kind: string) =>
    attachment ?? `anonymous-${anonymous.get(`${message}:${kind}`) ?? 0}`;
  const key = (messageId: string | undefined, attachmentId: string | undefined, kind: string) => {
    const message = messageKey(messageId);
    return JSON.stringify([event.id, message, attachmentKey(message, attachmentId, kind), kind]);
  };
  const operationStatus = (value: string | undefined): ActivityItem["status"] | undefined =>
    value === "completed" || value === "available"
      ? "complete"
      : value === "failed"
        ? "error"
        : value === "cancelled"
          ? "cancelled"
          : undefined;
  const upsertThought = (
    messageId: string | undefined,
    attachmentId: string | undefined,
    type: string,
    text: string,
    status?: string,
  ) => {
    const id = `${key(messageId, attachmentId, "thinking")}:${type}`;
    const source = thoughts.get(id) ?? { text: [], message: messageKey(messageId), closed: false };
    const previous = source.text.at(-1);
    if (previous && text.startsWith(previous)) source.text[source.text.length - 1] = text;
    else if (!source.text.includes(text) && !previous?.startsWith(text)) source.text.push(text);
    source.status = operationStatus(status) ?? source.status;
    thoughts.set(id, source);
    if (!rows.has(id)) rows.set(id, { id, kind: "thought", title: "Thinking", status: "running" });
  };
  const query = (
    messageId: string | undefined,
    attachmentId: string | undefined,
    sql: string,
    title?: string,
    description?: string,
    statementId?: string,
    status?: string,
  ) => {
    const message = messageKey(messageId);
    const id = key(messageId, attachmentId, "query");
    if (!queries.has(id)) {
      for (const thought of thoughts.values()) {
        if (thought.message === message) thought.closed = true;
      }
    }
    const previous = queries.get(id);
    queries.set(id, {
      message,
      attachment: attachmentKey(message, attachmentId, "query"),
      sql,
      executing: Boolean(statementId || previous?.executing),
      statementId: statementId ?? previous?.statementId,
      // Function-call completion only means SQL was emitted; the warehouse result
      // remains active until its matching output or a terminal message arrives.
      status:
        operationStatus(status) === "complete"
          ? previous?.status
          : (operationStatus(status) ?? previous?.status),
    });
    rows.set(id, {
      id,
      kind: "event",
      title: title ?? "Query",
      status: "running",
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
  const statementFor = (
    message: string,
    metadata: GenieAgentTextMetadata | undefined,
    queryAttachmentId?: string,
  ) => {
    if (metadata?.statement_id) return metadata.statement_id;
    if (queryAttachmentId) {
      const match = queries.get(key(message, queryAttachmentId, "query"));
      const preindexed = queryReferences
        .get(message)
        ?.find((item) => item.attachment === queryAttachmentId);
      if (match || preindexed) {
        return match?.statementId ?? preindexed?.statementId ?? `query:${queryAttachmentId}`;
      }
    }
    if (!metadata?.sql) return undefined;
    const matches =
      queryReferences.get(message)?.filter((item) => item.sql === metadata.sql) ??
      [...queries.values()].filter((item) => item.message === message && item.sql === metadata.sql);
    return matches.length === 1
      ? (matches[0]?.statementId ?? `query:${matches[0]?.attachment}`)
      : undefined;
  };
  const text = (
    messageId: string | undefined,
    attachmentId: string | undefined,
    content: string,
    rawMetadata?: unknown,
    queryAttachmentId?: string,
    status?: string,
    contentIndex?: number,
  ) => {
    const message = messageKey(messageId);
    const parsed = GenieAgentTextMetadataSchema.safeParse(rawMetadata);
    const metadata = parsed.success ? parsed.data : undefined;
    const statement = statementFor(
      message,
      metadata,
      queryAttachmentId ?? metadata?.query_attachment_id,
    );
    const slot = contentIndex ?? textSlots.get(JSON.stringify([messageId, attachmentId])) ?? 0;
    const nativeKey = key(messageId, attachmentId, slot ? `result:${slot}` : "result");
    const statementKey = statement ? JSON.stringify([message, statement]) : undefined;
    const queryOutput = Boolean(queryAttachmentId);
    const equivalent = statementKey
      ? [...(resultStatements.get(statementKey) ?? [])].find((candidateId) => {
          const candidate = results.get(candidateId);
          return (
            candidate &&
            (metadata?.preview_rows !== undefined ||
              candidate.metadata?.preview_rows !== undefined) &&
            candidate.content.length > 0 &&
            content.length > 0 &&
            // Older persisted call outputs retain a statement id but no call link.
            // Only an identical statement-linked preview may enrich that artifact.
            ((Boolean(metadata?.preview_rows) !== Boolean(candidate.metadata?.preview_rows) &&
              candidate.content === content) ||
              (queryOutput !== candidate.queryOutput &&
                (candidate.content.startsWith(content) || content.startsWith(candidate.content))))
          );
        })
      : undefined;
    const id = resultAliases.get(nativeKey) ?? equivalent ?? nativeKey;
    if (statementKey) {
      const candidates = resultStatements.get(statementKey) ?? new Set<string>();
      candidates.add(id);
      resultStatements.set(statementKey, candidates);
    }
    if (id !== nativeKey) {
      results.delete(nativeKey);
      rows.delete(nativeKey);
      resultAliases.set(nativeKey, id);
    }
    const previous = results.get(id);
    const result = {
      message,
      content,
      metadata: metadata?.preview_rows ? metadata : (previous?.metadata ?? metadata),
      queryOutput: queryOutput || previous?.queryOutput === true,
      status: operationStatus(status) ?? operationStatus(metadata?.status) ?? previous?.status,
    };
    results.set(id, result);
    rows.set(id, {
      id,
      kind: "event",
      title: "Result",
      status: "running",
      icon: <Table2Icon aria-hidden="true" />,
      renderDetails: () => {
        const preview = geniePreviewData(result.metadata);
        return preview ? (
          <>
            <DataGrid
              compact
              columns={preview.columns}
              rows={preview.rows}
              rowCount={preview.rowCount}
              truncated={preview.truncated}
              humanizeHeaders
              maxCellLength={MAX_PREVIEW_STRING_LENGTH}
              statementColumns={result.metadata?.columns
                ?.slice(0, MAX_PREVIEW_ITEMS)
                .map((column) => ({
                  name: column.name,
                  typeName: column.type,
                }))}
            />
            {preview.limitedColumns ? (
              <p className="text-xs text-muted-foreground">
                Showing first {MAX_PREVIEW_ITEMS} of {preview.limitedColumns} columns
              </p>
            ) : null}
            {preview.shortenedCell ? (
              <p className="text-xs text-muted-foreground">Long cell values shortened in preview</p>
            ) : null}
          </>
        ) : (
          <ToolMarkdown>{result.content.slice(0, MAX_PREVIEW_STRING_LENGTH)}</ToolMarkdown>
        );
      },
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
    queryReferences.set(
      messageKey(messageId),
      (message.attachments ?? []).flatMap((attachment) =>
        attachment.query?.query
          ? [
              {
                attachment: attachmentKey(messageKey(messageId), attachment.attachment_id, "query"),
                sql: attachment.query.query,
                statementId: attachment.query.statement_id,
              },
            ]
          : [],
      ),
    );
    for (const [index, attachment] of (message.attachments ?? []).entries()) {
      if (!attachment.attachment_id) {
        for (const kind of ["query", "thinking", "result", "preview-result"]) {
          anonymous.set(`${messageKey(messageId)}:${kind}`, index);
        }
      }
      for (const thought of attachment.query?.thoughts ?? []) {
        upsertThought(
          messageId,
          attachment.attachment_id,
          thought.thought_type,
          thought.content,
          attachment.operation_status,
        );
      }
      if (attachment.query?.query) {
        query(
          messageId,
          attachment.attachment_id,
          attachment.query.query,
          attachment.query.title,
          attachment.query.description,
          attachment.query.statement_id,
          attachment.operation_status,
        );
      }
      if (attachment.text?.content !== undefined) {
        registerTextSlot(messageId, attachment.attachment_id, index);
        text(
          messageId,
          attachment.attachment_id,
          attachment.text.content,
          attachment.text.metadata,
          attachment.text.query_attachment_id,
          attachment.operation_status,
          attachment.text.content_index,
        );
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
    } else if (update.type === "attachment") {
      if (update.attachment_type === "text") {
        registerTextSlot(update.message_id, update.attachment_id, update.index);
      }
      if (update.attachment_id) continue;
      const kind = update.attachment_type === "text" ? "result" : update.attachment_type;
      anonymous.set(`${messageKey(update.message_id)}:${kind}`, update.index);
      if (kind === "query") {
        anonymous.set(`${messageKey(update.message_id)}:thinking`, update.index);
      }
    } else if (update.type === "thinking") {
      upsertThought(
        update.message_id,
        update.attachment_id,
        update.thought_type,
        update.text,
        update.operation_status,
      );
    } else if (update.type === "query") {
      query(
        update.message_id,
        update.attachment_id,
        update.sql,
        update.title,
        update.description,
        update.statement_id,
        update.operation_status,
      );
    } else if (update.type === "statement") {
      const id = key(update.message_id, update.attachment_id, "query");
      const source = queries.get(id);
      if (source) {
        source.statementId = update.statement_id;
        source.executing = true;
      }
    } else if (update.type === "rows") {
      const source = queries.get(key(update.message_id, update.attachment_id, "query"));
      if (source) {
        source.statementId ??= update.statement_id;
        source.executing ||= Boolean(update.statement_id);
        // The native initial zero is also used before a warehouse finishes.
        // Empty results settle from their output or terminal message, not count alone.
        if (update.row_count > 0) source.status = "complete";
      }
    } else if (update.type === "text") {
      text(
        update.message_id,
        update.attachment_id,
        update.text,
        update.metadata,
        update.query_attachment_id,
        update.operation_status,
        update.content_index,
      );
    } else if (update.type === "status") {
      if (update.status === "EXECUTING_QUERY") {
        for (const source of thoughts.values()) {
          if (source.message === messageKey(update.message_id)) source.closed = true;
        }
        for (const source of queries.values()) {
          if (source.message === messageKey(update.message_id) && !source.status) {
            source.executing = true;
          }
        }
      }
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
  const finalStatus = (message: string, source?: ActivityItem["status"]): ActivityItem["status"] =>
    source ??
    ended.get(message) ??
    (event.status === "running" ? "running" : event.status === "done" ? "complete" : event.status);
  const latestThought = [...thoughts.keys()].at(-1);
  for (const [id, source] of thoughts) {
    const status = source.status ?? (source.closed ? "complete" : finalStatus(source.message));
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
        event.status === "running" ? "running" : status,
        expandReasoning,
        undefined,
        id === latestThought,
      ),
    );
  }
  for (const [id, source] of queries) {
    const related = [source.statementId, `query:${source.attachment}`].some((statement) => {
      const resultIds = resultStatements.get(JSON.stringify([source.message, statement]));
      return [...(resultIds ?? [])].some(
        (resultId) => results.get(resultId)?.status === "complete",
      );
    });
    const row = rows.get(id);
    if (row) {
      rows.set(id, {
        ...row,
        status:
          source.status ??
          (related
            ? "complete"
            : finalStatus(
                source.message,
                event.status === "running" && !ended.has(source.message) && !source.executing
                  ? "pending"
                  : undefined,
              )),
      });
    }
  }
  for (const [id, source] of results) {
    const row = rows.get(id);
    if (row) rows.set(id, { ...row, status: finalStatus(source.message, source.status) });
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
            compact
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
  showLabel = true,
  raw,
}: {
  label: "Request" | "Response" | "Output";
  value: unknown;
  showLabel?: boolean;
  raw?: boolean;
}) =>
  isEmptyToolObject(value) ? (
    <p className="px-1 py-1 text-xs text-muted-foreground">
      {label === "Request" ? "Request" : "Empty response"}
    </p>
  ) : (
    <ToolPayloadPreview
      value={value}
      label={showLabel ? (label === "Request" ? "Input" : "Output") : ""}
      raw={raw}
    />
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
  raw,
}: {
  value: unknown;
  label?: string;
  defaultRaw?: boolean;
  raw?: boolean;
}) => {
  const nested =
    typeof value === "string" && value.length <= MAX_PREVIEW_STRING_LENGTH
      ? structuredToolPayload(value)
      : undefined;
  const preview = boundedToolPayload(nested ?? value);
  return (
    <div className="max-w-full overflow-x-auto">
      {preview.truncated ? (
        <p className="sticky top-0 z-10 bg-background/95 px-2 py-1 text-[11px] text-muted-foreground">
          Preview truncated. The original event payload is unchanged.
        </p>
      ) : null}
      <RecordPreview
        value={preview.value}
        defaultRaw={defaultRaw}
        raw={raw}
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
              className="px-2 py-1.5 text-foreground"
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
  return [...withoutSteps(event.progress)]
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
  const progress = withoutSteps(event.progress).filter(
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
      className="whitespace-pre-wrap break-words rounded border border-border/50 bg-background/40 p-2 text-foreground"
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
  if (event.input !== undefined && !isEmptyToolObject(event.input)) {
    if (
      !isRecord(event.input) ||
      !askGenieQuestion(event) ||
      Object.keys(event.input).some((key) => key !== "question")
    ) {
      return true;
    }
  }
  if (event.output !== undefined) return true;
  // Other progress records already have their own entries under Events.
  return withoutSteps(event.progress).some(
    (progress) =>
      progress.type === "tool_status" &&
      (progress.status === "search" ||
        progress.status === "result" ||
        Boolean(progress.detail?.trim())),
  );
};

/** Bounded native request/response details with the shared structured/raw payload toggle. */
export const ToolCallDetails = ({
  event,
  showQuestion = false,
}: {
  event: ToolEvent;
  showQuestion?: boolean;
}) => {
  const [raw, setRaw] = useState(false);
  const question = askGenieQuestion(event);
  const tabs =
    event.input !== undefined &&
    event.output !== undefined &&
    !isEmptyToolObject(event.input) &&
    !isEmptyToolObject(event.output);
  const inputPresentation = toolInputPresentation(event.toolName, event.input);
  const outputPresentation =
    event.toolName === "execute_typescript" && "output" in event
      ? toolOutputPresentation(event.toolName, boundedToolPayload(event.output).value)
      : undefined;
  const input =
    inputPresentation && !raw ? (
      <ToolInputSource presentation={inputPresentation} />
    ) : event.input !== undefined ? (
      <RawToolPayload
        label="Request"
        value={event.input}
        showLabel={!tabs}
        raw={tabs ? raw : undefined}
      />
    ) : null;
  const output =
    outputPresentation?.language === "json" && !raw ? (
      <RawToolPayload
        label="Output"
        value={outputPresentation.source}
        showLabel={!tabs}
        raw={tabs ? raw : undefined}
      />
    ) : outputPresentation && !raw ? (
      <ToolInputSource presentation={outputPresentation} />
    ) : event.output !== undefined ? (
      <RawToolPayload
        label="Response"
        value={event.output}
        showLabel={!tabs}
        raw={tabs ? raw : undefined}
      />
    ) : null;

  return (
    <div className="flex flex-col gap-0.5">
      {showQuestion && question && (!isRecord(event.input) || event.input.question !== question) ? (
        <p className="break-words px-0.5 text-[11px] leading-tight text-muted-foreground sm:leading-snug">
          {question}
        </p>
      ) : null}
      {tabs ? (
        <Tabs defaultValue="request" className="min-w-0 max-w-full gap-1.5">
          <div
            className="flex min-w-0 items-center justify-between gap-2 rounded-t-md border-b border-border bg-muted px-2"
            data-slot="tool-payload-toolbar"
          >
            <TabsList className="h-7 gap-2 rounded-none bg-transparent p-0">
              {(["request", "response"] as const).map((value) => (
                <TabsTrigger
                  key={value}
                  value={value}
                  className="h-full flex-none rounded-none border-0 border-b border-transparent bg-transparent px-1.5 text-xs font-normal text-muted-foreground shadow-none hover:text-foreground data-[state=active]:border-foreground/70 data-[state=active]:bg-transparent data-[state=active]:font-medium data-[state=active]:text-foreground data-[state=active]:shadow-none dark:data-[state=active]:border-foreground/70 dark:data-[state=active]:bg-transparent"
                >
                  {value === "request" ? "Request" : "Response"}
                </TabsTrigger>
              ))}
            </TabsList>
            <RecordPreviewToggle raw={raw} onClick={() => setRaw((current) => !current)} />
          </div>
          <TabsContent value="request" className="min-w-0 mt-0">
            {input}
          </TabsContent>
          <TabsContent value="response" className="min-w-0 mt-0">
            {output}
          </TabsContent>
        </Tabs>
      ) : (
        <>
          {input}
          {output}
        </>
      )}
      <WebSearchProgressDetails event={event} />
      <ToolStatusProgressDetails event={event} />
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
                  ? GenieLauncherIcon
                  : WrenchIcon;
  return <Icon aria-hidden="true" />;
}

/** Updates that are rows of their own under a call, such as a delegated agent's tool calls. */
const isStep = (update: ToolProgress): update is ToolStatusProgress =>
  update.type === "tool_status" && update.step !== undefined;

const withoutSteps = (progress: ToolEvent["progress"]): ToolProgress[] =>
  (progress ?? []).filter((update) => !isStep(update));

/** One row per step in the order each started, showing its latest update. */
function stepActivityItems(event: ToolEvent): ActivityItem[] {
  const latest = new Map<string, ToolStatusProgress>();
  for (const update of event.progress ?? []) {
    if (isStep(update)) latest.set(update.step!.id, update);
  }
  return [...latest].map(([id, update]): ActivityItem => {
    const running = update.step!.status === "running";
    // A call that has ended leaves no step running.
    const status =
      running && event.status !== "running"
        ? event.status === "error"
          ? "error"
          : event.status === "cancelled"
            ? "cancelled"
            : "complete"
        : update.step!.status;
    return {
      id: `step-${event.id}-${id}`,
      kind: "event",
      title: update.message,
      status,
      description: update.detail ?? update.url,
    };
  });
}

/** Adapt a native tool call and its complete event log to the shared activity presenter. */
export function toolActivityItem(
  event: ToolEvent,
  expandReasoning: Parameters<typeof thoughtActivityItem>[3] = "auto",
): ActivityItem {
  const progress = withoutSteps(event.progress).filter(
    (update) => update.type !== "tool_status" || !update.presentation,
  );
  const steps = stepActivityItems(event);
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
  for (const step of steps) {
    if (step.status === "error" || step.status === "warning") issues.add(step.id);
  }
  const current = [...steps].reverse().find((step) => step.status === "running") ?? steps.at(-1);
  if (current && event.status === "running") headline = String(current.title);
  const issueCount = issues.size;
  const question = genie ? askGenieQuestion(event) : undefined;
  return {
    id: `tool-${event.id}`,
    kind: "call",
    title:
      event.status === "error" || event.status === "cancelled"
        ? humanizeToolName(event.toolName)
        : (presentation?.label ??
          (event.status === "running" ? runningLabelFor(event) : humanizeToolName(event.toolName))),
    ...(genie
      ? { icon: <GenieLauncherIcon className="size-4 shrink-0" /> }
      : presentation
        ? { icon: activitySemanticIcon(presentation.kind) }
        : { icon: <WrenchIcon aria-hidden="true" /> }),
    status:
      event.status === "error"
        ? "error"
        : event.status === "cancelled"
          ? "cancelled"
          : (presentation?.status ?? (event.status === "done" ? "complete" : event.status)),
    description: presentation?.detail ?? (genie ? undefined : askGenieQuestion(event)),
    headline,
    ...(question
      ? {
          renderDetails: () => (
            <p className="break-words text-xs text-muted-foreground">
              {question.slice(0, MAX_PREVIEW_STRING_LENGTH)}
            </p>
          ),
        }
      : !genie && presentation?.details !== "none" && hasExpandableDetails(event)
        ? { renderDetails: () => <ToolCallDetails event={event} /> }
        : {}),
    getChildren: genie
      ? () => [
          ...steps,
          ...genieActivityItems(event, expandReasoning),
          ...("input" in event || event.output !== undefined
            ? [
                {
                  id: `payload-${event.id}`,
                  kind: "event" as const,
                  title: "Details",
                  status: "complete" as const,
                  icon: <FileTextIcon aria-hidden="true" />,
                  defaultOpen: false,
                  tone: "secondary" as const,
                  renderDetails: () => <ToolCallDetails event={event} showQuestion />,
                },
              ]
            : []),
        ]
      : progress.length || steps.length
        ? () => [
            ...steps,
            ...(progress.length
              ? [
                  {
                    id: `log-${event.id}`,
                    kind: "event" as const,
                    title: "Events",
                    status: "complete" as const,
                    meta: progress.length > 1 ? `${progress.length}` : undefined,
                    getChildren: () => progressEventItems(event),
                    issueCount,
                  },
                ]
              : []),
          ]
        : undefined,
    // Steps are the point of a running call, so they show without another click.
    ...(steps.length && event.status === "running" ? { defaultOpen: true } : {}),
    issueCount,
  };
}
