/**
 * The compact chart plan a model emits and its expansion into an Echarts option.
 *
 * Pure: planning, caching, and tools live in `chart.ts`.
 *
 * @module
 */

import {
  type BrandContext,
  isRecord,
  parseRecord,
  toDescription,
  toNumber,
} from "@dbx-tools/shared-core";
import { ChartTypeSchema } from "@dbx-tools/shared-mastra";
import { z } from "zod";

/**
 * One series data point. Wide variant set so the planner agent can
 * faithfully pass through whatever the SQL row set contained
 * (numbers, stringified numbers, nulls for missing measurements,
 * `[x, y]` tuples for scatter, `[x, y, value]` triples for heatmap,
 * `{name, value}` slices for pie / funnel / treemap) without the
 * structured-output guard rejecting the whole plan.
 *
 * Three layers of tolerance:
 *
 *   1. {@link z.preprocess} normalizes wire shapes BEFORE union
 *      dispatch: stringified numbers parse to numbers, finite
 *      checks reject `NaN` / `Infinity`, 2-/3-element arrays coerce
 *      tuple components, and `{value}` objects with missing /
 *      stringified `value` get coerced or rejected uniformly.
 *      Anything not handleable becomes `null`.
 *   2. The union accepts `null` as a first-class variant. Echarts
 *      renders null as a gap on bar / line / area (which is the
 *      right visual signal for "missing reading"). Scatter, heatmap,
 *      and slice charts filter nulls in {@link planToEchartsOption}
 *      because Echarts crashes on null tuples / slices.
 *   3. {@link z.union#catch} backstops the whole thing: if
 *      preprocess somehow produces a shape that still doesn't
 *      match any variant, the bad item becomes `null` instead of
 *      taking down the entire chart with a
 *      `Structured output validation failed` error.
 */
const chartDataPointSchema = z
  .preprocess(
    (v) => {
      if (v === null || v === undefined) return null;
      if (typeof v === "number") return Number.isFinite(v) ? v : null;
      if (typeof v === "string") {
        return toNumber(v) ?? null;
      }
      // Scatter `[x, y]` or heatmap `[xIndex, yIndex, value]`. Coerce
      // stringified components; reject if any component is non-finite.
      if (Array.isArray(v) && (v.length === 2 || v.length === 3)) {
        const nums = v.map((c) => toNumber(c));
        return nums.every((n) => n !== undefined) ? nums : null;
      }
      if (typeof v === "object" && v !== null && "value" in v) {
        const obj = v as { name?: unknown; value: unknown };
        const val = toNumber(obj.value);
        if (val === undefined) return null;
        // Coerce numeric / boolean / nullish names to strings so a
        // pie slice keyed on a year (`2024`) or category id is
        // accepted without round-tripping through the catch arm.
        const rawName = obj.name;
        const name = typeof rawName === "string" ? rawName : rawName == null ? "" : String(rawName);
        return { name, value: val };
      }
      return null;
    },
    z.union([
      z.number(),
      z.null(),
      // `[x, y]` scatter or `[x, y, value]` heatmap cell. Modelled as a
      // length-constrained homogeneous array rather than `z.tuple`:
      // Zod emits a tuple as JSON Schema 2020-12 `prefixItems`, and
      // Databricks' Gemini endpoints reject a `response_json_schema`
      // containing it ("must be a boolean or an object", since
      // `items` is absent). `minItems` / `maxItems` + `items` is what
      // every provider understands.
      z.array(z.number()).min(2).max(3),
      z.object({ name: z.string(), value: z.number() }),
    ]),
  )
  .catch(null);

/** Per-series mark type used by `combo` charts (bar + line overlay). */
const seriesMarkTypeSchema = z
  .union([z.literal("bar"), z.literal("line"), z.literal("area")])
  .describe(
    "Mark type for this series. Required for `combo` (mix bar and line/area); use null for other chart types.",
  );

