/**
 * External OpenAI and Anthropic request decoders for AI SDK fallback routes.
 *
 * @module
 */

import { isRecord, parse, toStableKey } from "@dbx-tools/shared-core";
import {
  ReasoningEffortSchema,
  type ReasoningEffort,
  ClientProtocol,
} from "@dbx-tools/shared-model";
import { dynamicTool, jsonSchema, modelMessageSchema, type ModelMessage, type ToolSet } from "ai";

import { flattenNamespacedRequest, namespacedToolNames } from "./tool-namespaces.ts";

/** AI SDK call settings decoded from a gateway request. */
export interface DecodedGatewayRequest {
  /** Decoded conversation, shared by every decode of the same conversation; do not mutate. */
  readonly messages: readonly ModelMessage[];
  readonly tools: ToolSet;
  readonly maxOutputTokens?: number;
  readonly temperature?: number;
  readonly topP?: number;
  readonly reasoningEffort?: ReasoningEffort;
  /** Client `tool_choice` in AI SDK form; absent when the client left it to the model. */
  readonly toolChoice?: GatewayToolChoice;
  /** Tools the model may call this turn, from an `allowed_tools` choice. */
  readonly activeTools?: readonly string[];
}

/** AI SDK `toolChoice` values a gateway request can carry. */
export type GatewayToolChoice = "auto" | "none" | "required" | { type: "tool"; toolName: string };

/** Lossless request normalization performed before routing or translation. */
export interface DeduplicatedGatewayRequest {
  readonly body: Readonly<Record<string, unknown>>;
  readonly duplicateItems: number;
  readonly duplicateTools: number;
}

/** Remove exact repeated wire items only when the protocol supplies a stable identity. */
export function deduplicateGatewayRequest(
  protocol: ClientProtocol,
  body: Readonly<Record<string, unknown>>,
): DeduplicatedGatewayRequest {
  const tools = deduplicateExactValues(body.tools, () => "tool");
  const input =
    protocol === "openai-responses"
      ? deduplicateExactValues(body.input, responseItemIdentity)
      : { value: body.input, duplicates: 0 };
  if (tools.duplicates === 0 && input.duplicates === 0) {
    return { body, duplicateItems: 0, duplicateTools: 0 };
  }
  return {
    body: {
      ...body,
      ...(tools.duplicates > 0 ? { tools: tools.value } : {}),
      ...(input.duplicates > 0 ? { input: input.value } : {}),
    },
    duplicateItems: input.duplicates,
    duplicateTools: tools.duplicates,
  };
}

/** Result of {@link repairResponsesHistory}. */
export interface RepairedResponsesHistory {
  readonly body: Readonly<Record<string, unknown>>;
  /** Agent messages whose `encrypted_content` held readable text. */
  readonly readableAgentMessages: number;
  /** Tool calls that were given an output because the history had none. */
  readonly answeredCalls: number;
}

/**
 * Repair Codex subagent history that OpenAI's Responses API rejects.
 *
 * Codex puts a subagent's task in `encrypted_content` whether or not the parent
 * model encrypted it. A GPT backend returns ciphertext; Claude and Gemini
 * parents write readable text, which every backend then fails to decrypt. That
 * text becomes `input_text`, which any model can read. Ciphertext is unchanged.
 *
 * A subagent that inherits its parent's history also inherits the `spawn_agent`
 * call that created it, without an output. Each call with no output anywhere in
 * the input gets {@link UNRECORDED_TOOL_RESULT} once a later item that is not
 * itself a call shows the turn moved on. Trailing calls stay pending.
 */
