import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
  Spinner,
  cn,
} from "@databricks/appkit-ui/react";
import {
  CODE_COPY_CONTROLS,
  CopyableCodeBlock,
  createShikiPlugin,
  highlightToHtml,
} from "@dbx-tools/ui/react";
import React, { useEffect, useState } from "react";
import {
  Streamdown,
  defaultRehypePlugins,
  type ExtraProps,
  type LinkSafetyConfig,
} from "streamdown";
import { ExternalLinkDialog, isSameOriginLink } from "./_external-link-dialog.tsx";
import { DataGrid, TABLE_WRAPPER_CLASSES, colorizeDelta, type DataRow } from "./data-grid.tsx";

// Markdown rendering for the chat: the streaming `Streamdown` engine
// wired with shiki highlighting and AppKit table primitives, plus the
// standalone syntax-highlighted SQL/JSON blocks and a compact copy button.

/**
 * Minimal hast node shape we walk to lift a GFM markdown table out of
 * Streamdown's parsed tree (handed to component overrides as the
 * `node` prop). Only the fields the extractor reads are modeled; the
 * real node carries more.
 */
interface MarkdownNode {
  type?: string;
  tagName?: string;
  value?: string;
  children?: MarkdownNode[];
}

/** Concatenate all descendant text of a hast node (cell -> plain string). */
function markdownNodeText(node: MarkdownNode): string {
  if (node.type === "text") return node.value ?? "";
  return (node.children ?? []).map(markdownNodeText).join("");
}

/**
 * Lift a markdown `<table>` hast node into the column/row shape
 * {@link DataGrid} consumes. Header cells become column keys; blank or
 * duplicate headers are made unique (`Column N`, `Name (2)`) so each
 * key can double as both the row-record key and the tanstack column
 * id. Rich cell content (links, bold, code) is flattened to text - the
 * grid sorts and exports on plain values. Returns `null` for anything
 * that isn't a parseable table with at least one header cell.
 */
function markdownTableData(
  node: MarkdownNode | undefined,
): { columns: string[]; rows: DataRow[] } | null {
  if (!node || node.tagName !== "table") return null;
  const sections = node.children ?? [];
  const sectionRows = (tag: string): MarkdownNode[] =>
    sections.find((s) => s.tagName === tag)?.children?.filter((r) => r.tagName === "tr") ?? [];

  const headerCells = (sectionRows("thead")[0]?.children ?? []).filter(
    (c) => c.tagName === "th" || c.tagName === "td",
  );
  if (headerCells.length === 0) return null;

  const columns: string[] = [];
  const seen = new Map<string, number>();
  for (const [i, cell] of headerCells.entries()) {
    let name = markdownNodeText(cell).trim() || `Column ${i + 1}`;
    const count = seen.get(name) ?? 0;
    seen.set(name, count + 1);
    if (count > 0) name = `${name} (${count + 1})`;
    columns.push(name);
  }

  const rows: DataRow[] = sectionRows("tbody").map((tr) => {
    const cells = (tr.children ?? []).filter((c) => c.tagName === "td" || c.tagName === "th");
    const row: DataRow = {};
    columns.forEach((col, i) => {
      const cell = cells[i];
      row[col] = cell ? markdownNodeText(cell).trim() : "";
    });
    return row;
  });

  return { columns, rows };
}

/**
 * Static AppKit-Table rendering of a markdown table - the fallback
 * when a table can't be lifted into a {@link DataGrid}, and the
 * renderer tool-detail copy uses unconditionally (a sort/column/export
 * toolbar would dwarf the tiny inline pills it renders in).
 */
const plainMarkdownTable = ({
  children,
  compact = false,
  ...rest
}: React.HTMLAttributes<HTMLTableElement> & { compact?: boolean }) => (
  <div
    data-slot="aui_chat-table"
    data-density={compact ? "compact" : undefined}
    className={TABLE_WRAPPER_CLASSES}
  >
    <Table {...rest}>{children}</Table>
  </div>
);

/**
 * Cell/section overrides shared by every markdown table renderer: map
 * the GFM table parts onto AppKit's Table primitives so chat tables
 * match the rest of the app instead of inheriting
 * `@tailwindcss/typography`'s defaults. The `td` override also runs
 * each cell through `colorizeDelta` so signed numeric tokens (e.g.
 * `+1.8%`, `-3.1 pts`) render in green/red. These only take effect on
 * the {@link plainMarkdownTable} path; the {@link DataGrid} path builds
 * its own cells from the parsed data.
 */