/**
 * Compact, model-friendly representation of an Echarts spec. The
 * planner agent emits this; {@link planToEchartsOption} expands it
 * into a real `EChartsOption` JSON. Two layers because letting the
 * model fill in a fully-typed `EChartsOption` is brittle (hundreds
 * of optional fields, deep unions, version-dependent shapes). A
 * small "chart plan" schema is much more reliable for a fast model
 * and keeps animation / tooltip / styling defaults consistent
 * across charts.
 */
export const chartPlanSchema = z.object({
  chartType: ChartTypeSchema,
  title: z
    .string()
    .nullable()
    .default(null)
    .describe(
      toDescription(`
        Short title shown above the chart. Use null to fall back to the
        \`title\` argument the caller passed in.
      `),
    ),
  xAxisLabel: z
    .string()
    .nullable()
    .default(null)
    .describe(
      toDescription(`
        Axis label for the primary (usually bottom / value) axis.
        Used for bar / horizontalBar / line / area / combo / waterfall
        / scatter / heatmap; use null for pie / funnel / treemap / radar.
      `),
    ),
  yAxisLabel: z
    .string()
    .nullable()
    .default(null)
    .describe(
      toDescription(`
        Axis label for the secondary (usually left) axis. Used for
        bar / horizontalBar / line / area / combo / waterfall /
        scatter / heatmap; use null for pie / funnel / treemap / radar.
      `),
    ),
  categories: z
    .array(z.string())
    .nullable()
    .default(null)
    .describe(
      toDescription(`
        Primary category labels. For \`bar\` / \`horizontalBar\` /
        \`line\` / \`area\` / \`combo\` / \`waterfall\`: one label per
        data point. For \`heatmap\`: x-axis categories. For \`radar\`:
        indicator names. Use null for \`scatter\` (\`[x, y]\` tuples) and
        slice charts (\`pie\` / \`funnel\` / \`treemap\`, each slice
        carries its own \`name\`).
      `),
    ),
  yCategories: z
    .array(z.string())
    .nullable()
    .default(null)
    .describe(
      toDescription(`
        Y-axis (row) labels for \`heatmap\`. Use null when the
        row labels come from the series names, which is the preferred
        way to build a heatmap. Use null for every other chart type.
      `),
    ),
  series: z
    .array(
      z.object({
        name: z.string().describe(
          toDescription(`
            Legend name for this series.
          `),
        ),
        type: seriesMarkTypeSchema.nullable().default(null),
        status: z
          .enum(["success", "warning", "error", "info"])
          .nullable()
          .default(null)
          .describe(
            "Operational status this whole series reports, only when the data literally is a status (for example failed jobs). Never infer status from sign, rank, or growth; use null otherwise.",
          ),
        yAxisIndex: z
          .union([z.literal(0), z.literal(1)])
          .nullable()
          .default(null)
          .describe(
            "Which y-axis to bind (0 = left, 1 = right). Use on `combo` when series have different units or scales; use null otherwise.",
          ),
        data: z.array(chartDataPointSchema).describe(
          toDescription(`
            Data points. For category charts (\`bar\` / \`horizontalBar\`
            / \`line\` / \`area\` / \`combo\` / \`waterfall\` / \`radar\`),
            an array of numbers aligned to \`categories\`; for
            \`waterfall\` those numbers are signed deltas (one series
            only - never a cumulative base series). For \`heatmap\`,
            one series per matrix row, holding that row's numbers
            aligned to \`categories\`. For \`scatter\`, an array of
            \`[x, y]\` numeric tuples. For \`pie\` / \`funnel\` /
            \`treemap\`, an array of \`{name, value}\` objects.
          `),
        ),
      }),
    )
    .default([])
    .describe(
      toDescription(`
        One or more series to plot. Required for every chart type
        except \`custom\`, which carries its series inside \`option\`.
        Slice charts (\`pie\` / \`funnel\` / \`treemap\`) and
        \`waterfall\` / \`heatmap\` use exactly one series; \`bar\` /
        \`line\` / \`area\` / \`combo\` / \`radar\` / \`scatter\` can
        carry multiple series.
      `),
    ),
  option: z
    .string()
    .nullable()
    .default(null)
    .describe(
      toDescription(`
        Required for \`custom\`; use null for every other chart type. A
        COMPLETE Echarts option, as a JSON object encoded in a string:
        \`series\` (each with its own \`type\` and that series' own data
        shape) plus whatever else the chart needs - a coordinate system,
        \`visualMap\`, axes. Plain JSON values only, never a JavaScript
        function. A centered title is filled in when the object omits
        one.
      `),
    ),
});

