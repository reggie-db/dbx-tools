/**
 * Readers for untyped OpenAI and Anthropic wire records, shared by the gateway
 * decoder, history repairs and namespace mapping.
 *
 * @module
 */

import { isRecord, parseRecord } from "@dbx-tools/shared-core";

import type { NamespacedToolMember } from "./tool-namespaces.ts";

/** `value` when it is a record, otherwise an empty one. */
export function record(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

/** The record items of `value`; empty when it is not an array. */
export function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter((item) => isRecord(item)) : [];
}

/** A string, including an empty one. Use {@link nonEmptyString} for names and ids. */
export function stringValue(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/** A string with at least one character, for names and ids. */
export function nonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/** A finite number; numeric strings are not coerced. */
export function finiteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** Tool input as the object every provider requires; text that is not one goes under `input`. */
export function toolInputRecord(input: unknown): Record<string, unknown> {
  if (isRecord(input)) return input;
  if (typeof input !== "string" || !input.trim()) return {};
  return parseRecord(input) ?? { input };
}

/** Output item type that answers each Responses call the client runs. */
export const RESPONSES_CALL_OUTPUT_TYPES: ReadonlyMap<unknown, string> = new Map([
  ["function_call", "function_call_output"],
  ["custom_tool_call", "custom_tool_call_output"],
]);

/** Tool lists that `tool_search_output` items added to a Responses input. */
export function loadedToolLists(input: unknown): unknown[] {
  return records(input)
    .filter((item) => item.type === "tool_search_output")
    .map((item) => item.tools);
}

/** Names of the top-level tools and namespace members in Responses tool lists. */
export function declaredToolNames(lists: readonly unknown[]): {
  readonly topLevel: Set<string>;
  readonly members: NamespacedToolMember[];
} {
  const topLevel = new Set<string>();
  const members: NamespacedToolMember[] = [];
  for (const tool of lists.flatMap(records)) {
    const name = nonEmptyString(tool.name);
    if (!name) continue;
    if (tool.type !== "namespace") {
      topLevel.add(name);
      continue;
    }
    for (const member of records(tool.tools)) {
      const memberName = nonEmptyString(member.name);
      if (memberName) members.push({ namespace: name, name: memberName });
    }
  }
  return { topLevel, members };
}
