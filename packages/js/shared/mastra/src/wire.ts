/**
 * Wire-format contract for `@dbx-tools/appkit-mastra`: the
 * dependency-free zod schemas + inferred types every consumer (the
 * React client, browser bundles, the server plugin) shares.
 *
 * Kept free of `pg`, `fastembed`, and the Mastra runtime so the
 * client can import these schemas without dragging in server-only
 * dependencies. Three layers live here:
 *
 *   1. The descriptor published by `MastraPlugin.clientConfig()`
 *      plus the REST payloads its routes return (models, history,
 *      suggestions, chart embeds, statement data). The server
 *      derives every path from the plugin mount and publishes the
 *      resolved paths so the client composes URLs without
 *      hard-coding `/api/mastra` - rename the plugin and the client
 *      keeps working.
 *   2. The `ctx.writer` event vocabulary: the wire-derived
 *      {@link GenieChatEvent}s from `@dbx-tools/genie-shared` plus
 *      the Mastra-only agent lifecycle events, unified as
 *      {@link GenieWriterEvent} so subscribers narrow both halves
 *      with a single `switch (event.type)`.
 *   3. The Genie agent's workflow output shapes
 *      ({@link GenieAgentResult} and its summary / dataset items).
 *
 * The route segments live in the sibling `routes.ts`
 * ({@link MASTRA_ROUTES}) and the embed-marker grammar in `markers.ts`,
 * so this file stays purely declarative (schemas + inferred types).
 * The browser client that drives these routes (`MastraPluginClient`)
 * ships from `@dbx-tools/ui-mastra`.
 *
 * @module
 */

import { CatalogPriceSchema, type Price } from "@dbx-tools/dbx-model-catalog/browser";
import {
  type GenieChatEvent,
  GenieChatEventSchema,
  MessageStatusSchema,
} from "@dbx-tools/shared-genie";
import {
  AiDecideObservationSchema,
  ResolvedModelSelectionSchema,
  ServingEndpointSummarySchema,
} from "@dbx-tools/shared-model";
import { SmartRouterObservationSchema } from "@dbx-tools/shared-model-gateway";
import { z } from "zod";
import { FeedbackDestinationsSchema } from "./feedback.ts";
import { GenieVisualizationModeSchema } from "./genie-visualization.ts";

const CatalogPriceWireSchema = CatalogPriceSchema as unknown as z.ZodType<Price>;

/** Safe text for a turn that failed because the model provider rate limited it. */
export const RATE_LIMITED_TEXT = "The model rate limit was reached. Wait a minute, then retry.";

/** Snapshot completeness supplied by the durable replay endpoint, not inferred from UI state. */
export const TURN_REPLAY_PART_TYPE = "data-turn-replay" as const;

/** Completeness of the server event log returned for a debug download. */
export const TurnReplayPartDataSchema = z
  .object({
    complete: z.boolean().describe("Whether a terminal run was observed without replay loss."),
    reason: z
      .enum(["suspended", "unavailable"])
      .optional()
      .describe("Why the available replay cannot be presented as a complete terminal run."),
  })
  .strict()
  .describe("Durable replay completeness metadata for an on-demand debug export.");

/** Completeness of one durable replay snapshot. */
export type TurnReplayPartData = z.infer<typeof TurnReplayPartDataSchema>;

/* ---------------------------- client config ---------------------------- */

/**
 * JSON-safe descriptor published by the Mastra plugin's
 * `clientConfig()`.
 *
 * Only the irreducible data lives here: `basePath` (the one path the
 * client can't otherwise know, since it encodes the plugin's mount
 * name) plus the runtime agent roster. Every concrete endpoint URL is
 * derived from `basePath` by the browser client
 * (`MastraPluginClient`) using the shared {@link MASTRA_ROUTES}
 * segments, so there's nothing to publish per-route.
 *
 * Fields:
 *   - `basePath`: plugin mount path. Always `/api/<pluginName>`. Feed
 *     it to `new MastraPluginClient(config)` (from
 *     `@dbx-tools/ui-mastra`) to get a typed client over every
 *     route plus the standard agent stream.
 *   - `defaultAgent`: agent id the client converses with when it
 *     doesn't name one.
 *   - `agents`: every registered agent id in registration order.
 *   - `feedbackModes`: every destination available for per-message routing.
 *     Traced Genie-backed messages write both MLflow assessments and Genie
 *     feedback; direct Genie messages use Genie feedback alone.
 *   - `chatAlwaysAvailable`: whether the agents' Databricks calls run as the
 *     app service principal rather than on-behalf-of the signed-in user. When
 *     `true` the chat works for any caller who can open the app, so a UI that
 *     hides chat when the OBO token is absent should show it anyway. Defaults
 *     to `false` (the OBO / `"user"` identity mode), so an older server without
 *     the field keeps the OBO-gated behavior.
 *   - `backgroundTurns`: whether turns use Mastra evented durable execution
 *     and can be observed after the initiating HTTP stream disconnects.
 *     Defaults to `false` for compatibility with older servers.
 *   - `followUpSources`: which post-turn suggestion sources are enabled, as
 *     booleans. AppKit redacts any client-config string that matches a
 *     server environment value, and a mode string such as `"auto"` collides
 *     with ordinary settings like `MASTRA_GENIE_IDENTITY=auto`, so the policy
 *     crosses the wire as flags and {@link followUpSuggestionMode} rebuilds it.
 *     Keys are redacted the same way, so a field name must not contain a likely
 *     environment value such as `development`.
 *   - `followUpSuggestionLimit`: maximum rendered post-turn questions.
 */
