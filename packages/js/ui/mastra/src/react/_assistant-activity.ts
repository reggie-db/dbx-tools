import {
  AGENT_STATUS_PART_TYPE,
  AgentStatusPartDataSchema,
  MODEL_ROUTE_PART_TYPE,
  type AgentStatusPartData,
  type ModelRoutePartData,
} from "@dbx-tools/shared-mastra";
import { isToolUIPart, type UIMessage } from "ai";

import type { ThoughtSource } from "./_thought-activity.tsx";
import { selectedModelRoute } from "./selected-model-pill.tsx";
import type { ToolEvent } from "./types.ts";
import { lastToolPartIndex } from "../support/message-text.ts";

/** One ordered activity entry rendered before an assistant's answer text. */
export type AssistantActivityItem =
  | { type: "tool"; key: string; event: ToolEvent }
  | ({ type: "thought"; key: string } & ThoughtSource)
  | { type: "model"; key: string; route: NonNullable<ReturnType<typeof selectedModelRoute>> }
  | { type: "progress"; key: string; text: string }
  | { type: "status"; key: string; data: AgentStatusPartData; answerStarted?: boolean };

/** Preserve model reasoning and tool progress in the order they reached the message. */
export const assistantActivityItems = (
  parts: UIMessage["parts"],
  events: ToolEvent[],
): AssistantActivityItem[] => {
  const eventById = new Map(events.map((event) => [event.id, event]));
  const renderedEventIds = new Set<string>();
  const items: AssistantActivityItem[] = [];
  const statusById = new Map<string, Extract<AssistantActivityItem, { type: "status" }>>();
  let modelItem: Extract<AssistantActivityItem, { type: "model" }> | undefined;
  const lastTool = lastToolPartIndex(parts);

  const appendTool = (event: ToolEvent) => {
    if (renderedEventIds.has(event.id)) return;
    renderedEventIds.add(event.id);
    items.push({ type: "tool", key: `tool-${event.id}`, event });
  };

  for (const [index, part] of parts.entries()) {
    if (part.type === MODEL_ROUTE_PART_TYPE) {
      const route = selectedModelRoute({ parts: [part] });
      if (route) {
        if (modelItem) {
          modelItem.route = route;
        } else {
          modelItem = { type: "model", key: `model-${route.runId ?? "selected"}`, route };
          items.push(modelItem);
        }
      }
      continue;
    }
    if (part.type === AGENT_STATUS_PART_TYPE) {
      const parsed = AgentStatusPartDataSchema.safeParse(part.data);
      if (!parsed.success) continue;
      const existing = statusById.get(parsed.data.id);
      if (existing) {
        existing.data = parsed.data;
      } else {
        const item = {
          type: "status",
          key: `status-${parsed.data.id}`,
          data: parsed.data,
        } as const;
        statusById.set(parsed.data.id, item);
        items.push(item);
      }
      continue;
    }
    if (part.type === "reasoning") {
      const text = part.text.trim();
      if (text || part.state === "streaming") {
        items.push({
          type: "thought",
          key: `reasoning-${index}`,
          variant: "reasoning",
          text,
          streaming: part.state === "streaming",
          answerStarted: parts
            .slice(Math.max(index, lastTool) + 1)
            .some((candidate) => candidate.type === "text" && candidate.text.trim().length > 0),
        });
      }
      continue;
    }
    if (part.type === "text" && index < lastTool) {
      const text = part.text.trim();
      if (text) items.push({ type: "progress", key: `progress-${index}`, text });
      continue;
    }
    if (!isToolUIPart(part)) continue;
    const event = eventById.get(part.toolCallId);
    if (event) appendTool(event);
  }

  const answerStarted = parts
    .slice(lastTool + 1)
    .some((part) => part.type === "text" && part.text.trim().length > 0);
  for (const item of items) {
    if (
      item.type === "status" &&
      (item.data.presentation?.kind === "thinking" || item.data.presentation?.kind === "reasoning")
    ) {
      item.answerStarted = answerStarted;
    }
  }
  for (const event of events) appendTool(event);
  // Older runs persisted a correlated status before the authoritative model route.
  // Only routed selections (AI Decide, Smart Router) add information; a directly
  // chosen model is already known to the user, so its route stays out of Activity.
  const routed = modelItem ? ROUTED_SELECTIONS.has(modelItem.route.selection) : false;
  return items.filter((item) =>
    item.type === "model"
      ? routed
      : item.type !== "status" || !modelItem || item.data.id !== modelItem.key,
  );
};

/** Model-route selections made by a router rather than by the caller or agent. */
const ROUTED_SELECTIONS: ReadonlySet<ModelRoutePartData["selection"]> = new Set<
  ModelRoutePartData["selection"]
>(["ai-decide", "smart-router"]);
