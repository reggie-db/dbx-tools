import { toModelDisplayName } from "@dbx-tools/shared-model";
import {
  Activity,
  type ActivityItem,
  type ActivityPresentation,
  type ActivityStatus,
} from "@dbx-tools/ui/react";
import { Settings2Icon, MessageSquareIcon, RouteIcon } from "lucide-react";
import { useMemo } from "react";
import { useActivityTiming } from "./_activity-timing.ts";
import { AiDecideDetails } from "./_ai-decide-details.tsx";
import type { AssistantActivityItem } from "./_assistant-activity.ts";
import { thoughtActivityItem } from "./_thought-activity.tsx";
import { ToolMarkdown } from "./markdown.tsx";
import { activitySemanticIcon, toolActivityItem } from "./tool-pill.tsx";
import type { ChatViewProps } from "./types.ts";
import type { BrowserMessageTimestamps } from "../support/browser-transcript.ts";

/** Present one assistant turn's native tools and reasoning through the shared activity component. */
export function AssistantActivity({
  items,
  status,
  presentation,
  expandReasoning = "auto",
  timestamps,
}: {
  items: AssistantActivityItem[];
  status: ActivityStatus;
  presentation?: ActivityPresentation;
  expandReasoning?: ChatViewProps["expandReasoning"];
  timestamps?: BrowserMessageTimestamps;
}) {
  const observations = useMemo(
    () =>
      items.map((item) => ({
        id: item.key,
        running:
          item.type === "thought"
            ? item.streaming === true && !item.answerStarted
            : item.type === "status"
              ? item.data.status === "running" && !item.answerStarted
              : item.type === "tool" && item.event.status === "running",
        execution:
          item.type === "thought" ||
          item.type === "status" ||
          (item.type === "tool" &&
            Boolean(
              item.event.progress?.some(
                (part) =>
                  part.type === "started" ||
                  (part.type === "tool_status" &&
                    part.status === "running" &&
                    part.presentation?.phase !== "before"),
              ),
            )),
      })),
    [items],
  );
  const timing = useActivityTiming(observations, status === "running", timestamps);
  if (!items.length) return null;
  const latestThought = status === "running" ? latestThoughtKey(items) : undefined;
  const activity = items.map((item): ActivityItem => {
    const duration = timing.duration(item.key);
    const timer = timing.elapsed(item.key);
    if (item.type === "model") {
      const { aiDecide, model } = item.route;
      return {
        id: item.key,
        kind: "event",
        title: `Selected ${toModelDisplayName(model)}`,
        status: "complete",
        icon: <RouteIcon aria-hidden="true" />,
        ...(aiDecide
          ? { renderDetails: () => <AiDecideDetails decision={aiDecide} model={model} /> }
          : {}),
      };
    }
    if (item.type === "thought") {
      const thought = thoughtActivityItem(
        item.key,
        item,
        status,
        expandReasoning,
        duration,
        item.key === latestThought,
      );
      return { ...thought, elapsed: thought.status === "running" ? timer : undefined };
    }
    if (item.type === "tool") {
      const event =
        item.event.status === "running" && status !== "running"
          ? {
              ...item.event,
              status: status === "error" ? ("error" as const) : ("cancelled" as const),
            }
          : item.event;
      return {
        ...toolActivityItem(event, expandReasoning),
        elapsed: timer,
      };
    }
    if (item.type === "status") {
      const semantic = item.data.presentation;
      if (semantic?.kind === "thinking" || semantic?.kind === "reasoning") {
        const thought = thoughtActivityItem(
          item.key,
          {
            variant: semantic.kind,
            text: item.data.detail ?? "",
            streaming: item.data.status === "running",
            answerStarted: item.answerStarted,
            terminalStatus:
              item.data.status === "error" || item.data.status === "cancelled"
                ? item.data.status
                : undefined,
          },
          status === "running" ? item.data.status : status,
          expandReasoning,
          duration,
          item.key === latestThought,
        );
        return { ...thought, elapsed: thought.status === "running" ? timer : undefined };
      }
      return {
        id: item.key,
        kind: "event",
        icon: semantic ? activitySemanticIcon(semantic.kind) : <Settings2Icon aria-hidden="true" />,
        title: item.data.label,
        status:
          item.data.status === "running" && status !== "running"
            ? status === "error"
              ? "error"
              : "cancelled"
            : item.data.status,
        elapsed: timer,
        headline: item.data.detail,
        description: item.data.detail,
      };
    }
    return {
      id: item.key,
      kind: "event",
      title: "Progress update",
      icon: <MessageSquareIcon aria-hidden="true" />,
      status: "complete",
      headline: item.text,
      renderDetails: () => (
        <div className="border-l-2 border-border pl-3 text-muted-foreground italic">
          <ToolMarkdown>{item.text}</ToolMarkdown>
        </div>
      ),
    };
  });
  const latestRunning = [...activity].reverse().find((item) => item.status === "running");
  return (
    <Activity
      items={activity}
      status={status}
      presentation={presentation}
      label="Activity"
      headline={status === "running" ? latestRunning?.title : undefined}
      elapsed={timing.elapsed()}
    />
  );
}

/** The newest native or explicitly typed thought; only it stays open automatically. */
function latestThoughtKey(items: AssistantActivityItem[]): string | undefined {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index]!;
    const kind = item.type === "status" ? item.data.presentation?.kind : undefined;
    if (item.type === "thought" || kind === "thinking" || kind === "reasoning") return item.key;
  }
  return undefined;
}
