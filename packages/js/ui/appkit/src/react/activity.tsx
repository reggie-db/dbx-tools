import {
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  cn,
} from "@databricks/appkit-ui/react";
import { AlertTriangle, Check, ChevronDown, Circle, CircleX, LoaderCircle } from "lucide-react";
import { type CSSProperties, type ReactNode, useLayoutEffect, useRef, useState } from "react";

/** Density and reasoning placement for the shared activity presenter. */
export type ActivityPresentation = "compact" | "expanded" | "separate";

/** Observable state supplied by the caller, independent of child failures. */
export type ActivityStatus = "pending" | "running" | "complete" | "warning" | "error" | "cancelled";

/** In-process presentation model; native event contracts remain owned by their adapters. */
export interface ActivityItem {
  /** Stable identity across streamed updates. */
  id: string;
  /** Reasoning summaries, operations, and individual observable updates. */
  kind: "thought" | "call" | "event";
  /** Short, human-readable operation or event label. */
  title: string;
  /** Actual state of this item, not the overall run. */
  status: ActivityStatus;
  /** Context visible without opening the item's details. */
  description?: ReactNode;
  /** Latest concise update, eligible for the root summary line. */
  headline?: string;
  /** Optional event count or progress supplied by the adapter. */
  meta?: string;
  /** Ordered children, mounted only when their parent is open. */
  children?: readonly ActivityItem[];
  /** Expensive payload or domain-specific details, evaluated only on expansion. */
  renderDetails?: () => ReactNode;
}

/** Bounded progress rendered as discrete stages or a continuous percentage. */
export interface ActivityProgress {
  /** Completed units. */
  completed: number;
  /** Known total units. */
  total: number;
  /** Accessible description of the tracked work. */
  label: string;
  /** Discrete stages use blocks; continuous progress uses a native bar. */
  kind?: "stages" | "percentage";
}

/** Props for a framework-independent, progressively disclosed activity stream. */
export interface ActivityProps {
  /** Ordered activity, with caller-owned stable identities. */
  items: readonly ActivityItem[];
  /** Overall lifecycle; an individual failed call does not determine it. */
  status: ActivityStatus;
  /** Current operation while running, or outcome after completion. */
  label: string;
  /** Optional native event total shown beside operation and thought counts. */
  eventCount?: number;
  /** Completed units and known total; omit for open-ended work. */
  progress?: ActivityProgress;
  /** Compact root, open timeline, or separate reasoning and operation lanes. */
  presentation?: ActivityPresentation;
  /** Fatal run error kept visible outside all disclosures. */
  error?: string;
  /** Additional host layout classes. */
  className?: string;
}

const PAGE_SIZE = 40;
const isIssue = (item: ActivityItem): boolean =>
  item.status === "warning" || item.status === "error";

const issueItems = (items: readonly ActivityItem[]): ActivityItem[] =>
  items.flatMap((item) => {
    const children = issueItems(item.children ?? []);
    return children.length ? children : isIssue(item) ? [item] : [];
  });

const StatusIcon = ({ status, busy = false }: { status: ActivityStatus; busy?: boolean }) => {
  const Icon =
    status === "running"
      ? busy
        ? LoaderCircle
        : Circle
      : status === "complete"
        ? Check
        : status === "error"
          ? CircleX
          : status === "warning"
            ? AlertTriangle
            : Circle;
  return (
    <Icon
      aria-hidden="true"
      data-slot="activity-icon"
      data-status={status}
      data-spinning={status === "running" && busy ? true : undefined}
    />
  );
};

function ActivityRow({ item, expanded }: { item: ActivityItem; expanded: boolean }) {
  const [open, setOpen] = useState(expanded && item.kind !== "event");
  const expandable = Boolean(item.children?.length || item.renderDetails);
  const header = (
    <>
      <StatusIcon status={item.status} />
      <span data-slot="activity-row-copy">
        <span data-slot="activity-row-title">{item.title}</span>
        {item.description ? (
          <span data-slot="activity-row-description">{item.description}</span>
        ) : null}
      </span>
      {item.meta ? <span data-slot="activity-meta">{item.meta}</span> : null}
      {expandable ? <ChevronDown aria-hidden="true" data-slot="activity-chevron" /> : null}
    </>
  );
  return (
    <li data-slot="activity-item" data-kind={item.kind} data-status={item.status}>
      {expandable ? (
        <Collapsible open={open} onOpenChange={setOpen}>
          <CollapsibleTrigger data-slot="activity-row">{header}</CollapsibleTrigger>
          <CollapsibleContent>
            {open ? (
              <div data-slot="activity-details">
                <ActivityDetails item={item} expanded={expanded} />
              </div>
            ) : null}
          </CollapsibleContent>
        </Collapsible>
      ) : (
        <div data-slot="activity-row">{header}</div>
      )}
    </li>
  );
}

