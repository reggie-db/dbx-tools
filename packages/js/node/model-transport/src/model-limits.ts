/**
 * Documented model limits applied to AI SDK calls.
 *
 * Some models reject or ignore request controls that other models accept. The
 * model catalog marks a model whose forced tool choice is unsupported or unsafe
 * (GLM 5.x ignores it and streams without end), and a Claude that accepts only
 * adaptive thinking. A forced tool call to the first kind fails before it is
 * sent; budgeted thinking for the second becomes adaptive, and its adaptive
 * thinking streams with the display the shared model rules pick. The gateway
 * applies the same forced tool choice rule to wire bodies.
 *
 * @module
 */

import { adaptiveThinkingFor, withThinkingDisplay } from "@dbx-tools/model";
import { isRecord } from "@dbx-tools/shared-core";
import type { JSONValue, LanguageModelMiddleware } from "ai";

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
          if (!options) continue;
          const thinking = adaptiveThinking(options, model.modelId);
          if (thinking === options.thinking) continue;
          providerOptions[name] = { ...options, thinking } as NonNullable<typeof options>;
          changed = true;
        }
        if (changed) next = { ...next, providerOptions };
      }
      return next;
    },
  };
}

/**
 * Anthropic `thinking` for a model that documents adaptive control: budgeted
 * thinking becomes adaptive, a call that sets only an effort gets adaptive
 * thinking, and adaptive thinking gets a display that streams it. The same
 * value when nothing changes.
 */
function adaptiveThinking(
  options: Readonly<Record<string, JSONValue | undefined>>,
  modelId: string,
): JSONValue | undefined {
  const thinking = options.thinking;
  const record = isRecord(thinking) ? thinking : undefined;
  let adaptive: JSONValue | undefined = thinking;
  if (record?.type === "enabled") {
    const { budgetTokens: _budget, ...rest } = record;
    adaptive = { ...rest, type: "adaptive" };
  } else if (thinking === undefined) {
    return adaptiveThinkingFor(modelId, "adaptive", options.effort);
  }
  return withThinkingDisplay(adaptive, modelId);
}
