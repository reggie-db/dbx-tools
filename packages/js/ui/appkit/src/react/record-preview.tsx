/**
 * Humanized key/value table for arbitrary JSON, with an icon toggle to
 * the raw document.
 *
 * @module
 */

import {
  Button,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  cn,
} from "@databricks/appkit-ui/react";
import { BracesIcon, Table2Icon } from "lucide-react";
import { type ReactNode, createContext, Fragment, useContext, useState } from "react";
import { Streamdown, type LinkSafetyConfig } from "streamdown";

import { detectCodeLanguage, HighlightedCodeBlock, JsonBlock } from "./highlighted-code.tsx";
import { IconTooltipButton } from "./icon-tooltip-button.tsx";
import {
  formatRecordPreviewJson,
  looksLikeMarkdown,
  markdownForPreview,
  parseNestedJsonText,
  recordPreviewRows,
  type RecordPreviewRow,
} from "./record-preview-data.ts";

/** Compact Streamdown in a table cell: match 11px rows, keep lists tight. */
const MARKDOWN_CELL_CLASSES = cn(
  "min-w-0 max-w-full text-[11px] leading-snug",
  "[&>div]:space-y-1 [&_p]:my-0.5 [&_p]:leading-snug",
  "[&_ul]:my-0.5 [&_ol]:my-0.5 [&_li]:my-0",
  "[&_h1]:my-1 [&_h1]:text-[11px] [&_h1]:font-semibold",
  "[&_h2]:my-1 [&_h2]:text-[11px] [&_h2]:font-semibold",
  "[&_h3]:my-1 [&_h3]:text-[11px] [&_h3]:font-semibold",
  "[&_pre]:my-1 [&_pre]:overflow-x-auto [&_pre]:rounded",
  "[&_pre]:bg-background/60 [&_pre]:p-1.5 [&_pre]:text-[10px] [&_code]:text-[10px]",
  "[&_[data-streamdown=table-wrapper]]:my-1 [&_[data-streamdown=table-wrapper]]:gap-1",
  "[&_[data-streamdown=table-wrapper]]:!rounded-none [&_[data-streamdown=table-wrapper]]:!border-0",
  "[&_[data-streamdown=table-wrapper]]:!bg-transparent [&_[data-streamdown=table-wrapper]]:!p-0",
  "[&_[data-streamdown=table-header-cell]]:px-2 [&_[data-streamdown=table-header-cell]]:py-1",
  "[&_[data-streamdown=table-header-cell]]:text-[11px] [&_[data-streamdown=table-header-cell]]:leading-snug",
  "[&_[data-streamdown=table-cell]]:px-2 [&_[data-streamdown=table-cell]]:py-1",
  "[&_[data-streamdown=table-cell]]:text-[11px] [&_[data-streamdown=table-cell]]:leading-snug",
  "[&_[data-streamdown=link]]:font-normal [&_[data-streamdown=link]]:text-blue-700",
  "[&_[data-streamdown=link]]:decoration-blue-700/40 [&_[data-streamdown=link]]:underline-offset-2",
  "[&_[data-streamdown=link]]:hover:text-blue-800 [&_[data-streamdown=link]]:hover:decoration-current",
  "dark:[&_[data-streamdown=link]]:text-blue-300 dark:[&_[data-streamdown=link]]:decoration-blue-300/40 dark:[&_[data-streamdown=link]]:hover:text-blue-200",
);

const MAX_NESTED_DEPTH = 12;
const MAX_INDENT_DEPTH = 4;
const RecordPreviewLinkSafetyContext = createContext<LinkSafetyConfig | undefined>(undefined);

/** Props for {@link RecordPreview}. */
export interface RecordPreviewProps {
  /** JSON-shaped value to display. */
  value: unknown;
  /** Extra classes on the outer frame. */
  className?: string;
  /** Optional payload header; moves the owning view control beside this label without a tooltip. */
  header?: ReactNode;
  /** Initially show bounded raw source, for payloads already presented semantically elsewhere. */
  defaultRaw?: boolean;
  /** Optional Streamdown confirmation behavior for detected links. */
  linkSafety?: LinkSafetyConfig;
}