/** Post-turn follow-up sources enabled for a browser client. */
export const FollowUpSuggestionModeSchema = z.enum(["none", "genie", "generated", "auto"]);
/** Post-turn follow-up sources enabled for a browser client. */
export type FollowUpSuggestionMode = z.infer<typeof FollowUpSuggestionModeSchema>;

/** Post-turn suggestion sources published to the browser as redaction-proof flags. */
export const FollowUpSuggestionSourcesSchema = z
  .object({
    genie: z.boolean().default(false).describe("Whether Genie-native follow-up questions render."),
    generated: z
      .boolean()
      .default(false)
      .describe("Whether the client requests model-generated follow-up questions."),
  })
  .describe("Post-turn suggestion sources enabled for the client.");
/** Post-turn suggestion sources published to the browser. */
export type FollowUpSuggestionSources = z.input<typeof FollowUpSuggestionSourcesSchema>;

/** Flags that publish one follow-up suggestion mode. */
export function followUpSuggestionSources(
  mode: FollowUpSuggestionMode,
): Required<FollowUpSuggestionSources> {
  return {
    genie: mode === "genie" || mode === "auto",
    generated: mode === "generated" || mode === "auto",
  };
}

/** Rebuild the follow-up suggestion mode from its published flags. */
export function followUpSuggestionMode(
  sources: FollowUpSuggestionSources | undefined,
): FollowUpSuggestionMode {
  const genie = sources?.genie ?? false;
  const generated = sources?.generated ?? false;
  if (genie && generated) return "auto";
  if (generated) return "generated";
  if (genie) return "genie";
  return "none";
}

export const MastraClientConfigSchema = z
  .object({
    basePath: z.string().describe("Mounted HTTP path for the Mastra plugin."),
    defaultAgent: z.string().describe("Agent selected when the client does not specify one."),
    agents: z.array(z.string()).describe("Registered agent identifiers."),
    feedbackModes: FeedbackDestinationsSchema.default([]).describe(
      "Feedback destinations available for per-message routing.",
    ),
    chatAlwaysAvailable: z
      .boolean()
      .default(false)
      .describe("Whether chat can run without an on-behalf-of user credential."),
    backgroundTurns: z
      .boolean()
      .default(false)
      .describe("Whether agent turns continue through durable background execution."),
    workspaceIndicator: z
      .boolean()
      .default(false)
      .describe("Whether the server offers a development workspace label."),
    followUpSources: FollowUpSuggestionSourcesSchema.default({
      genie: false,
      generated: false,
    }).describe("Post-turn suggestion sources available to the client."),
    followUpSuggestionLimit: z
      .number()
      .int()
      .min(1)
      .max(10)
      .default(3)
      .describe("Maximum post-turn suggestions rendered by the client."),
  })
  .describe("Browser-safe Mastra plugin configuration.");
/** Browser-safe Mastra plugin descriptor used to construct route and stream clients. */
export type MastraClientConfig = z.input<typeof MastraClientConfigSchema>;

/** Best-effort development workspace label shown beside chat routing controls. */
export const WorkspaceIndicatorResponseSchema = z
  .object({
    label: z
      .string()
      .trim()
      .min(1)
      .nullable()
      .describe("Workspace name or configured profile name, or null when neither is available."),
  })
  .strict()
  .describe("Development workspace indicator resolved by the Mastra plugin.");
/** Development workspace indicator response. */
export type WorkspaceIndicatorResponse = z.infer<typeof WorkspaceIndicatorResponseSchema>;

/** Response returned after requesting cancellation of one durable agent run. */
export const MastraRunAbortResponseSchema = z.object({
  aborted: z.boolean(),
});
/** Result of an explicit durable run cancellation request. */
export type MastraRunAbortResponse = z.infer<typeof MastraRunAbortResponseSchema>;

/**
 * JSON payload returned by `GET ${basePath}/default-model[?agentId=]`. The
 * static default model the agent resolves to when the client pins no model,
 * as both the raw serving-endpoint `model` id and a `displayName` (the
 * humanized label the picker shows). Both are `null` when the agent decides
 * its model dynamically at call time (nothing static to advertise). Lets the
 * picker label its default option WITHOUT waiting on the `/models` catalogue,
 * so it never flashes a raw id on load. Kept off the static bootstrap
 * `clientConfig` on purpose: it is per-agent and can be dynamic, so it is
 * fetched like `/models`.
 */
export const DefaultModelResponseSchema = z.object({
  agentId: z.string(),
  model: z.string().nullable(),
  displayName: z.string().nullable(),
});
/** Response identifying the model currently selected as the plugin default. */
export type DefaultModelResponse = z.infer<typeof DefaultModelResponseSchema>;

/* ---------------------------- model catalogue ---------------------------- */

/**
 * JSON payload returned by `GET ${basePath}/models`. Wraps the shared
 * {@link model.ServingEndpointSummarySchema} (re-exported from
 * `@dbx-tools/shared-model`) so the catalogue
 * descriptor has a single definition the client, server, and the
 * standalone `@dbx-tools/model` toolkit all agree on.
 */