export function repairResponsesHistory(
  protocol: ClientProtocol,
  body: Readonly<Record<string, unknown>>,
): RepairedResponsesHistory {
  const unchanged = { body, readableAgentMessages: 0, answeredCalls: 0 };
  if (protocol !== "openai-responses" || !Array.isArray(body.input)) return unchanged;
  const input: readonly unknown[] = body.input;
  const answered = new Set(
    input.flatMap((item) =>
      isRecord(item) && RESPONSES_OUTPUT_TYPES.has(item.type) ? [item.call_id] : [],
    ),
  );
  let lastNonCall = input.length - 1;
  while (lastNonCall >= 0) {
    const item = input[lastNonCall];
    if (!isRecord(item) || !RESPONSES_CALL_OUTPUT_TYPES.has(item.type)) break;
    lastNonCall -= 1;
  }
  let readableAgentMessages = 0;
  let answeredCalls = 0;
  const next = input.flatMap((item, index): unknown[] => {
    if (!isRecord(item)) return [item];
    if (item.type === "agent_message" && Array.isArray(item.content)) {
      const parts: readonly unknown[] = item.content;
      if (!parts.some(isReadableEncryptedPart)) return [item];
      readableAgentMessages += 1;
      const content = parts.map((part) =>
        isReadableEncryptedPart(part) ? { type: "input_text", text: part.encrypted_content } : part,
      );
      return [{ ...item, content }];
    }
    const outputType = RESPONSES_CALL_OUTPUT_TYPES.get(item.type);
    const callId = stringValue(item.call_id);
    if (!outputType || !callId || answered.has(callId) || index > lastNonCall) return [item];
    answeredCalls += 1;
    return [item, { type: outputType, call_id: callId, output: UNRECORDED_TOOL_RESULT }];
  });
  return readableAgentMessages + answeredCalls > 0
    ? { body: { ...body, input: next }, readableAgentMessages, answeredCalls }
    : unchanged;
}

/** Output item type that answers each client-executed Responses call type. */
const RESPONSES_CALL_OUTPUT_TYPES = new Map<unknown, string>([
  ["function_call", "function_call_output"],
  ["custom_tool_call", "custom_tool_call_output"],
]);
const RESPONSES_OUTPUT_TYPES = new Set<unknown>(RESPONSES_CALL_OUTPUT_TYPES.values());

/** A Fernet token, or any other long unbroken base64 string. */
const OPAQUE_TOKEN_PATTERN = /^(?:gAAAA[\w=-]*|[\w+/=-]{64,})$/;

/** True for an `encrypted_content` part that holds text rather than ciphertext. */
function isReadableEncryptedPart(
  part: unknown,
): part is { readonly type: "encrypted_content"; readonly encrypted_content: string } {
  if (!isRecord(part) || part.type !== "encrypted_content") return false;
  const content = stringValue(part.encrypted_content)?.trim();
  return Boolean(content) && !OPAQUE_TOKEN_PATTERN.test(content!);
}

/** Result of {@link restoreFunctionCallNamespaces}. */
export interface RestoredFunctionCallNamespaces {
  readonly body: Readonly<Record<string, unknown>>;
  readonly restored: number;
}

/**
 * Restore the `namespace` on replayed Responses `function_call` items.
 *
 * Codex groups MCP tools into `namespace` tools, and OpenAI rejects a replayed
 * call to a namespaced function that omits its namespace. Calls produced by
 * other providers (Claude through Unified Responses) come back without one, so
 * a later turn routed to OpenAI fails. The namespace is filled only when the
 * function name belongs to exactly one namespace among the request tools and
 * loaded `tool_search_output` items, and is not also a top-level function.
 */
export function restoreFunctionCallNamespaces(
  protocol: ClientProtocol,
  body: Readonly<Record<string, unknown>>,
): RestoredFunctionCallNamespaces {
  if (protocol !== "openai-responses" || !Array.isArray(body.input)) {
    return { body, restored: 0 };
  }
  const input: readonly unknown[] = body.input;
  const missing = input.some(
    (item) => isRecord(item) && item.type === "function_call" && !stringValue(item.namespace),
  );
  if (!missing) return { body, restored: 0 };
  const namespaces = functionNamespaces([
    body.tools,
    ...input
      .filter((item) => isRecord(item) && item.type === "tool_search_output")
      .map((item) => (item as Record<string, unknown>).tools),
  ]);
  let restored = 0;
  const next = input.map((item) => {
    if (!isRecord(item) || item.type !== "function_call" || stringValue(item.namespace)) {
      return item;
    }
    const name = stringValue(item.name);
    const namespace = name ? namespaces.get(name) : undefined;
    if (!namespace) return item;
    restored += 1;
    return { ...item, namespace };
  });
  return restored > 0 ? { body: { ...body, input: next }, restored } : { body, restored: 0 };
}

