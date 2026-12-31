/**
 * Documented model limits applied to AI SDK calls.
 *
 * Some models reject or ignore request controls that other models accept. The
 * model catalog marks a model whose forced tool choice is unsupported or unsafe
 * (GLM 5.x ignores it and streams without end), and a Claude that accepts only
 * adaptive thinking. A forced tool call to the first kind fails before it is
 * sent; budgeted thinking for the second becomes adaptive. The gateway applies
 * the same forced tool choice rule to wire bodies.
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
   * False when the model rejects or ignores a forced tool choice. A call with
   * `toolChoice` `required` or `tool` throws before it is sent.
   */
  readonly forcedToolChoice?: boolean;
  /**
   * True when the model accepts only adaptive thinking. Anthropic
   * `thinking: { type: "enabled" }` provider options become `adaptive`.
   */
  readonly adaptiveThinkingOnly?: boolean;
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
    async transformParams({ params, model }) {
      let next = params;
      const choice = params.toolChoice;
      if (
        limits.forcedToolChoice === false &&
        (choice?.type === "required" || choice?.type === "tool")
      ) {
        throw new Error(
          `${model.modelId} rejects or ignores a forced tool choice; call it with toolChoice "auto" or choose another model`,
        );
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
