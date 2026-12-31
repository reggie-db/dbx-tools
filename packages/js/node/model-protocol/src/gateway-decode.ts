/**
 * External OpenAI and Anthropic request decoders for AI SDK translation.
 *
 * @module
 */

import { isRecord, parseRecord } from "@dbx-tools/shared-core";
import {
  ReasoningEffortSchema,
  type ClientProtocol,
  type ReasoningEffort,
} from "@dbx-tools/shared-model";
import {
  dynamicTool,
  jsonSchema,
  type JSONSchema7,
  type ModelMessage,
  type TextPart,
  type ToolCallPart,
  type ToolSet,
} from "ai";

import { decodeContent, decodeText, decodeToolOutput } from "./_content.ts";
import { Conversation } from "./_conversation.ts";
import { objectRootSchema } from "./_tool-schema.ts";
import { finiteNumber, loadedToolLists, nonEmptyString, record, records } from "./_wire.ts";
import {
  flattenNamespacedRequest,
  namespacedToolNames,
  type NamespacedToolNames,
} from "./tool-namespaces.ts";

/** AI SDK call settings decoded from a gateway request. */
export interface DecodedGatewayRequest {
  /** Decoded conversation, shared by every decode of the same conversation; do not mutate. */
  readonly messages: readonly ModelMessage[];
  readonly tools: ToolSet;
  /** Tools that take free text, whose calls the client expects back as custom tool calls. */
  readonly customTools: ReadonlySet<string>;
  /** Flat names given to namespaced Responses tools, needed to encode their calls. */
  readonly names?: NamespacedToolNames;
  readonly maxOutputTokens?: number;
  readonly stopSequences?: string[];
  readonly temperature?: number;
  readonly topP?: number;
  readonly reasoningEffort?: ReasoningEffort;
  /** Structured output the client asked for. */
  readonly responseFormat?: GatewayResponseFormat;
  /** False when the client allows only one tool call per turn. */
  readonly parallelToolCalls?: false;
  /** Client `tool_choice` in AI SDK form; absent when the client left it to the model. */
  readonly toolChoice?: GatewayToolChoice;
  /** Tools the model may call this turn, from an `allowed_tools` choice. */
  readonly activeTools?: string[];
}

/** AI SDK `toolChoice` values a gateway request can carry. */
export type GatewayToolChoice = "auto" | "none" | "required" | { type: "tool"; toolName: string };

/** JSON output in AI SDK form, plus the client's strict flag. */
export interface GatewayResponseFormat {
  readonly type: "json";
  /** Schema the output must match; absent when any JSON object will do. */
  readonly schema?: JSONSchema7;
  readonly name?: string;
  readonly description?: string;
  /** Whether the client asked for strict schema decoding; undefined when it did not say. */
  readonly strict?: boolean;
}

/** What a client's `tool_choice` asks for, in any protocol. */
export interface ParsedToolChoice {
  readonly mode: "auto" | "none" | "required";
  /** The one tool to call, when the client names it. */
  readonly tool?: string;
  /** Tools a call must come from, from an `allowed_tools` choice. */
  readonly allowed?: readonly string[];
}

/** Decode one supported external protocol into AI SDK model messages and tools. */
export function decodeGatewayRequest(
  protocol: ClientProtocol,
  body: Readonly<Record<string, unknown>>,
): DecodedGatewayRequest {
  const { names, source } = flattenedRequest(protocol, body);
  const { tools, customTools } = decodeTools(
    protocol === "openai-responses"
      ? [source.tools, ...loadedToolLists(source.input)].flatMap(records)
      : records(source.tools),
  );
  return {
    messages: cachedMessages(protocol, body, () => source),
    tools,
    customTools,
    names,
    maxOutputTokens: outputLimit(body),
    stopSequences: stopSequences(body),
    temperature: finiteNumber(body.temperature),
    topP: finiteNumber(body.top_p),
    reasoningEffort: reasoningEffort(body),
    responseFormat: parseResponseFormat(body),
    parallelToolCalls: disablesParallelTools(body) ? false : undefined,
    ...toolChoiceSetting(parseToolChoice(source.tool_choice), tools),
  };
}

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
  return cachedMessages(protocol, body, () => flattenedRequest(protocol, body).source);
}

