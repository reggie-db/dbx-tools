/**
 * Builds a conversation every AI SDK provider accepts from the turns of any
 * client protocol.
 *
 * @module
 */

import type { ModelMessage, TextPart, ToolCallPart } from "ai";

import { UNRECORDED_TOOL_RESULT, type ContentPart, type ToolOutput } from "./_content.ts";

/** A tool call and the last result the client sent for it. */
interface AnsweredCall {
  readonly part: ToolCallPart;
  output?: ToolOutput;
}

interface UserTurn {
  readonly role: "user";
  readonly content: string | ContentPart[];
}

/** Consecutive assistant messages, which together are one model turn. */
interface AssistantTurn {
  readonly role: "assistant";
  readonly messages: Array<Array<TextPart | ToolCallPart>>;
  readonly calls: AnsweredCall[];
}

/**
 * Collects turns in the order a client sent them. {@link messages} lays them
 * out by the strictest provider rules, so one history works on every model:
 *
 * - System text comes first, as one message. Blank turns are dropped.
 * - A turn's calls are in one assistant message, as Chat Completions requires.
 * - Results come right after their turn, in call order, as Anthropic requires;
 *   Codex has sent results after a later turn's calls. A result answers the
 *   latest earlier call with its id, because some clients reuse ids, and is
 *   dropped when there is none.
 * - A call the client never answered gets a placeholder result once a later
 *   turn shows the conversation moved on. Calls in the last turn stay pending.
 */
export class Conversation {
  private readonly systemTexts: string[] = [];
  private readonly turns: Array<UserTurn | AssistantTurn> = [];
  private readonly latestCalls = new Map<unknown, AnsweredCall>();
  /** The assistant turn that the next assistant message continues. */
  private openTurn: AssistantTurn | undefined;

  /** Add system or developer instructions. */
  system(text: string): void {
    if (text.trim()) this.systemTexts.push(text);
  }

  /** Add one user message. */
  user(content: string | ContentPart[]): void {
    if (content.length === 0) return;
    this.openTurn = undefined;
    this.turns.push({ role: "user", content });
  }

  /** Add one assistant message. */
  assistant(parts: ReadonlyArray<TextPart | ToolCallPart>): void {
    // Claude rejects a blank text block, which other models send beside tool calls.
    const message = parts.filter((part) => part.type === "tool-call" || part.text.trim());
    if (message.length === 0) return;
    if (!this.openTurn) {
      this.openTurn = { role: "assistant", messages: [], calls: [] };
      this.turns.push(this.openTurn);
    }
    this.openTurn.messages.push(message);
    for (const part of message) {
      if (part.type !== "tool-call") continue;
      const call = { part };
      this.openTurn.calls.push(call);
      this.latestCalls.set(part.toolCallId, call);
    }
  }

  /** Add the result of an earlier tool call. */
  toolResult(callId: unknown, output: ToolOutput): void {
    const call = this.latestCalls.get(callId);
    if (!call) return;
    call.output = output;
    this.openTurn = undefined;
  }

  /** The conversation so far as AI SDK messages. */
  messages(): ModelMessage[] {
    const system = this.systemTexts.join("\n\n");
    return [
      ...(system ? [{ role: "system" as const, content: system }] : []),
      ...this.turns.flatMap((turn, index): ModelMessage[] =>
        turn.role === "user" ? [turn] : assistantMessages(turn, index < this.turns.length - 1),
      ),
    ];
  }
}

function assistantMessages(turn: AssistantTurn, movedOn: boolean): ModelMessage[] {
  if (turn.calls.length === 0) {
    return turn.messages.map((parts) => ({
      role: "assistant",
      content: parts.map((part) => (part.type === "text" ? part.text : "")).join(""),
    }));
  }
  const results = turn.calls.flatMap(({ part, output }): ModelMessage[] => {
    const { toolCallId, toolName } = part;
    const recorded =
      output ?? (movedOn ? ({ type: "text", value: UNRECORDED_TOOL_RESULT } as const) : undefined);
    return recorded
      ? [
          {
            role: "tool",
            content: [{ type: "tool-result", toolCallId, toolName, output: recorded }],
          },
        ]
      : [];
  });
  return [{ role: "assistant", content: turn.messages.flat() }, ...results];
}
