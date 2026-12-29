/**
 * Chart planner + chart cache.
 *
 * Self-contained chart subsystem with two layers:
 *
 *   1. Inner planner agent (private). Pure dataset-in /
 *      `EChartsOption`-out brain. Driven by {@link prepareChart};
 *      callers never instantiate it directly.
 *   2. {@link prepareChart}: orchestration on top of the planner.
 *      Mints a `chartId`, caches an empty `{ chartId }` record
 *      synchronously, then resolves the dataset and runs the
 *      planner in the background. The terminal entry settles with
 *      either `result` (success) or `error` (failure). Both
 *      undefined means the entry is still processing.
 *
 * The cache surface ({@link fetchChart}) is the only state the
 * HTTP route and the chart-producing tools share. `prepareChart`
 * is dataset-agnostic - callers supply a `resolveData` callback
 * that fetches the rows however they like (Genie statement, inline
 * dataset, custom API). The module has no knowledge of Genie or
 * statement ids; those concerns live in the tools that wrap it.
 *
 * Wire-format schemas live in `@dbx-tools/shared-mastra` so
 * the demo client and any other UI consumer share the exact same
 * shape this module reads and writes.
 *
 * @module
 */

import { AppKitError, CacheManager, ExecutionError } from "@databricks/appkit";
import type { CallerToolContext } from "@dbx-tools/appkit";
import {
  log,
  sleep,
  toError,
  id,
  ReauthResumeDataSchema,
  toDescription,
} from "@dbx-tools/shared-core";
import {
  type Chart,
  type ChartResult,
  formatMarker,
  ChartTypeSchema,
  ChartSchema,
  ChartResultSchema,
} from "@dbx-tools/shared-mastra";
import { Agent } from "@mastra/core/agent";
import type { RequestContext } from "@mastra/core/request-context";
import { createTool } from "@mastra/core/tools";
import { z } from "zod";

import { chartPlanSchema, planToEchartsOption } from "./_chart-plan.ts";
import { resolveUserKey, type MastraPluginConfig } from "./config.ts";
import { buildModel, withModelCaller } from "./model.ts";

export { chartPlanSchema, planToEchartsOption };

const logger = log.logger("mastra/chart");

/* ------------------------------ constants ------------------------------ */

/**
 * TTL for cached chart entries. One hour balances "long enough for
 * the host UI to fetch the chart well after the model finished
 * talking" against "short enough that abandoned chart ids don't
 * pin storage".
 */
const CHART_CACHE_TTL_SEC = 60 * 60;

/**
 * Longest a background chart task may use its credential. Chart tools check
 * that the user's credential covers this before they start the task, and the
 * task is aborted when it runs longer.
 */
export const CHART_TASK_BUDGET_MS = 3 * 60_000;

/** Cache namespace; keeps the chart keyspace tidy. */
const CHART_CACHE_NAMESPACE = "mastra:chart";

/** Default server-side long-poll budget for {@link fetchChart}. */
const DEFAULT_FETCH_TIMEOUT_MS = 60_000;

/** Default inter-poll sleep for {@link fetchChart}. */
const DEFAULT_FETCH_INTERVAL_MS = 250;

/** Stable text stored on a chart entry whose planner run failed. */
const CHART_FAILED_MESSAGE = "Chart generation failed";

/* ------------------------------- schemas ------------------------------- */

/**
 * Canonical planner input shape. Tools that source rows from an
 * inline dataset (`render_data`) use it as their `inputSchema`
 * verbatim; tools that resolve rows from a remote (`prepare_chart`
 * over a Genie statement) `omit({ data })` and `extend` with their
 * own identifier field, so the field-level `.describe()` text
 * stays a single source of truth. Server-only - the UI never
 * sees a planner request, only the resolved {@link Chart}.
 */
export const chartPlannerRequestSchema = z.object({
  title: z.string().describe(
    toDescription(`
        Concise title shown above the chart (e.g. "Top 10 SKUs by Revenue").
      `),
  ),
  description: z
    .string()
    .optional()
    .describe(
      toDescription(`
        One-line intent the chart-planner uses when picking a chart type
        and axis encodings (e.g. "compare quarterly revenue across
        regions", "highlight the steep drop after position 5"). Not shown
        to the user.
      `),
    ),
  data: z
    .array(z.record(z.string(), z.unknown()))
    .nonempty("Data must contain at least one row")
    .readonly()
    .describe(
      toDescription(`
        Tabular dataset to chart. One object per row, keyed by column
        name. Values may be strings, numbers, booleans, or null. The
        chart-planner decides which columns are categories vs. numeric
        series. Cap at a few hundred rows for legibility; sample /
        aggregate larger datasets first.
      `),
    ),
});

