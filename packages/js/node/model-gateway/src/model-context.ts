/**
 * Forgiving model-context normalization for routing and suggestion generation.
 *
 * @module
 */

import { isRecord, parse } from "@dbx-tools/shared-core";
import {
  convertToModelMessages,
  modelMessageSchema,
  pruneMessages,
  safeValidateUIMessages,
  type ModelMessage,
} from "ai";
import { Tiktoken } from "js-tiktoken/lite";
import o200kBase from "js-tiktoken/ranks/o200k_base";

const CONTEXT_ENCODING = new Tiktoken(o200kBase);
const DEFAULT_TOKEN_LIMIT = 4_096;

/** One useful conversational event retained from arbitrary caller input. */
export interface ModelContextEvent {
  readonly role: "assistant" | "system" | "tool" | "user";
  readonly text: string;
}

/** Controls for converting arbitrary values into bounded model context. */
export interface NormalizeModelContextOptions {
  /** Maximum retained tokens. Defaults to 4096. */
  readonly tokenLimit?: number;
  /** Remove reasoning, tool calls/results, metadata, and other non-conversational noise. */
  readonly removeNonUsefulMessages?: boolean;
  /** Preserve keys, numbers, and booleans in arbitrary JSON evidence while removing credential fields. */
  readonly preserveStructuredData?: boolean;
}

/** Bounded context plus logical-turn metadata used by model routers. */
export interface NormalizedModelContext {
  readonly continuation: boolean;
  readonly events: readonly ModelContextEvent[];
  readonly logicalTurn: string;
  readonly task: string;
  readonly tokenCount: number;
}

/**
 * Normalize strings, JSON, AI SDK messages, Responses input, and task-shaped objects.
 *
 * AI SDK UI/model message parsing is preferred. The fallback handles external wire
 * shapes and arbitrary JSON without retaining credentials, metadata, or tool arguments.
 */
export async function normalizeModelContext(
  input: unknown,
  options: NormalizeModelContextOptions = {},
): Promise<NormalizedModelContext> {
  const tokenLimit = Math.max(0, options.tokenLimit ?? DEFAULT_TOKEN_LIMIT);
  const removeNonUsefulMessages = options.removeNonUsefulMessages ?? true;
  const normalized = parseJsonString(input);
  if (options.preserveStructuredData && normalized !== null && typeof normalized === "object") {
    const text = JSON.stringify(normalized, (key, value: unknown) =>
      IGNORED_KEYS.has(key.toLowerCase()) ? undefined : value,
    );
    return contextFromTask(text ?? "", tokenLimit);
  }
  const conversation = conversationValue(normalized);
  const sdkMessages = await aiSdkModelMessages(conversation);
  const events = sdkMessages
    ? modelMessageEvents(sdkMessages, removeNonUsefulMessages)
    : conversationEvents(conversation, removeNonUsefulMessages);
  const rawEvents = conversationEvents(conversation, false);
  const stateEvents = rawEvents.length > 0 ? rawEvents : events;
  if (events.length > 0) return contextFromEvents(events, tokenLimit, stateEvents);

  const values = collectTaskStrings(normalized);
  return contextFromTask(values.join("\n"), tokenLimit);
}

function contextFromTask(text: string, tokenLimit: number): NormalizedModelContext {
  const task = truncateModelText(text, tokenLimit, "start");
  return {
    task,
    logicalTurn: task,
    continuation: false,
    events: task ? [{ role: "user", text: task }] : [],
    tokenCount: countModelTokens(task),
  };
}

async function aiSdkModelMessages(input: unknown): Promise<ModelMessage[] | undefined> {
  if (!Array.isArray(input) || input.length === 0) return undefined;
  const modelMessages = input.map((value) => modelMessageSchema.safeParse(value));
  if (modelMessages.every((result) => result.success)) {
    return modelMessages.map((result) => result.data);
  }

  return uiModelMessages(input);
}

/**
 * Convert the AI SDK UI messages of a chat request to model messages.
 *
 * UI messages keep their text in `parts`, so a decoder for another protocol reads them as empty.
 * Returns `undefined` for a body in any other shape.
 */
export async function uiModelMessages(input: unknown): Promise<ModelMessage[] | undefined> {
  const messages = conversationValue(input);
  if (!Array.isArray(messages) || messages.length === 0) return undefined;
  const uiMessages = await safeValidateUIMessages({ messages });
  if (!uiMessages.success) return undefined;
  try {
    return await convertToModelMessages(uiMessages.data, { ignoreIncompleteToolCalls: true });
  } catch {
    return undefined;
  }
}

