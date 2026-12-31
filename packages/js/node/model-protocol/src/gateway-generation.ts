/**
 * One ordered view of an AI SDK generation, shared by every protocol encoder.
 *
 * Providers report the same output differently. Some end text only when the
 * stream closes, some send a tool call in one part, and a failure can be an
 * error part, a finish without a reason or a thrown error.
 * {@link generationEvents} settles those differences once: each block starts
 * and ends once, text and reasoning end before the next block starts, and the
 * last event is one `finish` or one `failure`.
 *
 * @module
 */

import { toError } from "@dbx-tools/shared-core";
import type { GatewayFailure } from "@dbx-tools/shared-model-gateway";
import {
  InvalidArgumentError,
  InvalidDataContentError,
  InvalidPromptError,
  MissingToolResultsError,
  StreamProviderError,
  ToolChoiceViolationError,
  UnsupportedFunctionalityError,
  type FinishReason,
  type LanguageModelUsage,
  type TextStreamPart,
  type ToolSet,
} from "ai";

import { finiteNumber, nonEmptyString, record } from "./_wire.ts";

/** Text for the user. `text` grows with each delta. */
export interface TextBlock {
  readonly type: "text";
  text: string;
}

/** The model's reasoning, as far as the provider shows it. `text` grows with each delta. */
export interface ReasoningBlock {
  readonly type: "reasoning";
  text: string;
}

/** One tool call. */
export interface ToolBlock {
  readonly type: "tool";
  readonly id: string;
  readonly name: string;
  /**
   * The whole input as the model wrote it, normally JSON text. Set when the call
   * is complete, so it stays undefined on a call that was cut off.
   */
  input?: string;
}

/** One piece of model output. The same object is passed with each of its events. */
export type GenerationBlock = TextBlock | ReasoningBlock | ToolBlock;

/** One step of a generation. See {@link generationEvents} for the order. */
export type GenerationEvent =
  | { readonly type: "start" | "end"; readonly block: GenerationBlock }
  | { readonly type: "delta"; readonly block: GenerationBlock; readonly delta: string }
  | {
      readonly type: "finish";
      readonly finishReason: FinishReason;
      readonly usage: LanguageModelUsage;
    }
  | { readonly type: "failure"; readonly error: Error };

/** A finished generation, without tool calls that were cut off. */
export interface CompletedGeneration {
  readonly blocks: readonly GenerationBlock[];
  readonly finishReason: FinishReason;
  readonly usage: LanguageModelUsage;
}

type FinishPart = Extract<TextStreamPart<ToolSet>, { type: "finish" }>;

/** A tool call that has started but not ended. */
interface OpenTool {
  readonly block: ToolBlock;
  /** Input sent as deltas so far. */
  sent: string;
  /** Set when the SDK reported the call but could not parse its input. */
  unparsed?: boolean;
}

/**
 * Read AI SDK stream parts as ordered block events.
 *
 * `finish` comes only after the source has ended, so the SDK has reported usage
 * by the time a client sees the end of the response. After a `failure` the
 * source is still read to its end, for the same reason, but nothing more is
 * reported.
 */
export async function* generationEvents(
  source: AsyncIterable<TextStreamPart<ToolSet>>,
): AsyncGenerator<GenerationEvent, void, undefined> {
  const tools = new Map<string, OpenTool>();
  let prose: { readonly id: string; readonly block: TextBlock | ReasoningBlock } | undefined;
  let finish: FinishPart | undefined;
  let violation: ToolChoiceViolationError | undefined;
  let called = false;
  let failure: Error | undefined;

  const endProse = function* (): Generator<GenerationEvent, void> {
    if (prose) yield { type: "end", block: prose.block };
    prose = undefined;
  };
  const openTool = function* (id: string, name: string): Generator<GenerationEvent, OpenTool> {
    const existing = tools.get(id);
    if (existing) return existing;
    yield* endProse();
    const tool: OpenTool = { block: { type: "tool", id, name }, sent: "" };
    tools.set(id, tool);
    yield { type: "start", block: tool.block };
    return tool;
  };

  try {
    for await (const part of source) {
      if (failure) continue;
      switch (part.type) {
        case "text-delta":
        case "reasoning-delta": {
          if (!part.text) break;
          const type = part.type === "text-delta" ? "text" : "reasoning";
          if (prose?.id !== part.id || prose.block.type !== type) yield* endProse();
          if (!prose) {
            prose = { id: part.id, block: { type, text: "" } };
            yield { type: "start", block: prose.block };
          }
          prose.block.text += part.text;
          yield { type: "delta", block: prose.block, delta: part.text };
          break;
        }
        case "text-end":
        case "reasoning-end":
          if (prose?.id === part.id) yield* endProse();
          break;
        case "tool-input-start":
          yield* openTool(part.id, part.toolName);
          break;
        case "tool-input-delta": {
          const tool = tools.get(part.id);
          if (!tool || !part.delta) break;
          tool.sent += part.delta;
          yield { type: "delta", block: tool.block, delta: part.delta };
          break;
        }
        case "tool-call": {
          called = true;
          const tool = yield* openTool(part.toolCallId, part.toolName);
          // Some models send no input at all for a tool without parameters.
          const input: unknown = part.input || {};
          // The SDK reports input it could not parse as an invalid call with the raw text.
          const raw = part.invalid === true && typeof input === "string" ? input : undefined;
          if (!tool.sent) {
            tool.sent = raw ?? JSON.stringify(input);
            yield { type: "delta", block: tool.block, delta: tool.sent };
          }
          if (raw !== undefined) {
            // Badly written or cut off; the finish reason says which.
            tool.unparsed = true;
            break;
          }
          tool.block.input = tool.sent;
          tools.delete(part.toolCallId);
          yield { type: "end", block: tool.block };
          break;
        }
        case "finish":
          finish = part;
          break;
        case "error":
          // The model answered without following the tool choice. The answer still counts.
          if (ToolChoiceViolationError.isInstance(part.error)) {
            violation = part.error;
            break;
          }
          failure = toError(part.error);
          yield { type: "failure", error: failure };
          break;
        case "abort":
          failure = new DOMException(part.reason ?? "The model call was aborted", "AbortError");
          yield { type: "failure", error: failure };
          break;
      }
    }
  } catch (error) {
    if (!failure) {
      failure = toError(error);
      yield { type: "failure", error: failure };
    }
  }
  if (failure) return;

  const finishReason = finish && settledFinishReason(finish, violation, called);
  if (!finish || !finishReason) {
    yield { type: "failure", error: unfinishedError(finish?.rawFinishReason) };
    return;
  }
  yield* endProse();
  const cutOff = finishReason === "length" || finishReason === "content-filter";
  for (const { block, sent, unparsed } of tools.values()) {
    if (unparsed && !cutOff) block.input = sent;
    yield { type: "end", block };
  }
  yield { type: "finish", finishReason, usage: finish.totalUsage };
}

