/**
 * Namespaced Responses tools for models that do not support them.
 *
 * Codex sends MCP tools as `namespace` tools and runs a returned call only when
 * it names both the namespace and the member. GPT models on OpenAI-backed
 * routes do that natively. Other models see a namespace as one tool with no
 * parameters, or lose the namespace on the way back. For those, each member is
 * presented as its own function under a provider-safe flat name, and returned
 * calls are mapped back to the original namespace and name.
 *
 * Codex can also defer MCP tools behind its own `tool_search` tool, which it
 * runs itself (`execution: "client"`). Those models get it as a function too:
 * a returned call goes back as a `tool_search_call`, a replayed search becomes
 * a function call and its result, and the tools a search loaded become
 * callable functions.
 *
 * One {@link NamespacedToolNames} map is built per request and used for the
 * tools, replayed calls, `tool_choice`, `allowed_tools` and tools loaded
 * through `tool_search_output`, then for the response.
 *
 * @module
 */

import { createHash } from "node:crypto";
import { isRecord, parseRecord } from "@dbx-tools/shared-core";

import {
  declaredToolNames,
  loadedToolLists,
  nonEmptyString,
  records,
  RESPONSES_CALL_OUTPUT_TYPES,
  stringValue,
} from "./_wire.ts";

/** Longest function name accepted by every supported provider. */
const MAX_FUNCTION_NAME_LENGTH = 64;

/** One namespace member and its original identity. */
export interface NamespacedToolMember {
  readonly namespace: string;
  readonly name: string;
}

/** Reversible per-request mapping between namespace members and flat function names. */
export interface NamespacedToolNames {
  /** Flat function name for each member, keyed by its namespace and name. */
  readonly flatByMember: ReadonlyMap<string, string>;
  /** Original member for each flat function name. */
  readonly memberByFlat: ReadonlyMap<string, NamespacedToolMember>;
  /** Function name for Codex's client `tool_search` tool, when the request offers it. */
  readonly toolSearch?: string;
}

/** Function name preferred for Codex's client `tool_search` tool. */
const TOOL_SEARCH_FUNCTION = "tool_search";

/**
 * Build the flat names for every namespace member in a Responses body: its
 * `tools` and the tools loaded by `tool_search_output` input items. Undefined
 * when the body has no namespace members.
 */
export function namespacedToolNames(
  body: Readonly<Record<string, unknown>>,
): NamespacedToolNames | undefined {
  const lists = [body.tools, ...loadedToolLists(body.input)];
  const { topLevel: reserved, members } = declaredToolNames(lists);
  const searchable = lists.flatMap(records).some((tool) => tool.type === "tool_search");
  if (members.length === 0 && !searchable) return undefined;
  const flatByMember = new Map<string, string>();
  const memberByFlat = new Map<string, NamespacedToolMember>();
  const toolSearch = searchable
    ? reserved.has(TOOL_SEARCH_FUNCTION)
      ? providerSafeName(TOOL_SEARCH_FUNCTION, "tool_search")
      : TOOL_SEARCH_FUNCTION
    : undefined;
  if (toolSearch) reserved.add(toolSearch);
  for (const member of members) {
    const key = memberKey(member);
    if (flatByMember.has(key)) continue;
    let flat = providerSafeName(`${member.namespace}__${member.name}`);
    if (reserved.has(flat) || memberByFlat.has(flat)) {
      flat = providerSafeName(`${member.namespace}__${member.name}`, key);
    }
    flatByMember.set(key, flat);
    memberByFlat.set(flat, member);
  }
  return { flatByMember, memberByFlat, ...(toolSearch ? { toolSearch } : {}) };
}

/** Key for one member in {@link NamespacedToolNames.flatByMember}. */
function memberKey(member: NamespacedToolMember): string {
  return `${member.namespace}\u0000${member.name}`;
}

/** The flat name of `namespace`'s `name`, when it is a mapped member. */
function flatToolName(
  names: NamespacedToolNames,
  namespace: string | undefined,
  name: string | undefined,
): string | undefined {
  return namespace && name ? names.flatByMember.get(memberKey({ namespace, name })) : undefined;
}

/**
 * Flatten one Responses tool list: each namespace becomes its members as
 * functions under their flat names, with their own description and schema.
 */
