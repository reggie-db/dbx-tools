/**
 * Slides-owned display and transcript projections for native dbx-slides tools.
 *
 * Mastra applies these through its native tool payload transform, so browser
 * streams, approval and suspension cards, and persisted transcripts carry a
 * bounded summary while the tool executor and the current model step keep the
 * complete native payload. Selection reads document properties from the
 * discovered native schemas; no tool catalog or schema copy is kept here.
 *
 * @module
 */

import type { MastraMcpProvider } from "@dbx-tools/appkit-mastra";
import { isRecord } from "@dbx-tools/shared-core";

type ToolDefinition = Parameters<NonNullable<MastraMcpProvider["mastraMcpToolTransform"]>>[0];
type ToolTransform = NonNullable<
  ReturnType<NonNullable<MastraMcpProvider["mastraMcpToolTransform"]>>
>;
type TargetConfig = NonNullable<ToolTransform["display"]>;
type PhaseContext = Parameters<NonNullable<TargetConfig["input"]>>[0];

/**
 * Native input properties that carry slide documents, mutation lists, blocks,
 * markup or assist cards. A tool declaring one of them is projected.
 */
const DOCUMENT_INPUT_FIELDS = new Set(["slide", "mutations", "block", "html", "card"]);

/**
 * Native output properties that carry slide documents, render records, assets,
 * findings with evidence, images or exported text.
 */
const DOCUMENT_OUTPUT_FIELDS = new Set([
  "slide",
  "slides",
  "outline",
  "findings",
  "assets",
  "render",
  "block",
  "records",
  "images",
  "png",
  "text",
]);

/** Longest retained scalar string, such as an id, title or short status. */
export const MAX_SUMMARY_STRING_LENGTH = 200;
/** Most identifiers retained from one list, such as `slideIds`. */
export const MAX_SUMMARY_LIST_ITEMS = 50;
/** Longest retained native error message. */
export const MAX_SUMMARY_ERROR_LENGTH = 500;

/** Top-level property names, following local `$ref`s and union branches. */
function schemaProperties(schema: unknown): Set<string> {
  const names = new Set<string>();
  const defs = isRecord(schema) && isRecord(schema.$defs) ? schema.$defs : {};
  const seen = new Set<unknown>();
  const visit = (node: unknown): void => {
    if (!isRecord(node) || seen.has(node)) return;
    seen.add(node);
    if (isRecord(node.properties)) for (const name of Object.keys(node.properties)) names.add(name);
    if (typeof node.$ref === "string" && node.$ref.startsWith("#/$defs/")) {
      visit(defs[node.$ref.slice("#/$defs/".length)]);
    }
    for (const key of ["allOf", "anyOf", "oneOf"] as const) {
      const branches = node[key];
      if (Array.isArray(branches)) branches.forEach(visit);
    }
  };
  visit(schema);
  return names;
}

function boundedString(value: string, max = MAX_SUMMARY_STRING_LENGTH): string {
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}

/** Scalars and short identifier lists are kept; anything nested is not. */
function scalar(value: unknown): unknown {
  if (typeof value === "number" || typeof value === "boolean" || value === null) return value;
  if (typeof value === "string") return boundedString(value);
  if (
    Array.isArray(value) &&
    value.every((item) => typeof item === "string" || typeof item === "number")
  ) {
    const kept = value.slice(0, MAX_SUMMARY_LIST_ITEMS).map(scalar);
    return value.length > kept.length ? [...kept, `+${value.length - kept.length} more`] : kept;
  }
  return undefined;
}

function blockCount(slots: unknown): number | undefined {
  if (!isRecord(slots)) return undefined;
  return Object.values(slots).reduce<number>(
    (total, blocks) => total + (Array.isArray(blocks) ? blocks.length : 0),
    0,
  );
}

/** Identify a slide without its blocks, notes, markup or assets. */
function slideSummary(slide: unknown): unknown {
  if (!isRecord(slide)) return scalar(slide);
  const summary: Record<string, unknown> = {};
  for (const key of ["id", "title", "kind", "sectionId", "skip"]) {
    const value = scalar(slide[key]);
    if (value !== undefined) summary[key] = value;
  }
  if (isRecord(slide.layout) && typeof slide.layout.type === "string") {
    summary.layout = boundedString(slide.layout.type);
  } else if (typeof slide.layout === "string") {
    summary.layout = boundedString(slide.layout);
  }
  const blocks = blockCount(slide.slots);
  if (blocks !== undefined) summary.blockCount = blocks;
  if (typeof slide.notes === "string") summary.notesCharacters = slide.notes.length;
  const html = isRecord(slide.html) ? [slide.html.css, slide.html.markup] : [slide.html];
  const htmlCharacters = html.reduce<number>(
    (total, part) => total + (typeof part === "string" ? part.length : 0),
    0,
  );
  if (htmlCharacters) summary.htmlCharacters = htmlCharacters;
  return summary;
}

function idOf(value: unknown): string | undefined {
  return isRecord(value) && typeof value.id === "string" ? boundedString(value.id) : undefined;
}

function listSummary(items: unknown[], item: (value: unknown) => unknown): unknown {
  const kept = items.slice(0, MAX_SUMMARY_LIST_ITEMS).map(item);
  return { count: items.length, ...(kept.length ? { items: kept } : {}) };
}