function modelMessageEvents(
  messages: ModelMessage[],
  removeNonUsefulMessages: boolean,
): ModelContextEvent[] {
  const useful = removeNonUsefulMessages
    ? pruneMessages({ messages, reasoning: "all", toolCalls: "all" })
    : messages;
  return useful.flatMap((message) => {
    const role = message.role;
    if (role === "tool" && removeNonUsefulMessages) return [];
    const text = modelContentText(message.content, removeNonUsefulMessages);
    return text ? [{ role, text }] : [];
  });
}

function modelContentText(value: unknown, removeNonUsefulMessages: boolean): string {
  if (typeof value === "string") return value.trim();
  if (!Array.isArray(value)) return "";
  return value
    .flatMap((part) => {
      if (!isRecord(part)) return [];
      if (typeof part.text === "string") return [part.text.trim()];
      if (!removeNonUsefulMessages && typeof part.output === "string") return [part.output.trim()];
      return [];
    })
    .filter(Boolean)
    .join("\n");
}

function conversationValue(input: unknown): unknown {
  if (!isRecord(input)) return input;
  for (const key of ["messages", "input"] as const) {
    const value = input[key];
    if (Array.isArray(value)) return value;
    if (typeof value === "string" && value.trim()) return value;
  }
  return input;
}

function contextFromEvents(
  events: readonly ModelContextEvent[],
  tokenLimit: number,
  stateEvents: readonly ModelContextEvent[] = events,
): NormalizedModelContext {
  const latestUserIndex = lastEventIndex(events, "user");
  const taskEvent = latestUserIndex >= 0 ? events[latestUserIndex] : events.at(-1);
  const task = truncateModelText(taskEvent?.text ?? "", tokenLimit, "start");
  let remaining = Math.max(0, tokenLimit - countModelTokens(task));
  const context: string[] = [];
  for (
    let index = (taskEvent ? events.indexOf(taskEvent) : events.length) - 1;
    index >= 0;
    index -= 1
  ) {
    const event = events[index];
    if (!event || !event.text || event.role === "tool") continue;
    const value = `${event.role}: ${event.text}`;
    const retained = truncateModelText(value, remaining, "end");
    if (!retained) break;
    context.unshift(retained);
    remaining -= countModelTokens(retained);
  }
  const combined = [...context, task].filter(Boolean).join("\n");
  const stateLatestUserIndex = lastEventIndex(stateEvents, "user");
  const logicalEvents =
    stateLatestUserIndex >= 0 ? stateEvents.slice(0, stateLatestUserIndex + 1) : stateEvents;
  return {
    task: combined,
    logicalTurn: logicalEvents.map((event) => `${event.role}:${event.text}`).join("\n"),
    continuation:
      stateLatestUserIndex >= 0 &&
      stateEvents.slice(stateLatestUserIndex + 1).some((event) => event.role !== "system"),
    events,
    tokenCount: countModelTokens(combined),
  };
}

function conversationEvents(input: unknown, removeNonUsefulMessages: boolean): ModelContextEvent[] {
  if (typeof input === "string") return input.trim() ? [{ role: "user", text: input.trim() }] : [];
  if (Array.isArray(input)) {
    return input.flatMap((value) => messageEvent(value, removeNonUsefulMessages));
  }
  if (!isRecord(input)) return [];
  for (const key of ["messages", "input"] as const) {
    const value = input[key];
    if (typeof value === "string" && value.trim()) return [{ role: "user", text: value.trim() }];
    if (Array.isArray(value)) {
      const events = value.flatMap((item) => messageEvent(item, removeNonUsefulMessages));
      if (events.length > 0) return events;
    }
  }
  return [];
}

function messageEvent(value: unknown, removeNonUsefulMessages: boolean): ModelContextEvent[] {
  if (typeof value === "string") return value.trim() ? [{ role: "user", text: value.trim() }] : [];
  if (!isRecord(value)) return [];
  const role = messageRole(value);
  if (!role || (removeNonUsefulMessages && role === "tool")) return [];
  if (removeNonUsefulMessages && (value.type === "function_call" || value.type === "reasoning")) {
    return [];
  }
  const text = contentText(value.content ?? value.text ?? value.input_text ?? value.output_text);
  return text ? [{ role, text }] : [];
}

