/**
 * Forced tool choice detection.
 *
 * A request forces a tool call when its `tool_choice` requires one. The model
 * catalog's `capabilities.forced_tool_choice` is false for models that reject or
 * ignore a forced choice; the router never sends a forced request to them. A
 * named model fails with a 400, and AI Decide, Smart Router and fallback chains
 * skip it.
 *
 * @module
 */

import type { ForcedToolChoice } from "@dbx-tools/model-protocol";
import { isRecord } from "@dbx-tools/shared-core";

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

function toolName(value: unknown): string | undefined {
  if (!isRecord(value)) return undefined;
  const fn = isRecord(value.function) ? value.function : undefined;
  const name = fn?.name ?? value.name;
  return typeof name === "string" && name.length > 0 ? name : undefined;
}