export const ServingEndpointsResponseSchema = z.object({
  endpoints: z.array(ServingEndpointSummarySchema),
});
/** Available Databricks serving endpoints returned by the Mastra model route. */
export type ServingEndpointsResponse = z.infer<typeof ServingEndpointsResponseSchema>;

/* ------------------------------ suggestions ------------------------------ */

/**
 * JSON payload returned by `GET ${basePath}/suggestions`.
 *
 * Carries the curated starter questions for an agent's Genie space -
 * the `sample_questions` an author configured on the space, surfaced
 * as one-tap prompts on the chat's empty state. `questions` is empty
 * when the agent has no Genie space (or the space defines none), so
 * the client renders nothing in that case rather than falling back to
 * built-in example prompts.
 */
export const MastraSuggestionsResponseSchema = z.object({
  questions: z.array(z.string()),
});
/** Follow-up prompts suggested for the current agent and thread context. */
export type MastraSuggestionsResponse = z.infer<typeof MastraSuggestionsResponseSchema>;

export const MastraSuggestionGenerationRequestSchema = z
  .object({
    context: z
      .unknown()
      .describe(
        "Conversation, prompt history, or other JSON-safe context used to generate next questions.",
      ),
    maxSuggestions: z.coerce
      .number()
      .int()
      .min(1)
      .max(10)
      .default(3)
      .describe("Maximum number of generated questions to return."),
    maxTokens: z.coerce
      .number()
      .int()
      .min(16)
      .max(2_048)
      .default(256)
      .describe("Maximum output-token budget for suggestion generation."),
    existingSuggestions: z
      .array(z.string().trim().min(1))
      .default([])
      .describe("Questions the generator should avoid repeating."),
    instructions: z
      .string()
      .trim()
      .min(1)
      .max(20_000)
      .optional()
      .describe("Optional caller instructions that replace the default suggestion policy."),
  })
  .describe("Request for context-aware next-question generation.");
/** Browser request for context-aware next-question generation. */
export type MastraSuggestionGenerationRequest = z.input<
  typeof MastraSuggestionGenerationRequestSchema
>;

/* --------------------------------- charts --------------------------------- */

/**
 * Allowed chart types the planner can pick. Defined as a
 * discriminated literal union so each variant carries its own
 * `.describe()` clause - the server-side planner's prompt
 * formatter walks `.options` to inline the descriptions into the
 * model instructions, keeping the prompt in lock-step with the
 * schema by construction. The runtime type is the plain string
 * union (`"bar" | "line" | ...`), so consumers that just need a
 * discriminator value behave the same as if it were a
 * `z.enum([...])`.
 */
export const ChartTypeSchema = z
  .union([
    z
      .literal("bar")
      .describe(
        "comparing a numeric value across a small/medium set of discrete categories (top-N, ranking, group-by)",
      ),
    z
      .literal("horizontalBar")
      .describe(
        "same as bar but categories on the y-axis - prefer when category labels are long or there are many categories",
      ),
    z
      .literal("line")
      .describe(
        "ordered-axis trend (time series, sequence, rank) where the x-axis has natural order",
      ),
    z.literal("area").describe("stacked-trend emphasis - cumulative or composition over time"),
    z
      .literal("combo")
      .describe(
        "mixed bar + line (or area) series on shared categories - e.g. volume bars with a rate/trend line; set each series' `type`",
      ),
    z
      .literal("waterfall")
      .describe(
        "bridge / running-total of signed step values (start -> deltas -> end) across ordered categories",
      ),
    z
      .literal("scatter")
      .describe("two-numeric-axis correlations between fields (e.g. price vs. quantity)"),
    z
      .literal("heatmap")
      .describe(
        "matrix intensity across two category axes - x labels in `categories`, one series per matrix row holding that row's values",
      ),
    z
      .literal("radar")
      .describe(
        "multi-dimension comparison across a fixed set of axes (one indicator per category, one or more series of values)",
      ),
    z.literal("pie").describe("parts-of-a-whole when 2-7 categories sum to a meaningful total"),
    z
      .literal("funnel")
      .describe(
        "ordered stages that shrink (conversion, pipeline, attrition) - `{name, value}` slices",
      ),
    z
      .literal("treemap")
      .describe(
        "parts-of-a-whole as nested rectangles when there are more than ~7 categories or a flat hierarchy of `{name, value}` slices",
      ),
    z
      .literal("custom")
      .describe(
        "escape hatch for a chart none of the above can express (sankey, boxplot, candlestick, sunburst, gauge, network graph, calendar, parallel, ...) - hand-write the complete Echarts option instead of a plan",
      ),
  ])
  .describe("The chart shape that best matches the data and intent.");
/** Supported chart family selected by the server-side chart planner. */
export type ChartType = z.infer<typeof ChartTypeSchema>;

/**
 * Resolved chart plan a settled chart entry carries on its
 * `result` field. `option` is the full Echarts spec; pass
 * straight into `<ReactECharts option={...}>`.
 */
export const ChartResultSchema = z.object({
  chartType: ChartTypeSchema,
  option: z
    .record(z.string(), z.unknown())
    .describe(
      "Fully-resolved Echarts `EChartsOption` JSON for this chart - drop directly into an Echarts instance (or `<ReactECharts option={...} />`) without further processing. Includes title / tooltip / legend / grid / axis / series defaults already merged in.",
    ),
});
/** Render-ready chart plan stored behind a chart embed identifier. */
export type ChartResult = z.infer<typeof ChartResultSchema>;

