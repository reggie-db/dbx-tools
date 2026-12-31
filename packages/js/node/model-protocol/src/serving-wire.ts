/**
 * Framework-neutral repairs for OpenAI Chat traffic sent through Databricks
 * Model Serving.
 *
 * @module
 */

import { parseRecord, trimToNull } from "@dbx-tools/shared-core";
import {
  type ChatMessage,
  type ChatRole,
  stripUnsupportedChatFields,
  chatContentParts,
  chatContentToText,
} from "@dbx-tools/shared-model";

/** Chat message plus provider reasoning fields emitted by Databricks models. */
export interface ServingChatMessage extends ChatMessage {
  role: ChatRole | "reasoning";
  reasoning?: unknown;
  reasoning_content?: unknown;
}

/** Prepared fetch arguments and the sanitized request body. */
export interface RewrittenServingRequest {
  input: Parameters<typeof fetch>[0];
  init: Parameters<typeof fetch>[1];
  body: string;
}

const REASONING_PART_TYPES: ReadonlySet<string> = new Set([
  "reasoning",
  "thinking",
  "redacted_thinking",
]);

const GEMINI_UNSUPPORTED_SCHEMA_FIELDS: ReadonlySet<string> = new Set([
  "$schema",
  "x-optional",
  "readOnly",
  "appkitTool",
]);

const JSON_SCHEMA_MAP_FIELDS: ReadonlySet<string> = new Set([
  "$defs",
  "definitions",
  "dependentSchemas",
  "patternProperties",
  "properties",
]);

/** Sanitize a serialized Chat Completions request when provider quirks require it. */
export function rewriteServingBody(body: string, configuredModelId?: string): string {
  const parsed = parseRecord(body);
  if (!parsed) return body;
  let changed = stripUnsupportedChatFields(parsed).length > 0;
  const model = trimToNull(parsed.model) ?? trimToNull(configuredModelId);
  if (model && isGeminiModel(model)) changed = sanitizeGeminiToolSchemas(parsed) || changed;
  if (Array.isArray(parsed.messages)) {
    const messages = parsed.messages as ServingChatMessage[];
    const stripped = stripReasoningFromServingMessages(messages);
    const repaired = repairAssistantPrefill(messages);
    changed = changed || stripped || repaired;
  }
  return changed ? JSON.stringify(parsed) : body;
}

