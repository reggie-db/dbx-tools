import {
  AGENT_STATUS_PART_TYPE,
  AgentStatusPartDataSchema,
  type AgentStatusPartData,
} from "@dbx-tools/shared-mastra";
import { isToolUIPart, type UIMessage } from "ai";

import type { ToolEvent } from "./types.ts";
import { lastToolPartIndex } from "../support/message-text.ts";
import { compactReasoningText, toolReasoningSections } from "../support/tool-events.ts";

/** One ordered activity entry rendered before an assistant's answer text. */
export type AssistantActivityItem =
  | { type: "tool"; key: string; event: ToolEvent }
  | { type: "thought"; key: string; text: string; streaming?: boolean; answerStarted?: boolean }
  | { type: "progress"; key: string; text: string }
  | { type: "status"; key: string; data: AgentStatusPartData };

/** Preserve model reasoning and tool progress in the order they reached the message. */
export const assistantActivityItems = (
  parts: UIMessage["parts"],
  events: ToolEvent[],
): AssistantActivityItem[] => {
  const eventById = new Map(events.map((event) => [event.id, event]));
  const renderedEventIds = new Set<string>();
  const items: AssistantActivityItem[] = [];
  const statusById = new Map<string, Extract<AssistantActivityItem, { type: "status" }>>();
  const lastTool = lastToolPartIndex(parts);

  const appendTool = (event: ToolEvent) => {
    if (renderedEventIds.has(event.id)) return;
    renderedEventIds.add(event.id);
    items.push({ type: "tool", key: `tool-${event.id}`, event });
    const thoughts = toolReasoningSections(event);
    if (thoughts.length > 0) {
      items.push({ type: "thought", key: `thought-${event.id}`, text: thoughts.join("\n\n") });
    }
  };

  for (const [index, part] of parts.entries()) {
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
      const text = compactReasoningText(part.text);
      if (text || part.state === "streaming") {
        items.push({
          type: "thought",
          key: `reasoning-${index}`,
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
      const text = compactReasoningText(part.text);
      if (text) items.push({ type: "progress", key: `progress-${index}`, text });
      continue;
    }
    if (!isToolUIPart(part)) continue;
    const event = eventById.get(part.toolCallId);
    if (event) appendTool(event);
  }

  for (const event of events) appendTool(event);
  return items;
};