/**
 * Wire-format AND server-side cache shape for a chart entry.
 * Three lifecycle states inferred from the two optional fields
 * (no discriminator needed):
 *
 *   - `result` set                    -> chart is ready to render
 *   - `error` set                     -> planner / data fetch failed
 *   - both `result` and `error` unset -> still processing
 *
 * `option` is typed as a generic record so this package stays
 * dependency-free of `echarts`. The server (`chart.ts`) imports
 * this schema directly; the demo client polls the
 * `/embed/chart/:id` route and parses responses against it.
 */
export const ChartSchema = z.object({
  chartId: z
    .string()
    .describe(
      "Opaque id minted by the chart subsystem. Embed verbatim as `[chart:<chartId>]` in agent prose; the host UI resolves it against this cache entry.",
    ),
  error: z
    .string()
    .optional()
    .describe(
      "Error message when the chart failed (data fetch error, planner error, empty dataset). Mutually exclusive with `result`; absent on success and while processing.",
    ),
  result: ChartResultSchema.optional().describe(
    "Resolved chart plan. Absent while processing and when the run errored.",
  ),
});
/** Pollable chart-cache entry representing pending, successful, or failed planning. */
export type Chart = z.infer<typeof ChartSchema>;

/* ------------------------------- statements ------------------------------- */

/**
 * Browser payload consumed by AppKit UI's native Genie visualization.
 *
 * The Databricks SDK generates Genie's `statement_response` as `unknown`, so
 * this route-owned schema narrows only the manifest and first result chunk the
 * browser component reads.
 */
export const GenieVisualizationDataSchema = z
  .object({
    manifest: z
      .object({
        schema: z
          .object({
            columns: z
              .array(
                z.object({
                  name: z.string().describe("Column name."),
                  type_name: z.string().describe("Databricks SQL type name."),
                }),
              )
              .describe("Columns in statement result order."),
          })
          .describe("Statement result schema."),
      })
      .describe("Statement manifest."),
    result: z
      .object({
        data_array: z
          .array(z.array(z.string().nullable()))
          .describe("Statement rows in manifest column order."),
      })
      .describe("First statement result chunk."),
  })
  .describe("Statement result consumed by AppKit UI's native Genie visualization.");
/** Statement result consumed by AppKit UI's native Genie visualization. */
export type GenieVisualizationData = z.infer<typeof GenieVisualizationDataSchema>;

/**
 * Wire-format payload returned by `GET ${basePath}/embed/data/:id`.
 *
 * Mirrors the agent-side `get_statement` tool's output so the
 * host UI and the LLM see the exact same shape for the same
 * statement; the route is what resolves `[data:<statement_id>]`
 * markers the agent embeds in prose.
 *
 * Fields:
 *   - `columns`: column names in declaration order.
 *   - `rows`: row records keyed by column name. Cell values are
 *     either coerced numbers or the original strings (Genie /
 *     Statement Execution returns every cell as `string | null`;
 *     numeric-looking cells are coerced server-side so the UI
 *     can format with `tabular-nums` without re-parsing).
 *   - `rowCount`: total row count upstream (independent of the
 *     `limit` cap). Compare against `rows.length` to detect
 *     truncation - `truncated` is the precomputed flag.
 *   - `truncated`: `true` when the server clipped rows to honor
 *     the route's row cap; the UI should surface a "showing N of
 *     M rows" affordance in that case.
 *   - `visualization`: the same manifest and first result chunk in the shape
 *     AppKit UI's native Genie visualization consumes.
 */
export const StatementDataSchema = z.object({
  columns: z.array(z.string()),
  rows: z.array(z.record(z.string(), z.unknown())),
  rowCount: z.number(),
  truncated: z.boolean(),
  visualization: GenieVisualizationDataSchema.describe(
    "Native AppKit Genie visualization payload for the same statement rows.",
  ),
});
/** Tabular statement payload resolved from a `[data:<statement_id>]` embed marker. */
export type StatementData = z.infer<typeof StatementDataSchema>;

/* ---------------- mastra-only genie-agent events ---------------- */

/**
 * Mastra-only lifecycle event: the Genie tool invocation started.
 * Emitted immediately when the calling agent invokes the Genie
 * tool, before any inner agent / wire activity, so the UI can
 * pop a "Thinking..." pill the instant the model decides to
 * delegate. `conversationId` / `messageId` are absent on this
 * first emit (no Genie round-trip yet). Field names are
 * camelCase (vs the snake_case wire events) to mirror the
 * Genie agent's own internal data plumbing.
 */
export const StartedEventSchema = z.object({
  type: z.literal("started"),
  spaceId: z.string(),
  conversationId: z
    .string()
    .optional()
    .describe("Existing Genie conversation id for a follow-up turn. Absent on the first turn."),
  messageId: z
    .string()
    .optional()
    .describe("Genie message id once the first wire message event has arrived."),
  content: z.string().describe("Question the Genie agent sent to Genie."),
});
/** Immediate lifecycle event emitted when an `ask_genie` invocation begins. */
export type StartedEvent = z.infer<typeof StartedEventSchema>;