/** Read and sanitize a Chat Completions request without retaining stale byte headers. */
export async function rewriteServingRequest(
  input: Parameters<typeof fetch>[0],
  init?: Parameters<typeof fetch>[1],
  configuredModelId?: string,
): Promise<RewrittenServingRequest> {
  const request =
    input instanceof Request
      ? new Request(input, init)
      : new Request(input instanceof URL ? input.href : input, init);
  const body = await request.clone().text();
  const rewritten = rewriteServingBody(body, configuredModelId);
  if (rewritten === body) return { input, init, body };
  const headers = new Headers(request.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  return {
    input: new Request(request, { body: rewritten, headers }),
    init: undefined,
    body: rewritten,
  };
}

function isGeminiModel(model: string): boolean {
  return /(?:^|[./_-])gemini(?:[./_-]|$)/i.test(model);
}

function sanitizeGeminiToolSchemas(request: Record<string, unknown>): boolean {
  if (!Array.isArray(request.tools)) return false;
  let changed = false;
  for (const tool of request.tools) {
    if (!tool || typeof tool !== "object" || Array.isArray(tool)) continue;
    const definition = (tool as Record<string, unknown>).function;
    if (!definition || typeof definition !== "object" || Array.isArray(definition)) continue;
    const parameters = (definition as Record<string, unknown>).parameters;
    if (!parameters || typeof parameters !== "object" || Array.isArray(parameters)) continue;
    changed = stripSchemaFields(parameters) || changed;
    changed = relaxGeminiRefLoops(parameters as Record<string, unknown>) || changed;
  }
  return changed;
}

/**
 * Copy of a Responses request whose function tool schemas Gemini accepts:
 * top-level functions and namespace members get the same field stripping as
 * Chat tools, and their recursive references are relaxed; see
 * {@link relaxGeminiRefLoops}. Returns `body` when nothing changes.
 */
export function sanitizeGeminiResponsesTools(
  body: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  if (!Array.isArray(body.tools) || !JSON.stringify(body.tools).includes('"parameters"')) {
    return body;
  }
  const tools = structuredClone(body.tools) as unknown[];
  let changed = false;
  const sanitize = (tool: unknown) => {
    if (!tool || typeof tool !== "object" || Array.isArray(tool)) return;
    const parameters = (tool as Record<string, unknown>).parameters;
    if (!parameters || typeof parameters !== "object" || Array.isArray(parameters)) return;
    changed = stripSchemaFields(parameters) || changed;
    changed = relaxGeminiRefLoops(parameters as Record<string, unknown>) || changed;
  };
  for (const tool of tools) {
    sanitize(tool);
    const members = (tool as { tools?: unknown } | null)?.tools;
    if (Array.isArray(members)) members.forEach(sanitize);
  }
  return changed ? { ...body, tools } : body;
}

/**
 * Gemini accepts a recursive schema only when the loop passes through an
 * optional field, a nullable value or an array that may be empty. Make each
 * required field that leads back into a recursive definition optional, and
 * drop `minItems` from arrays whose items do, so a loop of required fields
 * (such as a message filter's `and`, `or` and `not`) is accepted. Other
 * fields keep their constraints. Returns true when the schema changed.
 */
export function relaxGeminiRefLoops(schema: Record<string, unknown>): boolean {
  const definitions = new Map<string, unknown>();
  for (const key of ["$defs", "definitions"] as const) {
    const defs = schema[key];
    if (!defs || typeof defs !== "object" || Array.isArray(defs)) continue;
    for (const [name, definition] of Object.entries(defs)) {
      definitions.set(`#/${key}/${name}`, definition);
    }
  }
  if (definitions.size === 0) return false;
  const recursive = new Set(
    [...definitions.keys()].filter((ref) => {
      const seen = new Set<string>();
      const pending = [...schemaRefs(definitions.get(ref))];
      while (pending.length > 0) {
        const next = pending.pop()!;
        if (next === ref) return true;
        if (seen.has(next)) continue;
        seen.add(next);
        pending.push(...schemaRefs(definitions.get(next)));
      }
      return false;
    }),
  );
  if (recursive.size === 0) return false;
  const loops = (node: unknown) => [...schemaRefs(node)].some((ref) => recursive.has(ref));
  let changed = false;
  const visit = (node: unknown) => {
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    if (!node || typeof node !== "object") return;
    const record = node as Record<string, unknown>;
    const properties = record.properties;
    if (Array.isArray(record.required) && properties && typeof properties === "object") {
      const required = record.required.filter(
        (name) =>
          !(typeof name === "string" && loops((properties as Record<string, unknown>)[name])),
      );
      if (required.length !== record.required.length) {
        if (required.length > 0) record.required = required;
        else delete record.required;
        changed = true;
      }
    }
    if (typeof record.minItems === "number" && record.minItems > 0 && loops(record.items)) {
      delete record.minItems;
      changed = true;
    }
    Object.values(record).forEach(visit);
  };
  visit(schema);
  return changed;
}

/** Every local `$ref` target in a schema subtree. */
function schemaRefs(node: unknown, refs = new Set<string>()): Set<string> {
  if (Array.isArray(node)) {
    for (const item of node) schemaRefs(item, refs);
  } else if (node && typeof node === "object") {
    for (const [key, value] of Object.entries(node)) {
      if (key === "$ref" && typeof value === "string") refs.add(value);
      else schemaRefs(value, refs);
    }
  }
  return refs;
}

function stripSchemaFields(value: object, preserveKeys = false): boolean {
  let changed = false;
  if (Array.isArray(value)) {
    for (const item of value) {
      if (item && typeof item === "object") changed = stripSchemaFields(item) || changed;
    }
    return changed;
  }
  const record = value as Record<string, unknown>;
  for (const [key, child] of Object.entries(record)) {
    if (!preserveKeys && GEMINI_UNSUPPORTED_SCHEMA_FIELDS.has(key)) {
      delete record[key];
      changed = true;
      continue;
    }
    if (child && typeof child === "object") {
      changed =
        stripSchemaFields(child, preserveKeys ? false : JSON_SCHEMA_MAP_FIELDS.has(key)) || changed;
    }
  }
  return changed;
}

/** Remove provider reasoning blocks that cannot be replayed safely. */
export function stripReasoningFromServingMessages(messages: ServingChatMessage[]): boolean {
  let changed = false;
  for (let index = messages.length - 1; index >= 0; index--) {
    const message = messages[index];
    if (!message) continue;
    if (message.role === "reasoning") {
      messages.splice(index, 1);
      changed = true;
      continue;
    }
    if (message.reasoning !== undefined) {
      delete message.reasoning;
      changed = true;
    }
    if (message.reasoning_content !== undefined) {
      delete message.reasoning_content;
      changed = true;
    }
    const parts = chatContentParts(message.content);
    if (!parts) continue;
    const filtered = parts.filter((part) => {
      const type = part?.type;
      if (typeof type !== "string" || !REASONING_PART_TYPES.has(type)) return true;
      changed = true;
      return false;
    });
    if (filtered.length !== parts.length) message.content = filtered;
    const hasToolCalls = Array.isArray(message.tool_calls) && message.tool_calls.length > 0;
    if (message.role === "assistant" && !hasToolCalls && isEmptyServingContent(message.content)) {
      messages.splice(index, 1);
      changed = true;
    }
  }
  return changed;
}

/** Fold a trailing assistant prefill back into its preceding tool-call turn. */
export function repairAssistantPrefill(messages: ServingChatMessage[]): boolean {
  if (messages.length < 2) return false;
  const last = messages[messages.length - 1];
  if (!last || last.role !== "assistant" || (last.tool_calls && last.tool_calls.length > 0)) {
    return false;
  }
  let index = messages.length - 2;
  while (index >= 0 && messages[index]?.role === "tool") index--;
  const opener = messages[index];
  if (
    !opener ||
    opener.role !== "assistant" ||
    !opener.tool_calls ||
    opener.tool_calls.length === 0
  ) {
    return false;
  }
  opener.content = [
    trimToNull(textFromServingContent(opener.content)),
    trimToNull(textFromServingContent(last.content)),
  ]
    .filter((value): value is string => value !== null)
    .join("\n\n");
  messages.pop();
  return true;
}

/** Normalize array-valued content in a non-streaming Chat Completions response. */
export function rewriteServingResponseBody(body: string): string {
  const parsed = parseRecord(body);
  if (!parsed) return body;
  return flattenChoiceMessageContent(parsed) ? JSON.stringify(parsed) : body;
}

/** Normalize array-valued content in an SSE stream without buffering the stream. */
export function rewriteServingResponseStream(
  body: ReadableStream<Uint8Array>,
): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = "";
  return body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        buffer += decoder.decode(chunk, { stream: true });
        let newline = buffer.indexOf("\n");
        while (newline >= 0) {
          const line = buffer.slice(0, newline + 1);
          buffer = buffer.slice(newline + 1);
          controller.enqueue(encoder.encode(rewriteServingResponseStreamLine(line)));
          newline = buffer.indexOf("\n");
        }
      },
      flush(controller) {
        buffer += decoder.decode();
        if (buffer) controller.enqueue(encoder.encode(rewriteServingResponseStreamLine(buffer)));
      },
    }),
  );
}