/** Validated title, description, and tabular rows passed to the chart-planning model. */
export type ChartPlannerRequest = z.infer<typeof chartPlannerRequestSchema>;

/**
 * Agent-facing result of either chart-producing tool.
 *
 * `marker` is deliberately redundant with `chartId`: the host still keys the
 * cache by id, while the model gets the exact opaque token to copy into prose
 * and has no reason to invent or retype a UUID.
 */
export const chartToolOutputSchema = ChartSchema.pick({ chartId: true }).extend({
  marker: z
    .string()
    .describe(
      "Exact embed marker. Copy this complete value verbatim onto its own line; never construct a marker from chartId.",
    ),
});

/** Result returned synchronously while chart planning continues in the background. */
export type ChartToolOutput = z.infer<typeof chartToolOutputSchema>;

/* --------------------------- planner instructions --------------------------- */

/**
 * Format {@link wire.ChartTypeSchema}'s variants as a single
 * human-friendly string of `` `<value>` for <description> ``
 * clauses joined by semicolons, drawn from each variant's own
 * `.describe()` so the planner prompt stays in lock-step with
 * the schema by construction.
 */
function formatChartTypePicker(): string {
  return ChartTypeSchema.options
    .map((opt) => `\`${opt.value}\` for ${opt.description ?? ""}`)
    .join("; ");
}

/**
 * System prompt for the inner chart-planning agent. Tuned for a
 * fast-tier model (Haiku, GPT-5-mini, Gemini Flash Lite).
 */
const CHART_PLANNER_INSTRUCTIONS = toDescription(`
  You design Apache Echarts visualizations. The user gives you a
  tabular dataset (rows of objects) plus a title and an optional
  description of the intent. You produce a small chart plan (chart
  type, axis labels, categories, series) that best conveys the data.

  Decision guide. Pick the chart type whose data shape matches the
  dataset and the user's intent: ${formatChartTypePicker()}.

  When in doubt between bar and line, prefer bar for unordered
  categories and line for ordered ones (dates, time buckets, ranks).
  Prefer \`horizontalBar\` when category labels are long. Prefer
  \`combo\` when one measure is a count/volume and another is a
  rate/trend. Prefer \`waterfall\` for bridges of signed deltas.
  Prefer \`scatter\` when correlating two numeric fields (no
  category axis). Prefer \`heatmap\` for a category x category
  matrix. Prefer \`radar\` for scoring the same entities across a
  fixed set of dimensions. Never pick pie for more than 7 slices
  (use \`treemap\` instead). Prefer \`funnel\` for ordered conversion
  stages.

  For bar / horizontalBar / line / area / combo / waterfall: pick one
  column as the category axis (usually the only string-valued column)
  and one or more numeric columns as series. Sort categories by the
  primary series value descending unless the data is naturally ordered
  (dates, ranks, funnel stages, waterfall steps). For \`combo\`, set
  each series' \`type\` to \`bar\`, \`line\`, or \`area\`, and use
  \`yAxisIndex: 1\` when a series needs a second scale.

  For waterfall, emit exactly ONE series holding the signed step values
  (deltas), one per category, in order - positive for a rise, negative
  for a drop. Do NOT add a cumulative / running-total / base series and
  do NOT convert the deltas into running totals yourself; the running
  total is computed for you, and a hand-built base series renders as a
  plain bar chart instead of a bridge.

  For pie / funnel / treemap: pick the category column for slice names
  and one numeric column for slice values. Emit a single series of
  \`{name, value}\` objects.

  For scatter: pick two numeric columns and emit \`[x, y]\` tuples in
  one or more series (one series per group if a grouping column exists).

  For heatmap: pick two category columns and one numeric measure. Put
  the x-axis categories in \`categories\`, then emit ONE SERIES PER ROW
  of the matrix - the series \`name\` is the row label and \`data\` is
  the row's numbers, one per entry in \`categories\`, in the same order.
  Do not compute cell indices.

  For radar: \`categories\` are the indicator names; each series is an
  array of numbers (one value per indicator).

  For anything the types above cannot express - a sankey, boxplot,
  candlestick, sunburst, gauge, network graph, calendar, parallel-
  coordinates plot, or any other Echarts series - use \`custom\` and
  hand-write the whole Echarts option into \`option\` as a JSON string.
  Include every part that chart needs: the series with their own
  \`type\` and data shape, plus any coordinate system, \`visualMap\`,
  or axes. Leave \`series\`, \`categories\`, and the axis labels out;
  they are ignored for \`custom\`. Prefer a listed type whenever one
  genuinely fits - \`custom\` gives up the shared tooltip, legend, and
  grid defaults, so it is the answer for an unsupported chart shape,
  not a way to restyle a supported one.

  Keep series names human-readable (use the column name; title case it
  lightly if needed). Keep titles concise; do not repeat the user's
  title in xAxisLabel / yAxisLabel.
`);