/**
 * Mastra-only lifecycle event: one `ask_genie` invocation
 * finished. Carries the hydrated `statementIds` (rows are fetched
 * via `getStatement` separately) and Genie's final prose answer
 * so the UI can move from "thinking" to "answered" without
 * waiting for the Genie agent's whole reasoning loop to end.
 */
export const AskGenieDoneEventSchema = z.object({
  type: z.literal("ask_genie_done"),
  spaceId: z.string(),
  conversationId: z.string().optional(),
  messageId: z.string().optional(),
  answer: z.string().optional().describe("Genie's natural-language answer for the turn."),
  statementIds: z
    .array(z.string())
    .describe("Statement ids for non-empty result sets produced by this turn."),
  status: MessageStatusSchema.describe(
    "Terminal Genie wire status mirrored from the source result event.",
  ),
});
/** Completion event for one `ask_genie` invocation, including its terminal status. */
export type AskGenieDoneEvent = z.infer<typeof AskGenieDoneEventSchema>;

/**
 * Mastra-only error event: terminal Genie agent / transport
 * error. Genie's own `FAILED` / `CANCELLED` come through the
 * wire's `result` event - this variant is for failures the wire
 * can't represent (network, Genie agent crash, planner error,
 * etc.) plus a UI-friendly mirror of `result` when the status is
 * non-`COMPLETED`.
 */
export const MastraGenieErrorEventSchema = z.object({
  type: z.literal("error"),
  spaceId: z.string().optional(),
  conversationId: z.string().optional(),
  messageId: z.string().optional(),
  error: z.string(),
});
/** Mastra-side failure event for errors outside Genie's normal terminal result. */
export type MastraGenieErrorEvent = z.infer<typeof MastraGenieErrorEventSchema>;

/**
 * Mastra-only lifecycle event: the inner Genie agent's
 * structured-output coercion has landed. Fires once per Genie
 * tool invocation, AFTER `agent.generate(...)` completes (i.e.
 * the inner loop + Mastra's structuring pass have both
 * finished) and BEFORE the wrapper hydrates each `data` item
 * with a chart. Signals to the host UI that the agent has
 * stopped reasoning and is moving into chart generation.
 *
 * The structuring pass itself is opaque (it runs inside
 * Mastra's `agent.generate(...)` together with the tool loop)
 * so this is the earliest hook we can offer; we can't fire a
 * "summary started" event the way we fire `started`.
 */
export const SummaryEventSchema = z.object({
  type: z.literal("summary"),
  spaceId: z.string(),
  items: z.number().int().nonnegative().describe("Total items in the agent's structured summary."),
  textItems: z.number().int().nonnegative().describe("Text and prose items in the summary."),
  dataItems: z
    .number()
    .int()
    .nonnegative()
    .describe("Data items the wrapper will hydrate into charts."),
});
/** Lifecycle event emitted before summary data items are hydrated into charts. */
export type SummaryEvent = z.infer<typeof SummaryEventSchema>;

/**
 * Mastra-only event union. Each variant uses the same flat
 * `{type, ...fields}` shape as {@link GenieChatEvent} so
 * subscribers union both with a single `switch (event.type)`.
 */
export const GenieAgentEventSchema = z.discriminatedUnion("type", [
  StartedEventSchema,
  AskGenieDoneEventSchema,
  MastraGenieErrorEventSchema,
  SummaryEventSchema,
]);
/** Mastra-owned lifecycle events layered on top of Genie's wire event stream. */
export type GenieAgentEvent = z.infer<typeof GenieAgentEventSchema>;

/**
 * The unified writer-event vocabulary subscribers see on
 * `ctx.writer`: the wire-derived {@link GenieChatEvent} union
 * **plus** Mastra-only events from {@link GenieAgentEvent}. Each
 * variant is a flat `{type, ...fields}` object; consumers narrow
 * on `type` and read fields inline - there is no payload wrapper
 * and no writer-boundary translator.
 *
 * Composed via `z.union` (not `z.discriminatedUnion`) because
 * both halves are themselves discriminated unions on the same
 * `type` key.
 */
export const GenieWriterEventSchema = z.union([GenieChatEventSchema, GenieAgentEventSchema]);
/** Complete event vocabulary written by the Mastra Genie integration. */
export type GenieWriterEvent = z.infer<typeof GenieWriterEventSchema>;

/** Discriminator type for {@link GenieWriterEvent}. */
export type GenieWriterEventType = GenieWriterEvent["type"];

/** Native AI SDK custom data-part type carrying one Genie progress event. */
export const GENIE_PROGRESS_PART_TYPE = "data-genie-progress" as const;

/**
 * Data attached to {@link GENIE_PROGRESS_PART_TYPE}. `toolCallId` associates
 * progress with the native tool part that owns the request and result.
 */
export const GenieProgressPartDataSchema = z.object({
  toolCallId: z.string(),
  event: GenieWriterEventSchema,
});
/** Validated payload carried by a native Genie progress data part. */
export type GenieProgressPartData = z.infer<typeof GenieProgressPartDataSchema>;