function flattenNamespaceToolList(list: unknown, names: NamespacedToolNames): unknown {
  if (!Array.isArray(list)) return list;
  return list.flatMap((tool) => {
    if (isRecord(tool) && tool.type === "tool_search" && names.toolSearch) {
      return [
        {
          type: "function",
          name: names.toolSearch,
          ...(tool.description !== undefined ? { description: tool.description } : {}),
          parameters: isRecord(tool.parameters)
            ? tool.parameters
            : { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
        },
      ];
    }
    if (!isRecord(tool) || tool.type !== "namespace") return [tool];
    const namespace = nonEmptyString(tool.name);
    return records(tool.tools).flatMap((member) => {
      const flat = flatToolName(names, namespace, nonEmptyString(member.name));
      return flat
        ? [{ ...member, type: nonEmptyString(member.type) ?? "function", name: flat }]
        : [];
    });
  });
}

/**
 * Rewrite a Responses request body for a model without namespace support:
 * flat tools, flat replayed calls, and flat `tool_choice` and `allowed_tools`.
 */
export function flattenNamespacedRequest(
  body: Readonly<Record<string, unknown>>,
  names: NamespacedToolNames,
): Readonly<Record<string, unknown>> {
  // Tools a client tool search loaded become regular functions beside the request's own.
  const loaded = names.toolSearch
    ? loadedToolLists(body.input).flatMap(
        (list) => flattenNamespaceToolList(list, names) as unknown[],
      )
    : [];
  const tools = Array.isArray(body.tools)
    ? (flattenNamespaceToolList(body.tools, names) as unknown[])
    : undefined;
  const merged =
    tools || loaded.length > 0 ? uniqueByName([...(tools ?? []), ...loaded]) : undefined;
  return {
    ...body,
    ...(merged ? { tools: merged } : {}),
    ...(Array.isArray(body.input)
      ? {
          input: body.input.map((item) => {
            if (!isRecord(item)) return item;
            if (names.toolSearch && item.type === "tool_search_call") {
              return {
                type: "function_call",
                call_id: item.call_id,
                name: names.toolSearch,
                arguments: JSON.stringify(isRecord(item.arguments) ? item.arguments : {}),
              };
            }
            if (names.toolSearch && item.type === "tool_search_output") {
              const found = (flattenNamespaceToolList(item.tools, names) as unknown[]).flatMap(
                (tool) => (isRecord(tool) && nonEmptyString(tool.name) ? [tool.name] : []),
              );
              return {
                type: "function_call_output",
                call_id: item.call_id,
                output:
                  found.length > 0
                    ? `Loaded tools, now callable: ${found.join(", ")}`
                    : "No matching tools were found.",
              };
            }
            if (item.type === "tool_search_output" && Array.isArray(item.tools)) {
              return { ...item, tools: flattenNamespaceToolList(item.tools, names) };
            }
            return RESPONSES_CALL_OUTPUT_TYPES.has(item.type) ? flattenName(item, names) : item;
          }),
        }
      : {}),
    ...(body.tool_choice !== undefined
      ? { tool_choice: flattenToolChoice(body.tool_choice, names) }
      : {}),
  };
}

/** Map a flat function or custom tool call item back to its namespace and member name. */
export function restoreNamespacedItem(
  item: Record<string, unknown>,
  names: NamespacedToolNames,
): Record<string, unknown> {
  if (!RESPONSES_CALL_OUTPUT_TYPES.has(item.type)) return item;
  if (names.toolSearch && item.type === "function_call" && item.name === names.toolSearch) {
    return {
      type: "tool_search_call",
      ...(item.id !== undefined ? { id: item.id } : {}),
      call_id: item.call_id,
      ...(item.status !== undefined ? { status: item.status } : {}),
      execution: "client",
      arguments: parseRecord(item.arguments) ?? {},
    };
  }
  const member = names.memberByFlat.get(stringValue(item.name) ?? "");
  return member ? { ...item, namespace: member.namespace, name: member.name } : item;
}

/** Restore namespaced calls in one Responses object or streaming event. */
export function restoreNamespacedResponsesEvent(
  event: Readonly<Record<string, unknown>>,
  names: NamespacedToolNames,
): Readonly<Record<string, unknown>> {
  let next: Record<string, unknown> | undefined;
  if (Array.isArray(event.output)) {
    const output = event.output.map((item) =>
      isRecord(item) ? restoreNamespacedItem(item, names) : item,
    );
    next = { ...event, output };
  }
  if (isRecord(event.item)) {
    next = { ...(next ?? event), item: restoreNamespacedItem(event.item, names) };
  }
  if (isRecord(event.response)) {
    next = { ...(next ?? event), response: restoreNamespacedResponsesEvent(event.response, names) };
  }
  const type = stringValue(event.type);
  const member = type?.startsWith("response.function_call_arguments.")
    ? names.memberByFlat.get(stringValue(event.name) ?? "")
    : undefined;
  if (member) next = { ...(next ?? event), name: member.name, namespace: member.namespace };
  return next ?? event;
}

/** Restore namespaced calls in a Responses server-sent event stream. */
function restoreNamespacedResponsesStream(
  body: ReadableStream<Uint8Array>,
  names: NamespacedToolNames,
): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = "";
  // A tool_search_call carries its arguments whole, so its argument events are dropped.
  const searchItems = new Set<string>();
  const rewriteEvent = (event: string): string | undefined => {
    const lines = event.split("\n");
    const index = lines.findIndex((line) => line.startsWith("data:"));
    const data = index < 0 ? "" : lines[index]!.slice(5).trimStart();
    if (!data.startsWith("{")) return event;
    try {
      const parsed = JSON.parse(data) as unknown;
      if (!isRecord(parsed)) return event;
      const type = stringValue(parsed.type) ?? "";
      if (type.startsWith("response.function_call_arguments.")) {
        if (searchItems.has(stringValue(parsed.item_id) ?? "")) return undefined;
      }
      if (
        names.toolSearch &&
        isRecord(parsed.item) &&
        parsed.item.type === "function_call" &&
        parsed.item.name === names.toolSearch &&
        stringValue(parsed.item.id)
      ) {
        searchItems.add(String(parsed.item.id));
      }
      const restored = restoreNamespacedResponsesEvent(parsed, names);
      if (restored === parsed) return event;
      lines[index] = `data: ${JSON.stringify(restored)}`;
      return lines.join("\n");
    } catch {
      return event;
    }
  };
  const rewrite = (frame: string): string =>
    frame
      .split("\n\n")
      .map((event) => (event ? rewriteEvent(event) : event))
      .filter((event): event is string => event !== undefined)
      .join("\n\n");
  return body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        buffer += decoder.decode(chunk, { stream: true });
        const normalized = buffer.replace(/\r\n/g, "\n");
        const end = normalized.lastIndexOf("\n\n");
        if (end < 0) {
          buffer = normalized;
          return;
        }
        controller.enqueue(encoder.encode(rewrite(normalized.slice(0, end + 2))));
        buffer = normalized.slice(end + 2);
      },
      flush(controller) {
        buffer += decoder.decode();
        if (buffer) controller.enqueue(encoder.encode(rewrite(buffer)));
      },
    }),
  );
}