const MARKDOWN_TABLE_PARTS = {
  thead: ({ children, ...rest }: React.HTMLAttributes<HTMLTableSectionElement>) => (
    <TableHeader {...rest}>{children}</TableHeader>
  ),
  tbody: ({ children, ...rest }: React.HTMLAttributes<HTMLTableSectionElement>) => (
    <TableBody {...rest}>{children}</TableBody>
  ),
  tfoot: ({ children, ...rest }: React.HTMLAttributes<HTMLTableSectionElement>) => (
    <TableFooter {...rest}>{children}</TableFooter>
  ),
  tr: ({ children, ...rest }: React.HTMLAttributes<HTMLTableRowElement>) => (
    <TableRow {...rest}>{children}</TableRow>
  ),
  th: ({ children, ...rest }: React.HTMLAttributes<HTMLTableCellElement>) => (
    <TableHead {...rest}>{children}</TableHead>
  ),
  td: ({ children, ...rest }: React.HTMLAttributes<HTMLTableCellElement>) => {
    const colored = Array.isArray(children)
      ? children.map((c, i) => <React.Fragment key={i}>{colorizeDelta(c)}</React.Fragment>)
      : colorizeDelta(children as React.ReactNode);
    return <TableCell {...rest}>{colored}</TableCell>;
  },
};

const BLOCKED_URL_PREFIX = "Blocked URL: ";
const PLACEHOLDER_LINK_TARGETS = new Set(["undefined", "null"]);

/** Hide renderer diagnostics for model-authored links whose target was never populated. */
const MarkdownSpan = ({
  children,
  title,
  node: _node,
  ...rest
}: React.HTMLAttributes<HTMLSpanElement> & { node?: MarkdownNode }) => {
  const blockedTarget = title?.startsWith(BLOCKED_URL_PREFIX)
    ? title.slice(BLOCKED_URL_PREFIX.length).trim().toLowerCase()
    : undefined;
  if (blockedTarget && PLACEHOLDER_LINK_TARGETS.has(blockedTarget)) {
    const content = React.Children.toArray(children);
    const last = content.at(-1);
    if (typeof last === "string") {
      content[content.length - 1] = last.replace(/\s*\[blocked\]\s*$/, "");
    }
    return <>{content}</>;
  }
  return (
    <span title={title} {...rest}>
      {children}
    </span>
  );
};

/** Chat links keep Streamdown's safety behavior while using a higher-contrast blue. */
const MARKDOWN_LINK_CLASSES = cn(
  "[&_[data-streamdown=link]]:font-normal [&_[data-streamdown=link]]:text-primary",
  "[&_[data-streamdown=link]]:decoration-primary/40 [&_[data-streamdown=link]]:decoration-1 [&_[data-streamdown=link]]:underline-offset-2",
  "[&_[data-streamdown=link]]:transition-colors [&_[data-streamdown=link]]:hover:text-primary/80 [&_[data-streamdown=link]]:hover:decoration-current",
  "[&_[data-streamdown=link]]:focus-visible:rounded-sm [&_[data-streamdown=link]]:focus-visible:outline-none",
  "[&_[data-streamdown=link]]:focus-visible:ring-2 [&_[data-streamdown=link]]:focus-visible:ring-ring [&_[data-streamdown=link]]:focus-visible:ring-offset-2",
);

// Some host builds omit named prose color variants. Reference the AppKit token
// directly on pre so uncolored code inherits it and Shiki still owns its spans.
const MARKDOWN_THEME_CLASSES = cn(
  "prose-headings:text-foreground prose-code:text-foreground prose-pre:text-[var(--foreground)]",
  "prose-blockquote:text-muted-foreground prose-blockquote:border-border prose-hr:border-border",
  "prose-ul:list-outside prose-ol:list-outside",
);

/**
 * Markdown component map for the main assistant reply. Tables are
 * lifted out of the parsed `node` and rendered through the interactive
 * {@link DataGrid} (sortable, column show/hide, CSV export) so they
 * behave exactly like statement-result tables; anything that doesn't
 * parse cleanly falls back to {@link plainMarkdownTable}.
 */
