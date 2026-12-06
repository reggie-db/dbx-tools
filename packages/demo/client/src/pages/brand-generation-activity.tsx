import type {
  BrandGenerationProgressEvent,
  BrandGenerationRun,
  BrandGenerationStage,
} from "@dbx-tools/shared-generator";
import {
  Activity,
  RecordPreview,
  type ActivityItem,
  type ActivityPresentation,
} from "@dbx-tools/ui/react";

const GENERATION_STAGES = [
  { stage: "search", label: "Find official sources" },
  { stage: "visuals", label: "Review app references" },
  { stage: "fetch", label: "Read cited pages" },
  { stage: "assets", label: "Inspect brand artwork" },
  { stage: "synthesize", label: "Build brand identity" },
] as const satisfies ReadonlyArray<{ stage: BrandGenerationStage; label: string }>;

interface BrandGenerationActivityProps {
  events: BrandGenerationProgressEvent[];
  status: BrandGenerationRun["status"] | "idle";
  connected: boolean;
  error?: string;
  presentation?: ActivityPresentation;
}

export function BrandGenerationActivity({
  events,
  status,
  connected,
  error,
  presentation,
}: BrandGenerationActivityProps) {
  if (status === "idle" && !error) return null;
  const running = status === "running";
  const items = GENERATION_STAGES.flatMap(({ stage, label }): ActivityItem[] => {
    const updates = events
      .map((event, index) => ({ event, index }))
      .filter(({ event }) => event.stage === stage);
    const latest = updates.at(-1)?.event;
    if (!latest) return [];
    return [
      {
        id: stage,
        kind: "call",
        title: label,
        status:
          latest.status === "running" && !running
            ? status === "complete"
              ? "complete"
              : "cancelled"
            : latest.status,
        description: latest.message,
        headline: latest.message,
        meta:
          latest.current !== undefined && latest.total !== undefined
            ? `${latest.current} / ${latest.total}`
            : updates.length > 1
              ? `${updates.length} events`
              : undefined,
        children: updates.map(({ event, index }): ActivityItem => ({
          id: `event-${index}`,
          kind: "event",
          title: event.message,
          status: event.status === "running" ? "complete" : event.status,
          description: event.detail,
          renderDetails: () => (
            <div className="space-y-2">
              {event.url ? (
                <a href={event.url} target="_blank" rel="noreferrer" className="brand-text-link">
                  {event.url}
                </a>
              ) : null}
              <RecordPreview value={event} />
            </div>
          ),
        })),
      },
    ];
  });
  const label = running
    ? !connected
      ? "Reconnecting to research…"
      : (GENERATION_STAGES.find(({ stage }) => stage === events.at(-1)?.stage)?.label ??
        "Starting brand research…")
    : status === "complete"
      ? "Build process"
      : status === "cancelled"
        ? "Generation cancelled"
        : "Generation failed";
  return (
    <Activity
      className="brand-activity"
      items={items}
      label={label}
      eventCount={events.length}
      progress={{
        completed: GENERATION_STAGES.filter(
          ({ stage }) =>
            events.filter((event) => event.stage === stage).at(-1)?.status === "complete",
        ).length,
        total: GENERATION_STAGES.length,
        label: "Stages complete",
        kind: "stages",
      }}
      status={running ? "running" : status === "idle" ? "error" : status}
      error={error}
      presentation={presentation}
    />
  );
}