/** Map each function name to its single owning namespace; ambiguous names map to nothing. */
function functionNamespaces(toolLists: readonly unknown[]): Map<string, string> {
  const owners = new Map<string, Set<string>>();
  const topLevel = new Set<string>();
  for (const list of toolLists) {
    if (!Array.isArray(list)) continue;
    for (const tool of list) {
      if (!isRecord(tool)) continue;
      const toolName = stringValue(tool.name);
      if (tool.type === "function" && toolName) topLevel.add(toolName);
      if (tool.type !== "namespace" || !toolName || !Array.isArray(tool.tools)) continue;
      for (const member of tool.tools) {
        const memberName = isRecord(member) ? stringValue(member.name) : undefined;
        if (!memberName) continue;
        const set = owners.get(memberName) ?? new Set<string>();
        set.add(toolName);
        owners.set(memberName, set);
      }
    }
  }
  const resolved = new Map<string, string>();
  for (const [name, set] of owners) {
    if (set.size === 1 && !topLevel.has(name)) resolved.set(name, [...set][0]!);
  }
  return resolved;
}

/** Conversation decodes keyed by the request's conversation array. */
const decodedConversations = new WeakMap<
  object,
  {
    readonly protocol: ClientProtocol;
    readonly preamble: unknown;
    /** The request's tools; flat names of replayed namespaced calls derive from them. */
    readonly tools: unknown;
    readonly messages: readonly ModelMessage[];
  }
>();

/**
 * Decode a request's conversation into AI SDK model messages, once per
 * conversation. The result is cached against the conversation array itself
 * (`input` or `messages`) and its system preamble, so AI Decide's decode and
 * the chosen model's translation share one decode, while a per-attempt body
 * that replaces the conversation decodes fresh.
 * Nothing is added to the body, so nothing needs removing before it is sent.
 */
export function decodeGatewayMessages(
  protocol: ClientProtocol,
  body: Readonly<Record<string, unknown>>,
): readonly ModelMessage[] {
  const conversation = protocol === "openai-responses" ? body.input : body.messages;
  const key = typeof conversation === "object" && conversation !== null ? conversation : undefined;
  const preamble =
    protocol === "openai-responses"
      ? body.instructions
      : protocol === "anthropic-messages"
        ? body.system
        : undefined;
  const cached = key ? decodedConversations.get(key) : undefined;
  if (
    cached?.protocol === protocol &&
    cached.preamble === preamble &&
    cached.tools === body.tools
  ) {
    return cached.messages;
  }
  const raw =
    protocol === "openai-responses"
      ? decodeResponsesMessages(flattenedResponsesBody(body))
      : protocol === "anthropic-messages"
        ? decodeAnthropicMessages(body)
        : decodeChatMessages(body);
  const messages: readonly ModelMessage[] = modelMessageSchema
    .array()
    .parse(pairToolResults(consolidateSystemMessages(raw)));
  if (key) decodedConversations.set(key, { protocol, preamble, tools: body.tools, messages });
  return messages;
}

/**
 * A Responses body with its namespace tools presented as flat functions, as a
 * translated model sees them; see `tool-namespaces.ts`. Unchanged without any.
 */
function flattenedResponsesBody(
  body: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  const names = namespacedToolNames(body);
  return names ? flattenNamespacedRequest(body, names) : body;
}

/** Tools a Responses input loaded through `tool_search_output` items. */
function loadedTools(input: unknown): Record<string, unknown>[] {
  return arrayRecords(input)
    .filter((item) => item.type === "tool_search_output")
    .flatMap((item) => arrayRecords(item.tools));
}