/**
 * Restore namespaced calls in a successful Responses `response`: a stream
 * event by event, or a JSON object. Other responses are returned unchanged.
 */
export async function restoreNamespacedResponse(
  response: Response,
  names: NamespacedToolNames,
): Promise<Response> {
  if (!response.ok || !response.body) return response;
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  const init = { status: response.status, statusText: response.statusText, headers };
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("text/event-stream")) {
    return new Response(restoreNamespacedResponsesStream(response.body, names), init);
  }
  if (!contentType.includes("json")) return response;
  const text = await response.text();
  try {
    const parsed = JSON.parse(text) as unknown;
    if (isRecord(parsed)) {
      return new Response(JSON.stringify(restoreNamespacedResponsesEvent(parsed, names)), init);
    }
  } catch {
    // Not JSON after all; pass the text through.
  }
  return new Response(text, init);
}

function flattenToolChoice(choice: unknown, names: NamespacedToolNames): unknown {
  if (!isRecord(choice) || choice.type !== "allowed_tools") return flattenName(choice, names);
  const flattenAllowed = (allowed: Record<string, unknown>) => ({
    ...allowed,
    tools: Array.isArray(allowed.tools)
      ? allowed.tools.map((tool) => flattenName(tool, names))
      : allowed.tools,
  });
  return isRecord(choice.allowed_tools)
    ? { ...choice, allowed_tools: flattenAllowed(choice.allowed_tools) }
    : flattenAllowed(choice);
}

/** `entry` under its flat name when it names a namespace member; otherwise unchanged. */
function flattenName(entry: unknown, names: NamespacedToolNames): unknown {
  if (!isRecord(entry)) return entry;
  const flat = flatToolName(names, nonEmptyString(entry.namespace), nonEmptyString(entry.name));
  if (!flat) return entry;
  const { namespace: _namespace, ...rest } = entry;
  return { ...rest, name: flat };
}

/**
 * `name` with characters outside `[A-Za-z0-9_-]` replaced, a leading letter or
 * underscore, and at most 64 characters. With `salt`, or when truncated, a
 * short stable hash keeps distinct members distinct.
 */
function providerSafeName(name: string, salt?: string): string {
  let safe = name.replace(/[^A-Za-z0-9_-]/g, "_");
  if (!/^[A-Za-z_]/.test(safe)) safe = `_${safe}`;
  if (salt === undefined && safe.length <= MAX_FUNCTION_NAME_LENGTH) return safe;
  const hash = createHash("sha256")
    .update(salt ?? name)
    .digest("hex")
    .slice(0, 8);
  return `${safe.slice(0, MAX_FUNCTION_NAME_LENGTH - hash.length - 1)}_${hash}`;
}

/** Tools with a name kept once, first occurrence first; unnamed tools are kept as they are. */
function uniqueByName(tools: readonly unknown[]): unknown[] {
  const seen = new Set<string>();
  return tools.filter((tool) => {
    const name = isRecord(tool) ? nonEmptyString(tool.name) : undefined;
    if (!name) return true;
    if (seen.has(name)) return false;
    seen.add(name);
    return true;
  });
}