const MARKDOWN_COMPONENTS = {
  ...MARKDOWN_TABLE_PARTS,
  span: MarkdownSpan,
  table: ({
    node,
    children,
    ...rest
  }: React.HTMLAttributes<HTMLTableElement> & { node?: MarkdownNode }) => {
    const parsed = markdownTableData(node);
    if (parsed && parsed.columns.length > 0) {
      return (
        <DataGrid
          columns={parsed.columns}
          rows={parsed.rows}
          truncated={false}
          rowCount={parsed.rows.length}
        />
      );
    }
    return plainMarkdownTable({ children, ...rest });
  },
};

/** Hold streaming tables until their rows and right-aligned values are complete. */
const STREAMING_MARKDOWN_COMPONENTS = {
  ...MARKDOWN_COMPONENTS,
  table: () => (
    <div
      role="status"
      className="my-2 flex h-10 items-center gap-2 rounded-md border border-border/70 bg-muted/30 px-3 text-xs text-muted-foreground"
    >
      <Spinner className="size-3" />
      <span>Building table...</span>
    </div>
  ),
};

/**
 * Markdown component map for tool-detail copy (Genie summaries, SQL
 * descriptions). Same cell/section overrides, but tables stay static
 * via {@link plainMarkdownTable} - these render inside tiny muted pills
 * where a full {@link DataGrid} toolbar would be oversized.
 */
const TOOL_MARKDOWN_COMPONENTS = {
  ...MARKDOWN_TABLE_PARTS,
  span: MarkdownSpan,
  table: (props: React.HTMLAttributes<HTMLTableElement>) =>
    plainMarkdownTable({ ...props, compact: true }),
};

/**
 * Shared shiki highlighter for every `Streamdown` instance in the chat.
 * Streamdown 2.x ships highlighting as an opt-in plugin (no built-in
 * shiki), so without this the SQL/code blocks render as uncolored
 * plaintext. One instance keeps a single lazily-loaded highlighter.
 */
const SHIKI_PLUGIN = { code: createShikiPlugin() };

/** Group parsed numeric citations without rewriting code, URLs, or link-safety behavior. */
const keepCitationsTogether = () => {
  type Element = NonNullable<ExtraProps["node"]>;
  const visit = (parent: Pick<Element, "children">): void => {
    for (let index = 0; index < parent.children.length; index++) {
      const child = parent.children[index];
      if (child?.type !== "element" || child.tagName === "pre" || child.tagName === "code") {
        continue;
      }
      const before = parent.children[index - 1];
      const after = parent.children[index + 1];
      if (
        child.tagName === "a" &&
        child.children.length === 1 &&
        child.children[0]?.type === "text" &&
        /^\d+$/u.test(child.children[0].value) &&
        before?.type === "text" &&
        before.value.endsWith("[") &&
        after?.type === "text" &&
        after.value.startsWith("]")
      ) {
        before.value = before.value.slice(0, -1);
        after.value = after.value.slice(1);
        parent.children[index] = {
          type: "element",
          tagName: "span",
          properties: {
            className: ["inline-block", "whitespace-nowrap", "[overflow-wrap:normal]"],
          },
          children: [{ type: "text", value: "[" }, child, { type: "text", value: "]" }],
        };
      } else {
        if (
          child.tagName === "a" &&
          child.children.length === 1 &&
          child.children[0]?.type === "text" &&
          /^\[\d+\]$/u.test(child.children[0].value)
        ) {
          child.properties.className = ["whitespace-nowrap", "[overflow-wrap:normal]"];
        }
        visit(child);
      }
    }
  };
  return visit;
};
const CHAT_REHYPE_PLUGINS = [...Object.values(defaultRehypePlugins), keepCitationsTogether];

/** Keep Streamdown's link confirmation while matching the chat's AppKit UI. */
export const CHAT_LINK_SAFETY = {
  enabled: true,
  onLinkCheck: isSameOriginLink,
  renderModal: (props: React.ComponentProps<typeof ExternalLinkDialog>) => (
    <ExternalLinkDialog {...props} />
  ),
} satisfies LinkSafetyConfig;

/**
 * Per-word fade-in applied while a reply is still streaming. Streamdown
 * wraps each newly arrived token in a `[data-sd-animate]` span and only
 * animates the delta since the previous render (tokens already on
 * screen don't re-animate), so the text eases in instead of snapping
 * in whole SSE chunks. Kept short with an `ease-out` curve so the
 * reveal is quick and smooth. The keyframes ship in
 * `streamdown/styles.css`, imported by this package's `styles.css`.
 *
 * `stagger: 0` is load-bearing. Streamdown 2.5 defaults `stagger` to
 * 40ms, and stagger has NO inter-block coordination: each block's
 * delay counter restarts at 0, so a freshly-appeared paragraph starts
 * fading at delay 0 while the previous block's staggered tail words are
 * still queued at 40ms x N - making sibling sections visibly animate in
 * parallel ("new paragraphs reveal before the previous finishes").
 * Pinning `stagger: 0` makes each batch of newly-arrived words fade
 * together within `duration`, so blocks reveal in order with no overlap
 * window. See https://github.com/vercel/streamdown/issues/482.
 */
