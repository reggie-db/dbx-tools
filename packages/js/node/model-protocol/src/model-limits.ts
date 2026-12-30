/**
 * Documented model limits applied to AI SDK calls.
 *
 * Some models reject request controls that other models accept. Claude Opus 5.6,
 * for one, rejects a forced `tool_choice` and budgeted thinking, and cannot turn
 * thinking off to accept either. These helpers send each call in a form the
 * model accepts while keeping the caller's intent. The gateway applies the same
 * rules to wire bodies, using the same note text.
 *
 * @module
 */

import type { LanguageModelMiddleware } from "ai";

/** What a forced tool choice requires. */
export interface ForcedToolChoice {
  /** The one tool to call, when the caller names it. */
  readonly tool?: string;
  /** Tools the call must come from, from an `allowed_tools` choice. */
  readonly allowed?: readonly string[];
}

/** Documented limits a model's calls must respect. */
export interface DatabricksModelLimits {
  /**
   * False when the model rejects a forced tool choice. Calls that force one are
   * sent with `toolChoice: "auto"` and a note asking for the call.
   */
  readonly forcedToolChoice?: boolean;
  /**
   * True when the model accepts only adaptive thinking. Anthropic
   * `thinking: { type: "enabled" }` provider options become `adaptive`.
   */
  readonly adaptiveThinkingOnly?: boolean;
}

/**
 * The note asking the model for the tool call `forced` requires. It goes at the
 * end of the conversation, so the cached prompt prefix stays the same.
 */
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
 * Middleware that applies `limits` to every call. `providerNames` are the
 * provider-options namespaces whose Anthropic `thinking` option is adapted.
 */
export function modelLimitsMiddleware(
  limits: DatabricksModelLimits,
  providerNames: readonly string[],
): LanguageModelMiddleware {
  return {
    specificationVersion: "v4",
    async transformParams({ params }) {
      let next = params;
      const choice = params.toolChoice;
      if (
        limits.forcedToolChoice === false &&
        (choice?.type === "required" || choice?.type === "tool")
      ) {
        const note = forcedToolChoiceNote(choice.type === "tool" ? { tool: choice.toolName } : {});
        const prompt = [...params.prompt];
        const last = prompt.at(-1);
        if (last?.role === "user") {
          prompt[prompt.length - 1] = {
            ...last,
            content: [...last.content, { type: "text", text: note }],
          };
        } else {
          prompt.push({ role: "user", content: [{ type: "text", text: note }] });
        }
        next = { ...next, toolChoice: { type: "auto" }, prompt };
      }
      if (limits.adaptiveThinkingOnly && next.providerOptions) {
        let changed = false;
        const providerOptions = { ...next.providerOptions };
        for (const name of providerNames) {
          const options = providerOptions[name];
          const thinking = options?.thinking as Readonly<Record<string, unknown>> | undefined;
          if (
            typeof thinking !== "object" ||
            thinking === null ||
            Array.isArray(thinking) ||
            thinking.type !== "enabled"
          ) {
            continue;
          }
          const { budgetTokens: _budget, ...rest } = thinking;
          providerOptions[name] = {
            ...options,
            thinking: { ...rest, type: "adaptive" },
          } as NonNullable<typeof options>;
          changed = true;
        }
        if (changed) next = { ...next, providerOptions };
      }
      return next;
    },
  };
}