/** Decode one supported external protocol into AI SDK model messages and tools. */
export function decodeGatewayRequest(
  protocol: ClientProtocol,
  body: Readonly<Record<string, unknown>>,
): DecodedGatewayRequest {
  const source = protocol === "openai-responses" ? flattenedResponsesBody(body) : body;
  const tools = decodeTools(
    protocol === "openai-responses"
      ? [...arrayRecords(source.tools), ...loadedTools(source.input)]
      : body.tools,
  );
  return {
    messages: decodeGatewayMessages(protocol, body),
    tools,
    ...toolChoiceSetting(source.tool_choice, tools),
    ...numberSetting(body, "max_output_tokens", "max_tokens", "max_tokens_to_sample"),
    ...(finiteNumber(body.temperature) !== undefined
      ? { temperature: finiteNumber(body.temperature) }
      : {}),
    ...(finiteNumber(body.top_p) !== undefined ? { topP: finiteNumber(body.top_p) } : {}),
    ...reasoningEffortSetting(body),
  };
}

function reasoningEffortSetting(
  body: Readonly<Record<string, unknown>>,
): Pick<DecodedGatewayRequest, "reasoningEffort"> {
  const reasoning = isRecord(body.reasoning) ? body.reasoning : undefined;
  const outputConfig = isRecord(body.output_config) ? body.output_config : undefined;
  const parsed = ReasoningEffortSchema.safeParse(
    body.reasoning_effort ?? reasoning?.effort ?? outputConfig?.effort,
  );
  return parsed.success ? { reasoningEffort: parsed.data } : {};
}

function decodeResponsesMessages(body: Readonly<Record<string, unknown>>): ModelMessage[] {
  const messages: ModelMessage[] = [];
  if (typeof body.instructions === "string" && body.instructions.trim()) {
    messages.push({ role: "system", content: body.instructions });
  }
  if (typeof body.input === "string") {
    messages.push({ role: "user", content: body.input });
    return messages;
  }
  const toolNames = new Map<string, string>();
  for (const item of arrayRecords(body.input)) {
    const type = item.type;
    if (type === "function_call" || type === "custom_tool_call") {
      const callId = stringValue(item.call_id) ?? stringValue(item.id) ?? crypto.randomUUID();
      const toolName = stringValue(item.name) ?? "tool";
      toolNames.set(callId, toolName);
      messages.push({
        role: "assistant",
        content: [
          {
            type: "tool-call",
            toolCallId: callId,
            toolName,
            input: parseToolInput(item.arguments ?? item.input),
          },
        ],
      } as ModelMessage);
      continue;
    }
    if (type === "function_call_output" || type === "custom_tool_call_output") {
      const callId = stringValue(item.call_id) ?? stringValue(item.id) ?? crypto.randomUUID();
      messages.push(toolResultMessage(callId, toolNames.get(callId) ?? "tool", item.output));
      continue;
    }
    if (type === "agent_message") {
      // A Codex message from another agent, such as a subagent's task. Its text
      // parts become user text; encrypted content has no text and stays out.
      const text = contentText(item.content);
      if (text) messages.push({ role: "user", content: text });
      continue;
    }
    const role = messageRole(item.role);
    if (role) messages.push({ role, content: contentText(item.content) } as ModelMessage);
  }
  return messages;
}

function decodeChatMessages(body: Readonly<Record<string, unknown>>): ModelMessage[] {
  const messages: ModelMessage[] = [];
  const toolNames = new Map<string, string>();
  for (const message of arrayRecords(body.messages)) {
    const role = stringValue(message.role);
    if (role === "tool") {
      const callId = stringValue(message.tool_call_id) ?? crypto.randomUUID();
      messages.push(toolResultMessage(callId, toolNames.get(callId) ?? "tool", message.content));
      continue;
    }
    if (role === "assistant" && Array.isArray(message.tool_calls)) {
      const content: Record<string, unknown>[] = [];
      const text = contentText(message.content);
      if (text) content.push({ type: "text", text });
      for (const toolCall of arrayRecords(message.tool_calls)) {
        const fn = record(toolCall.function);
        const callId = stringValue(toolCall.id) ?? crypto.randomUUID();
        const toolName = stringValue(fn.name) ?? "tool";
        toolNames.set(callId, toolName);
        content.push({
          type: "tool-call",
          toolCallId: callId,
          toolName,
          input: parseToolInput(fn.arguments),
        });
      }
      messages.push({ role: "assistant", content } as ModelMessage);
      continue;
    }
    const normalized = messageRole(role);
    if (normalized) messages.push({ role: normalized, content: contentText(message.content) });
  }
  return messages;
}

