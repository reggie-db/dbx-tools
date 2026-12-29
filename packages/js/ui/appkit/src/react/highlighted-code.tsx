/**
 * Shared syntax-highlighted code surfaces for AppKit-oriented UI packages.
 *
 * @module
 */

import { cn } from "@databricks/appkit-ui/react";
import { parse } from "@dbx-tools/shared-core";
import { useEffect, useState } from "react";
import type { ControlsConfig } from "streamdown";

import { CopyButton } from "./copy-button.tsx";
import { highlightToHtml } from "./shiki-plugin.ts";

/** Native Markdown controls: source copying without competing download/table chrome. */
export const CODE_COPY_CONTROLS = {
  code: { copy: true, download: false },
  table: false,
  mermaid: false,
  image: false,
} satisfies ControlsConfig;

/** Code languages detected automatically in free-form text fields. */
export type DetectedCodeLanguage = "sql" | "python" | "typescript" | "bash" | "json";

/** A SQL statement opening; prose such as "Create a new deck" shares only its first word. */
const SQL_STATEMENT = new RegExp(
  [
    String.raw`^(?:select\s[\s\S]*\bfrom\b`,
    String.raw`select\s+[\d'"*(]`,
    String.raw`with\s+(?:recursive\s+)?\S+\s*(?:\([^)]*\)\s*)?as\s*\(`,
    String.raw`insert\s+(?:into|overwrite)\b`,
    String.raw`update\s+\S+\s+(?:(?:as\s+)?\w+\s+)?set\b`,
    String.raw`delete\s+from\b`,
    String.raw`merge\s+(?:into|with)\b`,
    String.raw`(?:create|alter)\s+(?:or\s+(?:replace|refresh)\s+)?(?:(?:temp|temporary|global|external|materialized|streaming|live)\s+)*(?:table|view|schema|catalog|database|function|procedure|volume|index)\b)`,
  ].join("|"),
  "i",
);

/** Detect a supported code language from a complete free-form text value. */
export function detectCodeLanguage(source: string): DetectedCodeLanguage | undefined {
  const trimmed = source.trim();
  if (SQL_STATEMENT.test(trimmed)) return "sql";
  if (/^(?:from\s+\S+\s+import|import\s+\S+|def\s+\w+|class\s+\w+):?/m.test(trimmed)) {
    return "python";
  }
  if (/^(?:const|let|var|interface|type|export|import)\b/m.test(trimmed)) return "typescript";
  if (/^(?:#!.*\b(?:ba|z|k)?sh\b|(?:cd|ls|cat|grep|find|bun|npm|pnpm|yarn)\s)/m.test(trimmed)) {
    return "bash";
  }
  if (
    (trimmed.startsWith("{") || trimmed.startsWith("[")) &&
    trimmed.length > 1 &&
    parse(trimmed) !== undefined
  ) {
    return "json";
  }
  return undefined;
}

/** Resolve syntax-highlighted HTML while preserving plaintext during lazy load. */
export function useHighlightedHtml(source: string, language: string): string | null {
  const [highlighted, setHighlighted] = useState<{
    source: string;
    language: string;
    html: string;
  } | null>(null);
  useEffect(() => {
    let active = true;
    void highlightToHtml(source, language).then((result) => {
      if (active) setHighlighted({ source, language, html: result });
    });
    return () => {
      active = false;
    };
  }, [language, source]);
  return highlighted?.source === source && highlighted.language === language
    ? highlighted.html
    : null;
}

/** Render code with the shared lazily loaded Shiki runtime. */
export const HighlightedCodeBlock = ({
  source,
  language,
  className,
}: {
  source: string;
  language: string;
  className?: string;
}) => {
  const html = useHighlightedHtml(source, language);
  return (
    <pre
      data-language={language}
      className={cn(
        "max-w-full overflow-auto whitespace-pre-wrap break-words font-mono text-xs leading-relaxed",
        className,
      )}
    >
      {html === null ? (
        <code>{source}</code>
      ) : (
        <code data-dbx-highlighted-code dangerouslySetInnerHTML={{ __html: html }} />
      )}
    </pre>
  );
};

/** Render formatted JSON with the shared lazily loaded Shiki runtime. */
export const JsonBlock = ({ json, className }: { json: string; className?: string }) => (
  <CopyableCodeBlock source={json} language="json" codeClassName={className} />
);

/** Scrollable code surface with the shared copy action pinned above the source. */
export const CopyableCodeBlock = ({
  source,
  language,
  className,
  codeClassName,
}: {
  source: string;
  language: string;
  className?: string;
  codeClassName?: string;
}) => (
  <div className={cn("group relative min-w-0 max-w-full", className)}>
    <div className="pointer-events-none sticky top-1 z-10 flex h-0 justify-end pr-1">
      <CopyButton
        value={source}
        data-slot="code-copy"
        className="pointer-events-auto size-6 bg-transparent text-muted-foreground opacity-0 transition-opacity hover:bg-transparent hover:text-muted-foreground group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
        iconClassName="size-3.5"
      />
    </div>
    <HighlightedCodeBlock
      source={source}
      language={language}
      className={cn("whitespace-pre pr-8", codeClassName)}
    />
  </div>
);