const ANIMATE_OPTIONS = {
  animation: "fadeIn",
  sep: "word",
  duration: 120,
  easing: "ease-out",
  stagger: 0,
} as const;

/**
 * Streamdown ships GFM (tables, task lists, strikethrough, autolink),
 * KaTeX math, Mermaid diagrams, copy/download controls on code +
 * tables, and incremental-parse handling for partial markdown chunks -
 * all out of the box. Syntax highlighting is provided via the
 * {@link SHIKI_PLUGIN} `code` plugin. We layer on the project's heading
 * rhythm and route tables through AppKit's Table primitives via
 * {@link MARKDOWN_COMPONENTS}, retaining native source copying without
 * download or table chrome. `animate` opts the block into the
 * {@link ANIMATE_OPTIONS} word-by-word fade-in (and drives
 * `isAnimating` for the streaming caret); callers pass it only for the
 * actively streaming bubble so settled history renders plain.
 */
export const AssistantMarkdown = ({
  children,
  animate = false,
}: {
  children: string;
  animate?: boolean;
}) => (
  <Streamdown
    components={animate ? STREAMING_MARKDOWN_COMPONENTS : MARKDOWN_COMPONENTS}
    plugins={SHIKI_PLUGIN}
    rehypePlugins={CHAT_REHYPE_PLUGINS}
    controls={CODE_COPY_CONTROLS}
    linkSafety={CHAT_LINK_SAFETY}
    animated={animate ? ANIMATE_OPTIONS : false}
    isAnimating={animate}
    className={cn(
      "aui-assistant-markdown dbx-copyable-markdown prose prose-sm dark:prose-invert min-w-0 max-w-full space-y-3 overflow-x-hidden break-words text-foreground",
      "leading-snug prose-p:my-1.5 prose-p:leading-snug sm:leading-relaxed sm:prose-p:leading-relaxed",
      "prose-ul:my-1.5 prose-ol:my-1.5 prose-li:my-0.5 prose-li:py-0",
      "prose-headings:font-semibold prose-headings:tracking-tight",
      "prose-h1:text-lg prose-h1:mt-4 prose-h1:mb-2",
      "prose-h2:text-base prose-h2:mt-4 prose-h2:mb-2",
      "prose-h3:text-sm prose-h3:mt-3 prose-h3:mb-1.5",
      "prose-strong:text-foreground",
      MARKDOWN_THEME_CLASSES,
      MARKDOWN_LINK_CLASSES,
    )}
  >
    {children}
  </Streamdown>
);

/**
 * Tighter, muted markdown variant for inline tool detail copy: Genie
 * attachment text (the natural-language summary that arrives below
 * the SQL) and SQL descriptions. Same `Streamdown` engine as
 * {@link AssistantMarkdown} so we keep GFM, shiki, and table primitive
 * mapping, but everything is squeezed: smaller font, tighter leading,
 * and near-zero block margins so a few short lines don't take more
 * vertical space than the SQL block above them. Lists get a shallow
 * indent (`pl-4`) because the default `prose-sm` indent is sized for
 * chat-bubble copy and looks oversized inside a sub-pill. Strong
 * (bold) gets the foreground color so KPI names still pop against
 * the muted body.
 */