/** Optional producer-owned semantics for the generic activity renderer. */
export const ActivityPresentationDataSchema = z
  .object({
    kind: z
      .enum(["tool", "search", "skill", "setup", "model", "thinking", "reasoning", "genie"])
      .describe("Semantic event kind; never inferred from human-readable prose."),
    label: z
      .string()
      .min(1)
      .optional()
      .describe("Evidence-based replacement for the producer's fallback label."),
    detail: z.string().optional().describe("Useful context not repeated by the label."),
    phase: z
      .enum(["before", "after"])
      .optional()
      .describe("Native lifecycle point; after labels wait for the corresponding tool result."),
    status: z
      .enum(["warning", "error"])
      .optional()
      .describe("Structured failure evidence; never overrides a native error or cancellation."),
    details: z
      .enum(["payload", "none"])
      .optional()
      .describe("Whether an adapted payload adds information beyond the visible status."),
  })
  .describe("Generic persisted activity semantics, supplied by a trusted producer.");
/** Validated producer-owned activity presentation. */
export type ActivityPresentationData = z.infer<typeof ActivityPresentationDataSchema>;

/** Generic progress status emitted by non-Genie agent tools. */
export const ToolStatusProgressEventSchema = z
  .object({
    type: z.literal("tool_status").describe("Generic tool progress discriminator."),
    presentation: ActivityPresentationDataSchema.optional()
      .catch(undefined)
      .describe(
        "Optional semantic metadata; malformed metadata falls back to native event fields.",
      ),
    status: z.string().describe("Machine-readable tool status."),
    message: z.string().describe("Human-readable progress label."),
    url: z.string().optional().describe("Related URL when the tool is reading a page."),
    groupId: z.string().optional().describe("Identifier grouping one search with its result."),
    detail: z.string().optional().describe("Optional secondary result detail."),
    data: z
      .unknown()
      .optional()
      .describe("Producer-validated structured event payload for subscribers."),
  })
  .describe("Generic status update for one running agent tool.");

/** Generic progress status emitted by non-Genie agent tools. */
export type ToolStatusProgressEvent = z.infer<typeof ToolStatusProgressEventSchema>;

/** A call made inside the call that carries it; clients show it like any other tool call. */
export const NestedToolCallEventSchema = z
  .object({
    type: z.literal("tool_call").describe("Nested call discriminator."),
    id: z.string().min(1).describe("Call id; later progress and nested calls refer to it."),
    toolName: z.string().min(1).describe("Tool or stage name."),
    status: z.enum(["running", "done", "error"]).describe("Call lifecycle state."),
    input: z.unknown().optional().describe("Bounded arguments, repeated in every update."),
    output: z.unknown().optional().describe("Bounded result, sent when the call ends."),
  })
  .describe("Lifecycle update for one call nested under another.");

/** Validated lifecycle update for a nested call. */
export type NestedToolCallEvent = z.infer<typeof NestedToolCallEventSchema>;

/** Complete progress vocabulary rendered by the common tool-session pill. */
export const ToolProgressEventSchema = z.union([
  GenieWriterEventSchema,
  ToolStatusProgressEventSchema,
  NestedToolCallEventSchema,
]);

/** Complete progress event rendered by the common tool-session pill. */
export type ToolProgressEvent = z.infer<typeof ToolProgressEventSchema>;

/** Native AI SDK custom data-part type carrying generic tool progress. */
export const TOOL_PROGRESS_PART_TYPE = "data-tool-progress" as const;

/** Data attached to {@link TOOL_PROGRESS_PART_TYPE}. */
export const ToolProgressPartDataSchema = z
  .object({
    toolCallId: z.string().describe("Native tool-call id receiving this progress event."),
    event: ToolProgressEventSchema.describe("Progress event emitted by the running tool."),
  })
  .describe("Generic tool progress attached to one native tool call.");

/** Validated payload carried by a native generic tool progress data part. */
export type ToolProgressPartData = z.infer<typeof ToolProgressPartDataSchema>;

/** Native AI SDK data-part type for foreground work outside a tool call. */
export const AGENT_STATUS_PART_TYPE = "data-agent-status" as const;

/** Lifecycle update for one blocking agent preparation operation. */
export const AgentStatusPartDataSchema = z
  .object({
    id: z.string().min(1).describe("Stable operation id shared by lifecycle updates."),
    label: z.string().min(1).describe("Concise label for the operation."),
    presentation: ActivityPresentationDataSchema.optional()
      .catch(undefined)
      .describe("Optional foreground semantics, including explicitly typed thinking."),
    status: z.enum(["running", "complete", "error", "cancelled"]).describe("Operation state."),
    detail: z.string().optional().describe("Latest progress or failure detail."),
  })
  .describe("Visible foreground agent progress independent of tool calls and reasoning.");

/** Validated lifecycle update for foreground agent preparation. */
export type AgentStatusPartData = z.infer<typeof AgentStatusPartDataSchema>;

/** Native AI SDK data-part type carrying the resolved model as soon as routing completes. */
export const MODEL_ROUTE_PART_TYPE = "data-model-route" as const;

