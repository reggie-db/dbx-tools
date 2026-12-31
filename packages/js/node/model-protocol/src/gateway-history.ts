/**
 * Repairs to a client's request history that every route needs, applied once
 * before routing: repeated items, Codex subagent history and lost namespaces.
 *
 * @module
 */

import { isRecord, toStableKey } from "@dbx-tools/shared-core";
import type { ClientProtocol } from "@dbx-tools/shared-model";

import { UNRECORDED_TOOL_RESULT } from "./_content.ts";
import {
  declaredToolNames,
  loadedToolLists,
  nonEmptyString,
  RESPONSES_CALL_OUTPUT_TYPES,
} from "./_wire.ts";

/** Lossless request normalization performed before routing or translation. */
export interface DeduplicatedGatewayRequest {
  readonly body: Readonly<Record<string, unknown>>;
  readonly duplicateItems: number;
  readonly duplicateTools: number;
}

/** Remove exact repeated wire items only when the protocol supplies a stable identity. */
export function deduplicateGatewayRequest(
  protocol: ClientProtocol,
  body: Readonly<Record<string, unknown>>,
): DeduplicatedGatewayRequest {
  const tools = deduplicateExactValues(body.tools, () => "tool");
  const input =
    protocol === "openai-responses"
      ? deduplicateExactValues(body.input, responseItemIdentity)
      : { value: body.input, duplicates: 0 };
  if (tools.duplicates === 0 && input.duplicates === 0) {
    return { body, duplicateItems: 0, duplicateTools: 0 };
  }
  return {
    body: {
      ...body,
      ...(tools.duplicates > 0 ? { tools: tools.value } : {}),
      ...(input.duplicates > 0 ? { input: input.value } : {}),
    },
    duplicateItems: input.duplicates,
    duplicateTools: tools.duplicates,
  };
}

function deduplicateExactValues(
  value: unknown,
  identity: (value: unknown) => string | undefined,
): { readonly value: unknown; readonly duplicates: number } {
  if (!Array.isArray(value) || value.length < 2) return { value, duplicates: 0 };
  const seen = new Map<string, Set<string>>();
  const retained: unknown[] = [];
  let duplicates = 0;
  for (const item of value) {
    const stableIdentity = identity(item);
    if (!stableIdentity) {
      retained.push(item);
      continue;
    }
    let payload: string;
    try {
      payload = toStableKey(item);
    } catch {
      retained.push(item);
      continue;
    }
    const payloads = seen.get(stableIdentity);
    if (payloads?.has(payload)) {
      duplicates += 1;
      continue;
    }
    if (payloads) payloads.add(payload);
    else seen.set(stableIdentity, new Set([payload]));
    retained.push(item);
  }
  return duplicates > 0 ? { value: retained, duplicates } : { value, duplicates: 0 };
}

function responseItemIdentity(value: unknown): string | undefined {
  if (!isRecord(value)) return undefined;
  const id = nonEmptyString(value.id);
  if (id) return `${nonEmptyString(value.type) ?? "item"}:id:${id}`;
  const callId = nonEmptyString(value.call_id);
  return callId &&
    (RESPONSES_CALL_OUTPUT_TYPES.has(value.type) || RESPONSES_OUTPUT_TYPES.has(value.type))
    ? `${String(value.type)}:call:${callId}`
    : undefined;
}

/** Result of {@link repairResponsesHistory}. */
export interface RepairedResponsesHistory {
  readonly body: Readonly<Record<string, unknown>>;
  /** Agent messages whose `encrypted_content` held readable text. */
  readonly readableAgentMessages: number;
  /** Tool calls that were given an output because the history had none. */
  readonly answeredCalls: number;
  /** Reasoning items removed because no backend can use them. */
  readonly droppedReasoning: number;
}

/**
 * Repair Responses history that OpenAI's API rejects.
 *
 * Codex puts a subagent's task in `encrypted_content` whether or not the parent
 * model encrypted it. A GPT backend returns ciphertext; Claude and Gemini
 * parents write readable text, which every backend then fails to decrypt. That
 * text becomes `input_text`, which any model can read. Ciphertext is unchanged.
 *
 * A reasoning item with neither `encrypted_content` nor `content` only refers to
 * a response the gateway does not store, so it is removed.
 *
 * A subagent that inherits its parent's history also inherits the `spawn_agent`
 * call that created it, without an output. Each call with no output anywhere in
 * the input gets a placeholder result once a later item that is not itself a
 * call shows the turn moved on. Trailing calls stay pending.
 */