/** Materialize an empty Anthropic tool input for stream consumers that rebuild it from deltas. */
export function repairAnthropicResponseStream(
  body: ReadableStream<Uint8Array>,
): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  const tools = new Map<number, { pending?: string; receivedInput: boolean }>();
  let buffer = "";

  const rewriteEmptyInput = (frame: string): string =>
    frame
      .split(/(?<=\n)/)
      .map((line) => {
        const match = /^(data:\s*)(.*?)(\r?\n)?$/.exec(line);
        if (!match) return line;
        const event = parseRecord(match[2]);
        if (
          event?.type !== "content_block_delta" ||
          !event.delta ||
          typeof event.delta !== "object"
        ) {
          return line;
        }
        return `${match[1]}${JSON.stringify({
          ...event,
          delta: { ...(event.delta as Record<string, unknown>), partial_json: "{}" },
        })}${match[3] ?? ""}`;
      })
      .join("");

  const processFrame = (frame: string): string[] => {
    const data = frame
      .split(/\r?\n/)
      .find((line) => line.startsWith("data:"))
      ?.replace(/^data:\s*/, "");
    const event = data ? parseRecord(data) : undefined;
    const index = typeof event?.index === "number" ? event.index : undefined;
    if (
      event?.type === "content_block_start" &&
      index !== undefined &&
      event.content_block &&
      typeof event.content_block === "object"
    ) {
      const block = event.content_block as Record<string, unknown>;
      if (
        block.type === "tool_use" &&
        block.input &&
        typeof block.input === "object" &&
        Object.keys(block.input as Record<string, unknown>).length === 0
      ) {
        tools.set(index, { receivedInput: false });
      }
      return [frame];
    }
    if (
      event?.type === "content_block_delta" &&
      index !== undefined &&
      event.delta &&
      typeof event.delta === "object"
    ) {
      const tool = tools.get(index);
      const delta = event.delta as Record<string, unknown>;
      if (tool && delta.type === "input_json_delta") {
        if (delta.partial_json === "") {
          tool.pending = frame;
          return [];
        }
        tool.receivedInput = true;
        tool.pending = undefined;
      }
      return [frame];
    }
    if (event?.type === "content_block_stop" && index !== undefined) {
      const tool = tools.get(index);
      tools.delete(index);
      return tool?.pending && !tool.receivedInput
        ? [rewriteEmptyInput(tool.pending), frame]
        : [frame];
    }
    return [frame];
  };

  return body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        buffer += decoder.decode(chunk, { stream: true });
        let separator = /\r?\n\r?\n/.exec(buffer);
        while (separator?.index !== undefined) {
          const end = separator.index + separator[0].length;
          const frame = buffer.slice(0, end);
          buffer = buffer.slice(end);
          for (const output of processFrame(frame)) controller.enqueue(encoder.encode(output));
          separator = /\r?\n\r?\n/.exec(buffer);
        }
      },
      flush(controller) {
        buffer += decoder.decode();
        if (buffer) controller.enqueue(encoder.encode(buffer));
      },
    }),
  );
}

