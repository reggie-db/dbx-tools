import {
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  cn,
} from "@databricks/appkit-ui/react";
import { fnvHash } from "@dbx-tools/shared-core";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Circle,
  CircleX,
  LoaderCircle,
  ChevronsDownUp,
  ChevronsUpDown,
} from "lucide-react";
import {
  type CSSProperties,
  type ReactNode,
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

/** Density of the shared ordered activity presenter. */
export type ActivityPresentation = "compact" | "expanded";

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
  /** Caller-owned semantic icon; terminal errors still use the status icon. */
  icon?: ReactNode;
  /** Automatic open state, recomputed as native lifecycle changes; manual choices win. */
  defaultOpen?: boolean;
  /** Optional caller-formatted elapsed time, kept outside live announcements. */
  elapsed?: ReactNode;
  /** Context visible without opening the item's details. */
  description?: ReactNode;
  /** Latest concise update, eligible for the root summary line. */
  headline?: string;
  /** Optional event count or progress supplied by the adapter. */
  meta?: string;
  /** Quieter diagnostic content such as an optional raw payload disclosure. */
  tone?: "secondary";
  /** Ordered children, mounted only when their parent is open. */
  children?: readonly ActivityItem[];
  /** Compute large child logs only when the row is opened. */
  getChildren?: () => readonly ActivityItem[];
  /** Issue count inside deferred children, for the collapsed summary. */
  issueCount?: number;
  /** Calls made inside this one, at any depth, so a collapsed summary can count them. */
  nestedCallCount?: number;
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
  /** Concise current-operation summary, independent of the root label. */
  headline?: string;
  /** Trustworthy total turn elapsed time, formatted by the caller. */
  elapsed?: ReactNode;
  /** Optional native event total shown beside operation and thought counts. */
  eventCount?: number;
  /** Completed units and known total; omit for open-ended work. */
  progress?: ActivityProgress;
  /** Compact root or open timeline; both retain native event order. */
  presentation?: ActivityPresentation;
  /** Fatal run error kept visible outside all disclosures. */
  error?: string;
  /** Additional host layout classes. */
  className?: string;
}

const PAGE_SIZE = 40;
const isIssue = (item: ActivityItem): boolean =>
  item.status === "warning" || item.status === "error" || item.status === "cancelled";

const issueItems = (items: readonly ActivityItem[]): ActivityItem[] =>
  items.flatMap((item) => {
    const children = issueItems(item.children ?? item.getChildren?.() ?? []);
    return children.length ? children : isIssue(item) ? [item] : [];
  });

const countIssues = (items: readonly ActivityItem[]): number =>
  items.reduce(
    (count, item) =>
      count +
      (item.children
        ? countIssues(item.children) || Number(isIssue(item))
        : item.getChildren
          ? Math.max(item.issueCount ?? 0, Number(isIssue(item)))
          : isIssue(item)
            ? 1
            : 0),
    0,
  );

const StatusIcon = ({
  status,
  icon,
  animate = true,
}: {
  status: ActivityStatus;
  icon?: ReactNode;
  animate?: boolean;
}) => {
  if (icon && status !== "error" && status !== "warning") {
    return (
      <span
        data-slot="activity-icon"
        data-status={status}
        data-pulsing={(status === "running" && animate) || undefined}
      >
        {icon}
      </span>
    );
  }
  const Icon =
    status === "running"
      ? animate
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
      data-spinning={status === "running" && animate ? true : undefined}
    />
  );
};

/** Shared manual disclosure policy, retained across paging and temporary row unmounts. */
interface ActivityDisclosure {
  all?: boolean;
  rows: ReadonlyMap<string, boolean>;
  setRow: (id: string, open: boolean) => void;
}
const ActivityDisclosureContext = createContext<ActivityDisclosure>({
  rows: new Map(),
  setRow: () => {},
});

/** Stable animation properties shared by one row's icon and label. */
export function activityPulseStyle(id: string): CSSProperties {
  const hash = Number.parseInt(fnvHash(id), 36);
  return {
    "--activity-pulse-duration": `${1650 + (hash % 251)}ms`,
    "--activity-pulse-delay": `-${hash % 1900}ms`,
  } as CSSProperties;
}