export function repairResponsesHistory(
  protocol: ClientProtocol,
  body: Readonly<Record<string, unknown>>,
): RepairedResponsesHistory {
  const unchanged = { body, readableAgentMessages: 0, answeredCalls: 0, droppedReasoning: 0 };
  if (protocol !== "openai-responses" || !Array.isArray(body.input)) return unchanged;
  const input: readonly unknown[] = body.input.filter((item) => !isUnusableReasoning(item));
  const droppedReasoning = body.input.length - input.length;
  const answered = new Set(
    input.flatMap((item) =>
      isRecord(item) && RESPONSES_OUTPUT_TYPES.has(item.type) ? [item.call_id] : [],
    ),
  );
  let lastNonCall = input.length - 1;
  while (lastNonCall >= 0) {
    const item = input[lastNonCall];
    if (!isRecord(item) || !RESPONSES_CALL_OUTPUT_TYPES.has(item.type)) break;
    lastNonCall -= 1;
  }
  let readableAgentMessages = 0;
  let answeredCalls = 0;
  const next = input.flatMap((item, index): unknown[] => {
    if (!isRecord(item)) return [item];
    if (item.type === "agent_message" && Array.isArray(item.content)) {
      const parts: readonly unknown[] = item.content;
      if (!parts.some(isReadableEncryptedPart)) return [item];
      readableAgentMessages += 1;
      const content = parts.map((part) =>
        isReadableEncryptedPart(part) ? { type: "input_text", text: part.encrypted_content } : part,
      );
      return [{ ...item, content }];
    }
    const outputType = RESPONSES_CALL_OUTPUT_TYPES.get(item.type);
    const callId = nonEmptyString(item.call_id);
    if (!outputType || !callId || answered.has(callId) || index > lastNonCall) return [item];
    answeredCalls += 1;
    return [item, { type: outputType, call_id: callId, output: UNRECORDED_TOOL_RESULT }];
  });
  return readableAgentMessages + answeredCalls + droppedReasoning > 0
    ? {
        body: { ...body, input: next },
        readableAgentMessages,
        answeredCalls,
        droppedReasoning,
      }
    : unchanged;
}

const RESPONSES_OUTPUT_TYPES = new Set<unknown>(RESPONSES_CALL_OUTPUT_TYPES.values());

/** A Fernet token, or any other long unbroken base64 string. */
const OPAQUE_TOKEN_PATTERN = /^(?:gAAAA[\w=-]*|[\w+/=-]{64,})$/;

/** True for an `encrypted_content` part that holds text rather than ciphertext. */
function isReadableEncryptedPart(
  part: unknown,
): part is { readonly type: "encrypted_content"; readonly encrypted_content: string } {
  if (!isRecord(part) || part.type !== "encrypted_content") return false;
  const content = nonEmptyString(part.encrypted_content)?.trim();
  return content ? !OPAQUE_TOKEN_PATTERN.test(content) : false;
}

/** True for a reasoning item that carries only an id and a summary. */
function isUnusableReasoning(item: unknown): boolean {
  return (
    isRecord(item) &&
    item.type === "reasoning" &&
    !nonEmptyString(item.encrypted_content) &&
    !(Array.isArray(item.content) && item.content.length > 0)
  );
}

/** Result of {@link restoreFunctionCallNamespaces}. */
export interface RestoredFunctionCallNamespaces {
  readonly body: Readonly<Record<string, unknown>>;
  readonly restored: number;
}

/**
 * Restore the `namespace` on replayed Responses `function_call` and
 * `custom_tool_call` items.
 *
 * Codex groups MCP tools into `namespace` tools, and OpenAI rejects a replayed
 * call to a namespaced tool that omits its namespace. Calls produced by other
 * providers (Claude through Unified Responses) come back without one, so a
 * later turn routed to OpenAI fails. The namespace is filled only when the tool
 * name belongs to exactly one namespace among the request tools and loaded
 * `tool_search_output` items, and is not also a top-level tool.
 */
export function restoreFunctionCallNamespaces(
  protocol: ClientProtocol,
  body: Readonly<Record<string, unknown>>,
): RestoredFunctionCallNamespaces {
  const unchanged = { body, restored: 0 };
  if (protocol !== "openai-responses" || !Array.isArray(body.input)) return unchanged;
  const input: readonly unknown[] = body.input;
  if (!input.some(lacksNamespace)) return unchanged;
  const { topLevel, members } = declaredToolNames([body.tools, ...loadedToolLists(input)]);
  // A name two namespaces share maps to undefined.
  const owners = new Map<string, string | undefined>();
  for (const { namespace, name } of members) {
    owners.set(name, owners.has(name) && owners.get(name) !== namespace ? undefined : namespace);
  }
  let restored = 0;
  const next = input.map((item) => {
    if (!lacksNamespace(item)) return item;
    const name = nonEmptyString(item.name);
    const namespace = name && !topLevel.has(name) ? owners.get(name) : undefined;
    if (!namespace) return item;
    restored += 1;
    return { ...item, namespace };
  });
  return restored > 0 ? { body: { ...body, input: next }, restored } : unchanged;
}

function lacksNamespace(item: unknown): item is Record<string, unknown> {
  return (
    isRecord(item) && RESPONSES_CALL_OUTPUT_TYPES.has(item.type) && !nonEmptyString(item.namespace)
  );
}