/** Model route selected for one Mastra agent turn. */
export const ModelRoutePartDataSchema = z
  .object({
    runId: z.string().optional().describe("Mastra run id using this model route."),
    requestedModel: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe("Caller or agent model selection requested before routing, when specified."),
    model: z.string().trim().min(1).describe("Concrete serving endpoint selected for the turn."),
    selection: ResolvedModelSelectionSchema.shape.source
      .or(z.enum(["smart-router", "ai-decide"]))
      .describe("Policy branch that selected the concrete model."),
    smartRouter: SmartRouterObservationSchema.optional().describe(
      "Smart Router decision details when the virtual model selected the endpoint.",
    ),
    aiDecide: AiDecideObservationSchema.optional().describe(
      "Databricks ai_decide details when the virtual model selected the endpoint.",
    ),
    pricing: CatalogPriceWireSchema.optional().describe(
      "Catalog-owned Databricks list-price row used for live token-cost estimates.",
    ),
  })
  .strict()
  .describe("Caller-consumable model route emitted before response generation streams.");

/** Model route selected for one Mastra agent turn. */
export type ModelRoutePartData = z.infer<typeof ModelRoutePartDataSchema>;

/** Native AI SDK data-part type carrying cumulative token usage and cost for one turn. */
export const MODEL_USAGE_PART_TYPE = "data-model-usage" as const;

/** Model selection and cumulative usage emitted as model steps complete. */
export const ModelUsagePartDataSchema = ModelRoutePartDataSchema.extend({
  usage: z
    .object({
      inputTokens: z.number().int().nonnegative(),
      outputTokens: z.number().int().nonnegative(),
      totalTokens: z.number().int().nonnegative(),
      reasoningTokens: z.number().int().nonnegative().optional(),
      cachedInputTokens: z.number().int().nonnegative().optional(),
    })
    .strict()
    .describe("Cumulative token usage across every model step in the turn."),
  estimatedCostDbu: z
    .number()
    .nonnegative()
    .optional()
    .describe("Estimated turn cost in DBUs from documented Databricks token rates."),
  estimatedCostUsd: z
    .number()
    .nonnegative()
    .optional()
    .describe("Estimated turn cost in USD from documented Databricks token rates."),
})
  .strict()
  .describe("Caller-consumable model routing, usage, and estimated list-price cost for one turn.");

/** Model selection and cumulative usage emitted as model steps complete. */
export type ModelUsagePartData = z.infer<typeof ModelUsagePartDataSchema>;

/**
 * Transient stream marker emitted after the final model response step, before
 * post-turn processors such as generated follow-up suggestions finish.
 */
export const RESPONSE_COMPLETE_PART_TYPE = "data-response-complete" as const;

/** Transient data-part type carrying the persisted title for a new thread. */
export const THREAD_TITLE_PART_TYPE = "data-thread-title" as const;

/** Data attached to {@link THREAD_TITLE_PART_TYPE}. */
export const ThreadTitlePartDataSchema = z
  .object({
    title: z.string().trim().min(1).describe("Generated title persisted for the active thread."),
  })
  .strict()
  .describe("Generated thread title synchronized with terminal stream completion.");

/** Generated title synchronized with the active thread. */
export type ThreadTitlePartData = z.infer<typeof ThreadTitlePartDataSchema>;

/** Native AI SDK data-part type carrying post-turn follow-up questions. */
export const FOLLOW_UP_SUGGESTIONS_PART_TYPE = "data-follow-up-suggestions" as const;

/** Follow-up questions emitted after an assistant turn settles. */
export const FollowUpSuggestionsPartDataSchema = z
  .object({
    questions: z
      .array(z.string().trim().min(1))
      .max(10)
      .describe("Short questions suitable for one-click submission."),
    source: z
      .enum(["genie", "model"])
      .describe("Capability that produced these follow-up questions."),
  })
  .strict()
  .describe("Persisted post-turn follow-up suggestions.");

/** Persisted post-turn follow-up suggestions. */
export type FollowUpSuggestionsPartData = z.infer<typeof FollowUpSuggestionsPartDataSchema>;

/* -------------------------- direct Genie chat -------------------------- */

/** Transient AI SDK data-part type announcing the Genie conversation behind a turn. */
export const GENIE_CONVERSATION_PART_TYPE = "data-genie-conversation" as const;

/** Data attached to {@link GENIE_CONVERSATION_PART_TYPE}. */
export const GenieConversationPartDataSchema = z
  .object({
    conversationId: z.string().describe("Genie conversation id that owns the streamed turn."),
    messageId: z.string().optional().describe("Genie message id assigned to the streamed turn."),
  })
  .describe("Genie conversation identity streamed once Genie assigns it.");

/** Genie conversation identity streamed once Genie assigns it. */
export type GenieConversationPartData = z.infer<typeof GenieConversationPartDataSchema>;

/** Request body accepted by the direct Genie chat route. */
export const GenieChatRequestSchema = z
  .object({
    question: z.string().trim().min(1).describe("Natural-language question sent to Genie."),
    conversationId: z
      .string()
      .optional()
      .describe("Existing Genie conversation to continue; omitted to start a new one."),
    requestContext: z
      .record(z.string(), z.json())
      .optional()
      .describe("Mastra application request context for this direct Genie turn."),
    visualization: GenieVisualizationModeSchema.optional().describe(
      "Direct Genie chart renderer for this turn.",
    ),
  })
  .describe("One direct Genie chat turn.");

/** One direct Genie chat turn. */
export type GenieChatRequest = z.infer<typeof GenieChatRequestSchema>;

/** One Genie conversation listed as a chat thread. */
export const GenieThreadSchema = z
  .object({
    id: z.string().describe("Genie conversation id, used directly as the chat thread id."),
    title: z.string().optional().describe("Genie-assigned conversation title."),
    createdAt: z.string().describe("ISO-8601 conversation creation time."),
  })
  .describe("One Genie conversation listed as a chat thread.");

