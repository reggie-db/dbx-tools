/**
 * Forced tool choice for models that reject it.
 *
 * Some models (Claude Opus 5.6, for one) reject `tool_choice` `any` or a named
 * tool, and cannot turn thinking off to accept it. The gateway sends those
 * requests with `tool_choice: "auto"` and a short note at the end of the
 * conversation asking for the tool call. The note goes last so the cached
 * prompt prefix (tools, system prompt and earlier turns) stays the same.
 *
 * @module
 */

import { isRecord } from "@dbx-tools/shared-core";
import type { ClientProtocol } from "@dbx-tools/shared-model";

/** What a forced `tool_choice` requires, decoded from any client protocol. */
export interface ForcedToolChoice {
  /** The one tool to call, when the client names it. */
  readonly tool?: string;
  /** Tools the call must come from, from an `allowed_tools` choice. */
  readonly allowed?: readonly string[];
}

/**
 * Decode a forced `tool_choice`: Chat and Responses `required` or a named
 * function or custom tool, Responses and Chat `allowed_tools` with mode
 * `required`, and Anthropic `any` or a named `tool`. Undefined when the choice
 * does not force a tool call.
 */
export function forcedToolChoice(choice: unknown): ForcedToolChoice | undefined {
  if (choice === "required") return {};
  if (!isRecord(choice)) return undefined;
  if (choice.type === "any") return {};
  if (choice.type === "allowed_tools") {
    const allowed = isRecord(choice.allowed_tools) ? choice.allowed_tools : choice;
    if (allowed.mode !== "required") return undefined;
    const names = (Array.isArray(allowed.tools) ? allowed.tools : []).flatMap((tool) => {
      const name = toolName(tool);
      return name ? [name] : [];
    });
    return names.length > 0 ? { allowed: names } : {};
  }
  if (choice.type === "tool" || choice.type === "function" || choice.type === "custom") {
    const tool = toolName(choice);
    return tool ? { tool } : {};
  }
  return undefined;
}

/** The note asking the model for the tool call `forced` requires. */
export function forcedToolChoiceNote(forced: ForcedToolChoice): string {
  if (forced.tool) {
    return `(Respond only by calling the ${forced.tool} tool. Do not reply with text alone.)`;
  }
  if (forced.allowed?.length) {
    return `(Respond by calling one or more of these tools: ${forced.allowed.join(", ")}. Do not reply with text alone.)`;
  }
  return "(Respond by calling one or more of the provided tools. Do not reply with text alone.)";
}

/**
 * Rewrite a request that forces a tool call into `tool_choice: "auto"` plus a
 * trailing note, in the client protocol's own fields so direct and translated
 * routes both carry it. Returns `body` unchanged when nothing is forced.
 */
export function emulateForcedToolChoice(
  body: Readonly<Record<string, unknown>>,
  protocol: ClientProtocol,
): Readonly<Record<string, unknown>> {
  const forced = forcedToolChoice(body.tool_choice);
  if (!forced) return body;
  const note = forcedToolChoiceNote(forced);
  if (protocol === "anthropic-messages") {
    const choice = isRecord(body.tool_choice) ? body.tool_choice : {};
    return {
      ...body,
      tool_choice: {
        type: "auto",
        ...(choice.disable_parallel_tool_use === undefined
          ? {}
          : { disable_parallel_tool_use: choice.disable_parallel_tool_use }),
      },
      messages: withAnthropicNote(body.messages, note),
    };
  }
  if (protocol === "openai-responses") {
    const input =
      typeof body.input === "string"
        ? [{ type: "message", role: "user", content: [{ type: "input_text", text: body.input }] }]
        : Array.isArray(body.input)
          ? body.input
          : [];
    return {
      ...body,
      tool_choice: autoChoice(body.tool_choice),
      input: [
        ...input,
        { type: "message", role: "user", content: [{ type: "input_text", text: note }] },
      ],
    };
  }
  if (protocol === "openai-chat") {
    const messages = Array.isArray(body.messages) ? body.messages : [];
    return {
      ...body,
      tool_choice: autoChoice(body.tool_choice),
      messages: [...messages, { role: "user", content: note }],
    };
  }
  return body;
}

/** `auto`, keeping an `allowed_tools` restriction so the call stays among those tools. */
function autoChoice(choice: unknown): unknown {
  if (!isRecord(choice) || choice.type !== "allowed_tools") return "auto";
  if (isRecord(choice.allowed_tools)) {
    return { ...choice, allowed_tools: { ...choice.allowed_tools, mode: "auto" } };
  }
  return { ...choice, mode: "auto" };
}

/** Add `note` to the final user turn, or as a new user turn after an assistant one. */
function withAnthropicNote(messages: unknown, note: string): unknown[] {
  const list = Array.isArray(messages) ? [...messages] : [];
  const last = list.at(-1);
  const block = { type: "text", text: note };
  if (isRecord(last) && last.role === "user") {
    const content =
      typeof last.content === "string"
        ? [{ type: "text", text: last.content }]
        : Array.isArray(last.content)
          ? last.content
          : [];
    list[list.length - 1] = { ...last, content: [...content, block] };
    return list;
  }
  return [...list, { role: "user", content: [block] }];
}

function toolName(value: unknown): string | undefined {
  if (!isRecord(value)) return undefined;
  const fn = isRecord(value.function) ? value.function : undefined;
  const name = fn?.name ?? value.name;
  return typeof name === "string" && name.length > 0 ? name : undefined;
}
