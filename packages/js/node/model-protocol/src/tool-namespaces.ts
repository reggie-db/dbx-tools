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
import { isRecord } from "@dbx-tools/shared-core";

/** Longest function name accepted by every supported provider. */
const MAX_FUNCTION_NAME_LENGTH = 64;

/** One namespace member and its original identity. */
export interface NamespacedToolMember {
  readonly namespace: string;
  readonly name: string;
}

/** Reversible per-request mapping between namespace members and flat function names. */
export interface NamespacedToolNames {
  /** Flat function name for each member, keyed by {@link memberKey}. */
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
  const reserved = new Set<string>();
  const members: NamespacedToolMember[] = [];
  let searchable = false;
  for (const list of lists) {
    for (const tool of records(list)) {
      if (tool.type === "tool_search") searchable = true;
      const name = stringValue(tool.name);
      if (!name) continue;
      if (tool.type !== "namespace") {
        reserved.add(name);
        continue;
      }
      for (const member of records(tool.tools)) {
        const memberName = stringValue(member.name);
        if (memberName) members.push({ namespace: name, name: memberName });
      }
    }
  }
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
export function memberKey(member: NamespacedToolMember): string {
  return `${member.namespace}\u0000${member.name}`;
}

/** The flat name of `namespace`'s `name`, when it is a mapped member. */
export function flatToolName(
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
export function flattenNamespaceToolList(list: unknown, names: NamespacedToolNames): unknown {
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
    const namespace = stringValue(tool.name);
    return records(tool.tools).flatMap((member) => {
      const flat = flatToolName(names, namespace, stringValue(member.name));
      return flat ? [{ ...member, type: stringValue(member.type) ?? "function", name: flat }] : [];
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
                (tool) => (isRecord(tool) && stringValue(tool.name) ? [tool.name] : []),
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
            if (item.type !== "function_call") return item;
            const flat = flatToolName(names, stringValue(item.namespace), stringValue(item.name));
            if (!flat) return item;
            const { namespace: _namespace, ...rest } = item;
            return { ...rest, name: flat };
          }),
        }
      : {}),
    ...(body.tool_choice !== undefined
      ? { tool_choice: flattenToolChoice(body.tool_choice, names) }
      : {}),
  };
}

/** Map a flat function call item back to its namespace and member name. */
export function restoreNamespacedItem(item: unknown, names: NamespacedToolNames): unknown {
  if (!isRecord(item) || item.type !== "function_call") return item;
  if (names.toolSearch && item.name === names.toolSearch) {
    let parsed: unknown;
    try {
      parsed =
        typeof item.arguments === "string" && item.arguments ? JSON.parse(item.arguments) : {};
    } catch {
      parsed = {};
    }
    return {
      type: "tool_search_call",
      ...(item.id !== undefined ? { id: item.id } : {}),
      call_id: item.call_id,
      ...(item.status !== undefined ? { status: item.status } : {}),
      execution: "client",
      arguments: isRecord(parsed) ? parsed : {},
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
    next = { ...event, output: event.output.map((item) => restoreNamespacedItem(item, names)) };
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
export function restoreNamespacedResponsesStream(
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
  if (!isRecord(choice)) return choice;
  if (choice.type === "function") {
    const flat = flatToolName(names, stringValue(choice.namespace), stringValue(choice.name));
    if (!flat) return choice;
    const { namespace: _namespace, ...rest } = choice;
    return { ...rest, name: flat };
  }
  if (choice.type !== "allowed_tools") return choice;
  const flattenAllowed = (tools: unknown) =>
    Array.isArray(tools)
      ? tools.map((tool) => {
          if (!isRecord(tool)) return tool;
          const flat = flatToolName(names, stringValue(tool.namespace), stringValue(tool.name));
          if (!flat) return tool;
          const { namespace: _namespace, ...rest } = tool;
          return { ...rest, name: flat };
        })
      : tools;
  if (isRecord(choice.allowed_tools)) {
    return {
      ...choice,
      allowed_tools: { ...choice.allowed_tools, tools: flattenAllowed(choice.allowed_tools.tools) },
    };
  }
  return { ...choice, tools: flattenAllowed(choice.tools) };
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
    const name = isRecord(tool) ? stringValue(tool.name) : undefined;
    if (!name) return true;
    if (seen.has(name)) return false;
    seen.add(name);
    return true;
  });
}

function loadedToolLists(input: unknown): unknown[] {
  return records(input)
    .filter((item) => item.type === "tool_search_output")
    .map((item) => item.tools);
}

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter((item) => isRecord(item)) : [];
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}