/* ----------------------------- planner agent ----------------------------- */

/**
 * One planner `Agent` per plugin config. Cached on config object
 * identity so callers can `prepareChart({ config, ... })` from a
 * hot path without paying the Agent-constructor cost every call.
 * `WeakMap` lets retired configs (e.g. test reconfigurations)
 * release their agent without manual eviction.
 */
const plannerAgents = new WeakMap<MastraPluginConfig, Agent>();

function getPlannerAgent(config: MastraPluginConfig): Agent {
  let agent = plannerAgents.get(config);
  if (!agent) {
    agent = new Agent({
      id: "chart_planner",
      name: "Chart Planner",
      description: "Picks chart type and axis encodings for a dataset.",
      instructions: CHART_PLANNER_INSTRUCTIONS,
      model: ({ requestContext }) => buildModel(config, requestContext, { optimizeFor: "speed" }),
    });
    plannerAgents.set(config, agent);
  }
  return agent;
}

/**
 * Run the planner against `request` and return the resolved
 * Echarts spec. Throws on planner failure - {@link prepareChart}
 * catches and stashes the error in the cache entry.
 */
async function runChartPlanner(
  config: MastraPluginConfig,
  request: ChartPlannerRequest,
  options: { requestContext?: RequestContext; abortSignal?: AbortSignal } = {},
): Promise<ChartResult> {
  const { title, description, data } = request;
  const { requestContext, abortSignal } = options;
  const prompt = toDescription({
    Title: title,
    ...(description ? { Description: description } : {}),
    "Dataset (JSON, one row per object)": JSON.stringify(data, null, 2),
  });
  const result = await getPlannerAgent(config).generate(prompt, {
    structuredOutput: { schema: chartPlanSchema },
    ...(requestContext ? { requestContext } : {}),
    ...(abortSignal ? { abortSignal } : {}),
  });
  const plan = chartPlanSchema.parse(result.object);
  const option = planToEchartsOption(plan, title, config.brand);
  return { chartType: plan.chartType, option };
}

/* ------------------------------ cache helpers ------------------------------ */

/**
 * Build the canonical cache key for a `chartId` owned by `userKey`.
 *
 * The identity is part of the key, not a filter applied after the read, so a
 * chart id guessed or copied from another user's transcript resolves to a
 * different key and simply misses. That miss is what the HTTP route turns into
 * a 404, which is also the answer that leaks the least.
 */
async function chartCacheKey(chartId: string, userKey: string): Promise<string> {
  return (await CacheManager.getInstance()).generateKey([CHART_CACHE_NAMESPACE, chartId], userKey);
}

/**
 * Persist a {@link Chart} entry under its `chartId`, owned by `userKey`.
 * Refreshes the TTL on every write. Cache-layer failures are logged and
 * swallowed so background runners never throw into the
 * unhandled-rejection stream.
 */
async function writeChart(entry: Chart, userKey: string): Promise<void> {
  try {
    const key = await chartCacheKey(entry.chartId, userKey);
    await CacheManager.getInstanceSync().set(key, entry, {
      ttl: CHART_CACHE_TTL_SEC,
    });
  } catch (err) {
    logger.warn("write-error", {
      chartId: entry.chartId,
      error: toError(err),
    });
  }
}

/**
 * Look up a chart `userKey` owns. Returns `undefined` on miss, on
 * expiry, when another identity owns the id, or when the cache layer is
 * unhealthy - never throws.
 */
async function readChart(chartId: string, userKey: string): Promise<Chart | undefined> {
  try {
    const key = await chartCacheKey(chartId, userKey);
    const v = await CacheManager.getInstanceSync().get<Chart>(key);
    return v ?? undefined;
  } catch (err) {
    logger.warn("read-error", {
      chartId,
      error: toError(err),
    });
    return undefined;
  }
}

/* --------------------------- prepareChart orchestrator --------------------------- */