type ChartPlan = z.infer<typeof chartPlanSchema>;
type ChartPlanInput = z.input<typeof chartPlanSchema>;

/* ----------------------------- echarts theme ----------------------------- */

/**
 * The slice of an Echarts option that carries brand identity: the series
 * color cycle and the base font stack. Derived from a {@link BrandContext}
 * by {@link brandChartTheme} and merged into every spec by
 * {@link planToEchartsOption}.
 *
 * Deliberately carries no text COLOR. A spec is planned here, on the
 * server, and read later in a browser whose light/dark theme this code
 * cannot know; baking in the brand's single (light) foreground produced
 * near-black labels that disappeared against a dark chat surface. The
 * renderer resolves chrome colors from AppKit's live CSS tokens instead
 * (`@dbx-tools/ui-mastra`'s `chart-theme` + `normalizeChartOption`),
 * leaving this theme the parts that read the same in either mode.
 */
interface ChartTheme {
  color: string[];
  textStyle: Record<string, string | number>;
  titleTextStyle?: Record<string, string | number>;
}

/**
 * AppKit's categorical chart palette (`--chart-cat-1` .. `--chart-cat-8` from
 * `@databricks/appkit-ui`), as hex. Server-rendered chart specs cannot read the
 * browser's CSS custom properties, so the values are mirrored here to keep a
 * generated chart visually consistent with the AppKit-styled UI around it.
 * Keep in sync with AppKit's stylesheet if it changes.
 */
const APPKIT_CHART_PALETTE = [
  "#2463EB", // blue
  "#2EB88A", // teal
  "#AB47BD", // purple
  "#F69E23", // amber
  "#DD2C4D", // rose
  "#1BA3BB", // cyan
  "#9B61D1", // lavender
  "#34B262", // emerald
] as const;

/**
 * Expand brand colors into a legible categorical cycle. Echarts repeats the
 * `color` array across series / categories, so a good default needs several
 * distinct hues, not two. Declared categorical roles are the authoritative
 * cycle. Without them we seed with the legacy semantic colors (when set) and
 * the brand primary and accent, then follow with AppKit's own categorical
 * chart palette, so multi-series / many-slice charts stay readable and match
 * the surrounding AppKit UI while the first marks land on-brand.
 */