/**
 * Read a `tool_choice` from any client protocol: Chat and Responses strings, a
 * named function or custom tool, `allowed_tools`, and Anthropic `auto`, `any`,
 * `tool` and `none`. Undefined for a missing or unknown choice.
 */
export function parseToolChoice(choice: unknown): ParsedToolChoice | undefined {
  if (choice === "auto" || choice === "none" || choice === "required") return { mode: choice };
  if (!isRecord(choice)) return undefined;
  switch (choice.type) {
    case "auto":
    case "none":
      return { mode: choice.type };
    case "any":
      return { mode: "required" };
    case "tool":
    case "function":
    case "custom": {
      const tool = nonEmptyString(toolDefinition(choice).name);
      return { mode: "required", ...(tool ? { tool } : {}) };
    }
    case "allowed_tools": {
      const { mode, tools } = isRecord(choice.allowed_tools) ? choice.allowed_tools : choice;
      const allowed = records(tools).flatMap(
        (tool) => nonEmptyString(toolDefinition(tool).name) ?? [],
      );
      return {
        mode: mode === "required" ? "required" : "auto",
        ...(allowed.length > 0 ? { allowed } : {}),
      };
    }
    default:
      return undefined;
  }
}

/**
 * Read the structured output a request asks for: Chat `response_format`,
 * Responses `text.format` or Anthropic `output_config.format`. Undefined for
 * plain text.
 */