/** Inputs to {@link prepareChart}. */
export interface PrepareChartOptions {
  /** Plugin config; resolves the planner agent's model. */
  config: MastraPluginConfig;
  /**
   * Identity that owns the minted chart. Only a {@link fetchChart} call
   * carrying the same key resolves it. Use {@link resolveUserKey}.
   */
  userKey: string;
  /** Display title forwarded to the planner agent. */
  title?: string;
  /** Optional intent hint forwarded to the planner agent. */
  description?: string;
  /**
   * Resolves the rows to chart. Called once, in the background.
   * Any thrown error lands in the cache as the entry's `error`
   * field (never propagated to the caller of {@link prepareChart}).
   * An empty `rows` array is rejected as `"dataset has no rows;
   * nothing to chart"`.
   */
  resolveData: (signal?: AbortSignal) => Promise<{ rows: ReadonlyArray<Record<string, unknown>> }>;
  /**
   * Optional deterministic renderer for application-defined chart layouts.
   * Receives the resolved rows and bypasses the model planner. Return a complete
   * JSON-safe Echarts result, including the application's palette and typography.
   * The normal identity-scoped cache, markers, errors and cancellation still apply.
   */
  buildChart?: (rows: ReadonlyArray<Record<string, unknown>>) => ChartResult | Promise<ChartResult>;
  /**
   * Per-request `RequestContext`. Forwarded to the planner agent so
   * user-scoped model resolution (OBO) stays in effect.
   */
  requestContext?: RequestContext;
  /**
   * Cooperative cancellation. Forwarded to `resolveData` and the
   * planner agent. Note: the chart task continues running in the
   * background after the parent request ends, so external abort
   * signals are best-effort. {@link CHART_TASK_BUDGET_MS} always applies.
   */
  signal?: AbortSignal;
}

/**
 * Mint a `chartId`, cache an empty `{ chartId }` placeholder
 * synchronously, and kick off a background task that resolves the
 * dataset and runs the planner. Returns the `chartId` once the
 * placeholder lands so the first {@link fetchChart} call always
 * sees an entry (no spurious 404 race).
 *
 * The background task swallows its own failures and writes them
 * as `error` entries, so callers never see a rejected promise.
 * Cache state machine:
 *
 *   - just after this call returns: `{ chartId }` (processing)
 *   - on planner success:           `{ chartId, result }`
 *   - on data / planner failure:    `{ chartId, error }`
 */
export async function prepareChart(opts: PrepareChartOptions): Promise<ChartToolOutput> {
  const chartId = id();
  await writeChart({ chartId }, opts.userKey);
  logger.debug("queued", { chartId });
  // Fire-and-forget. Failures land in the cache as `error` entries;
  // never escape into an unhandled rejection.
  void runPrepareChart(chartId, opts);
  return { chartId, marker: formatMarker("chart", chartId) };
}

async function runPrepareChart(chartId: string, opts: PrepareChartOptions): Promise<void> {
  const startedAt = Date.now();
  const deadline = AbortSignal.timeout(CHART_TASK_BUDGET_MS);
  const signal = opts.signal ? AbortSignal.any([opts.signal, deadline]) : deadline;
  try {
    const data = await opts.resolveData(signal);
    if (data.rows.length === 0) {
      throw new ExecutionError("Dataset has no rows; nothing to chart");
    }
    const result = opts.buildChart
      ? ChartResultSchema.parse(await opts.buildChart(data.rows))
      : await runChartPlanner(
          opts.config,
          {
            title: opts.title ?? "Chart",
            ...(opts.description ? { description: opts.description } : {}),
            data: data.rows as ChartPlannerRequest["data"],
          },
          {
            ...(opts.requestContext ? { requestContext: opts.requestContext } : {}),
            abortSignal: signal,
          },
        );
    await writeChart({ chartId, result }, opts.userKey);
    logger.info("done", {
      chartId,
      chartType: result.chartType,
      elapsedMs: Date.now() - startedAt,
    });
  } catch (err) {
    logger.warn("error", { chartId, error: toError(err) });
    // The entry's `error` is rendered in the chat, so only an AppKitError's
    // own message travels; anything else could carry upstream provider detail.
    const errText = err instanceof AppKitError ? err.message : CHART_FAILED_MESSAGE;
    await writeChart({ chartId, error: errText }, opts.userKey);
  }
}

/* ------------------------------- long-poll fetch ------------------------------- */