function decodeAnthropicMessages(body: Readonly<Record<string, unknown>>): ModelMessage[] {
  const messages: ModelMessage[] = [];
  if (body.system !== undefined) {
    const system = contentText(body.system);
    if (system) messages.push({ role: "system", content: system });
  }
  const toolNames = new Map<string, string>();
  for (const message of arrayRecords(body.messages)) {
    const role = stringValue(message.role);
    const parts = Array.isArray(message.content) ? message.content : [];
    if (role === "assistant") {
      const content: Record<string, unknown>[] = [];
      for (const part of parts) {
        if (!record(part).type || record(part).type === "text") {
          const text = contentText(part);
          if (text) content.push({ type: "text", text });
          continue;
        }
        const value = record(part);
        if (value.type !== "tool_use") continue;
        const callId = stringValue(value.id) ?? crypto.randomUUID();
        const toolName = stringValue(value.name) ?? "tool";
        toolNames.set(callId, toolName);
        content.push({
          type: "tool-call",
          toolCallId: callId,
          toolName,
          input: value.input ?? {},
        });
      }
      messages.push({ role: "assistant", content } as ModelMessage);
      continue;
    }
    const textParts: string[] = [];
    for (const part of parts) {
      const value = record(part);
      if (value.type === "tool_result") {
        const callId = stringValue(value.tool_use_id) ?? crypto.randomUUID();
        messages.push(toolResultMessage(callId, toolNames.get(callId) ?? "tool", value.content));
      } else {
        const text = contentText(part);
        if (text) textParts.push(text);
      }
    }
    if (textParts.length > 0) messages.push({ role: "user", content: textParts.join("\n") });
  }
  return messages;
}

function decodeTools(value: unknown): ToolSet {
  const tools: ToolSet = {};
  for (const entry of arrayRecords(value)) {
    const fn = record(entry.function);
    const name = stringValue(fn.name) ?? stringValue(entry.name);
    if (!name) continue;
    // Chat nests the schema under `function`, Responses keeps it on the tool, Anthropic names it.
    const declaredSchema = record(fn.parameters ?? entry.parameters ?? entry.input_schema);
    const schema =
      Object.keys(declaredSchema).length > 0
        ? declaredSchema
        : entry.type === "custom"
          ? {
              type: "object",
              properties: { input: { type: "string" } },
              required: ["input"],
              additionalProperties: false,
            }
          : { type: "object", properties: {}, additionalProperties: false };
    tools[name] = dynamicTool({
      description: stringValue(fn.description) ?? stringValue(entry.description),
      inputSchema: jsonSchema(objectRootSchema(schema)),
    });
  }
  return tools;
}

/**
 * Decode `tool_choice` from any client protocol: Chat and Responses strings, a
 * named function or custom tool, `allowed_tools`, and Anthropic `auto`, `any`,
 * `tool` and `none`. A named tool the request does not declare is ignored.
 */
/**
 * A tool schema whose root is a plain object. Anthropic rejects `oneOf`,
 * `anyOf` or `allOf` at the root of a tool's input schema, so their object
 * branches are merged: properties are combined (string `enum` values joined),
 * and a field stays required only when every branch, or any `allOf` branch,
 * requires it. The tool still validates the arguments it receives.
 */