/**
 * Idle time after finished output before a missing terminal is reported. Upstreams normally send
 * `response.completed` within milliseconds of the last item, so this only flags egregious stalls.
 */
const RESPONSES_AWAITING_TERMINAL_MS = 15_000;

/** Observation published when a Responses stream's output looks finished but no terminal follows. */
export interface ResponsesAwaitingTerminalEvent {
  /** `type` of the last output item, such as `message` or `function_call`. */
  readonly lastOutputItemType: string;
  /** Milliseconds since the last upstream data frame. */
  readonly idleMs: number;
}

/** Options for {@link repairResponsesResponseStream}. */
export interface RepairResponsesStreamOptions {
  /**
   * Called at most once per stream when every announced output item has finished, the last item
   * can end the response, and no upstream terminal event arrives within
   * {@link RepairResponsesStreamOptions.awaitingTerminalAfterMs}. The stream stays open.
   */
  readonly onAwaitingTerminal?: (event: ResponsesAwaitingTerminalEvent) => void;
  /** Idle time before {@link RepairResponsesStreamOptions.onAwaitingTerminal} fires; default 15000. */
  readonly awaitingTerminalAfterMs?: number;
}

/**
 * Output items the upstream runs or continues past without client input.
 * After one of these the model keeps generating, often after a silent pause,
 * so a response must never be completed on one.
 */
const RESPONSES_CONTINUING_ITEM_TYPES = new Set([
  "reasoning",
  "web_search_call",
  "file_search_call",
  "code_interpreter_call",
  "image_generation_call",
  "mcp_call",
  "mcp_list_tools",
]);

/** Whether a Responses output item can be the last item of a finished response. */
function canEndResponse(item: Record<string, unknown> | undefined): boolean {
  if (!item || typeof item.type !== "string") return false;
  if (item.type === "message") return item.phase !== "commentary";
  return !RESPONSES_CONTINUING_ITEM_TYPES.has(item.type);
}

/**
 * Repair Responses streams whose upstream omits the terminal event.
 *
 * Forwarding a real terminal event ends the stream without waiting for the upstream socket. The
 * stream is never closed on a timer: an idle stream whose output looks finished only reports
 * {@link RepairResponsesStreamOptions.onAwaitingTerminal}. When the upstream body ends without a
 * terminal, `response.completed` is appended only if the last item can end the response (a final
 * message or a client-executed call). After reasoning, a commentary message, or a hosted tool
 * call nothing is invented, so the client sees an interrupted stream and can retry instead of
 * ending its turn.
 */