export const ToolMarkdown = ({
  children,
  className,
  animate = false,
}: {
  children: string;
  className?: string;
  animate?: boolean;
}) => (
  <Streamdown
    components={TOOL_MARKDOWN_COMPONENTS}
    plugins={SHIKI_PLUGIN}
    rehypePlugins={CHAT_REHYPE_PLUGINS}
    controls={CODE_COPY_CONTROLS}
    animated={animate ? ANIMATE_OPTIONS : false}
    isAnimating={animate}
    linkSafety={CHAT_LINK_SAFETY}
    className={cn(
      "aui-tool-markdown dbx-copyable-markdown prose prose-sm dark:prose-invert min-w-0 max-w-full space-y-1 overflow-x-hidden break-words",
      "!text-xs leading-tight text-muted-foreground sm:leading-snug",
      "prose-p:my-0.5 prose-p:leading-tight [&_p]:!text-xs [&_p]:!leading-tight sm:prose-p:leading-snug sm:[&_p]:!leading-snug",
      "prose-ul:my-0.5 prose-ul:pl-4 prose-ol:my-0.5 prose-ol:pl-4",
      "prose-li:my-0 prose-li:py-0 prose-li:leading-tight prose-li:marker:text-muted-foreground/60 [&_li]:!text-xs sm:prose-li:leading-snug",
      "prose-headings:my-1 prose-headings:text-xs prose-headings:font-semibold",
      "prose-strong:text-foreground/90 prose-strong:font-medium [&_strong]:!text-xs",
      "prose-code:font-medium [&_code]:!text-xs [&_[data-streamdown=link]]:!text-xs",
      MARKDOWN_THEME_CLASSES,
      MARKDOWN_LINK_CLASSES,
      className,
    )}
  >
    {children}
  </Streamdown>
);

/** Longest source worth reformatting while a row opens. */
const MAX_PRETTY_SOURCE_LENGTH = 100_000;

/**
 * Lay out source for reading. Models often write a query or a whole program on one line.
 * Each formatter loads on first use. Text it cannot parse, such as a cut-off program or
 * Databricks-specific SQL, and languages without a browser formatter stay as written.
 */
export async function prettySource(source: string, language: string): Promise<string> {
  if (source.length > MAX_PRETTY_SOURCE_LENGTH) return source;
  try {
    if (language === "sql") {
      const { format } = await import("sql-formatter");
      // Spark is the closest dialect to Databricks SQL.
      return format(source, { language: "spark", keywordCase: "upper" });
    }
    if (language === "typescript" || language === "javascript") {
      const [{ format }, babel, estree] = await Promise.all([
        import("prettier/standalone"),
        import("prettier/plugins/babel"),
        import("prettier/plugins/estree"),
      ]);
      const pretty = await format(source, {
        parser: "babel-ts",
        plugins: [babel, estree],
        printWidth: 100,
      });
      return pretty.trimEnd();
    }
  } catch {
    // Keep the original text.
  }
  return source;
}

/** The readable layout of `source`, or `source` itself until that is ready. */
function usePrettySource(source: string, language: string): string {
  const [pretty, setPretty] = useState({ source, language, text: source });
  useEffect(() => {
    let active = true;
    void prettySource(source, language).then((text) => {
      if (active) setPretty({ source, language, text });
    });
    return () => {
      active = false;
    };
  }, [source, language]);
  return pretty.source === source && pretty.language === language ? pretty.text : source;
}

/**
 * Render a SQL string as a syntax-highlighted code block. The query is
 * first run through {@link prettySource} so one-line Genie output reads as
 * formatted SQL, then highlighted to minimal inline HTML via
 * {@link highlightToHtml} (shiki). Unlike Streamdown's code renderer,
 * this emits a plain `<pre><code>` with only per-token color spans - no
 * line-number gutter or per-line wrappers - so the SQL selects and
 * copies cleanly. A shared copy button copies the formatted source. The
 * highlighter loads asynchronously, so we render uncolored text until
 * the tokens are ready to avoid a flash of empty space.
 */
export const SqlBlock = ({ sql }: { sql: string }) => {
  const formatted = usePrettySource(sql, "sql");
  return (
    <CopyableCodeBlock
      source={formatted}
      language="sql"
      className="rounded-md border border-border bg-background"
      codeClassName="whitespace-pre p-3 leading-tight sm:leading-relaxed"
    />
  );
};

/** Compact syntax-highlighted source block for tool payloads, laid out for reading. */
export const SourceBlock = ({
  source,
  language,
  className,
  maxLength,
}: {
  source: string;
  language: string;
  className?: string;
  /** Characters shown. The whole source is formatted first, since a cut-off one cannot be. */
  maxLength?: number;
}) => {
  const pretty = usePrettySource(source, language);
  return (
    <CopyableCodeBlock
      source={maxLength === undefined ? pretty : pretty.slice(0, maxLength)}
      language={language}
      className={cn(
        "max-w-full overflow-auto overscroll-contain text-xs leading-tight sm:leading-snug",
        className,
      )}
      codeClassName="whitespace-pre"
    />
  );
};