function ActivityDetails({ item, expanded }: { item: ActivityItem; expanded: boolean }) {
  if (!item.renderDetails && item.children?.length === 1) {
    const child = item.children[0]!;
    return (
      <>
        {isIssue(item) ? <p data-slot="activity-row-description">{item.title}</p> : null}
        {item.description &&
        item.description !== child.title &&
        item.description !== child.description ? (
          <p data-slot="activity-row-description">{item.description}</p>
        ) : null}
        <ActivityDetails item={child} expanded={expanded} />
      </>
    );
  }
  return (
    <>
      {item.renderDetails?.()}
      {item.children?.length ? <ActivityList items={item.children} expanded={expanded} /> : null}
      {!item.renderDetails && !item.children?.length ? (
        <p data-slot="activity-row-description">{item.description ?? item.title}</p>
      ) : null}
    </>
  );
}

function ActivityList({ items, expanded }: { items: readonly ActivityItem[]; expanded: boolean }) {
  const [firstRevealed, setFirstRevealed] = useState<number | undefined>();
  const start = Math.min(firstRevealed ?? Math.max(0, items.length - PAGE_SIZE), items.length);
  return (
    <>
      {start > 0 ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-slot="activity-earlier"
          onClick={() => setFirstRevealed(Math.max(0, start - PAGE_SIZE))}
        >
          Show {Math.min(start, PAGE_SIZE)} earlier · {items.length} total
        </Button>
      ) : null}
      <ol data-slot="activity-list">
        {items.slice(start).map((item) => (
          <ActivityRow key={item.id} item={item} expanded={expanded} />
        ))}
      </ol>
    </>
  );
}