/** Compact labeled table of a JSON object, with a JSON/raw icon toggle. */
export function RecordPreview({
  value,
  className,
  linkSafety,
  header,
  defaultRaw = false,
}: RecordPreviewProps) {
  const [raw, setRaw] = useState(defaultRaw);
  const rows = recordPreviewRows(value);
  const rawJson = formatRecordPreviewJson(value);
  return (
    <RecordPreviewLinkSafetyContext.Provider value={linkSafety}>
      <div
        className={cn(
          "relative min-w-0 max-w-full overflow-clip [&_[data-slot=table-container]]:max-w-full [&_[data-slot=table-container]]:overflow-x-hidden",
          className,
        )}
      >
        {header !== undefined ? (
          <div
            className="flex min-w-0 items-center justify-between gap-2 px-1 text-xs text-muted-foreground"
            data-slot="record-preview-header"
          >
            <span>{header}</span>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={raw ? "Show structured value" : "Show raw JSON"}
              aria-pressed={raw}
              onClick={() => setRaw((current) => !current)}
            >
              <BracesIcon aria-hidden="true" className="size-3" />
            </Button>
          </div>
        ) : (
          <div className="pointer-events-none sticky top-1 z-20 flex h-0 justify-end pr-1">
            <IconTooltipButton
              tooltip={raw ? "Table" : "JSON"}
              aria-pressed={raw}
              aria-label={raw ? "Show table" : "Show JSON"}
              className="pointer-events-auto size-6 bg-background shadow-sm ring-1 ring-border/40"
              onClick={() => setRaw((current) => !current)}
            >
              {raw ? <Table2Icon className="size-3" /> : <BracesIcon className="size-3" />}
            </IconTooltipButton>
          </div>
        )}
        {raw ? (
          <JsonBlock json={rawJson} className="rounded bg-background/40 p-2 pr-8 text-[11px]" />
        ) : rows.length === 0 ? (
          <pre className="whitespace-pre-wrap break-words rounded bg-background/40 p-2 pr-8 font-mono text-[11px] leading-relaxed">
            {rawJson}
          </pre>
        ) : (
          <RecordTable rows={rows} />
        )}
      </div>
    </RecordPreviewLinkSafetyContext.Provider>
  );
}

