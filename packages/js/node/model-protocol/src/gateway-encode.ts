/**
 * Encoders that return an AI SDK generation in the client's own protocol.
 *
 * A streamed and a JSON response of one protocol are built from the same items,
 * so a client gets the same output either way.
 *
 * @module
 */

import { ReadableStream as WebReadableStream, TextEncoderStream } from "node:stream/web";
import { isRecord, json } from "@dbx-tools/shared-core";
import type { ClientProtocol } from "@dbx-tools/shared-model";
import { gatewayErrorResponse } from "@dbx-tools/shared-model-gateway";
import type { FinishReason, LanguageModelUsage } from "ai";

import { toolInputRecord } from "./_wire.ts";
import type { DecodedGatewayRequest } from "./gateway-decode.ts";
import {
  gatewayFailure,
  type CompletedGeneration,
  type GenerationBlock,
  type GenerationEvent,
  type ToolBlock,
} from "./gateway-generation.ts";
import { restoreNamespacedItem } from "./tool-namespaces.ts";

/** What the request says about its tools, needed to return each call the way the client declared it. */
export type GatewayRequestTools = Pick<DecodedGatewayRequest, "customTools" | "names">;

type Json = Record<string, unknown>;
type BlockEvent = Extract<GenerationEvent, { readonly block: GenerationBlock }>;

const NO_TOOLS: GatewayRequestTools = { customTools: new Set() };

/** Encode generation events as server-sent events, reading them only as fast as the client does. */
export function encodeGatewayStream(
  protocol: ClientProtocol,
  model: string,
  events: AsyncIterable<GenerationEvent>,
  tools: GatewayRequestTools = NO_TOOLS,
): ReadableStream<Uint8Array> {
  const frames =
    protocol === "openai-responses"
      ? responsesFrames(model, events, tools)
      : protocol === "anthropic-messages"
        ? anthropicFrames(model, events)
        : chatFrames(model, events, tools);
  return WebReadableStream.from(frames).pipeThrough(new TextEncoderStream());
}

/** Encode a finished generation as one JSON response. */
export function encodeGatewayResponse(
  protocol: ClientProtocol,
  model: string,
  generation: CompletedGeneration,
  tools: GatewayRequestTools = NO_TOOLS,
): Record<string, unknown> {
  if (protocol === "anthropic-messages") return anthropicObject(model, generation);
  if (protocol !== "openai-responses") return chatObject(model, generation, tools);
  const output = generation.blocks.map((block) =>
    responsesItem(block, tools, itemId(block, tools)),
  );
  return finishedResponse(newResponse(model), output, generation);
}

// OpenAI Responses

async function* responsesFrames(
  model: string,
  events: AsyncIterable<GenerationEvent>,
  tools: GatewayRequestTools,
): AsyncGenerator<string> {
  const response = newResponse(model);
  const items = new Map<
    GenerationBlock,
    { index: number; id: string; type: unknown; done?: Json }
  >();
  const output = () => [...items.values()].flatMap(({ done }) => (done ? [done] : []));
  let sequence = 0;
  const frame = (type: string, payload: Json) =>
    sse({ type, ...payload, sequence_number: sequence++ });

  yield frame("response.created", { response });
  yield frame("response.in_progress", { response });
  for await (const event of events) {
    if (event.type === "failure") {
      const { status, message, code } = gatewayFailure(event.error);
      const error = {
        code: code ?? (status === 429 ? "rate_limit_exceeded" : "server_error"),
        message,
      };
      yield frame("response.failed", {
        response: { ...response, status: "failed", error, output: output() },
      });
      continue;
    }
    if (event.type === "finish") {
      const finished = finishedResponse(response, output(), event);
      yield frame(`response.${finished.status}`, { response: finished });
      continue;
    }

    const { block } = event;
    let item = items.get(block);
    if (!item) {
      const id = itemId(block, tools);
      const added = responsesItem(block, tools, id, false);
      item = { index: items.size, id, type: added.type };
      items.set(block, item);
      yield frame("response.output_item.added", { output_index: item.index, item: added });
    }
    // A call that was cut off is never completed, so no client runs it.
    if (event.type === "end" && block.type === "tool" && block.input === undefined) continue;
    if (event.type === "end") item.done = responsesItem(block, tools, item.id);
    for (const [type, payload] of responsesContent(event, item.type, tools)) {
      yield frame(type, { item_id: item.id, output_index: item.index, ...payload });
    }
    if (item.done) {
      yield frame("response.output_item.done", { output_index: item.index, item: item.done });
    }
  }
}

