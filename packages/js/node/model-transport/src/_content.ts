/**
 * Message content and tool results decoded from every client protocol.
 *
 * OpenAI Responses, OpenAI Chat and Anthropic Messages name text, images,
 * documents and audio differently. Each part is read once here into the AI SDK
 * text and file parts that user messages and tool results share.
 *
 * @module
 */

import { isRecord } from "@dbx-tools/shared-core";
import type { ToolResultPart } from "ai";

import { nonEmptyString, record, stringValue } from "./_wire.ts";

/** Result of a tool call in AI SDK form. */
export type ToolOutput = ToolResultPart["output"];

/** Text or file content, valid in a user message and in a tool result. */
export type ContentPart = Extract<
  Extract<ToolOutput, { type: "content" }>["value"][number],
  { type: "text" | "file" }
>;

/** Result text for a tool call the client's history never answered. */
export const UNRECORDED_TOOL_RESULT = "No result was recorded for this tool call.";

/**
 * Decode message content. Text-only content becomes one string, joined with
 * `separator`; content with files becomes parts. Reasoning, encrypted content
 * and unknown part types are left out. A record that is not a content part,
 * such as a structured tool output, becomes JSON text.
 */
export function decodeContent(value: unknown, separator = ""): string | ContentPart[] {
  if (typeof value === "string") return value;
  if (value === undefined || value === null) return "";
  if (!Array.isArray(value)) {
    const isPart = isRecord(value) && value.type !== undefined && decodePart(value) !== undefined;
    return isPart ? decodeContent([value]) : JSON.stringify(value);
  }
  const parts = value
    .flatMap((part) => decodePart(part) ?? [])
    .filter((part) => part.type === "file" || part.text !== "");
  return parts.some((part) => part.type === "file") ? parts : joinText(parts, separator);
}

/** The text of message content, without its files. */
export function decodeText(value: unknown): string {
  const content = decodeContent(value);
  return typeof content === "string" ? content : joinText(content, "");
}

/** Decode a tool result. `failed` marks text the client reported as an error. */
export function decodeToolOutput(value: unknown, failed = false): ToolOutput {
  const content = decodeContent(value);
  if (typeof content !== "string") return { type: "content", value: content };
  return { type: failed ? "error-text" : "text", value: content };
}

function joinText(parts: readonly ContentPart[], separator: string): string {
  return parts.flatMap((part) => (part.type === "text" ? [part.text] : [])).join(separator);
}

/** One content part in AI SDK form; undefined for a type or shape that is not text or a file. */
function decodePart(part: unknown): ContentPart | undefined {
  if (typeof part === "string") return textPart(part);
  if (!isRecord(part)) return undefined;
  switch (part.type) {
    case undefined:
    case "text":
    case "input_text":
    case "output_text":
      return textPart(part.text);
    case "refusal":
      return textPart(part.refusal);
    case "input_image":
      return filePart(part.image_url, "image", { detail: part.detail });
    case "image_url": {
      const image = isRecord(part.image_url) ? part.image_url : { url: part.image_url };
      return filePart(image.url, "image", { detail: image.detail });
    }
    case "input_file":
      return filePart(part.file_data ?? part.file_url, PDF, { filename: part.filename });
    case "file":
      return isRecord(part.file)
        ? filePart(part.file.file_data, PDF, { filename: part.file.filename })
        : undefined;
    case "input_audio": {
      const { data, format } = record(part.input_audio);
      const subtype = format === "mp3" ? "mpeg" : (nonEmptyString(format) ?? "wav");
      return filePart(dataUrl(`audio/${subtype}`, data), "audio");
    }
    case "image":
      return isRecord(part.source) ? filePart(sourceUrl(part.source), "image") : undefined;
    case "document": {
      if (!isRecord(part.source)) return undefined;
      const { type, data, content } = part.source;
      if (type === "text") return textPart(data);
      if (type === "content") return textPart(decodeText(content));
      return filePart(sourceUrl(part.source), PDF, { filename: part.title });
    }
    default:
      return undefined;
  }
}

/** Media type assumed for a linked document, which its URL does not state. */
const PDF = "application/pdf";

function textPart(text: unknown): ContentPart | undefined {
  return typeof text === "string" ? { type: "text", text } : undefined;
}

/**
 * A file from a base64 `data:` URL or a web link. A provider file id, local
 * path or other reference means nothing to another provider, so it becomes a
 * note that tells the model something is missing.
 */
function filePart(
  reference: unknown,
  linkedMediaType: string,
  options: { readonly filename?: unknown; readonly detail?: unknown } = {},
): ContentPart {
  const filename = nonEmptyString(options.filename);
  const imageDetail = nonEmptyString(options.detail);
  const url = stringValue(reference) ?? "";
  const file = inlineFile(url) ?? linkedFile(url, linkedMediaType);
  if (!file) {
    const name = filename ?? (linkedMediaType === "image" ? "an image" : "a file");
    return {
      type: "text",
      text: `[Attachment omitted: ${name} was not sent as inline data or a web link]`,
    };
  }
  return {
    type: "file",
    ...file,
    ...(filename ? { filename } : {}),
    ...(imageDetail ? { providerOptions: { openai: { imageDetail } } } : {}),
  };
}

type FileSource = Pick<Extract<ContentPart, { type: "file" }>, "data" | "mediaType">;

function inlineFile(url: string): FileSource | undefined {
  if (!url.startsWith("data:")) return undefined;
  // Split at the comma; a pattern over the payload would scan megabytes of base64.
  const comma = url.indexOf(",");
  if (comma < 0) return undefined;
  const [mediaType, ...parameters] = url.slice("data:".length, comma).split(";");
  return mediaType && parameters.at(-1) === "base64"
    ? { data: { type: "data", data: url.slice(comma + 1) }, mediaType }
    : undefined;
}

function linkedFile(url: string, mediaType: string): FileSource | undefined {
  return /^https?:\/\//i.test(url) && URL.canParse(url)
    ? { data: { type: "url", url: new URL(url) }, mediaType }
    : undefined;
}

/** The URL of an Anthropic image or document source; a file id has none. */
function sourceUrl(source: Readonly<Record<string, unknown>>): unknown {
  return source.type === "base64" ? dataUrl(source.media_type, source.data) : source.url;
}

function dataUrl(mediaType: unknown, data: unknown): string | undefined {
  return nonEmptyString(data) && `data:${String(mediaType)};base64,${String(data)}`;
}
