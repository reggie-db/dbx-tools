import { GenieQueryVisualization, Spinner } from "@databricks/appkit-ui/react";
import {
  type ParsedMarker,
  isUuid,
  parseMarkers,
  stripIncompleteMarkerTail,
  type GenieVisualizationEmbed,
  GENIE_VISUALIZATION_MARKER,
  parseGenieVisualizationEmbed,
} from "@dbx-tools/shared-mastra";
import { ClockIcon } from "lucide-react";
import { lazy, Suspense, useMemo, useRef } from "react";
import { GenieImageSlot } from "./_genie-image.tsx";
import { DataGrid, humanizeLabel } from "./data-grid.tsx";
import { AssistantMarkdown } from "./markdown.tsx";
import type { ChatViewProps } from "./types.ts";
import { chartTitleText, normalizeChartOption } from "../support/chart-option.ts";
import { useChartChrome } from "../support/chart-theme.ts";
import {
  useChartFetch,
  useStatementFetch,
  useVisualizationFetch,
} from "../support/mastra-client.ts";

const ReactECharts = lazy(() => import("echarts-for-react"));

// Inline embed slots resolved from markers in assistant prose, plus the
// splitter that interleaves those slots with surrounding markdown.

/**
 * Frame shared by every chart-slot state so the layout stays
 * stable as a slot transitions from queueing → rendering →
 * rendered (or → render-failed). Width tracks the bubble; height
 * is fixed so Echarts has a deterministic canvas regardless of
 * the parent's flex layout. `not-prose` opts out of Tailwind
 * Typography.
 *
 * The surface is OPAQUE (`bg-card`, not a translucent
 * `bg-background/40`). A partially transparent theme token composites
 * against whatever the host painted underneath, so an embedded chat
 * whose host surface disagrees with AppKit's resolved theme - a light
 * app that never opted out of AppKit's `prefers-color-scheme: dark`
 * fallback, say - renders the chart on a muddy mid-grey plate that
 * matches neither theme.
 */
const CHART_FRAME_CLASSES = "not-prose my-3 max-w-full rounded border border-border bg-card p-2";
const CHART_HEIGHT_PX = 320;

/** Fixed chart placeholder shared by data loading and renderer loading. */
const ChartLoading = () => (
  <div
    className="flex items-center justify-center"
    style={{ height: CHART_HEIGHT_PX, width: "100%" }}
  >
    <Spinner className="size-5 text-muted-foreground" />
  </div>
);

/**
 * Compact inline notice rendered in place of an embed - a chart, data
 * table, or any future `[<type>:<id>]` marker - whose backing cache
 * entry 404'd, i.e. the embed id expired (TTL elapsed) or was never
 * minted. The displayed noun is the marker `type` run through
 * {@link humanizeLabel}, keeping this slot agnostic to which kinds
 * exist. Deliberately small so an expired artifact in a long
 * transcript reads as a quiet footnote rather than a broken,
 * full-height frame. Only the genuine "settled 404" case reaches here;
 * in-flight fetches and hard errors still render nothing (see
 * {@link ChartSlot} / {@link DataSlot}).
 */
const ExpiredSlot = ({ type }: { type: string }) => (
  <div className="not-prose my-3 inline-flex items-center gap-2 rounded-md border border-dashed border-border bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground">
    <ClockIcon className="size-3.5 shrink-0" />
    <span>
      This {humanizeLabel(type, { capitalize: false })} has expired and is no longer available.
    </span>
  </div>
);

/**
 * Inline chart slot. Each `[chart:<chartId>]` marker in the
 * assistant's reply resolves to one of these. The Mastra plugin
 * caches the resolved Echarts
 * spec under the chartId; this slot fetches it via the generic
 * `embedPathTemplate` (`/embed/chart/:id`, long-poll until ready /
 * error / 404).
 *
 * Render contract:
 *
 *   - Cache entry settled with `result` -> render the full
 *     Echarts spec.
 *   - Fetch / long-poll in flight -> render the chart frame at its
 *     known fixed footprint (`CHART_HEIGHT_PX`) with a centered
 *     spinner, so the slot reserves the chart's eventual space and
 *     the prose below doesn't reflow when it lands.
 *   - 404 (unknown / TTL-expired id) -> render a small
 *     {@link ExpiredSlot} notice so the reader knows the chart
 *     used to be here but has aged out, instead of a silent gap.
 *   - Settled with `error`, or a non-terminal payload that has
 *     neither `result` nor `error` -> render NOTHING. Genuine
 *     planner failures are silently dropped rather than left as
 *     placeholder frames. The Echarts `option` already carries its
 *     own `title.text`, so no separate header is needed above the
 *     chart frame.
 */