/** The events that carry an item's content, between those that add and complete the item. */
function responsesContent(
  event: BlockEvent,
  itemType: unknown,
  tools: GatewayRequestTools,
): [type: string, payload: Json][] {
  const { block } = event;
  if (block.type === "text") {
    const at = { content_index: 0 };
    if (event.type === "start") {
      return [["response.content_part.added", { ...at, part: outputText("") }]];
    }
    if (event.type === "delta") {
      return [["response.output_text.delta", { ...at, delta: event.delta, logprobs: [] }]];
    }
    return [
      ["response.output_text.done", { ...at, text: block.text, logprobs: [] }],
      ["response.content_part.done", { ...at, part: outputText(block.text) }],
    ];
  }
  if (block.type === "reasoning") {
    const at = { summary_index: 0 };
    if (event.type === "start") {
      return [["response.reasoning_summary_part.added", { ...at, part: summaryText("") }]];
    }
    if (event.type === "delta") {
      return [["response.reasoning_summary_text.delta", { ...at, delta: event.delta }]];
    }
    return [
      ["response.reasoning_summary_text.done", { ...at, text: block.text }],
      ["response.reasoning_summary_part.done", { ...at, part: summaryText(block.text) }],
    ];
  }
  // A tool search call carries its arguments whole, in the item alone.
  if (event.type === "start" || itemType === "tool_search_call") return [];
  if (itemType === "function_call") {
    return event.type === "delta"
      ? [["response.function_call_arguments.delta", { delta: event.delta }]]
      : [["response.function_call_arguments.done", { arguments: toolInput(block, tools) }]];
  }
  // The model wraps custom tool text in JSON, so the text is known only once the JSON is complete.
  if (event.type === "delta") return [];
  const input = toolInput(block, tools);
  return [
    ["response.custom_tool_call_input.delta", { delta: input }],
    ["response.custom_tool_call_input.done", { input }],
  ];
}

/** One output item: complete, or empty as it is first announced. */
function responsesItem(
  block: GenerationBlock,
  tools: GatewayRequestTools,
  id: string,
  complete = true,
): Json {
  if (block.type === "reasoning") {
    return { id, type: "reasoning", summary: complete ? [summaryText(block.text)] : [] };
  }
  const status = complete ? "completed" : "in_progress";
  if (block.type === "text") {
    return {
      id,
      type: "message",
      role: "assistant",
      status,
      phase: "final_answer",
      content: complete ? [outputText(block.text)] : [],
    };
  }
  const call = { id, call_id: block.id, name: block.name, status };
  const input = complete ? toolInput(block, tools) : "";
  const item = tools.customTools.has(block.name)
    ? { ...call, type: "custom_tool_call", input }
    : { ...call, type: "function_call", arguments: input };
  return tools.names ? restoreNamespacedItem(item, tools.names) : item;
}

/** Item ids carry the prefix the Responses API requires when a client sends them back. */
function itemId(block: GenerationBlock, tools: GatewayRequestTools): string {
  if (block.type === "text") return `msg_${uniqueId()}`;
  if (block.type === "reasoning") return `rs_${uniqueId()}`;
  return `${tools.customTools.has(block.name) ? "ctc" : "fc"}_${block.id}`;
}

function outputText(text: string): Json {
  return { type: "output_text", text, annotations: [], logprobs: [] };
}

function summaryText(text: string): Json {
  return { type: "summary_text", text };
}

function newResponse(model: string) {
  return {
    id: `resp_${uniqueId()}`,
    object: "response",
    created_at: unixTime(),
    model,
    status: "in_progress",
    background: false,
    completed_at: null,
    error: null,
    incomplete_details: null,
    instructions: null,
    max_output_tokens: null,
    output: [],
    parallel_tool_calls: true,
    previous_response_id: null,
    reasoning: null,
    store: false,
    temperature: null,
    text: { format: { type: "text" } },
    tool_choice: "auto",
    tools: [],
    top_p: null,
    truncation: "disabled",
    usage: null,
    metadata: {},
  };
}