/** Summarize one native document field by its value, never by copying it. */
function documentSummary(field: string, value: unknown): unknown {
  if (typeof value === "number" || typeof value === "boolean" || value === null) return value;
  if (typeof value === "string") return { characters: value.length };
  switch (field) {
    case "slide":
      return slideSummary(value);
    case "slides":
      return Array.isArray(value) ? listSummary(value, slideSummary) : slideSummary(value);
    case "mutations": {
      if (!Array.isArray(value)) return { count: 0 };
      const ops = [
        ...new Set(value.map((mutation) => (isRecord(mutation) ? mutation.op : undefined))),
      ].filter((op): op is string => typeof op === "string");
      return {
        count: value.length,
        ops: ops.slice(0, MAX_SUMMARY_LIST_ITEMS).map((op) => boundedString(op)),
      };
    }
    case "block":
      return isRecord(value)
        ? Object.fromEntries(
            (["id", "type"] as const)
              .map((key) => [key, scalar(value[key])] as const)
              .filter(([, kept]) => kept !== undefined),
          )
        : {};
    case "outline":
      return Array.isArray(value)
        ? {
            sections: value.length,
            slides: value.reduce<number>(
              (total, section) =>
                total +
                (isRecord(section) && Array.isArray(section.slides) ? section.slides.length : 0),
              0,
            ),
          }
        : {};
    case "findings":
      return Array.isArray(value)
        ? {
            count: value.length,
            rules: [
              ...new Set(value.map((finding) => (isRecord(finding) ? finding.rule : undefined))),
            ]
              .filter((rule): rule is string => typeof rule === "string")
              .slice(0, MAX_SUMMARY_LIST_ITEMS)
              .map((rule) => boundedString(rule)),
          }
        : {};
    case "card":
      return isRecord(value)
        ? {
            ...(idOf(value) ? { id: idOf(value) } : {}),
            ...(typeof value.intent === "string" ? { intent: boundedString(value.intent) } : {}),
            ...(Array.isArray(value.rows) ? { rows: value.rows.length } : {}),
          }
        : {};
    default:
      if (Array.isArray(value)) return { count: value.length };
      if (isRecord(value)) {
        return field === "render"
          ? Object.fromEntries(
              ["slideId", "revision", "theme"]
                .map((key) => [key, scalar(value[key])] as const)
                .filter(([, kept]) => kept !== undefined),
            )
          : { count: Object.keys(value).length };
      }
      return undefined;
  }
}

/**
 * Keep top-level identifiers and scalars, summarize native document fields,
 * and name every other nested field that was left out.
 */
function project(value: unknown, documents: ReadonlySet<string>): unknown {
  if (!isRecord(value)) return scalar(value) ?? { omitted: typeof value };
  const projected: Record<string, unknown> = {};
  const omitted: string[] = [];
  for (const [key, field] of Object.entries(value)) {
    if (documents.has(key)) {
      const summary = documentSummary(key, field);
      if (summary !== undefined) projected[key] = summary;
      continue;
    }
    const kept = scalar(field);
    if (kept === undefined) omitted.push(key);
    else projected[key] = kept;
  }
  if (omitted.length) projected.omitted = omitted.slice(0, MAX_SUMMARY_LIST_ITEMS);
  return projected;
}

function errorText(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (value instanceof Error) return value.message;
  if (isRecord(value) && typeof value.message === "string") return value.message;
  return undefined;
}

/** Native MCP error and text envelopes keep only a bounded message. */
function projectOutput(output: unknown): unknown {
  if (isRecord(output) && Array.isArray(output.content) && !("structuredContent" in output)) {
    const text = output.content
      .map((part) => (isRecord(part) && typeof part.text === "string" ? part.text : ""))
      .join("\n");
    return output.isError === true
      ? { isError: true, message: boundedString(text, MAX_SUMMARY_ERROR_LENGTH) }
      : { contentCharacters: text.length };
  }
  return project(output, DOCUMENT_OUTPUT_FIELDS);
}

function projectError(error: unknown): unknown {
  const message = errorText(error);
  return message === undefined
    ? { error: "Tool failed" }
    : { error: boundedString(message, MAX_SUMMARY_ERROR_LENGTH) };
}

/**
 * Select a projection for one discovered dbx-slides tool. Tools that declare no
 * native document field keep Mastra's default payload behavior.
 */
export function slidesToolTransform(definition: ToolDefinition): ToolTransform | undefined {
  const inputs = schemaProperties(definition.inputSchema);
  const outputs = schemaProperties(definition.outputSchema);
  const projectsInput = [...inputs].some((name) => DOCUMENT_INPUT_FIELDS.has(name));
  const projectsOutput = [...outputs].some((name) => DOCUMENT_OUTPUT_FIELDS.has(name));
  if (!projectsInput && !projectsOutput) return undefined;
  const input = ({ input }: PhaseContext) => project(input, DOCUMENT_INPUT_FIELDS);
  const target: TargetConfig = {
    input,
    approval: input,
    suspend: (context) => ({ input: input(context) }),
    output: ({ output }) => projectOutput(output),
    error: ({ error }) => projectError(error),
  };
  return { display: target, transcript: target };
}