/** Inputs to {@link fetchChart}. */
export interface FetchChartOptions {
  /**
   * Identity the chart must belong to. A chart minted under a different key
   * is indistinguishable from an unknown id. Use {@link resolveUserKey}.
   */
  userKey: string;
  /**
   * Server-side polling budget in ms. When the entry stays in
   * the processing state past this window, the helper returns the
   * last seen value (still processing) so the client can re-poll.
   * Defaults to {@link DEFAULT_FETCH_TIMEOUT_MS} (60s).
   */
  timeoutMs?: number;
  /**
   * Poll interval in ms. Defaults to
   * {@link DEFAULT_FETCH_INTERVAL_MS} (250ms).
   */
  intervalMs?: number;
  /** External cancellation handle (e.g. request `req.signal`). */
  signal?: AbortSignal;
}

/**
 * Long-poll the chart cache until the entry settles (`result` or
 * `error` set), the entry is missing, or the server-side timeout
 * elapses.
 *
 * Returns:
 *   - the resolved {@link Chart} when it settled, errored, or
 *     stayed in processing past `timeoutMs` (so the client can
 *     re-poll);
 *   - `undefined` when the entry is missing, expired, or owned by
 *     another identity (the consumer should treat as 404).
 *
 * `signal` lets the caller cancel ahead of timeout (e.g. the HTTP
 * request closed). Cancellation propagates to the inter-poll sleep
 * so the helper returns immediately.
 */
export async function fetchChart(
  chartId: string,
  options: FetchChartOptions,
): Promise<Chart | undefined> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
  const intervalMs = options.intervalMs ?? DEFAULT_FETCH_INTERVAL_MS;
  const deadline = Date.now() + timeoutMs;

  let last: Chart | undefined;
  while (true) {
    options.signal?.throwIfAborted();
    last = await readChart(chartId, options.userKey);
    if (!last) return undefined;
    if (last.result !== undefined || last.error !== undefined) return last;
    const remaining = deadline - Date.now();
    if (remaining <= 0) return last;
    await sleep(Math.min(intervalMs, remaining), options.signal);
  }
}

/* ----------------------------- render_data tool ----------------------------- */

/**
 * Build the `render_data` Mastra tool bound to the given plugin
 * config. Auto-wired as a system tool on every agent (see
 * `agents.ts`); per-agent tools can shadow it by registering a
 * same-named entry.
 *
 * Thin wrapper over {@link prepareChart} for callers that already
 * have a dataset in hand. Mints a `chartId` synchronously, caches
 * an empty placeholder, and kicks off the chart-planner in the
 * background. Returns the `chartId` plus its ready-to-copy `marker`; the host
 * UI resolves that marker through the plugin's `/embed/chart/:id` route.
 *
 * For Genie statement results, prefer the Genie agent's
 * `prepare_chart` tool, which accepts a `statement_id` and
 * resolves the rows lazily.
 */
export function buildRenderDataTool(config: MastraPluginConfig) {
  return createTool({
    id: "render_data",
    description: toDescription([
      `
        Submit a tabular dataset for inline rendering as a chart in
        the user's view. Pass a title, the raw rows (array of objects
        keyed by column name), and an optional one-line description
        of the insight to highlight. Returns \`chartId\` plus the
        complete \`marker\`; copy the returned marker VERBATIM onto
        its own line where the chart should render. Never construct,
        alter, or invent a chart marker yourself.
      `,
      `
        Placement contract: embed the returned \`marker\` on its own
        line (blank lines above and below) wherever you want the chart
        to appear in your reply. The chart resolves
        asynchronously - the tool returns the id immediately and the
        host UI fetches the chart from the cache once the planner
        lands. You can call \`render_data\` multiple times in the
        same turn (the tool is parallel-safe) and interleave the
        markers with prose so each chart sits next to its
        commentary.
      `,
      `
        Use whenever a SQL row set, API response, or hand-built
        dataset would land better as a picture than as a list or
        table. Cap input at a few hundred rows; sample or aggregate
        larger datasets first.
      `,
    ]),
    inputSchema: chartPlannerRequestSchema,
    outputSchema: chartToolOutputSchema,
    resumeSchema: ReauthResumeDataSchema,
    execute: async (input, ctxRaw) => {
      const { title, description, data } = input as ChartPlannerRequest;
      const ctx = ctxRaw as (CallerToolContext & { requestContext?: RequestContext }) | undefined;
      const options = { tool: "render_data", budgetMs: CHART_TASK_BUDGET_MS };
      return withModelCaller(config, ctx, options, () =>
        prepareChart({
          config,
          userKey: resolveUserKey(ctx?.requestContext),
          title,
          ...(description ? { description } : {}),
          resolveData: () => Promise.resolve({ rows: data }),
          ...(ctx?.requestContext ? { requestContext: ctx.requestContext } : {}),
        }),
      );
    },
  });
}