export function parseResponseFormat(
  body: Readonly<Record<string, unknown>>,
): GatewayResponseFormat | undefined {
  const format = record(
    body.response_format ?? record(body.text).format ?? record(body.output_config).format,
  );
  if (format.type === "json_object") return { type: "json" };
  if (format.type !== "json_schema") return undefined;
  // Chat nests the definition; Responses and Anthropic keep it on the format.
  const definition = isRecord(format.json_schema) ? format.json_schema : format;
  return {
    type: "json",
    schema: record(definition.schema),
    name: nonEmptyString(definition.name),
    description: nonEmptyString(definition.description),
    strict: booleanValue(definition.strict),
  };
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

/** The cached decode of `body`'s conversation, or a new one from `source()`. */
function cachedMessages(
  protocol: ClientProtocol,
  body: Readonly<Record<string, unknown>>,
  source: () => Readonly<Record<string, unknown>>,
): readonly ModelMessage[] {
  const conversation = protocol === "openai-responses" ? body.input : body.messages;
  const key = typeof conversation === "object" && conversation !== null ? conversation : undefined;
  const preamble = protocol === "openai-responses" ? body.instructions : body.system;
  const cached = key && decodedConversations.get(key);
  if (
    cached?.protocol === protocol &&
    cached.preamble === preamble &&
    cached.tools === body.tools
  ) {
    return cached.messages;
  }
  const messages = decodeConversation(protocol, source());
  if (key) decodedConversations.set(key, { protocol, preamble, tools: body.tools, messages });
  return messages;
}

/**
 * A Responses request with its namespaced tools presented as flat functions, as
 * a translated model sees them; see `tool-namespaces.ts`. Unchanged without any.
 */
function flattenedRequest(
  protocol: ClientProtocol,
  body: Readonly<Record<string, unknown>>,
): {
  readonly names?: NamespacedToolNames;
  readonly source: Readonly<Record<string, unknown>>;
} {
  const names = protocol === "openai-responses" ? namespacedToolNames(body) : undefined;
  return { names, source: names ? flattenNamespacedRequest(body, names) : body };
}

function decodeConversation(
  protocol: ClientProtocol,
  body: Readonly<Record<string, unknown>>,
): ModelMessage[] {
  const conversation = new Conversation();
  if (protocol === "openai-responses") addResponsesTurns(conversation, body);
  else if (protocol === "anthropic-messages") addAnthropicTurns(conversation, body);
  else addChatTurns(conversation, body);
  return conversation.messages();
}

function addResponsesTurns(
  conversation: Conversation,
  body: Readonly<Record<string, unknown>>,
): void {
  conversation.system(decodeText(body.instructions));
  if (typeof body.input === "string") conversation.user(body.input);
  for (const item of records(body.input)) {
    switch (item.type) {
      case "function_call":
        conversation.assistant([
          toolCall(item.call_id ?? item.id, item.name, functionInput(item.arguments)),
        ]);
        break;
      case "custom_tool_call":
        conversation.assistant([
          toolCall(item.call_id ?? item.id, item.name, customInput(item.input)),
        ]);
        break;
      case "function_call_output":
      case "custom_tool_call_output":
        conversation.toolResult(item.call_id, decodeToolOutput(item.output));
        break;
      case "agent_message":
        // A Codex message from another agent, such as a subagent's task.
        conversation.user(decodeContent(item.content));
        break;
      default:
        addMessage(conversation, item);
    }
  }
}

function addChatTurns(conversation: Conversation, body: Readonly<Record<string, unknown>>): void {
  for (const message of records(body.messages)) {
    if (message.role === "tool") {
      conversation.toolResult(message.tool_call_id, decodeToolOutput(message.content));
    } else if (message.role === "assistant") {
      const calls = records(message.tool_calls).map((call) => {
        const { name, arguments: args, input } = toolDefinition(call);
        return toolCall(
          call.id,
          name,
          call.type === "custom" ? customInput(input) : functionInput(args),
        );
      });
      conversation.assistant([
        textPart(decodeText(message.content) || decodeText(message.refusal)),
        ...calls,
      ]);
    } else {
      addMessage(conversation, message);
    }
  }
}

function addAnthropicTurns(
  conversation: Conversation,
  body: Readonly<Record<string, unknown>>,
): void {
  conversation.system(decodeText(body.system));
  for (const { role, content } of records(body.messages)) {
    const blocks: readonly unknown[] = Array.isArray(content) ? content : [content];
    if (role === "assistant") {
      conversation.assistant(
        blocks.map((block) => {
          const { type, id, name, input } = record(block);
          return type === "tool_use"
            ? toolCall(id, name, functionInput(input))
            : textPart(decodeText([block]));
        }),
      );
      continue;
    }
    const rest = blocks.filter((block) => {
      const { type, tool_use_id: callId, content: output, is_error: failed } = record(block);
      if (type !== "tool_result") return true;
      conversation.toolResult(callId, decodeToolOutput(output, failed === true));
      return false;
    });
    conversation.user(decodeContent(rest, "\n"));
  }
}

/** Add an OpenAI message that carries only content. */
function addMessage(conversation: Conversation, message: Readonly<Record<string, unknown>>): void {
  const { role, content } = message;
  if (role === "system" || role === "developer") conversation.system(decodeText(content));
  else if (role === "user") conversation.user(decodeContent(content));
  else if (role === "assistant") conversation.assistant([textPart(decodeText(content))]);
}

function textPart(text: string): TextPart {
  return { type: "text", text };
}

function toolCall(id: unknown, name: unknown, input: Record<string, unknown>): ToolCallPart {
  return {
    type: "tool-call",
    toolCallId: nonEmptyString(id) ?? crypto.randomUUID(),
    toolName: nonEmptyString(name) ?? "tool",
    input,
  };
}

/** Function arguments as the object every provider requires; other text goes under `input`. */
function functionInput(args: unknown): Record<string, unknown> {
  if (isRecord(args)) return args;
  if (typeof args !== "string" || !args.trim()) return {};
  return parseRecord(args) ?? { input: args };
}

/** A custom tool's text in the one field {@link customToolSchema} declares. */
function customInput(text: unknown): Record<string, unknown> {
  return { input: decodeText(text) };
}

/** The definition Chat nests under a tool or call's type; elsewhere the entry itself. */
function toolDefinition(entry: Readonly<Record<string, unknown>>): Record<string, unknown> {
  if (isRecord(entry.function)) return entry.function;
  return isRecord(entry.custom) ? entry.custom : entry;
}

/** Tool types a client may declare without a schema; Anthropic tools can omit the type. */
const CLIENT_TOOL_TYPES = new Set<unknown>([undefined, "function", "custom"]);

function decodeTools(
  entries: ReadonlyArray<Record<string, unknown>>,
): Pick<DecodedGatewayRequest, "tools" | "customTools"> {
  const tools: ToolSet = {};
  const customTools = new Set<string>();
  for (const entry of entries) {
    const definition = toolDefinition(entry);
    const name = nonEmptyString(definition.name);
    if (!name) continue;
    // OpenAI calls the schema `parameters` and Anthropic `input_schema`. Anthropic
    // also labels ordinary tools `custom`; OpenAI custom tools have no schema.
    const declared = definition.parameters ?? definition.input_schema;
    // A typed tool without a schema is defined by its provider, such as Anthropic
    // web search. No other model can be told how to call it.
    if (declared === undefined && !CLIENT_TOOL_TYPES.has(entry.type)) continue;
    const custom = entry.type === "custom" && declared === undefined;
    if (custom) customTools.add(name);
    const schema = custom
      ? customToolSchema(definition)
      : isRecord(declared) && Object.keys(declared).length > 0
        ? declared
        : { type: "object", properties: {}, additionalProperties: false };
    const inputSchema = objectRootSchema(schema);
    const strict = booleanValue(definition.strict);
    tools[name] = dynamicTool({
      description: nonEmptyString(definition.description),
      inputSchema: jsonSchema(inputSchema),
      // Merging a root union loosens the schema past what strict decoding accepts.
      strict: strict && inputSchema !== schema ? false : strict,
    });
  }
  return { tools, customTools };
}

/** Schema for a tool that takes free text, with its grammar where the model can read it. */
function customToolSchema(definition: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const format = record(definition.format);
  const { syntax, definition: grammar } = isRecord(format.grammar) ? format.grammar : format;
  return {
    type: "object",
    properties: {
      input: {
        type: "string",
        ...(nonEmptyString(grammar)
          ? { description: `Text that matches this ${String(syntax)} grammar:\n${String(grammar)}` }
          : {}),
      },
    },
    required: ["input"],
    additionalProperties: false,
  };
}

/** A parsed choice in AI SDK form. A named tool the request does not declare is ignored. */
function toolChoiceSetting(
  choice: ParsedToolChoice | undefined,
  tools: ToolSet,
): Pick<DecodedGatewayRequest, "toolChoice" | "activeTools"> {
  if (!choice) return {};
  if (choice.tool !== undefined) {
    return Object.hasOwn(tools, choice.tool)
      ? { toolChoice: { type: "tool", toolName: choice.tool } }
      : {};
  }
  const activeTools = choice.allowed?.filter((name) => Object.hasOwn(tools, name)) ?? [];
  return { toolChoice: choice.mode, ...(activeTools.length > 0 ? { activeTools } : {}) };
}

function outputLimit(body: Readonly<Record<string, unknown>>): number | undefined {
  const limit =
    finiteNumber(body.max_output_tokens) ??
    finiteNumber(body.max_completion_tokens) ??
    finiteNumber(body.max_tokens) ??
    finiteNumber(body.max_tokens_to_sample);
  return limit === undefined ? undefined : Math.floor(limit);
}

function stopSequences(body: Readonly<Record<string, unknown>>): string[] | undefined {
  const sequences = [body.stop ?? body.stop_sequences]
    .flat()
    .flatMap((value) => nonEmptyString(value) ?? []);
  return sequences.length > 0 ? sequences : undefined;
}

function disablesParallelTools(body: Readonly<Record<string, unknown>>): boolean {
  return (
    body.parallel_tool_calls === false ||
    record(body.tool_choice).disable_parallel_tool_use === true
  );
}

function reasoningEffort(body: Readonly<Record<string, unknown>>): ReasoningEffort | undefined {
  return ReasoningEffortSchema.safeParse(
    body.reasoning_effort ?? record(body.reasoning).effort ?? record(body.output_config).effort,
  ).data;
}

function booleanValue(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}
