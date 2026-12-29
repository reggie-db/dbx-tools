import {
  GENIE_PROGRESS_PART_TYPE,
  GenieProgressPartDataSchema,
  TOOL_PROGRESS_PART_TYPE,
  ToolProgressPartDataSchema,
} from "@dbx-tools/shared-mastra";
import { getToolOrDynamicToolName, isToolUIPart, type UIMessage } from "ai";
import type { ToolEvent } from "../react/types.ts";

/** Project native AI SDK tool parts from persisted messages onto pill state. */
export function toolEventsFromParts(parts: UIMessage["parts"]): ToolEvent[] {
  const events = parts.filter(isToolUIPart).map<ToolEvent>((part) => {
    const error = part.state === "output-error";
    const done = part.state === "output-available";
    return {
      id: part.toolCallId,
      toolName: getToolOrDynamicToolName(part),
      status: error ? "error" : done ? "done" : "running",
      input: part.input,
      ...(done ? { output: part.output } : error ? { output: { error: part.errorText } } : {}),
    };
  });
  const byId = new Map<string, ToolEvent>(events.map((event) => [event.id, event]));
  for (const part of parts) {
    const progress =
      part.type === GENIE_PROGRESS_PART_TYPE
        ? GenieProgressPartDataSchema.safeParse(part.data)
        : part.type === TOOL_PROGRESS_PART_TYPE
          ? ToolProgressPartDataSchema.safeParse(part.data)
          : undefined;
    if (!progress) continue;
    if (!progress.success) continue;
    const event = byId.get(progress.data.toolCallId);
    if (!event) continue;
    const update = progress.data.event;
    if (update.type !== "tool_call") {
      event.progress = [...(event.progress ?? []), update];
      continue;
    }
    const { type: _type, ...call } = update;
    const known = byId.get(call.id);
    if (known) {
      Object.assign(known, call);
    } else {
      byId.set(call.id, call);
      event.children = [...(event.children ?? []), call];
    }
  }
  return events;
}

/** Merge persisted native parts with richer live progress by tool-call id. */
export function mergeToolEvents(
  persisted: ToolEvent[],
  live: ToolEvent[] | undefined,
  terminalState?: "done" | "error",
): ToolEvent[] {
  const merged = new Map(persisted.map((event) => [event.id, event]));
  for (const event of live ?? []) {
    const prior = merged.get(event.id);
    merged.set(
      event.id,
      prior
        ? {
            ...prior,
            ...event,
            status: prior.status === "running" ? event.status : prior.status,
            ...(prior.output !== undefined ? { output: prior.output } : {}),
          }
        : event,
    );
  }
  const events = [...merged.values()];
  if (!terminalState) return events;
  return events.map((event) =>
    event.status === "running"
      ? {
          ...event,
          status: terminalState === "done" ? "cancelled" : terminalState,
          ...(terminalState === "error"
            ? { output: { error: "The assistant stream ended before this tool returned." } }
            : {}),
        }
      : event,
  );
}
