import {
  Activity,
  type ActivityItem,
  type ActivityPresentation,
  type ActivityStatus,
} from "@dbx-tools/ui/react";
import type { AssistantActivityItem } from "./_assistant-activity.ts";
import { ToolMarkdown } from "./markdown.tsx";
import { toolActivityItem } from "./tool-pill.tsx";

/** Present one assistant turn's native tools and reasoning through the shared activity component. */
export function AssistantActivity({
  items,
  status,
  presentation,
}: {
  items: AssistantActivityItem[];
  status: ActivityStatus;
  presentation?: ActivityPresentation;
}) {
  if (!items.length) return null;
  const activity = items.map((item): ActivityItem => {
    if (item.type === "tool") return toolActivityItem(item.event);
    if (item.type === "status") {
      return {
        id: item.key,
        kind: "event",
        title: item.data.label,
        status:
          item.data.status === "running" && status !== "running"
            ? status === "error"
              ? "error"
              : "cancelled"
            : item.data.status,
        headline: item.data.detail,
        description: item.data.detail,
      };
    }
    return {
      id: item.key,
      kind: "thought",
      title: "Thoughts",
      status: "complete",
      renderDetails: () => <ToolMarkdown>{item.text}</ToolMarkdown>,
    };
  });
  const latestRunning = [...activity].reverse().find((item) => item.status === "running");
  const eventCount = items.reduce(
    (count, item) => count + (item.type === "tool" ? (item.event.progress?.length ?? 0) : 0),
    0,
  );
  return (
    <Activity
      items={activity}
      status={status}
      presentation={presentation}
      label={
        status === "running"
          ? (latestRunning?.title ?? "Preparing response…")
          : status === "error"
            ? "Response interrupted"
            : "Activity"
      }
      eventCount={eventCount || undefined}
    />
  );
}