function RecordTable({ rows }: { rows: RecordPreviewRow[] }) {
  if (rows.length === 0) return null;
  return (
    <div className="min-w-0 px-2 pb-2">
      <Table className="table-fixed text-[11px]">
        <TableBody>
          {rows.map((row) => (
            <RecordRow key={row.key} row={row} depth={0} path={row.key} />
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function RecordRow({
  row,
  depth,
  path,
  divided,
}: {
  row: RecordPreviewRow;
  depth: number;
  path: string;
  divided?: boolean;
}) {
  const nested = nestedRecordValue(row.value);
  if (!nested) {
    return <FieldRow row={row} depth={depth} divided={divided} />;
  }
  return (
    <Fragment>
      <SectionRow
        label={row.label}
        depth={depth}
        divided={divided}
        parsedFromText={nested.parsedFromText}
      />
      <NestedRows value={nested.value} depth={depth + 1} path={path} />
    </Fragment>
  );
}

function FieldRow({
  row,
  depth,
  divided,
}: {
  row: RecordPreviewRow;
  depth: number;
  divided?: boolean;
}) {
  const stacked =
    typeof row.value === "string" && (row.value.includes("\n") || looksLikeMarkdown(row.value));
  return (
    <TableRow className={cn("hover:bg-transparent", divided && "border-t-2 border-border/50")}>
      <TableCell
        colSpan={2}
        className="min-w-0 whitespace-normal px-0 py-1.5 pr-8 align-top [overflow-wrap:anywhere]"
        style={{ paddingLeft: rowIndent(depth) }}
      >
        <div
          className={cn(
            "grid min-w-0 gap-0.5",
            stacked ? "grid-cols-1 gap-1" : "sm:grid-cols-[7rem_minmax(0,1fr)] sm:gap-1.5",
          )}
        >
          <div className="text-[10px] font-medium leading-snug text-muted-foreground sm:text-[11px]">
            {row.label}
          </div>
          <div className="min-w-0">
            <RecordValue value={row.value} depth={depth} />
          </div>
        </div>
      </TableCell>
    </TableRow>
  );
}

function SectionRow({
  label,
  depth,
  divided,
  parsedFromText,
}: {
  label: string;
  depth: number;
  divided?: boolean;
  parsedFromText: boolean;
}) {
  return (
    <TableRow
      className={cn("border-b-0 hover:bg-transparent", divided && "border-t-2 border-border/50")}
    >
      <TableHead
        colSpan={2}
        className="h-auto px-0 pb-1 pt-3 text-[10px] font-semibold uppercase tracking-wide text-foreground/85"
        style={{ paddingLeft: rowIndent(depth) }}
      >
        <span className="inline-flex items-center gap-1">
          {label}
          {parsedFromText ? (
            <BracesIcon
              className="size-3 text-muted-foreground"
              aria-label="JSON parsed from text"
            />
          ) : null}
        </span>
      </TableHead>
    </TableRow>
  );
}

function NestedRows({ value, depth, path }: { value: unknown; depth: number; path: string }) {
  if (depth > MAX_NESTED_DEPTH) {
    return <ValueRow value={value} depth={depth} />;
  }
  if (Array.isArray(value)) {
    return (
      <Fragment>
        {value.map((item, index) => (
          <ArrayItemRows
            key={`${path}.${index}`}
            value={item}
            depth={depth}
            path={`${path}.${index}`}
            divided={index > 0}
          />
        ))}
      </Fragment>
    );
  }
  if (value != null && typeof value === "object") {
    const rows = recordPreviewRows(value);
    if (rows.length === 0) return <ValueRow value={value} depth={depth} />;
    return (
      <Fragment>
        {rows.map((row) => (
          <RecordRow
            key={`${path}.${row.key}`}
            row={row}
            depth={depth}
            path={`${path}.${row.key}`}
          />
        ))}
      </Fragment>
    );
  }
  return <ValueRow value={value} depth={depth} />;
}

function ArrayItemRows({
  value,
  depth,
  path,
  divided,
}: {
  value: unknown;
  depth: number;
  path: string;
  divided: boolean;
}) {
  const nested = nestedRecordValue(value);
  if (nested?.parsedFromText) {
    return (
      <Fragment>
        <NestedTextMarkerRow depth={depth} divided={divided} />
        <NestedRows value={nested.value} depth={depth + 1} path={path} />
      </Fragment>
    );
  }
  if (value != null && typeof value === "object") {
    const rows = recordPreviewRows(value);
    if (rows.length === 0) return <ValueRow value={value} depth={depth} divided={divided} />;
    return (
      <Fragment>
        {rows.map((row, index) => (
          <RecordRow
            key={`${path}.${row.key}`}
            row={row}
            depth={depth}
            path={`${path}.${row.key}`}
            divided={divided && index === 0}
          />
        ))}
      </Fragment>
    );
  }
  return <ValueRow value={value} depth={depth} divided={divided} />;
}

function NestedTextMarkerRow({ depth, divided }: { depth: number; divided: boolean }) {
  return (
    <TableRow className={cn("border-b-0 hover:bg-transparent", divided && "border-t-2")}>
      <TableHead
        colSpan={2}
        className="h-auto px-0 pb-0.5 pt-2 text-muted-foreground"
        style={{ paddingLeft: rowIndent(depth) }}
      >
        <BracesIcon className="size-3" aria-label="JSON parsed from text" />
      </TableHead>
    </TableRow>
  );
}

function ValueRow({ value, depth, divided }: { value: unknown; depth: number; divided?: boolean }) {
  return (
    <TableRow className={cn("hover:bg-transparent", divided && "border-t-2 border-border/50")}>
      <TableCell
        colSpan={2}
        className="min-w-0 whitespace-normal px-0 py-1.5 pr-8 align-top [overflow-wrap:anywhere]"
        style={{ paddingLeft: rowIndent(depth) }}
      >
        <RecordValue value={value} depth={depth} />
      </TableCell>
    </TableRow>
  );
}

function rowIndent(depth: number): string {
  return `${Math.min(depth, MAX_INDENT_DEPTH) * 0.9}rem`;
}

function nestedRecordValue(
  value: unknown,
): { value: Record<string, unknown> | unknown[]; parsedFromText: boolean } | undefined {
  const parsed = parseNestedJsonText(value);
  if (parsed) return { value: parsed, parsedFromText: true };
  if (value == null || typeof value !== "object") return undefined;
  if (Array.isArray(value)) {
    const hasNestedValue = value.some(
      (item) =>
        (item != null && typeof item === "object") ||
        parseNestedJsonText(item) !== undefined ||
        (typeof item === "string" && looksLikeMarkdown(item)),
    );
    if (!hasNestedValue) return undefined;
  }
  return {
    value: value as Record<string, unknown> | unknown[],
    parsedFromText: false,
  };
}

function RecordValue({ value, depth }: { value: unknown; depth: number }) {
  const linkSafety = useContext(RecordPreviewLinkSafetyContext);
  if (value == null) {
    return <span className="text-muted-foreground">null</span>;
  }
  if (typeof value === "boolean" || typeof value === "number") {
    return <span className="tabular-nums">{String(value)}</span>;
  }
  if (typeof value === "string") {
    const language = detectCodeLanguage(value);
    if (language === "sql") {
      return (
        <HighlightedCodeBlock
          source={value}
          language={language}
          className="rounded bg-background/60 p-1.5 text-[10px]"
        />
      );
    }
    return (
      <div className={MARKDOWN_CELL_CLASSES}>
        <Streamdown controls={false} linkSafety={linkSafety}>
          {markdownForPreview(value)}
        </Streamdown>
      </div>
    );
  }
  if (Array.isArray(value)) {
    if (value.every((item) => item == null || typeof item !== "object")) {
      return (
        <div className={MARKDOWN_CELL_CLASSES}>
          <Streamdown controls={false} linkSafety={linkSafety}>
            {value.map(String).join(", ")}
          </Streamdown>
        </div>
      );
    }
    if (depth < MAX_NESTED_DEPTH) {
      return (
        <div className="min-w-0 divide-y divide-border/60">
          {value.map((item, index) => (
            <div key={index} className="min-w-0 py-1 first:pt-0 last:pb-0">
              <RecordValue value={item} depth={depth + 1} />
            </div>
          ))}
        </div>
      );
    }
  }
  return (
    <pre className="whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed">
      {formatRecordPreviewJson(value)}
    </pre>
  );
}