/** Shared activity root with bounded history, lazy payloads, and visible recoverable issues. */
export function Activity({
  items,
  status,
  label,
  eventCount,
  progress,
  presentation = "compact",
  error,
  className,
}: ActivityProps) {
  const [open, setOpen] = useState(false);
  const [issuesOnly, setIssuesOnly] = useState(false);
  const viewportRef = useRef<HTMLDivElement>(null);
  const followRef = useRef(true);
  const previousHeightRef = useRef(0);
  const prependRef = useRef(false);
  const issues = issueItems(items);
  const visible = issuesOnly ? issues : items;
  const singleItem = visible.length === 1 ? visible[0] : undefined;
  const expandable =
    items.length > 1 ||
    Boolean(singleItem?.children?.length || singleItem?.renderDetails || progress);
  const expanded = expandable && (presentation !== "compact" || open);
  const thoughts = visible.filter((item) => item.kind === "thought");
  const calls = visible.filter((item) => item.kind !== "thought");
  const callCount = items.filter((item) => item.kind === "call").length;
  const thoughtCount = items.filter((item) => item.kind === "thought").length;
  const latestItem = items.at(-1);
  const headline =
    latestItem?.headline ?? (latestItem?.title !== label ? latestItem?.title : undefined);
  const counts = [
    callCount > 1 ? `${callCount} steps` : "",
    thoughtCount > 1 ? `${thoughtCount} thoughts` : "",
    eventCount !== undefined && eventCount > 1 ? `${eventCount} events` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const update = () => {
      if (prependRef.current) {
        viewport.scrollTop += viewport.scrollHeight - previousHeightRef.current;
        prependRef.current = false;
      } else if (followRef.current) {
        viewport.scrollTop = viewport.scrollHeight;
      }
      previousHeightRef.current = viewport.scrollHeight;
    };
    update();
    const observer = new ResizeObserver(update);
    const body = viewport.firstElementChild;
    if (body) observer.observe(body);
    return () => observer.disconnect();
  }, [items, expanded, issuesOnly, presentation]);

  if (!items.length && !error && status !== "running") return null;

  const summary = (
    <>
      <StatusIcon status={status} busy />
      <span data-slot="activity-summary-copy">
        <span data-slot="activity-label" data-running={status === "running"}>
          {label}
        </span>
        {headline && headline !== label ? (
          <span data-slot="activity-headline" title={headline}>
            {headline}
          </span>
        ) : null}
        {counts ? <span data-slot="activity-meta">{counts}</span> : null}
      </span>
      {issues.length && !expanded ? (
        <span
          data-slot="activity-issue-count"
          role="img"
          aria-label={`${issues.length} ${issues.length === 1 ? "issue" : "issues"}${status === "running" ? " · continuing" : ""}`}
        >
          <AlertTriangle aria-hidden="true" />
          {issues.length}
        </span>
      ) : null}
      {presentation === "compact" && expandable ? (
        <ChevronDown aria-hidden="true" data-slot="activity-chevron" />
      ) : null}
    </>
  );

  return (
    <Collapsible
      open={expanded}
      onOpenChange={setOpen}
      className={cn("dbx-activity", className)}
      data-slot="activity"
      data-status={status}
      data-presentation={presentation}
    >
      {presentation === "compact" && expandable ? (
        <CollapsibleTrigger data-slot="activity-summary">{summary}</CollapsibleTrigger>
      ) : (
        <div data-slot="activity-summary">{summary}</div>
      )}
      <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {label}
        {headline && headline !== label ? ` · ${headline}` : ""}
      </span>
      {expanded && progress && progress.total > 0 ? (
        <div data-slot="activity-progress" data-kind={progress.kind ?? "percentage"}>
          <span>{progress.label}</span>
          <span>
            {Math.min(progress.completed, progress.total)} of {progress.total}
          </span>
          {progress.kind === "stages" ? (
            <div
              data-slot="activity-stage-blocks"
              style={{ "--activity-stage-count": progress.total } as CSSProperties}
              role="progressbar"
              aria-label={progress.label}
              aria-valuemin={0}
              aria-valuemax={progress.total}
              aria-valuenow={Math.max(0, Math.min(progress.completed, progress.total))}
            >
              {Array.from({ length: progress.total }, (_, index) => (
                <span
                  key={index}
                  data-complete={index < progress.completed ? true : undefined}
                  aria-hidden="true"
                />
              ))}
            </div>
          ) : (
            <progress
              aria-label={progress.label}
              value={Math.max(0, Math.min(progress.completed, progress.total))}
              max={progress.total}
            />
          )}
        </div>
      ) : null}
      {expanded && issues.length ? (
        <button
          type="button"
          data-slot="activity-issues"
          aria-expanded={expanded}
          aria-pressed={issuesOnly}
          onClick={() => {
            setOpen(true);
            setIssuesOnly((value) => !value);
          }}
        >
          <AlertTriangle aria-hidden="true" />
          {issues.length} {issues.length === 1 ? "issue" : "issues"}
          {status === "running" ? " · continuing" : ""}
          <span>{issuesOnly ? "Show all activity" : "Review"}</span>
        </button>
      ) : null}
      {error ? (
        <p data-slot="activity-error" role="alert">
          {error}
        </p>
      ) : null}
      <CollapsibleContent>
        {expanded && items.length ? (
          <div
            ref={viewportRef}
            data-slot="activity-viewport"
            tabIndex={0}
            aria-label="Activity details"
            onClickCapture={(event) => {
              if (
                event.target instanceof Element &&
                event.target.closest('[data-slot="activity-earlier"]')
              ) {
                prependRef.current = true;
                previousHeightRef.current = event.currentTarget.scrollHeight;
              } else {
                followRef.current = false;
              }
            }}
            onScroll={(event) => {
              const viewport = event.currentTarget;
              followRef.current =
                viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight < 32;
            }}
          >
            <div key={`${presentation}:${issuesOnly}`}>
              {issuesOnly ? (
                <p data-slot="activity-section-label">Issues · {issues.length}</p>
              ) : null}
              {singleItem ? (
                <ActivityDetails item={singleItem} expanded={presentation === "expanded"} />
              ) : presentation === "separate" && !issuesOnly ? (
                <>
                  {thoughts.length ? (
                    <section aria-label="Thoughts">
                      <p data-slot="activity-section-label">Thoughts</p>
                      <ActivityList items={thoughts} expanded />
                    </section>
                  ) : null}
                  {calls.length ? (
                    <section aria-label="Calls and events">
                      <p data-slot="activity-section-label">Calls and events</p>
                      <ActivityList items={calls} expanded={false} />
                    </section>
                  ) : null}
                </>
              ) : (
                <ActivityList items={visible} expanded={presentation === "expanded"} />
              )}
            </div>
          </div>
        ) : null}
      </CollapsibleContent>
    </Collapsible>
  );
}