/** `response` with its output, usage and the status for why the model stopped. */
function finishedResponse(
  response: ReturnType<typeof newResponse>,
  output: readonly Json[],
  { finishReason, usage }: Pick<CompletedGeneration, "finishReason" | "usage">,
) {
  const reason =
    finishReason === "length"
      ? "max_output_tokens"
      : finishReason === "content-filter"
        ? "content_filter"
        : undefined;
  return {
    ...response,
    status: reason ? "incomplete" : "completed",
    completed_at: reason ? null : unixTime(),
    incomplete_details: reason ? { reason } : null,
    output,
    usage: {
      ...tokenCounts(usage, "input_tokens", "output_tokens"),
      input_tokens_details: { cached_tokens: usage.inputTokenDetails.cacheReadTokens ?? 0 },
      output_tokens_details: { reasoning_tokens: usage.outputTokenDetails.reasoningTokens ?? 0 },
    },
  };
}

// OpenAI Chat Completions

async function* chatFrames(
  model: string,
  events: AsyncIterable<GenerationEvent>,
  tools: GatewayRequestTools,
): AsyncGenerator<string> {
  const envelope = {
    id: `chatcmpl-${uniqueId()}`,
    object: "chat.completion.chunk",
    created: unixTime(),
    model,
  };
  const chunk = (delta: Json, finishReason: string | null = null) => ({
    ...envelope,
    choices: [{ index: 0, delta, finish_reason: finishReason }],
  });
  const indexes = new Map<GenerationBlock, number>();

  yield data(chunk({ role: "assistant", content: "" }));
  for await (const event of events) {
    if (event.type === "failure") {
      yield data(gatewayErrorResponse("openai-chat", gatewayFailure(event.error)));
      continue;
    }
    if (event.type === "finish") {
      yield data({
        ...chunk({}, chatFinishReason(event.finishReason)),
        usage: chatUsage(event.usage),
      });
      yield "data: [DONE]\n\n";
      continue;
    }

    const { block } = event;
    if (block.type !== "tool") {
      if (event.type !== "delta") continue;
      const field = block.type === "text" ? "content" : "reasoning_content";
      yield data(chunk({ [field]: event.delta }));
      continue;
    }
    if (event.type === "start") indexes.set(block, indexes.size);
    const index = indexes.get(block);
    const custom = tools.customTools.has(block.name);
    if (event.type === "start") {
      yield data(chunk({ tool_calls: [{ index, ...chatToolCall(block, tools, "") }] }));
    } else if (event.type === "delta" && !custom) {
      yield data(chunk({ tool_calls: [{ index, function: { arguments: event.delta } }] }));
    } else if (event.type === "end" && custom && block.input !== undefined) {
      const input = toolInput(block, tools);
      yield data(chunk({ tool_calls: [{ index, custom: { input } }] }));
    }
  }
}

function chatObject(
  model: string,
  { blocks, finishReason, usage }: CompletedGeneration,
  tools: GatewayRequestTools,
): Json {
  const prose = (type: "text" | "reasoning") =>
    blocks.flatMap((block) => (block.type === type ? block.text : [])).join("");
  const reasoning = prose("reasoning");
  const toolCalls = blocks.flatMap((block) =>
    block.type === "tool" ? chatToolCall(block, tools, toolInput(block, tools)) : [],
  );
  return {
    id: `chatcmpl-${uniqueId()}`,
    object: "chat.completion",
    created: unixTime(),
    model,
    choices: [
      {
        index: 0,
        message: {
          role: "assistant",
          content: prose("text") || null,
          ...(reasoning ? { reasoning_content: reasoning } : {}),
          ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {}),
        },
        finish_reason: chatFinishReason(finishReason),
      },
    ],
    usage: chatUsage(usage),
  };
}

function chatToolCall({ id, name }: ToolBlock, tools: GatewayRequestTools, input: string): Json {
  return tools.customTools.has(name)
    ? { id, type: "custom", custom: { name, input } }
    : { id, type: "function", function: { name, arguments: input } };
}

function chatFinishReason(reason: FinishReason): string {
  if (reason === "tool-calls") return "tool_calls";
  if (reason === "content-filter") return "content_filter";
  return reason === "length" ? "length" : "stop";
}

function chatUsage(usage: LanguageModelUsage): Json {
  return {
    ...tokenCounts(usage, "prompt_tokens", "completion_tokens"),
    prompt_tokens_details: { cached_tokens: usage.inputTokenDetails.cacheReadTokens ?? 0 },
    completion_tokens_details: {
      reasoning_tokens: usage.outputTokenDetails.reasoningTokens ?? 0,
    },
  };
}

// Anthropic Messages

