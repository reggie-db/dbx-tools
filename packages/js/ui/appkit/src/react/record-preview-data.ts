/**
 * Flatten unknown JSON into labeled rows for {@link RecordPreview}.
 *
 * @module
 */

import { parse, isRecord, toLabel } from "@dbx-tools/shared-core";

/** One field shown in the table view of {@link RecordPreview}. */
export interface RecordPreviewRow {
  /** Original object key, or `value` for a non-object payload. */
  key: string;
  /** Title-cased label from {@link stringUtils.toLabel}. */
  label: string;
  /** Raw field value, including nested objects and arrays. */
  value: unknown;
}

const PAYLOAD_ENVELOPES = new Set([
  "input",
  "request",
  "output",
  "response",
  "message",
  "result",
  "payload",
  "data",
  "body",
]);

/** Collapse sole-field payload envelopes; raw JSON keeps the original value. */
export function unwrapRecordPreviewEnvelope(value: unknown): {
  value: unknown;
  unwrapped: boolean;
} {
  const seen = new Set<unknown>();
  let unwrapped = false;
  while (isRecord(value) && !seen.has(value)) {
    seen.add(value);
    const entries = Object.entries(value);
    if (entries.length !== 1) break;
    const [key, nested] = entries[0]!;
    if (!PAYLOAD_ENVELOPES.has(key.toLowerCase()) || nested === undefined || seen.has(nested)) {
      break;
    }
    value = nested;
    unwrapped = true;
  }
  return { value, unwrapped };
}

/** A field with nothing to read: missing, blank, or an empty list or object. */
const isBlankField = (value: unknown): boolean =>
  value == null || value === "" || (typeof value === "object" && Object.keys(value).length === 0);

/** Walk a JSON value into humanized key/value rows, leaving out blank fields. */
export function recordPreviewRows(value: unknown): RecordPreviewRow[] {
  value = unwrapRecordPreviewEnvelope(value).value;
  if (value == null) return [];
  if (typeof value !== "object" || Array.isArray(value)) {
    return [{ key: "value", label: "Value", value }];
  }
  return Object.entries(value as Record<string, unknown>)
    .filter(([, nested]) => !isBlankField(nested))
    .map(([key, nested]) => ({ key, label: toLabel(key), value: nested }));
}

/** Pretty-print JSON for the raw view; strings stay as authored. */
export function formatRecordPreviewJson(value: unknown): string {
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2) ?? String(value);
  } catch {
    return String(value);
  }
}

/** Parse complete JSON objects or arrays, unwrapping repeated JSON string encoding. */
export function parseNestedJsonText(
  value: unknown,
): Record<string, unknown> | unknown[] | undefined {
  let candidate = value;
  while (typeof candidate === "string") {
    const trimmed = candidate.trim();
    if (!/^[{["]/.test(trimmed)) return undefined;
    candidate = parse(trimmed);
    if (Array.isArray(candidate) || isRecord(candidate)) return candidate;
  }
  return undefined;
}

/** YAML document fence at the start of a markdown file (`---` ... `---`). */
const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;

/**
 * Structural markdown markers: ATX headings, fences, quotes, lists, and
 * `[text](url)` links. Requires a space after `#` so paths and hex colors
 * are not treated as headings.
 */
const MARKDOWN_MARKERS = [
  /^#{1,6}\s+\S/m,
  /^```/m,
  /^>\s+\S/m,
  /^\d+\.\s+\S/m,
  /^[-*+]\s+\S/m,
  /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/m,
  /\*\*[^*\n]+\*\*/,
  /\[[^\]]+\]\([^)\s]+\)/,
] as const;

/** True when a string looks like markdown rather than a plain label or path. */
export function looksLikeMarkdown(value: string): boolean {
  const text = value.trim();
  if (text.length < 8) return false;
  if (FRONTMATTER.test(text)) return true;
  return MARKDOWN_MARKERS.some((pattern) => pattern.test(text));
}

/**
 * Rewrite leading YAML frontmatter as a fenced `yaml` block so Streamdown
 * does not turn the `---` fences into horizontal rules.
 */
export function markdownForPreview(value: string): string {
  const trimmed = value.trimStart();
  const match = FRONTMATTER.exec(trimmed);
  if (!match) return value;
  const yaml = match[1]?.trimEnd() ?? "";
  const rest = trimmed.slice(match[0].length);
  return `\`\`\`yaml\n${yaml}\n\`\`\`\n\n${rest}`;
}
