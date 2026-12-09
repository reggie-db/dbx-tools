import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Spinner,
} from "@databricks/appkit-ui/react";
import {
  Activity,
  type ActivityItem,
  type ActivityPresentation,
  type ActivityStatus,
} from "@dbx-tools/ui/react";
import { ChevronDownIcon } from "lucide-react";
import { useEffect, useState } from "react";
import type { AssistantActivityItem } from "./_assistant-activity.ts";
import { ToolMarkdown } from "./markdown.tsx";
import { toolActivityItem } from "./tool-pill.tsx";
import type { ChatViewProps } from "./types.ts";

/** Present one assistant turn's native tools and reasoning through the shared activity component. */
export function AssistantActivity({
  items,
  status,
  presentation,
  expandReasoning = false,
}: {
  items: AssistantActivityItem[];
  status: ActivityStatus;
  presentation?: ActivityPresentation;
  expandReasoning?: ChatViewProps["expandReasoning"];
}) {
  if (!items.length) return null;
  const reasoning = items.filter((item) => item.type === "thought");
  const operations = items.filter((item) => item.type !== "thought");
  const activity = operations.map((item): ActivityItem => {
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
      kind: "event",
      title: "Progress update",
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
  const eventCount = items.reduce(
    (count, item) => count + (item.type === "tool" ? (item.event.progress?.length ?? 0) : 0),
    0,
  );
  return (
    <>
      {activity.length > 0 ? (
        <Activity
          items={activity}
          status={status}
          presentation={presentation}
          label={
            status === "running"
              ? (latestRunning?.title ?? "Activity")
              : status === "error"
                ? "Response interrupted"
                : "Activity"
          }
          eventCount={eventCount || undefined}
        />
      ) : null}
      {reasoning.length > 0 ? (
        <InlineReasoning
          items={reasoning}
          expandReasoning={expandReasoning}
          active={status === "running"}
        />
      ) : null}
    </>
  );
}

/** Native reasoning follows operations and remains independently collapsible. */
function InlineReasoning({
  items,
  expandReasoning,
  active,
}: {
  expandReasoning: ChatViewProps["expandReasoning"];
  active: boolean;
  items: Extract<AssistantActivityItem, { type: "thought" }>[];
}) {
  const latest = [...items].reverse().find((item) => item.streaming !== undefined);
  const answerStarted = latest?.answerStarted === true;
  const streaming = active && latest?.streaming === true && !answerStarted;
  const [open, setOpen] = useState(
    expandReasoning === true || (expandReasoning === "auto" && streaming),
  );
  useEffect(() => {
    if (expandReasoning === "auto") {
      if (answerStarted) setOpen(false);
      else if (streaming) setOpen(true);
    }
  }, [expandReasoning, streaming, answerStarted]);
  useEffect(() => {
    if (expandReasoning !== "auto") setOpen(expandReasoning === true);
  }, [expandReasoning]);
  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="min-w-0 text-sm text-muted-foreground"
    >
      <CollapsibleTrigger
        className="flex min-h-8 items-center gap-1.5 rounded-sm px-1 text-xs hover:text-foreground"
        aria-label={`${open ? "Collapse" : "Expand"} reasoning`}
      >
        {streaming ? <Spinner className="size-3" aria-label="Streaming reasoning" /> : null}
        <span>Reasoning</span>
        <ChevronDownIcon
          className={`size-3 transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="max-h-80 overflow-y-auto border-l-2 border-border pl-3 italic">
          {items.map((item) => (
            <ToolMarkdown key={item.key}>{item.text}</ToolMarkdown>
          ))}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