function objectRootSchema(schema: Record<string, unknown>): Record<string, unknown> {
  const combinator = (["oneOf", "anyOf", "allOf"] as const).find((key) =>
    Array.isArray(schema[key]),
  );
  if (!combinator) return schema;
  const defs = { ...record(schema.$defs), ...record(schema.definitions) };
  const branches = arrayRecords(schema[combinator]).map((branch) => {
    const ref = stringValue(branch.$ref)?.replace(/^#\/(?:\$defs|definitions)\//, "");
    return ref ? record(defs[ref]) : branch;
  });
  const properties: Record<string, unknown> = { ...record(schema.properties) };
  for (const branch of branches) {
    for (const [key, value] of Object.entries(record(branch.properties))) {
      const existing = record(properties[key]);
      const incoming = record(value);
      properties[key] =
        Array.isArray(existing.enum) && Array.isArray(incoming.enum)
          ? { ...existing, enum: [...new Set([...existing.enum, ...incoming.enum])] }
          : (properties[key] ?? value);
    }
  }
  const requiredSets = branches.map(
    (branch) => new Set(Array.isArray(branch.required) ? branch.required : []),
  );
  const required = [
    ...new Set([
      ...(Array.isArray(schema.required) ? schema.required : []),
      ...(combinator === "allOf"
        ? requiredSets.flatMap((set) => [...set])
        : [...(requiredSets[0] ?? [])].filter((key) => requiredSets.every((set) => set.has(key)))),
    ]),
  ];
  const { oneOf: _oneOf, anyOf: _anyOf, allOf: _allOf, ...rest } = schema;
  return {
    ...rest,
    type: "object",
    properties,
    ...(required.length > 0 ? { required } : {}),
  };
}

function toolChoiceSetting(
  value: unknown,
  tools: ToolSet,
): Pick<DecodedGatewayRequest, "toolChoice" | "activeTools"> {
  if (value === "auto" || value === "none" || value === "required") return { toolChoice: value };
  if (!isRecord(value)) return {};
  if (value.type === "auto" || value.type === "none") return { toolChoice: value.type };
  if (value.type === "any") return { toolChoice: "required" };
  if (value.type === "allowed_tools") {
    const allowed = isRecord(value.allowed_tools) ? value.allowed_tools : value;
    const activeTools = arrayRecords(allowed.tools)
      .map((tool) => stringValue(record(tool.function).name) ?? stringValue(tool.name))
      .filter((name): name is string => name !== undefined && Object.hasOwn(tools, name));
    return {
      toolChoice: allowed.mode === "required" ? "required" : "auto",
      ...(activeTools.length > 0 ? { activeTools } : {}),
    };
  }
  if (["tool", "function", "custom"].includes(String(value.type))) {
    const toolName = stringValue(record(value.function).name) ?? stringValue(value.name);
    if (toolName && Object.hasOwn(tools, toolName)) {
      return { toolChoice: { type: "tool", toolName } };
    }
  }
  return {};
}

function toolResultMessage(callId: string, toolName: string, output: unknown): ModelMessage {
  return {
    role: "tool",
    content: [
      {
        type: "tool-result",
        toolCallId: callId,
        toolName,
        output: { type: "text", value: contentText(output) },
      },
    ],
  } as ModelMessage;
}

function numberSetting(
  body: Readonly<Record<string, unknown>>,
  ...names: readonly string[]
): Pick<DecodedGatewayRequest, "maxOutputTokens"> {
  for (const name of names) {
    const value = finiteNumber(body[name]);
    if (value !== undefined) return { maxOutputTokens: Math.floor(value) };
  }
  return {};
}

function parseToolInput(value: unknown): unknown {
  if (typeof value !== "string") return value ?? {};
  return parse(value, { input: value });
}

function contentText(value: unknown): string {
  if (typeof value === "string") return value;
  if (!Array.isArray(value)) {
    const text = stringValue(record(value).text);
    return text ?? (value === undefined || value === null ? "" : JSON.stringify(value));
  }
  return value
    .map((part) => {
      if (typeof part === "string") return part;
      const item = record(part);
      return (
        stringValue(item.text) ?? stringValue(item.output_text) ?? stringValue(item.input_text)
      );
    })
    .filter((text): text is string => text !== undefined)
    .join("");
}

function messageRole(value: unknown): "system" | "user" | "assistant" | undefined {
  if (value === "system" || value === "developer") return "system";
  if (value === "user" || value === "assistant") return value;
  return undefined;
}

function arrayRecords(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter((item): item is Record<string, unknown> => isRecord(item))
    : [];
}

function record(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function deduplicateExactValues(
  value: unknown,
  identity: (value: unknown) => string | undefined,
): { readonly value: unknown; readonly duplicates: number } {
  if (!Array.isArray(value) || value.length < 2) return { value, duplicates: 0 };
  const seen = new Map<string, Set<string>>();
  const retained: unknown[] = [];
  let duplicates = 0;
  for (const item of value) {
    const stableIdentity = identity(item);
    if (!stableIdentity) {
      retained.push(item);
      continue;
    }
    let payload: string;
    try {
      payload = toStableKey(item);
    } catch {
      retained.push(item);
      continue;
    }
    const payloads = seen.get(stableIdentity);
    if (payloads?.has(payload)) {
      duplicates += 1;
      continue;
    }
    if (payloads) payloads.add(payload);
    else seen.set(stableIdentity, new Set([payload]));
    retained.push(item);
  }
  return duplicates > 0 ? { value: retained, duplicates } : { value, duplicates: 0 };
}

function responseItemIdentity(value: unknown): string | undefined {
  if (!isRecord(value)) return undefined;
  const type = stringValue(value.type);
  const id = stringValue(value.id);
  if (id) return `${type ?? "item"}:id:${id}`;
  const callId = stringValue(value.call_id);
  if (
    callId &&
    (type === "function_call" ||
      type === "function_call_output" ||
      type === "custom_tool_call" ||
      type === "custom_tool_call_output")
  ) {
    return `${type}:call:${callId}`;
  }
  return undefined;
}

/** Result text for a tool call the client's history never answered. */
const UNRECORDED_TOOL_RESULT = "No result was recorded for this tool call.";

/**
 * Put every tool result right after the assistant turn that made its call.
 * Anthropic rejects a tool call whose result is not in the next message, and
 * a client history can break that rule: Codex has sent calls with no output,
 * and outputs after a later turn's calls. A run of assistant messages is one
 * turn. Its results follow it in call order; a call with no result gets
 * {@link UNRECORDED_TOOL_RESULT}, and a result with no call is dropped. A
 * final turn with no later message stays as sent, so pending calls are not
 * answered. Well-formed conversations come out unchanged.
 */
function pairToolResults(messages: readonly ModelMessage[]): ModelMessage[] {
  const results = new Map<string, ModelMessage>();
  for (const message of messages) {
    if (message.role !== "tool") continue;
    for (const part of message.content) {
      if (part.type === "tool-result") {
        results.set(part.toolCallId, { role: "tool", content: [part] });
      }
    }
  }
  const paired: ModelMessage[] = [];
  let index = 0;
  while (index < messages.length) {
    const message = messages[index]!;
    if (message.role === "tool") {
      index += 1;
      continue;
    }
    if (message.role !== "assistant") {
      paired.push(message);
      index += 1;
      continue;
    }
    const calls: Array<{ readonly toolCallId: string; readonly toolName: string }> = [];
    while (index < messages.length && messages[index]!.role === "assistant") {
      const turn = messages[index]!;
      paired.push(turn);
      if (Array.isArray(turn.content)) {
        for (const part of turn.content) {
          if (part.type === "tool-call") calls.push(part);
        }
      }
      index += 1;
    }
    const later = messages.slice(index).some((next) => next.role !== "tool");
    for (const { toolCallId, toolName } of calls) {
      const result = results.get(toolCallId);
      if (result) paired.push(result);
      else if (later) paired.push(toolResultMessage(toolCallId, toolName, UNRECORDED_TOOL_RESULT));
    }
  }
  return paired;
}

function consolidateSystemMessages(messages: readonly ModelMessage[]): ModelMessage[] {
  const system = messages
    .filter((message) => message.role === "system")
    .map((message) => (typeof message.content === "string" ? message.content : ""))
    .filter(Boolean)
    .join("\n\n");
  return [
    ...(system ? ([{ role: "system", content: system }] as ModelMessage[]) : []),
    ...messages.filter((message) => message.role !== "system"),
  ];
}