async function* anthropicFrames(
  model: string,
  events: AsyncIterable<GenerationEvent>,
): AsyncGenerator<string> {
  const indexes = new Map<GenerationBlock, number>();

  yield sse({ type: "message_start", message: newMessage(model) });
  for await (const event of events) {
    if (event.type === "failure") {
      const failure = gatewayErrorResponse("anthropic-messages", gatewayFailure(event.error));
      yield sse({ type: "error", ...failure });
      continue;
    }
    if (event.type === "finish") {
      yield sse({
        type: "message_delta",
        delta: { stop_reason: anthropicStopReason(event.finishReason), stop_sequence: null },
        usage: anthropicUsage(event.usage),
      });
      yield sse({ type: "message_stop" });
      continue;
    }

    const { block } = event;
    if (block.type === "reasoning") continue;
    if (event.type === "start") indexes.set(block, indexes.size);
    const index = indexes.get(block);
    if (event.type === "start") {
      const content =
        block.type === "text"
          ? { type: "text", text: "" }
          : { type: "tool_use", id: block.id, name: block.name, input: {} };
      yield sse({ type: "content_block_start", index, content_block: content });
    } else if (event.type === "delta") {
      const delta =
        block.type === "text"
          ? { type: "text_delta", text: event.delta }
          : { type: "input_json_delta", partial_json: event.delta };
      yield sse({ type: "content_block_delta", index, delta });
    } else {
      yield sse({ type: "content_block_stop", index });
    }
  }
}

function anthropicObject(
  model: string,
  { blocks, finishReason, usage }: CompletedGeneration,
): Json {
  return {
    ...newMessage(model),
    content: blocks.flatMap((block): Json | [] => {
      // Thinking needs a signature that only Anthropic can make, so reasoning is left out.
      if (block.type === "reasoning") return [];
      return block.type === "text"
        ? { type: "text", text: block.text }
        : {
            type: "tool_use",
            id: block.id,
            name: block.name,
            input: toolInputRecord(block.input),
          };
    }),
    stop_reason: anthropicStopReason(finishReason),
    usage: anthropicUsage(usage),
  };
}

function newMessage(model: string): Json {
  return {
    id: `msg_${uniqueId()}`,
    type: "message",
    role: "assistant",
    model,
    content: [],
    stop_reason: null,
    stop_sequence: null,
    usage: { input_tokens: 0, output_tokens: 0 },
  };
}

function anthropicStopReason(reason: FinishReason): string {
  if (reason === "tool-calls") return "tool_use";
  if (reason === "content-filter") return "refusal";
  return reason === "length" ? "max_tokens" : "end_turn";
}

/** Anthropic counts cached input apart from `input_tokens`; the AI SDK total includes it. */
function anthropicUsage({
  inputTokens,
  inputTokenDetails,
  outputTokens,
}: LanguageModelUsage): Json {
  return {
    input_tokens: inputTokenDetails.noCacheTokens ?? inputTokens ?? 0,
    cache_read_input_tokens: inputTokenDetails.cacheReadTokens ?? 0,
    cache_creation_input_tokens: inputTokenDetails.cacheWriteTokens ?? 0,
    output_tokens: outputTokens ?? 0,
  };
}

// Shared by the protocols

/**
 * A complete call's input as the client expects it: the JSON the model wrote, or
 * for a custom tool the free text inside that JSON.
 */
function toolInput({ name, input = "" }: ToolBlock, tools: GatewayRequestTools): string {
  if (!tools.customTools.has(name)) return input;
  const parsed = json.parse(input);
  const text = isRecord(parsed) ? parsed.input : parsed;
  return typeof text === "string" ? text : input;
}

/** Input, output and total tokens under one OpenAI API's names for the first two. */
function tokenCounts(usage: LanguageModelUsage, inputName: string, outputName: string): Json {
  const { inputTokens = 0, outputTokens = 0 } = usage;
  return {
    [inputName]: inputTokens,
    [outputName]: outputTokens,
    total_tokens: inputTokens + outputTokens,
  };
}

function uniqueId(): string {
  return crypto.randomUUID().replaceAll("-", "");
}

function unixTime(): number {
  return Math.floor(Date.now() / 1000);
}

/** One server-sent event, named after its payload's type. */
function sse(payload: { readonly type: string } & Json): string {
  return `event: ${payload.type}\n${data(payload)}`;
}

function data(payload: Readonly<Json>): string {
  return `data: ${JSON.stringify(payload)}\n\n`;
}