/**
 * Wait for the first event, so a call that fails before any output throws
 * instead of starting a response. Otherwise returns every event, first included.
 */
export async function startGeneration(
  events: AsyncGenerator<GenerationEvent, void, undefined>,
): Promise<AsyncGenerator<GenerationEvent, void, undefined>> {
  const first = await events.next();
  if (!first.done && first.value.type === "failure") {
    await events.return();
    throw first.value.error;
  }
  return (async function* () {
    try {
      if (!first.done) yield first.value;
      yield* events;
    } finally {
      await events.return();
    }
  })();
}

/** Read `events` to the end and return the whole generation, or throw its failure. */
export async function collectGeneration(
  events: AsyncIterable<GenerationEvent>,
): Promise<CompletedGeneration> {
  const blocks: GenerationBlock[] = [];
  let failure = unfinishedError();
  let finish: Extract<GenerationEvent, { type: "finish" }> | undefined;
  for await (const event of events) {
    if (event.type === "start") blocks.push(event.block);
    else if (event.type === "finish") finish = event;
    else if (event.type === "failure") failure = event.error;
  }
  if (!finish) throw failure;
  return {
    blocks: blocks.filter((block) => block.type !== "tool" || block.input !== undefined),
    finishReason: finish.finishReason,
    usage: finish.usage,
  };
}

/** SDK errors that mean the client's request cannot be sent, whatever the model. */
const INVALID_REQUEST_ERRORS = [
  InvalidArgumentError,
  InvalidDataContentError,
  InvalidPromptError,
  MissingToolResultsError,
  UnsupportedFunctionalityError,
];

/**
 * The status, message and provider code to report for a failed model call: 400
 * when the SDK rejected the client's request, the upstream error status when
 * there is one, and otherwise 502.
 */
export function gatewayFailure(error: unknown): GatewayFailure {
  const statusCode = finiteNumber(record(error).statusCode);
  const status = INVALID_REQUEST_ERRORS.some((type) => type.isInstance(error))
    ? 400
    : statusCode !== undefined && statusCode >= 400 && statusCode <= 599
      ? statusCode
      : 502;
  const code = StreamProviderError.isInstance(error) ? nonEmptyString(error.code) : undefined;
  return { status, message: toError(error).message, ...(code ? { code } : {}) };
}

/**
 * Why the model stopped, or undefined when the upstream response never
 * finished. A tool-choice violation carries the model's own reason, which the
 * SDK replaces with `error`. With tool choice `none` the SDK also withholds the
 * calls, so without a visible call `tool-calls` is a plain stop.
 */
function settledFinishReason(
  finish: FinishPart,
  violation: ToolChoiceViolationError | undefined,
  called: boolean,
): FinishReason | undefined {
  const reason = violation?.finishReason ?? finish.finishReason;
  if (violation && reason === "tool-calls" && !called) return "stop";
  // Chat upstreams say "stop" after a call they were told to make, but the client must answer it.
  if (reason === "stop" && called) return "tool-calls";
  if (reason === "error" || reason === "interrupted") return undefined;
  // The Responses and Anthropic providers report a truncated stream as "other" with no raw reason.
  return reason === "other" && !finish.rawFinishReason ? undefined : reason;
}

function unfinishedError(status?: string): Error {
  return new Error(
    status
      ? `The model response ended with status ${status}`
      : "The model response ended before it was complete",
  );
}