const ChartSlot = ({ chartId }: { chartId: string }) => {
  const { data: chart, loading, error } = useChartFetch(chartId);
  // Resolved off the frame itself, so a theme scoped to this subtree
  // (an embedded chat panel) wins over the document root's.
  const frameRef = useRef<HTMLDivElement>(null);
  const chrome = useChartChrome(frameRef);
  // Patch presentation (compact ticks, axis-name placement, legible
  // category labels) and the current theme's chrome into the JSON-safe
  // planner spec before rendering. Memoized on the resolved option and
  // the theme, so a light/dark switch recolors the chart in place.
  const option = useMemo(
    () => (chart?.result && chrome ? normalizeChartOption(chart.result.option, chrome) : undefined),
    [chart?.result, chrome],
  );
  const accessibleTitle = chart?.result ? chartTitleText(chart.result.option) : undefined;
  const waiting = loading || chrome === undefined;
  // Settled 404 (unknown / TTL-expired id) -> small "expired" notice.
  // Hard-error / non-terminal payloads render nothing.
  if (!option && !waiting) {
    return !error && chart === undefined ? <ExpiredSlot type="chart" /> : null;
  }
  // One frame for both states: the chart's footprint is known ahead of
  // time, so an in-flight fetch reserves it with a spinner rather than
  // collapsing, and the chart fades in without shifting the prose
  // below. Keeping it a single element also keeps `frameRef` mounted
  // across the transition, so the theme is already resolved when the
  // spec lands.
  return (
    <div
      ref={frameRef}
      className={CHART_FRAME_CLASSES}
      role={option ? "img" : undefined}
      aria-label={option ? (accessibleTitle ?? "Assistant chart") : undefined}
      title={option ? accessibleTitle : undefined}
    >
      {option ? (
        <Suspense fallback={<ChartLoading />}>
          <ReactECharts
            option={option}
            style={{ height: CHART_HEIGHT_PX, width: "100%" }}
            notMerge
            lazyUpdate
          />
        </Suspense>
      ) : (
        <ChartLoading />
      )}
    </div>
  );
};

/**
 * Inline data-table slot. Each `[data:<statement_id>]` marker in
 * the assistant's reply resolves to one of these. A single
 * OBO-scoped fetch against `embedPathTemplate` (`/embed/data/:id`)
 * returns the columns + rows; the slot hands them to {@link DataGrid}
 * for an interactive (sortable, column-toggle, CSV-export) table.
 *
 * Render contract (matches {@link ChartSlot}):
 *
 *   - 404 (unknown / TTL-expired id) -> render a small
 *     {@link ExpiredSlot} notice so the reader knows a table aged
 *     out rather than seeing a silent gap.
 *   - Fetch in flight, hard error, or empty rows -> render
 *     NOTHING. Stale markers in persisted transcripts stay quiet
 *     so a reload doesn't leave dead frames.
 *   - Data settled with rows -> render the {@link DataGrid}, whose
 *     toolbar shows the host's title and, when the server-side cap
 *     truncated the result set, "Showing N of M rows".
 */
const DataSlot = ({
  statementId,
  resultTitle,
}: {
  statementId: string;
  resultTitle?: ChatViewProps["resultTitle"];
}) => {
  const { data, loading, error } = useStatementFetch(statementId);
  // Settled 404 (unknown / TTL-expired id) -> small "expired" notice.
  // In-flight fetches, hard errors, and empty result sets render
  // nothing so stale markers in reloaded transcripts stay quiet.
  if (!loading && !error && data === undefined) return <ExpiredSlot type="data" />;
  if (!data || data.rows.length === 0) return null;
  return (
    <DataGrid
      title={resultTitle?.({ statementId, data })}
      columns={data.columns}
      rows={data.rows}
      truncated={data.truncated}
      rowCount={data.rowCount}
      humanizeHeaders
      statementColumns={data.visualization.manifest.schema.columns.map((column) => ({
        name: column.name,
        typeName: column.type_name,
      }))}
    />
  );
};

/**
 * Native AppKit Genie visualization for a query Genie chose to visualize.
 * The same statement payload backs its Chart and Table tabs.
 */
const GenieVisualizationSlot = ({ statementId }: { statementId: string }) => {
  const { data, loading, error } = useVisualizationFetch(statementId);
  if (!loading && !error && data === undefined) return <ExpiredSlot type="visualization" />;
  if (!data) return null;
  return (
    <div className="not-prose my-3 max-w-full rounded border border-border bg-card p-3">
      <GenieQueryVisualization data={data.visualization} />
    </div>
  );
};