/** One Genie conversation listed as a chat thread. */
export type GenieThread = z.infer<typeof GenieThreadSchema>;

/** Response body of the direct Genie thread listing. */
export const GenieThreadsResponseSchema = z
  .object({
    threads: z.array(GenieThreadSchema).describe("Caller's conversations, newest first."),
  })
  .describe("Genie conversations owned by the caller in one space.");

/** Genie conversations owned by the caller in one space. */
export type GenieThreadsResponse = z.infer<typeof GenieThreadsResponseSchema>;

/** Response body of the direct Genie thread history route. */
export const GenieThreadMessagesResponseSchema = z
  .object({
    messages: z
      .array(z.unknown())
      .describe("Chronological AI SDK `UIMessage` values, validated by the AI SDK client."),
  })
  .describe("Genie conversation history projected onto chat transcript messages.");

/** Genie conversation history projected onto chat transcript messages. */
export type GenieThreadMessagesResponse = z.infer<typeof GenieThreadMessagesResponseSchema>;

/* ------------------------- summary + dataset ------------------------ */

/**
 * Tabular payload embedded in every {@link GenieSummaryItem}
 * `visualize` dataset. Always present: hydrated by the workflow's
 * agent step before the finalize step runs, so consumers can render
 * a table fallback regardless of chart-planner outcome.
 *
 * Fields:
 *   - `columns`: column names in display order.
 *   - `rows`: tabular rows keyed by column name.
 *   - `rowCount`: total row count Genie reported (may exceed
 *     `rows.length` when the statement was truncated).
 */
export const GenieDatasetDataSchema = z.object({
  columns: z.array(z.string()),
  rows: z.array(z.record(z.string(), z.unknown())),
  rowCount: z.number(),
});
/** Hydrated tabular data that always backs a Genie visualization item. */
export type GenieDatasetData = z.infer<typeof GenieDatasetDataSchema>;

/**
 * Slim chart reference attached to a visualize dataset. Only
 * present when planning succeeded.
 *
 * `option` is intentionally NOT included. The resolved Echarts
 * spec lives off-band in the chart cache: the host UI fetches it
 * by `chartId` from the plugin's embed route (derived from
 * `basePath` + {@link MASTRA_ROUTES}.embed, i.e. `/embed/chart/:id`;
 * see {@link Chart}). Embedding the full spec inline would
 * inflate every dataset by several KB per chart and round-trip
 * through the LLM context for zero benefit (the model only needs
 * the `chartId` to place a `[chart:<chartId>]` marker in its
 * reply).
 */
export const GenieDatasetChartSchema = z.object({
  chartId: z.string(),
  chartType: ChartTypeSchema,
});
/** Lightweight reference to a chart plan stored in the Mastra chart cache. */
export type GenieDatasetChart = z.infer<typeof GenieDatasetChartSchema>;

/**
 * Dataset bundle attached to a {@link GenieSummaryItem} `visualize`
 * item. `data` is always populated; `chart` is best-effort and
 * absent when the workflow's chart-planner failed (timeout,
 * malformed plan, abort) so the host UI can still render the
 * underlying table.
 */
export const GenieDatasetSchema = z.object({
  data: GenieDatasetDataSchema,
  chart: GenieDatasetChartSchema.optional(),
});
/** Visualization dataset with required table data and an optional planned chart. */
export type GenieDataset = z.infer<typeof GenieDatasetSchema>;

/**
 * One item inside the Genie workflow's final summary. The
 * workflow produces a mixed sequence of:
 *
 *   - `string`: a markdown paragraph (interpretation, callouts,
 *     transitions between data blocks).
 *   - `visualize`: a request from the agent step to visualize a
 *     specific Genie statement at this position in the prose.
 *     The finalize step hydrates `dataset.data` (rows from the
 *     matching `statementId`) and attaches `dataset.chart` after
 *     running the chart-planner. The agent NEVER picks the chart
 *     type - it only marks where a visualization belongs.
 *
 * The host UI walks the array in display order to compose the
 * final assistant message.
 */
export const GenieSummaryItemSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("string"),
    text: z.string(),
  }),
  z.object({
    type: z.literal("visualize"),
    statementId: z.string(),
    title: z.string().optional(),
    description: z.string().optional(),
    dataset: GenieDatasetSchema,
  }),
]);
/** Ordered prose or visualization item in the Genie agent's final summary. */
export type GenieSummaryItem = z.infer<typeof GenieSummaryItemSchema>;

/** Discriminator type for {@link GenieSummaryItem}. */
export type GenieSummaryItemType = GenieSummaryItem["type"];

/**
 * The Genie agent's final output shape - what the calling agent's
 * Genie tool returns to the calling LLM. The `summary` array is
 * the user-facing renderable; `conversationId` lets the calling
 * agent (or the UI) follow up in the same Genie thread on the
 * next turn.
 */
export const GenieAgentResultSchema = z.object({
  spaceId: z.string(),
  conversationId: z.string().optional(),
  summary: z.array(GenieSummaryItemSchema),
  error: z.string().optional(),
});
/** Final renderable output returned by the Genie agent tool to its caller. */
export type GenieAgentResult = z.infer<typeof GenieAgentResultSchema>;