export function repairResponsesResponseStream(
  body: ReadableStream<Uint8Array>,
  options: RepairResponsesStreamOptions = {},
): ReadableStream<Uint8Array> {
  const awaitingTerminalAfterMs = options.awaitingTerminalAfterMs ?? RESPONSES_AWAITING_TERMINAL_MS;
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  const added = new Set<string>();
  const done = new Set<string>();
  const finalTextDone = new Set<string>();
  const output = new Map<number, Record<string, unknown>>();
  let buffer = "";
  let created: Record<string, unknown> | undefined;
  let terminal = false;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  let awaitingTerminalReported = false;
  let sequenceNumber = -1;
  let frameSeparator = "";

  const lastOutputItem = (): Record<string, unknown> | undefined => {
    let lastIndex = -1;
    for (const index of output.keys()) lastIndex = Math.max(lastIndex, index);
    return output.get(lastIndex);
  };

  const allOutputFinished = (): boolean =>
    added.size > 0 &&
    canEndResponse(lastOutputItem()) &&
    [...added].every((itemId) => {
      if (done.has(itemId)) return true;
      const item = [...output.values()].find((candidate) => candidate.id === itemId);
      return item?.type === "message" && item.phase === "final_answer" && finalTextDone.has(itemId);
    });

  const completionEvent = (): Record<string, unknown> | undefined => {
    if (terminal || !created || !allOutputFinished()) return undefined;
    const response = {
      ...created,
      status: "completed",
      completed_at: Math.floor(Date.now() / 1000),
      error: null,
      incomplete_details: null,
      output: [...output.entries()].sort(([left], [right]) => left - right).map(([, item]) => item),
    };
    return {
      type: "response.completed",
      response,
      sequence_number: sequenceNumber + 1,
    };
  };

  const emitCompletion = (controller: TransformStreamDefaultController<Uint8Array>): void => {
    const event = completionEvent();
    if (!event) return;
    terminal = true;
    controller.enqueue(encoder.encode(`${frameSeparator}data: ${JSON.stringify(event)}\n\n`));
  };

  const clearIdleTimer = (): void => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = undefined;
  };

  const watchForMissingTerminal = (): void => {
    clearIdleTimer();
    const report = options.onAwaitingTerminal;
    if (!report || awaitingTerminalReported || !completionEvent()) return;
    const lastOutputItemType = String(lastOutputItem()?.type);
    idleTimer = setTimeout(() => {
      idleTimer = undefined;
      if (terminal || awaitingTerminalReported) return;
      awaitingTerminalReported = true;
      try {
        report({ lastOutputItemType, idleMs: awaitingTerminalAfterMs });
      } catch {
        // Observers never affect the forwarded stream.
      }
    }, awaitingTerminalAfterMs);
    idleTimer.unref?.();
  };

  const observe = (line: string): void => {
    const content = line.replace(/\r?\n$/, "");
    const match = /^data:\s*(.*)$/.exec(content);
    if (!match || match[1] === "[DONE]") return;
    const event = parseRecord(match[1]);
    if (!event || typeof event.type !== "string") return;
    if (typeof event.sequence_number === "number") {
      sequenceNumber = Math.max(sequenceNumber, event.sequence_number);
    }
    if (event.type === "response.created" && event.response && typeof event.response === "object") {
      created = event.response as Record<string, unknown>;
      return;
    }
    if (
      event.type === "response.completed" ||
      event.type === "response.failed" ||
      event.type === "response.incomplete" ||
      event.type === "error"
    ) {
      terminal = true;
      clearIdleTimer();
      return;
    }
    if (
      event.type === "response.output_item.added" &&
      event.item &&
      typeof event.item === "object"
    ) {
      const item = event.item as Record<string, unknown>;
      const id = item.id;
      if (typeof id === "string") added.add(id);
      if (typeof event.output_index === "number") output.set(event.output_index, item);
      return;
    }
    if (event.type === "response.output_text.done" && typeof event.item_id === "string") {
      finalTextDone.add(event.item_id);
      if (typeof event.output_index === "number") {
        const item = output.get(event.output_index);
        if (item?.id === event.item_id) {
          const content = Array.isArray(item.content) ? [...item.content] : [];
          const contentIndex =
            typeof event.content_index === "number" ? event.content_index : content.length;
          content[contentIndex] = {
            type: "output_text",
            text: typeof event.text === "string" ? event.text : "",
            annotations: [],
          };
          output.set(event.output_index, { ...item, status: "completed", content });
        }
      }
      return;
    }
    if (
      event.type === "response.output_item.done" &&
      event.item &&
      typeof event.item === "object"
    ) {
      const item = event.item as Record<string, unknown>;
      if (typeof item.id === "string") done.add(item.id);
      if (typeof event.output_index === "number") output.set(event.output_index, item);
    }
  };

  const forward = (
    line: string,
    controller: TransformStreamDefaultController<Uint8Array>,
  ): boolean => {
    const wasTerminal = terminal;
    observe(line);
    frameSeparator = line === "\n" || line === "\r\n" ? "" : line.endsWith("\n") ? "\n" : "\n\n";
    controller.enqueue(encoder.encode(line));
    if (!wasTerminal && terminal && /^data:/u.test(line)) {
      controller.enqueue(encoder.encode(line.endsWith("\n") ? "\n" : "\n\n"));
      controller.terminate();
      return true;
    }
    if (/^data:/u.test(line)) watchForMissingTerminal();
    return false;
  };

  const transform = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      buffer += decoder.decode(chunk, { stream: true });
      let newline = buffer.indexOf("\n");
      while (newline >= 0) {
        const line = buffer.slice(0, newline + 1);
        buffer = buffer.slice(newline + 1);
        if (forward(line, controller)) {
          buffer = "";
          return;
        }
        newline = buffer.indexOf("\n");
      }
    },
    flush(controller) {
      clearIdleTimer();
      buffer += decoder.decode();
      if (buffer && forward(buffer, controller)) return;
      clearIdleTimer();
      emitCompletion(controller);
    },
  });
  // TransformStream has no cancel hook. Native pipeTo settles on downstream
  // cancellation, upstream errors, and normal EOF, so every exit clears diagnostics.
  void body
    .pipeTo(transform.writable)
    .catch(() => undefined)
    .finally(clearIdleTimer);
  return transform.readable;
}