/** One slice of an assistant message. */
type RenderSegment =
  | { kind: "text"; text: string }
  | { kind: "chart"; chartId: string }
  | { kind: "data"; statementId: string }
  | { kind: "genie-image"; reference: GenieVisualizationEmbed }
  | { kind: "visualization"; statementId: string };

/**
 * Map one parsed marker onto its render segment. The marker grammar
 * matches ANY `[<type>:<id>]`, including fabricated ids the model
 * glued together from a label (e.g. `[chart:placeholder]`), so the id
 * is validated with {@link isUuid} before it's treated as a real
 * embed. A non-UUID id - or a UUID with a type this UI can't render -
 * collapses to an empty text segment: the marker is consumed so no
 * literal `[<type>:...]` leaks into the prose, but no slot renders and
 * no `/embed/<type>/:id` request fires. Only a UUID-shaped id with a
 * known, renderable type resolves to a slot.
 */
const markerSegment = (marker: ParsedMarker): RenderSegment => {
  if (marker.type === GENIE_VISUALIZATION_MARKER) {
    const reference = parseGenieVisualizationEmbed(marker.id);
    return reference ? { kind: "genie-image", reference } : { kind: "text", text: "" };
  }
  if (!isUuid(marker.id)) return { kind: "text", text: "" };
  switch (marker.type) {
    case "chart":
      return { kind: "chart", chartId: marker.id };
    case "data":
      return { kind: "data", statementId: marker.id };
    case "visualization":
      return { kind: "visualization", statementId: marker.id };
    default:
      return { kind: "text", text: "" };
  }
};

const splitTextWithEmbeds = (text: string): RenderSegment[] => {
  const segments: RenderSegment[] = [];
  let lastIdx = 0;
  // `parseMarkers` yields hits in source order with no overlaps (one
  // regex pass), so the spans splice in directly - no sort or
  // overlap guard needed.
  for (const marker of parseMarkers(text)) {
    if (marker.start > lastIdx) {
      segments.push({ kind: "text", text: text.slice(lastIdx, marker.start) });
    }
    segments.push(markerSegment(marker));
    lastIdx = marker.end;
  }
  if (lastIdx < text.length) {
    segments.push({ kind: "text", text: text.slice(lastIdx) });
  }
  return segments;
};

/**
 * Render the assistant's markdown with embeds at their marker positions. Each prose segment
 * is its own {@link AssistantMarkdown} so streaming chunks still
 * incrementally parse correctly; embed slots break the markdown
 * flow with full-width block elements.
 *
 * Each marker resolves through its own slot:
 *
 *   - `[chart:<id>]` -> {@link ChartSlot} long-polls the
 *     server-side chart cache and renders the Echarts spec
 *     inline once ready (or nothing on miss / TTL-expired).
 *   - `[data:<statement_id>]` -> {@link DataSlot} fetches the
 *     statement rows OBO-scoped and renders an inline Table
 *     (or nothing on 404 / empty result).
 *   - `[visualization:<statement_id>]` -> {@link GenieVisualizationSlot}
 *     renders AppKit UI's native Genie Chart/Table view.
 *
 * Stale markers in persisted transcript text are silently
 * dropped on reload so the prose around them stays clean.
 *
 * `streaming` flags the bubble as still receiving tokens; it opts the
 * prose segments into Streamdown's word-by-word fade-in so the reply
 * eases in rather than snapping in whole chunks. Settled bubbles pass
 * `false` and render plain markdown.
 */
export const MarkdownWithEmbeds = ({
  text,
  streaming = false,
  resultTitle,
}: {
  text: string;
  streaming?: boolean;
  resultTitle?: ChatViewProps["resultTitle"];
}) => {
  const segments = splitTextWithEmbeds(stripIncompleteMarkerTail(text));
  return (
    <>
      {segments.map((seg, i) => {
        if (seg.kind === "text") {
          if (seg.text.trim().length === 0) return null;
          return (
            <AssistantMarkdown
              key={`${streaming ? "streaming" : "settled"}-t-${i}`}
              animate={streaming}
            >
              {seg.text}
            </AssistantMarkdown>
          );
        }
        if (seg.kind === "chart") {
          return <ChartSlot key={`c-${i}-${seg.chartId}`} chartId={seg.chartId} />;
        }
        if (seg.kind === "genie-image") {
          return <GenieImageSlot key={`g-${i}`} reference={seg.reference} />;
        }
        if (seg.kind === "visualization") {
          return (
            <GenieVisualizationSlot
              key={`v-${i}-${seg.statementId}`}
              statementId={seg.statementId}
            />
          );
        }
        return (
          <DataSlot
            key={`d-${i}-${seg.statementId}`}
            statementId={seg.statementId}
            resultTitle={resultTitle}
          />
        );
      })}
    </>
  );
};