function ActivityRow({ item, expanded }: { item: ActivityItem; expanded: boolean }) {
  const disclosure = useContext(ActivityDisclosureContext);
  const rowRef = useRef<HTMLLIElement>(null);
  const revealRef = useRef(false);
  const open =
    disclosure.rows.get(item.id) ??
    disclosure.all ??
    item.defaultOpen ??
    (expanded && item.kind === "thought");
  useLayoutEffect(() => {
    if (!open || !revealRef.current) return;
    revealRef.current = false;
    rowRef.current?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
  }, [open]);
  const expandable = Boolean(item.children?.length || item.getChildren || item.renderDetails);
  const semantic = item.icon && item.status !== "error" && item.status !== "warning";
  const running = item.status === "running";
  const header = (
    <>
      <StatusIcon status={item.status} icon={item.icon} />
      <span data-slot="activity-row-copy">
        <span
          data-slot="activity-row-title"
          data-pulsing={(running && Boolean(semantic)) || undefined}
        >
          {item.title}
        </span>
        {item.description ? (
          <span data-slot="activity-row-description">{item.description}</span>
        ) : null}
      </span>
      {item.elapsed ? (
        <span data-slot="activity-time" aria-hidden="true">
          {item.elapsed}
        </span>
      ) : null}
      {item.meta || item.status === "cancelled" ? (
        <span data-slot="activity-meta">{item.meta ?? "Cancelled"}</span>
      ) : null}
      {expandable ? <ChevronDown aria-hidden="true" data-slot="activity-chevron" /> : null}
    </>
  );
  return (
    <li
      ref={rowRef}
      data-slot="activity-item"
      data-kind={item.kind}
      data-status={item.status}
      data-tone={item.tone}
      style={activityPulseStyle(item.id)}
    >
      {expandable ? (
        <Collapsible
          open={open}
          onOpenChange={(value) => {
            revealRef.current = value;
            disclosure.setRow(item.id, value);
          }}
        >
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
  const children = item.children ?? item.getChildren?.();
  return (
    <>
      {item.renderDetails?.()}
      {children?.length ? <ActivityList items={children} expanded={expanded} /> : null}
    </>
  );
}

function ActivityList({ items, expanded }: { items: readonly ActivityItem[]; expanded: boolean }) {
  const [firstRevealed, setFirstRevealed] = useState<number | undefined>();
  const start = Math.min(
    firstRevealed ?? Math.max(0, items.length - PAGE_SIZE),
    Math.max(0, items.length - PAGE_SIZE),
  );
  const end = Math.min(start + PAGE_SIZE, items.length);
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
        {items.slice(start, end).map((item) => (
          <ActivityRow key={item.id} item={item} expanded={expanded} />
        ))}
      </ol>
      {end < items.length ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-slot="activity-later"
          onClick={() => setFirstRevealed(Math.min(items.length - PAGE_SIZE, start + PAGE_SIZE))}
        >
          Show {Math.min(PAGE_SIZE, items.length - end)} later
        </Button>
      ) : null}
    </>
  );
}

/** Shared activity root with bounded history, lazy payloads, and visible recoverable issues. */
export function Activity({
  items,
  status,
  label,
  headline: suppliedHeadline,
  elapsed,
  eventCount,
  progress,
  presentation = "compact",
  error,
  className,
}: ActivityProps) {
  const [open, setOpen] = useState<boolean>();
  const [disclosure, setDisclosure] = useState<Pick<ActivityDisclosure, "all" | "rows">>({
    rows: new Map(),
  });
  const setRow = (id: string, value: boolean) =>
    setDisclosure((prior) => ({ ...prior, rows: new Map(prior.rows).set(id, value) }));
  const setAll = (value: boolean) => {
    setOpen(true);
    setDisclosure({ all: value, rows: new Map() });
  };
  const [issuesOnly, setIssuesOnly] = useState(false);
  const viewportRef = useRef<HTMLDivElement>(null);
  const followRef = useRef(true);
  const previousHeightRef = useRef(0);
  const prependRef = useRef(false);
  const issueCount = countIssues(items);
  const visible = issuesOnly ? issueItems(items) : items;
  const singleItem = visible.length === 1 ? visible[0] : undefined;
  const expandable =
    items.length > 1 ||
    Boolean(
      singleItem?.children?.length ||
      singleItem?.getChildren ||
      singleItem?.renderDetails ||
      progress,
    );
  const expanded = expandable && (open ?? presentation === "expanded");
  const allExpanded =
    disclosure.all === true && ![...disclosure.rows.values()].some((value) => !value);
  const callCount = items.reduce(
    (count, item) => count + (item.kind === "call" ? 1 + (item.nestedCallCount ?? 0) : 0),
    0,
  );
  const thoughtCount = items.filter((item) => item.kind === "thought").length;
  const latestItem = items.at(-1);
  const latestHeadline =
    suppliedHeadline ??
    latestItem?.headline ??
    (latestItem?.title !== label ? latestItem?.title : undefined);
  const headline =
    latestHeadline?.trim().toLocaleLowerCase() === label.trim().toLocaleLowerCase()
      ? undefined
      : latestHeadline;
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
      <StatusIcon
        status={status}
        icon={!expanded && singleItem?.status === status ? singleItem.icon : undefined}
        animate={!expanded || !items.some((item) => item.status === "running")}
      />
      <span data-slot="activity-summary-copy">
        <span
          data-slot="activity-label"
          data-pulsing={
            (status === "running" &&
              (!expanded || !items.some((item) => item.status === "running"))) ||
            undefined
          }
        >
          {label}
        </span>
        {(!expanded || (status === "running" && suppliedHeadline)) &&
        headline &&
        headline !== label ? (
          <span data-slot="activity-headline" title={headline}>
            {headline}
          </span>
        ) : null}
        {counts ? <span data-slot="activity-meta">{counts}</span> : null}
      </span>
      {(elapsed ?? (!expanded ? singleItem?.elapsed : undefined)) ? (
        <span data-slot="activity-time" aria-hidden="true">
          {elapsed ?? singleItem?.elapsed}
        </span>
      ) : null}
      {issueCount > 0 && !expanded ? (
        <span
          data-slot="activity-issue-count"
          role="img"
          aria-label={`${issueCount} ${issueCount === 1 ? "issue" : "issues"}${status === "running" ? " · continuing" : ""}`}
        >
          <AlertTriangle aria-hidden="true" />
          {issueCount}
        </span>
      ) : null}
      {presentation === "compact" && expandable ? (
        <ChevronDown aria-hidden="true" data-slot="activity-chevron" />
      ) : null}
    </>
  );

  return (
    <ActivityDisclosureContext.Provider value={{ ...disclosure, setRow }}>
      <Collapsible
        open={expanded}
        onOpenChange={setOpen}
        className={cn("dbx-activity", className)}
        data-slot="activity"
        data-status={status}
        data-presentation={presentation}
        style={activityPulseStyle(singleItem?.id ?? "activity-root")}
      >
        <div data-slot="activity-header">
          {presentation === "compact" && expandable ? (
            <CollapsibleTrigger data-slot="activity-summary">{summary}</CollapsibleTrigger>
          ) : (
            <div data-slot="activity-summary">{summary}</div>
          )}
          {expandable ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              data-slot="activity-expand-all"
              aria-label={
                allExpanded ? "Collapse all activity details" : "Expand all activity details"
              }
              onClick={() => setAll(!allExpanded)}
            >
              {allExpanded ? (
                <ChevronsDownUp aria-hidden="true" />
              ) : (
                <ChevronsUpDown aria-hidden="true" />
              )}
            </Button>
          ) : null}
        </div>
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
        {expanded && issueCount > 0 ? (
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
            {issueCount} {issueCount === 1 ? "issue" : "issues"}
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
                  event.target.closest(
                    '[data-slot="activity-earlier"], [data-slot="activity-later"]',
                  )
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
              <div>
                {issuesOnly ? (
                  <p data-slot="activity-section-label">Issues · {issueCount}</p>
                ) : null}
                <ActivityList items={visible} expanded={presentation === "expanded"} />
              </div>
            </div>
          ) : null}
        </CollapsibleContent>
      </Collapsible>
    </ActivityDisclosureContext.Provider>
  );
}