/** Flatten Chat Completions `choices[].message.content` arrays to strings. */
export function flattenChoiceMessageContent(payload: Record<string, unknown>): boolean {
  return flattenChoiceContent(payload, "message");
}

/** Flatten Chat Completions `choices[].delta.content` arrays to strings. */
export function flattenChoiceDeltaContent(payload: Record<string, unknown>): boolean {
  return flattenChoiceContent(payload, "delta");
}

function rewriteServingResponseStreamLine(line: string): string {
  const lineEnding = line.endsWith("\r\n") ? "\r\n" : line.endsWith("\n") ? "\n" : "";
  const content = lineEnding ? line.slice(0, -lineEnding.length) : line;
  const match = /^(data:\s*)(.*)$/.exec(content);
  if (!match) return line;
  const payload = (match[2] ?? "").trim();
  if (payload === "[DONE]") return line;
  if (payload === "null" || payload === ": keepalive") return "";
  const parsed = parseRecord(payload);
  if (!parsed || !flattenChoiceDeltaContent(parsed)) return line;
  return `${match[1]}${JSON.stringify(parsed)}${lineEnding}`;
}

function flattenChoiceContent(
  payload: Record<string, unknown>,
  field: "message" | "delta",
): boolean {
  if (!Array.isArray(payload.choices)) return false;
  let changed = false;
  for (const choice of payload.choices) {
    if (!choice || typeof choice !== "object") continue;
    const container = (choice as Record<string, unknown>)[field];
    if (!container || typeof container !== "object") continue;
    const target = container as {
      content?: unknown;
      reasoning?: unknown;
      reasoning_content?: unknown;
    };
    const parts = chatContentParts(target.content);
    if (!parts) continue;
    const reasoning = reasoningContent(parts);
    if (reasoning && !nonEmptyText(target.reasoning) && !nonEmptyText(target.reasoning_content)) {
      target.reasoning_content = reasoning;
    }
    target.content = chatContentToText(parts, { types: ["text"] });
    changed = true;
  }
  return changed;
}

function reasoningContent(parts: readonly Record<string, unknown>[]): string {
  return parts
    .flatMap((part) => {
      if (!REASONING_PART_TYPES.has(String(part.type))) return [];
      const direct = nonEmptyText(part.text);
      if (direct) return [direct];
      const nested = part.summary ?? part.thinking;
      if (typeof nested === "string") return [nested];
      if (!Array.isArray(nested)) return [];
      return nested.flatMap((entry) => {
        if (!entry || typeof entry !== "object") return [];
        const text = nonEmptyText((entry as Record<string, unknown>).text);
        return text ? [text] : [];
      });
    })
    .join("");
}

function nonEmptyText(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function textFromServingContent(content: ServingChatMessage["content"]): string {
  return chatContentToText(content, { separator: "\n\n", types: ["text"] });
}

function isEmptyServingContent(content: ServingChatMessage["content"]): boolean {
  if (content === undefined) return true;
  if (typeof content === "string") return content.trim().length === 0;
  const parts = chatContentParts(content);
  if (!parts) return true;
  return parts.every((part) => {
    if (part?.type === "text") {
      return typeof part.text !== "string" || part.text.trim().length === 0;
    }
    return false;
  });
}