function messageRole(
  value: Readonly<Record<string, unknown>>,
): ModelContextEvent["role"] | undefined {
  if (value.role === "user" || value.role === "assistant" || value.role === "system") {
    return value.role;
  }
  if (
    value.role === "tool" ||
    value.type === "function_call_output" ||
    value.type === "tool_result"
  ) {
    return "tool";
  }
  if (value.type === "function_call" || value.type === "reasoning") return "assistant";
  if (value.type === "message" && value.role === undefined) return "user";
  return undefined;
}

function contentText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) return value.map(contentText).filter(Boolean).join("\n");
  if (!isRecord(value)) return "";
  for (const key of ["text", "input_text", "output_text", "content"] as const) {
    const text = contentText(value[key]);
    if (text) return text;
  }
  return "";
}

const TASK_KEYS = [
  "prompt",
  "task",
  "query",
  "question",
  "request",
  "description",
  "message",
  "text",
  "input",
] as const;
const IGNORED_KEYS = new Set([
  "api_key",
  "authorization",
  "arguments",
  "credentials",
  "headers",
  "metadata",
  "password",
  "provider_options",
  "raw_input",
  "secret",
  "token",
  "tool_calls",
  "tools",
]);

function collectTaskStrings(input: unknown): string[] {
  if (typeof input === "string") return input.trim() ? [input.trim()] : [];
  const preferred: string[] = [];
  if (isRecord(input)) {
    for (const key of TASK_KEYS) preferred.push(...stringLeaves(input[key], key, 0));
  }
  return preferred.length > 0 ? preferred.slice(0, 32) : stringLeaves(input, "", 0).slice(0, 32);
}

function stringLeaves(value: unknown, key: string, depth: number): string[] {
  if (depth > 6 || IGNORED_KEYS.has(key.toLowerCase())) return [];
  if (typeof value === "string") return value.trim() ? [value.trim()] : [];
  if (Array.isArray(value)) return value.flatMap((item) => stringLeaves(item, key, depth + 1));
  if (!isRecord(value)) return [];
  return Object.entries(value).flatMap(([childKey, child]) =>
    stringLeaves(child, childKey, depth + 1),
  );
}

function parseJsonString(input: unknown): unknown {
  if (typeof input !== "string") return input;
  const trimmed = input.trim();
  if (!trimmed || (!trimmed.startsWith("{") && !trimmed.startsWith("["))) return input;
  return parse(trimmed, input);
}

/** Count o200k_base tokens for model-routing and gateway request estimates. */
export function countModelTokens(text: string): number {
  return CONTEXT_ENCODING.encode(text, [], []).length;
}

/** Tokens counted for one attached file. Models charge for an image's size, not its base64 text. */
const FILE_TOKENS = 1_600;
/** Fields that hold a file in a client request or an AI SDK message. */
const FILE_FIELDS = new Set(["data", "file_data", "image_url", "url"]);
/** Inline files are longer than this. */
const MIN_INLINE_FILE_LENGTH = 1_024;

/**
 * Estimate the input tokens of a request body or a list of messages: four bytes
 * of JSON per token, with a flat count for each inline file.
 */
export function estimateContextTokens(input: unknown): number {
  let files = 0;
  const text = JSON.stringify(input, function (key, value: unknown) {
    // `value` has been through `toJSON`, which turns a Buffer into a list of numbers.
    if (!isInlineFile(key, this[key])) return value;
    files += 1;
    return "";
  });
  const bytes = new TextEncoder().encode(text).length;
  return Math.max(1, Math.ceil(bytes / 4) + files * FILE_TOKENS);
}

function isInlineFile(key: string, value: unknown): boolean {
  if (ArrayBuffer.isView(value)) return true;
  return (
    typeof value === "string" &&
    value.length > MIN_INLINE_FILE_LENGTH &&
    FILE_FIELDS.has(key) &&
    // A plain-text document is also sent as `data`, and the model reads all of it.
    (value.startsWith("data:") || /^[\w+/=-]+$/.test(value.slice(0, MIN_INLINE_FILE_LENGTH)))
  );
}

/** Retain one edge of text within an o200k_base token budget. */
export function truncateModelText(text: string, tokenLimit: number, edge: "start" | "end"): string {
  if (tokenLimit <= 0 || !text) return "";
  const tokens = CONTEXT_ENCODING.encode(text, [], []);
  if (tokens.length <= tokenLimit) return text;
  return CONTEXT_ENCODING.decode(
    edge === "start" ? tokens.slice(0, tokenLimit) : tokens.slice(-tokenLimit),
  );
}

function lastEventIndex(
  events: readonly ModelContextEvent[],
  role: ModelContextEvent["role"],
): number {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    if (events[index]?.role === role) return index;
  }
  return -1;
}