function brandColorCycle(
  primary: string,
  accent: string,
  semantic?: BrandContext["colors"]["chart"],
): string[] {
  const spread = APPKIT_CHART_PALETTE;
  const seen = new Set<string>();
  const preferred = semantic?.categorical
    ? semantic.categorical.map((role) => role.fill)
    : semantic
      ? [semantic.baseline, semantic.expected, semantic.range, primary, accent]
      : [primary, accent];
  return [...preferred, ...spread].filter((c) => {
    const key = c.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

type ChartRole = NonNullable<NonNullable<BrandContext["colors"]["chart"]>["categorical"]>[number];
type ChartEncoding = NonNullable<ChartRole["encoding"]>;

/** Echarts symbol names for the portable marker hints. */
const ECHARTS_MARKERS: Record<NonNullable<ChartEncoding["marker"]>, string> = {
  circle: "circle",
  square: "rect",
  triangle: "triangle",
  diamond: "diamond",
};

/** Echarts decal patterns for the portable fill-pattern hints. */
const ECHARTS_DECALS: Record<
  Exclude<NonNullable<ChartEncoding["pattern"]>, "none">,
  Record<string, unknown>
> = {
  diagonal: {
    symbol: "rect",
    symbolSize: 1,
    dashArrayX: [1, 0],
    dashArrayY: [2, 4],
    rotation: Math.PI / 4,
  },
  dots: { symbol: "circle", symbolSize: 0.6, dashArrayX: [2, 4], dashArrayY: [2, 4] },
  crosshatch: {
    symbol: "rect",
    symbolSize: 1,
    dashArrayX: [1, 0],
    dashArrayY: [1, 3],
    rotation: [Math.PI / 4, -Math.PI / 4],
  },
};

/**
 * Style one Echarts series from a declared role: the fill pinned to the role
 * so the label and encoding stay paired with it, the role's readable label
 * color for labels drawn on the fill, and supported non-color encodings.
 */
function roleSeriesStyle(
  series: Record<string, unknown>,
  role: ChartRole,
): Record<string, unknown> {
  const encoding = role.encoding;
  const isLine = series.type === "line";
  const isPoint = isLine || series.type === "scatter";
  const isFilled = series.type === "bar" || Boolean(series.areaStyle);
  const itemStyle = {
    ...(series.itemStyle as Record<string, unknown> | undefined),
    color: role.fill,
    ...(isFilled && encoding?.pattern && encoding.pattern !== "none"
      ? { decal: { color: role.foreground, ...ECHARTS_DECALS[encoding.pattern] } }
      : {}),
  };
  return {
    ...series,
    itemStyle,
    ...(series.type === "bar"
      ? { label: { ...(series.label as object), color: role.foreground } }
      : {}),
    ...(isPoint && encoding?.marker ? { symbol: ECHARTS_MARKERS[encoding.marker] } : {}),
    ...(isLine && encoding?.line
      ? { lineStyle: { ...(series.lineStyle as object), type: encoding.line } }
      : {}),
  };
}

/**
 * Apply declared chart roles to series in order. A series the planner marked
 * with an explicit status uses that status role; others take categorical roles
 * in order. Series stay unchanged when the brand declares no matching role.
 */
function applyChartRoles(
  series: Array<Record<string, unknown>>,
  planned: ChartPlan["series"],
  chart: BrandContext["colors"]["chart"] | undefined,
): Array<Record<string, unknown>> {
  const categorical = chart?.categorical ?? [];
  return series.map((entry, index) => {
    const status = planned[index]?.status;
    const role =
      (status ? chart?.status?.[status] : undefined) ??
      (categorical.length > 0 ? categorical[index % categorical.length] : undefined);
    return role ? roleSeriesStyle(entry, role) : entry;
  });
}

/**
 * Derive an Echarts {@link ChartTheme} from a brand context: the primary +
 * accent colors seed the series cycle and the sans stack becomes the base
 * font. Text colors are the renderer's job - see {@link ChartTheme}.
 */
function brandChartTheme(brand: BrandContext): ChartTheme {
  const body = brand.typography.body;
  const title = brand.typography.title;
  return {
    color: brandColorCycle(brand.colors.primary, brand.colors.accent, brand.colors.chart),
    textStyle: {
      fontFamily: brand.typography.sans,
      ...(body?.size !== undefined ? { fontSize: body.size } : {}),
      ...(body?.lineHeight !== undefined ? { lineHeight: body.lineHeight } : {}),
      ...(body?.weight !== undefined ? { fontWeight: body.weight } : {}),
    },
    ...(title
      ? {
          titleTextStyle: {
            fontFamily: brand.typography.sans,
            ...(title.size !== undefined ? { fontSize: title.size } : {}),
            ...(title.lineHeight !== undefined ? { lineHeight: title.lineHeight } : {}),
            ...(title.weight !== undefined ? { fontWeight: title.weight } : {}),
          },
        }
      : {}),
  };
}

/* ----------------------------- echarts expansion ----------------------------- */

type NamedSlice = { name: string; value: number };
type ScatterPoint = [number, number];
type HeatmapCell = [number, number, number];

/** Keep only `{name, value}` slices; drop nulls / bare numbers / tuples. */
function namedSlices(data: ChartPlan["series"][number]["data"]): NamedSlice[] {
  return data.filter((d): d is NamedSlice => isRecord(d));
}

/** Keep only finite numbers (category / radar / waterfall series). */
function numericPoints(data: ChartPlan["series"][number]["data"]): number[] {
  return data.filter((d): d is number => typeof d === "number" && Number.isFinite(d));
}

/** Keep only `[x, y]` scatter tuples. */
function scatterPoints(data: ChartPlan["series"][number]["data"]): ScatterPoint[] {
  return data.filter(
    (d): d is ScatterPoint => Array.isArray(d) && d.length === 2,
  ) as ScatterPoint[];
}

/** Keep only `[xIndex, yIndex, value]` heatmap cells. */
function heatmapCells(data: ChartPlan["series"][number]["data"]): HeatmapCell[] {
  return data.filter((d): d is HeatmapCell => Array.isArray(d) && d.length === 3) as HeatmapCell[];
}

/**
 * Resolve a heatmap's cells and row labels from either shape the
 * planner may produce.
 *
 * The documented shape is ONE series of `[xIndex, yIndex, value]`
 * triples, but index arithmetic is exactly the kind of bookkeeping a
 * fast model gets wrong, and the failure is silent (every cell is
 * dropped and the grid renders empty). So the row-per-series shape it
 * already produces reliably for bar charts - one series per matrix
 * row, numbers aligned to `categories` - is accepted too and turned
 * into triples here.
 *
 * Row order reads top-to-bottom: Echarts' category y-axis counts index
 * 0 from the BOTTOM, so a row-derived matrix reverses both the axis
 * labels and the row indices, putting the first series at the top the
 * way the model listed it.
 */
function heatmapMatrix(plan: ChartPlan): { cells: HeatmapCell[]; yCategories: string[] } {
  const triples = heatmapCells(plan.series[0]?.data ?? []);
  if (triples.length > 0) {
    return { cells: triples, yCategories: plan.yCategories ?? [] };
  }
  const rows = plan.series.map((s) => ({ name: s.name, values: numericPoints(s.data) }));
  const labels = plan.yCategories ?? rows.map((r) => r.name);
  const lastRow = rows.length - 1;
  return {
    cells: rows.flatMap((row, rowIndex) =>
      row.values.map((value, columnIndex): HeatmapCell => [columnIndex, lastRow - rowIndex, value]),
    ),
    yCategories: [...labels].reverse(),
  };
}

/** Sequential light-to-brand ramp for heatmap intensity. */
const HEATMAP_RAMP = ["#EAF1FE", "#9CBDF7", "#4C86EE", "#2463EB", "#14387F"];

/** Above this many cells, printed values overlap and are suppressed. */
const HEATMAP_LABEL_MAX_CELLS = 60;

/** Rising step fill (emerald) and falling step fill (rose). */
const WATERFALL_INCREASE_COLOR = "#2EB88A";
const WATERFALL_DECREASE_COLOR = "#DD2C4D";

/** Series names the waterfall expansion emits. */
const WATERFALL_HELPER_NAME = "Running total";
const WATERFALL_INCREASE_NAME = "Increase";
const WATERFALL_DECREASE_NAME = "Decrease";

/**
 * A model asked for a bridge often builds the running total itself and
 * hands back a cumulative-base series alongside the deltas - which
 * renders as two plain bar series, not a waterfall (the base bars are
 * the tall ones). The base is recognizable by name, so it is dropped
 * here and the running total recomputed from the deltas.
 */
const WATERFALL_BASE_NAME = /\b(base|cumulative|running|helper|total|start(ing)?)\b/i;

/**
 * Pick the signed-delta series out of a waterfall plan, ignoring any
 * cumulative-base series the planner built by hand
 * ({@link WATERFALL_BASE_NAME}). Falls back to the first series when
 * every name looks like a base, since dropping them all would leave
 * nothing to plot.
 */
function waterfallDeltaSeries(
  series: ChartPlan["series"],
): ChartPlan["series"][number] | undefined {
  return series.find((s) => !WATERFALL_BASE_NAME.test(s.name)) ?? series[0];
}

/**
 * Build the stacked transparent-base + increase + decrease series that
 * Echarts uses for a waterfall (it has no native waterfall type).
 * Values are signed deltas; the transparent helper carries the running
 * total so each visible bar starts where the previous one ended.
 *
 * The helper is `silent`, so with an item-triggered tooltip it is
 * invisible to both the eye and the pointer - the alternative, an axis
 * tooltip that hides the helper row, needs a function formatter, and
 * this spec has to survive JSON serialization to the browser.
 */
function waterfallSeries(
  values: number[],
  diverging?: NonNullable<BrandContext["colors"]["chart"]>["diverging"],
): Array<Record<string, unknown>> {
  const helpers: number[] = [];
  const increases: Array<number | "-"> = [];
  const decreases: Array<number | "-"> = [];
  let cumulative = 0;
  for (const value of values) {
    if (value >= 0) {
      helpers.push(cumulative);
      increases.push(value);
      decreases.push("-");
    } else {
      helpers.push(cumulative + value);
      increases.push("-");
      decreases.push(-value);
    }
    cumulative += value;
  }
  const transparent = { borderColor: "transparent", color: "transparent" };
  return [
    {
      name: WATERFALL_HELPER_NAME,
      type: "bar",
      stack: "total",
      silent: true,
      itemStyle: transparent,
      emphasis: { itemStyle: transparent },
      data: helpers,
    },
    // Declared diverging roles describe direction, so they replace the
    // default rise/fall fills; status roles are never inferred from sign.
    diverging
      ? roleSeriesStyle(
          { name: WATERFALL_INCREASE_NAME, type: "bar", stack: "total", data: increases },
          diverging.positive,
        )
      : {
          name: WATERFALL_INCREASE_NAME,
          type: "bar",
          stack: "total",
          itemStyle: { color: WATERFALL_INCREASE_COLOR },
          data: increases,
        },
    diverging
      ? roleSeriesStyle(
          { name: WATERFALL_DECREASE_NAME, type: "bar", stack: "total", data: decreases },
          diverging.negative,
        )
      : {
          name: WATERFALL_DECREASE_NAME,
          type: "bar",
          stack: "total",
          itemStyle: { color: WATERFALL_DECREASE_COLOR },
          data: decreases,
        },
  ];
}

/**
 * Expand a {@link ChartPlan} into a full Echarts `EChartsOption`
 * JSON. Centralized here so the planner agent only fills in the
 * compact plan shape; tooltip / animation / color / grid defaults
 * stay consistent across charts and are easy to tune without
 * retraining model behaviour.
 *
 * When `brand` is set, the resolved spec is themed with the brand's series
 * color cycle and base text style (see {@link brandChartTheme}); otherwise
 * Echarts' defaults apply.
 */
export function planToEchartsOption(
  input: ChartPlanInput,
  fallbackTitle: string,
  brand?: BrandContext,
): Record<string, unknown> {
  const plan = chartPlanSchema.parse(input);
  const baseTitle = plan.title ?? fallbackTitle;
  const grid = { left: 48, right: 24, top: 56, bottom: 48, containLabel: true };
  const theme = brand ? brandChartTheme(brand) : undefined;
  const chartRoles = brand?.colors.chart;
  const themed = (option: Record<string, unknown>): Record<string, unknown> =>
    theme ? { color: theme.color, textStyle: theme.textStyle, ...option } : option;
  const title = {
    text: baseTitle,
    left: "center",
    ...(theme?.titleTextStyle ? { textStyle: theme.titleTextStyle } : {}),
  };
  const legend = { bottom: 0 };

  if (plan.chartType === "custom") {
    // The option arrives as a JSON STRING, not a nested object: this plan is
    // the planner's provider-enforced structured output, and a free-form
    // object becomes an unconstrained `additionalProperties` schema that
    // strict OpenAI and Gemini endpoints reject - which would break EVERY
    // chart, not just this one (same class of hazard as the `prefixItems`
    // note on `chartDataPointSchema`). A malformed string costs one chart.
    // Nothing here is eval'd; a string-valued Echarts formatter is a
    // template, not code.
    const option = parseRecord(plan.option);
    if (!option) {
      throw new Error('chartType "custom" needs an `option` holding a JSON object');
    }
    // Title is the one default worth filling: every other branch guarantees
    // one and the renderer reserves grid space for it. A title the model set
    // wins, as does every other field it declared.
    return themed({ title, ...option });
  }

  if (plan.chartType === "pie" || plan.chartType === "funnel" || plan.chartType === "treemap") {
    const slices = namedSlices(plan.series[0]?.data ?? []);
    const seriesType = plan.chartType;
    return themed({
      title,
      tooltip: { trigger: "item" },
      legend: seriesType === "treemap" ? undefined : legend,
      series: [
        {
          name: plan.series[0]?.name ?? baseTitle,
          type: seriesType,
          ...(seriesType === "pie" ? { radius: ["35%", "65%"] } : {}),
          ...(seriesType === "funnel" ? { sort: "descending" } : {}),
          data: slices,
        },
      ],
    });
  }

  if (plan.chartType === "scatter") {
    // Echarts crashes on null scatter points - keep only valid
    // `[x, y]` tuples. Bare numbers / objects / nulls from a
    // mismatched plan get dropped silently.
    return themed({
      title,
      tooltip: { trigger: "item" },
      legend,
      grid,
      xAxis: { type: "value", name: plan.xAxisLabel },
      yAxis: { type: "value", name: plan.yAxisLabel },
      series: applyChartRoles(
        plan.series.map((s) => ({
          name: s.name,
          type: "scatter",
          data: scatterPoints(s.data),
        })),
        plan.series,
        chartRoles,
      ),
    });
  }

  if (plan.chartType === "heatmap") {
    const { cells, yCategories } = heatmapMatrix(plan);
    const values = cells.map((c) => c[2]);
    const min = values.length > 0 ? Math.min(...values) : 0;
    const max = values.length > 0 ? Math.max(...values) : 1;
    return themed({
      title,
      tooltip: { position: "top" },
      // The visualMap ramp sits below the plot, so the grid gives up
      // more bottom room than an axis-only chart needs.
      grid: { ...grid, bottom: 72 },
      xAxis: {
        type: "category",
        data: plan.categories ?? [],
        name: plan.xAxisLabel,
        splitArea: { show: true },
      },
      yAxis: {
        type: "category",
        data: yCategories,
        name: plan.yAxisLabel,
        splitArea: { show: true },
      },
      visualMap: {
        // Echarts hides every cell when min === max (a uniform matrix),
        // so a degenerate range is widened by one.
        min,
        max: max > min ? max : min + 1,
        calculable: true,
        orient: "horizontal",
        left: "center",
        bottom: 8,
        inRange: { color: HEATMAP_RAMP },
      },
      series: [
        {
          name: plan.series[0]?.name ?? baseTitle,
          type: "heatmap",
          data: cells,
          // Printed cell values are unreadable once the grid is dense.
          label: { show: cells.length <= HEATMAP_LABEL_MAX_CELLS },
          emphasis: { itemStyle: { shadowBlur: 10, shadowColor: "rgba(0, 0, 0, 0.3)" } },
        },
      ],
    });
  }

  if (plan.chartType === "radar") {
    const indicators = (plan.categories ?? []).map((name, index) => {
      const peak = Math.max(
        0,
        ...plan.series.map((s) => {
          const nums = numericPoints(s.data);
          return nums[index] ?? 0;
        }),
      );
      return { name, max: peak > 0 ? peak : 1 };
    });
    return themed({
      title,
      tooltip: { trigger: "item" },
      legend,
      radar: { indicator: indicators },
      series: [
        {
          type: "radar",
          data: plan.series.map((s) => ({
            name: s.name,
            value: numericPoints(s.data),
          })),
        },
      ],
    });
  }

  if (plan.chartType === "waterfall") {
    const values = numericPoints(waterfallDeltaSeries(plan.series)?.data ?? []);
    return themed({
      title,
      // Item-triggered so the transparent `silent` offset bars never
      // surface in a tooltip (see `waterfallSeries`).
      tooltip: { trigger: "item" },
      // Only the two visible steps belong in the legend.
      legend: { ...legend, data: [WATERFALL_INCREASE_NAME, WATERFALL_DECREASE_NAME] },
      grid,
      xAxis: {
        type: "category",
        data: plan.categories ?? [],
        name: plan.xAxisLabel,
      },
      yAxis: { type: "value", name: plan.yAxisLabel },
      series: waterfallSeries(values, brand?.colors.chart?.diverging),
    });
  }

  if (plan.chartType === "horizontalBar") {
    return themed({
      title,
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      legend,
      grid,
      xAxis: { type: "value", name: plan.xAxisLabel },
      yAxis: {
        type: "category",
        data: plan.categories ?? [],
        name: plan.yAxisLabel,
      },
      series: applyChartRoles(
        plan.series.map((s) => ({
          name: s.name,
          type: "bar",
          data: s.data,
        })),
        plan.series,
        chartRoles,
      ),
    });
  }

  if (plan.chartType === "combo") {
    const usesRightAxis = plan.series.some((s) => s.yAxisIndex === 1);
    return themed({
      title,
      tooltip: { trigger: "axis" },
      legend,
      grid,
      xAxis: {
        type: "category",
        data: plan.categories ?? [],
        name: plan.xAxisLabel,
      },
      yAxis: usesRightAxis
        ? [
            { type: "value", name: plan.yAxisLabel },
            { type: "value", name: undefined },
          ]
        : { type: "value", name: plan.yAxisLabel },
      series: applyChartRoles(
        plan.series.map((s) => {
          const mark = s.type ?? "bar";
          const seriesType = mark === "area" ? "line" : mark;
          return {
            name: s.name,
            type: seriesType,
            data: s.data,
            yAxisIndex: s.yAxisIndex ?? 0,
            smooth: seriesType === "line",
            ...(mark === "area" ? { areaStyle: {} } : {}),
          };
        }),
        plan.series,
        chartRoles,
      ),
    });
  }

  // bar / line / area share the same axis layout.
  const isArea = plan.chartType === "area";
  const seriesType = plan.chartType === "bar" ? "bar" : "line";
  return themed({
    title,
    tooltip: { trigger: "axis" },
    legend,
    grid,
    xAxis: {
      type: "category",
      data: plan.categories ?? [],
      name: plan.xAxisLabel,
    },
    yAxis: { type: "value", name: plan.yAxisLabel },
    series: applyChartRoles(
      plan.series.map((s) => ({
        name: s.name,
        type: seriesType,
        data: s.data,
        smooth: seriesType === "line",
        ...(isArea ? { areaStyle: {} } : {}),
      })),
      plan.series,
      chartRoles,
    ),
  });
}
