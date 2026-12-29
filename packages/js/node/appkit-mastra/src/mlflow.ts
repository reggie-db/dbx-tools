/**
 * MLflow user-feedback logging: detect whether MLflow tracing is wired
 * for this deployment, and log a thumbs / comment as a trace
 * *assessment* via the Databricks MLflow REST API.
 *
 * Feedback attaches to a trace, and the plugin's spans reach MLflow
 * through the same OTel pipeline as every other AppKit span (see
 * `observability.ts`). On Databricks Apps that pipeline is the UC
 * sidecar injected by `telemetry_export_destinations`, not a direct
 * workspace OTLP URL. MLflow derives its trace id from the OpenTelemetry
 * trace id (`tr-<hex(otelTraceId)>`), so the server stamps the active
 * trace id on each turn's response and the client sends it back here.
 *
 * AppKit's beta MLflow client owns assessment POSTs and bearer handling; the
 * remaining reads use the workspace client because the beta client is POST-only.
 * The plugin uses the App service
 * principal for the write and supplies the trusted forwarded user identity as
 * the assessment source. UC-backed Apps traces use MLflow's location-scoped V4
 * endpoint and assessment contract. The table prefix is read from the
 * experiment's `mlflow.experiment.databricksTraceDestinationPath` tag (or the
 * spans-table tag); `MLFLOW_UC_TRACE_PREFIX` remains an optional override.
 * Trace export is asynchronous, so the just-finished trace may not exist in
 * MLflow yet when the user reacts; the log call retries briefly on "not found"
 * before giving up softly.
 *
 * @module
 */

import { createRequire } from "node:module";
import { aborted } from "node:util";
import { ConfigurationError, ServiceContext } from "@databricks/appkit";
import { MlflowClient } from "@databricks/appkit/beta";
import {
  configuredOtlpEndpoints,
  createWorkspaceClient,
  type WorkspaceClientLike,
} from "@dbx-tools/appkit";
import {
  log,
  sleep,
  isDatabricksAppEnv,
  toError,
  isRecord,
  workspaceObjectUrl,
} from "@dbx-tools/shared-core";
import {
  type MlflowFeedbackRequest,
  DEFAULT_FEEDBACK_NAME,
  DEFAULT_COMMENT_NAME,
} from "@dbx-tools/shared-mastra";
import type { UnityCatalogLocation } from "@mlflow/core";
import type { TraceInfo } from "@mlflow/core/dist/core/entities/trace_info.js";
import type { Context } from "@opentelemetry/api";
import type { ReadableSpan, Span as SdkSpan, SpanProcessor } from "@opentelemetry/sdk-trace-base";
import type { NodeTracerProvider } from "@opentelemetry/sdk-trace-node";
import { z } from "zod";
import { configuredMlflowExperiment } from "./config.ts";
import { databricksFetch, readResponseJson } from "./rest.ts";
import { APPKIT_AGENT_TRACE_ROOT_ATTR } from "./trace-attributes.ts";

const logger = log.logger("mastra/mlflow");

type MlflowModule = typeof import("@mlflow/core");
type UpdateCurrentTraceOptions = Parameters<MlflowModule["updateCurrentTrace"]>[0];
type MlflowDestinationModule = typeof import("@mlflow/core/dist/core/destination.js");
type MlflowTraceInfoModule = typeof import("@mlflow/core/dist/core/entities/trace_info.js");
type MlflowTraceLocationModule = typeof import("@mlflow/core/dist/core/entities/trace_location.js");
type MlflowTraceStateModule = typeof import("@mlflow/core/dist/core/entities/trace_state.js");

interface MlflowRuntime {
  readonly core: MlflowModule;
  readonly destination: MlflowDestinationModule;
  readonly traceInfo: MlflowTraceInfoModule;
  readonly traceLocation: MlflowTraceLocationModule;
  readonly traceState: MlflowTraceStateModule;
}

const require = createRequire(import.meta.url);
let loadedMlflowRuntime: MlflowRuntime | undefined;

/** Load synchronous MLflow entity helpers only when an MLflow path is used. */
function mlflowRuntime(): MlflowRuntime {
  return (loadedMlflowRuntime ??= {
    core: require("@mlflow/core") as MlflowModule,
    destination: require("@mlflow/core/dist/core/destination.js") as MlflowDestinationModule,
    traceInfo: require("@mlflow/core/dist/core/entities/trace_info.js") as MlflowTraceInfoModule,
    traceLocation:
      require("@mlflow/core/dist/core/entities/trace_location.js") as MlflowTraceLocationModule,
    traceState: require("@mlflow/core/dist/core/entities/trace_state.js") as MlflowTraceStateModule,
  });
}

let directMlflow: MlflowModule | undefined;
let directMlflowInitStarted = false;
let directMlflowProvider: NodeTracerProvider | undefined;
let directMlflowProcessor: SpanProcessor | undefined;
let appMlflowTraceInfoInitStarted = false;
let appMlflowTraceInfoRequestInitStarted = false;
let appMlflowTraceInfoClient: WorkspaceClient | undefined;
let appMlflowTracePrefix: string | undefined;
const pendingAppMlflowTraceInfo = new Set<Promise<void>>();
const MAX_PENDING_TRACE_PROMOTIONS = 32;
const TRACE_PROMOTION_TIMEOUT_MS = 5_000;
const EXPERIMENT_LOOKUP_TIMEOUT_MS = 10_000;
let invalidTraceDestinationReported = false;
let reportedTraceInfoFailure = false;

const NOISY_INSTRUMENTATION_SCOPES = new Set([
  "@opentelemetry/instrumentation-express",
  "@opentelemetry/instrumentation-http",
  "cache-manager-cache-manager",
]);

function isAgentTraceRoot(span: SdkSpan): boolean {
  return span.attributes[APPKIT_AGENT_TRACE_ROOT_ATTR] === true;
}

function isUsefulAgentDescendant(span: SdkSpan): boolean {
  return !NOISY_INSTRUMENTATION_SCOPES.has(span.instrumentationScope.name);
}

/**
 * Restrict the direct MLflow provider to chat roots and their descendants.
 * AppKit and Mastra create other OTel roots for cache and plugin operations;
 * forwarding those would recreate the one-trace-per-request noise this path is
 * intended to avoid.
 */
export class AgentTraceSpanProcessor implements SpanProcessor {
  private readonly traceIds = new Set<string>();
  private readonly spanIds = new Set<string>();

  constructor(private readonly delegate: SpanProcessor) {}

  onStart(span: SdkSpan, parentContext: Context): void {
    const traceId = span.spanContext().traceId;
    const isRoot = !span.parentSpanContext?.spanId;
    if (isRoot) {
      if (!isAgentTraceRoot(span)) return;
      this.traceIds.add(traceId);
    } else if (!this.traceIds.has(traceId) || !isUsefulAgentDescendant(span)) {
      return;
    }
    this.spanIds.add(span.spanContext().spanId);
    this.delegate.onStart(span, parentContext);
  }

  onEnding(span: SdkSpan): void {
    if (!this.spanIds.has(span.spanContext().spanId)) return;
    this.delegate.onEnding?.(span);
  }

  onEnd(span: ReadableSpan): void {
    const traceId = span.spanContext().traceId;
    const spanId = span.spanContext().spanId;
    if (!this.spanIds.delete(spanId)) return;
    this.delegate.onEnd(span);
    if (!span.parentSpanContext?.spanId) this.traceIds.delete(traceId);
  }

  forceFlush(): Promise<void> {
    return this.delegate.forceFlush();
  }

  shutdown(): Promise<void> {
    this.traceIds.clear();
    this.spanIds.clear();
    return this.delegate.shutdown();
  }
}

/** Workspace client carried on an AppKit execution context. */
type WorkspaceClient = WorkspaceClientLike;

/**
 * Cached UC table prefix resolved from the experiment. `loaded` distinguishes
 * "not fetched yet" from "fetched, experiment has no UC location". Network
 * failures are not cached so a later thumbs click can retry.
 */
let loadedUcPrefix: { prefix: string | undefined } | undefined;

/** Strip the `trace:/` URI wrapper and trailing slashes from a UC prefix. */
const UcTracePrefixSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/^trace:\//, "").replace(/\/+$/, ""))
  .pipe(z.string().regex(/^[^./\s]+\.[^./\s]+\.[^./\s]+$/))
  .describe("Fully qualified Unity Catalog trace destination in catalog.schema.prefix form.");

function normalizeUcPrefix(raw: string | undefined): string | undefined {
  const parsed = UcTracePrefixSchema.safeParse(raw);
  return parsed.success ? parsed.data : undefined;
}

function configuredUcTracePrefix(): string | null | undefined {
  const segments = [
    process.env.MLFLOW_UC_CATALOG,
    process.env.MLFLOW_UC_SCHEMA,
    process.env.MLFLOW_UC_TABLE_PREFIX,
  ];
  const raw = segments.some((value) => value !== undefined)
    ? segments.map((value) => value?.trim() ?? "").join(".")
    : process.env.MLFLOW_UC_TRACE_PREFIX;
  if (raw === undefined) return undefined;
  const prefix = normalizeUcPrefix(raw);
  if (prefix) return prefix;
  if (!invalidTraceDestinationReported) {
    invalidTraceDestinationReported = true;
    logger.warn(
      "MLflow trace promotion disabled: configure catalog.schema.prefix with MLFLOW_UC_TRACE_PREFIX or all of MLFLOW_UC_CATALOG, MLFLOW_UC_SCHEMA, MLFLOW_UC_TABLE_PREFIX.",
    );
  }
  return null;
}

/**
 * Derive `catalog.schema.table_prefix` from a spans table name.
 * Databricks names the table `{prefix}_otel_spans`.
 */
function prefixFromSpanTable(table: string | undefined): string | undefined {
  const name = table?.trim();
  if (!name) return undefined;
  if (name.endsWith("_otel_spans")) return name.slice(0, -"_otel_spans".length);
  if (name.endsWith("_spans")) return name.slice(0, -"_spans".length);
  return undefined;
}

function experimentTagMap(raw: unknown): Map<string, string> {
  const tags = new Map<string, string>();
  if (Array.isArray(raw)) {
    for (const tag of raw) {
      if (!isRecord(tag) || typeof tag.key !== "string" || typeof tag.value !== "string") {
        continue;
      }
      tags.set(tag.key, tag.value);
    }
    return tags;
  }
  if (!isRecord(raw)) return tags;
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === "string") tags.set(key, value);
  }
  return tags;
}

/**
 * UC table prefix the assessments API needs, read from experiment tags.
 *
 * Prefers the three-part destination path Databricks writes when the
 * experiment is linked to a table-prefix location. Falls back to stripping
 * `_otel_spans` from the spans-table tag. Two-part schema-linked destinations
 * are ignored (they are not a table prefix).
 */
export function ucTracePrefixFromExperimentTags(rawTags: unknown): string | undefined {
  const { DATABRICKS_TRACE_DESTINATION_PATH_TAG, DATABRICKS_TRACE_SPAN_STORAGE_TABLE_TAG } =
    mlflowRuntime().destination;
  const tags = experimentTagMap(rawTags);
  const destination = normalizeUcPrefix(tags.get(DATABRICKS_TRACE_DESTINATION_PATH_TAG));
  return (
    destination ??
    normalizeUcPrefix(prefixFromSpanTable(tags.get(DATABRICKS_TRACE_SPAN_STORAGE_TABLE_TAG)))
  );
}

/** Drop the in-process UC prefix cache (tests). */
export function resetUcTracePrefixCache(): void {
  loadedUcPrefix = undefined;
}

/**
 * Trace id the assessments REST API accepts for this deployment.
 *
 * Databricks Apps persist traces in Unity Catalog. The experiment UI lists
 * those rows, but `POST /api/3.0/mlflow/traces/{id}/assessments` looks up the
 * experiment store unless `{id}` is the UC URI `trace:/{catalog}.{schema}.{prefix}/{hex}`.
 * A bare `tr-<hex>` 404s and the assessment never appears.
 */
export function mlflowAssessmentTraceId(traceId: string, prefix?: string): string {
  const resolved = normalizeUcPrefix(prefix);
  return resolved ? `trace:/${resolved}/${traceId.replace(/^tr-/, "")}` : traceId;
}

async function resolveUcTracePrefix(client: WorkspaceClient): Promise<string | undefined> {
  const fromEnv = configuredUcTracePrefix();
  if (fromEnv !== undefined) return fromEnv ?? undefined;
  if (loadedUcPrefix) return loadedUcPrefix.prefix;
  const experiment = await withLookupDeadline((signal) => fetchExperiment(client, signal));
  if (!experiment) return undefined;
  const location = experiment.trace_location?.uc_trace_location;
  const prefix =
    ucTracePrefixFromExperimentTags(experiment.tags) ??
    normalizeUcPrefix(
      location
        ? [
            location.catalog,
            location.schema,
            location.effective_table_prefix ?? location.table_prefix,
          ].join(".")
        : undefined,
    );
  loadedUcPrefix = { prefix };
  return prefix;
}

/** Resolve the configured Unity Catalog trace prefix without failing chat startup. */
export async function mlflowUcTracePrefix(client: WorkspaceClient): Promise<string | undefined> {
  try {
    return await resolveUcTracePrefix(client);
  } catch {
    return undefined;
  }
}

/** V3 assessments REST path for an experiment-store trace. */
const assessmentsPath = (traceId: string): string =>
  `/api/3.0/mlflow/traces/${encodeURIComponent(traceId)}/assessments`;

function ucTraceLocation(prefix: string | undefined): UnityCatalogLocation | undefined {
  const normalized = normalizeUcPrefix(prefix);
  const { DATABRICKS_TRACE_DESTINATION_PATH_TAG, ucLocationFromExperimentTags } =
    mlflowRuntime().destination;
  return normalized
    ? (ucLocationFromExperimentTags({ [DATABRICKS_TRACE_DESTINATION_PATH_TAG]: normalized }) ??
        undefined)
    : undefined;
}

function ucAssessmentsPath(location: string, traceId: string): string {
  const warehouseId =
    process.env.MLFLOW_TRACING_SQL_WAREHOUSE_ID?.trim() ||
    process.env.DATABRICKS_WAREHOUSE_ID?.trim();
  const path = `/api/4.0/mlflow/traces/${encodeURIComponent(location)}/${encodeURIComponent(traceId)}/assessments`;
  return warehouseId ? `${path}?sql_warehouse_id=${encodeURIComponent(warehouseId)}` : path;
}

/** Number of times to retry a "trace not found" response before giving up. */
const NOT_FOUND_RETRIES = 3;
/** Base backoff between "trace not found" retries, in ms (grows linearly). */
const NOT_FOUND_BACKOFF_MS = 1200;

const MlflowExperimentResponseSchema = z
  .object({
    experiment: z
      .object({
        experiment_id: z.string().min(1).describe("Workspace MLflow experiment identifier."),
        tags: z.unknown().optional().describe("Experiment tags, including the UC trace location."),
        trace_location: z
          .object({
            uc_trace_location: z
              .object({
                catalog: z.string().describe("Unity Catalog catalog name."),
                schema: z.string().describe("Unity Catalog schema name."),
                table_prefix: z.string().describe("Configured trace table prefix."),
                effective_table_prefix: z
                  .string()
                  .optional()
                  .describe("Effective trace table prefix selected by Databricks."),
              })
              .optional()
              .describe("Unity Catalog trace location."),
          })
          .optional()
          .describe("Experiment trace storage location."),
      })
      .passthrough()
      .describe("Configured MLflow experiment."),
  })
  .passthrough()
  .describe("MLflow get-experiment response.");

const CurrentUserResponseSchema = z
  .object({
    userName: z.string().optional().describe("Current workspace user name."),
    applicationId: z.string().optional().describe("Current service principal application id."),
    displayName: z.string().optional().describe("Current principal display name."),
    groups: z
      .array(
        z
          .object({
            value: z.string().optional().describe("Workspace group identifier."),
            display: z.string().optional().describe("Workspace group display name."),
          })
          .passthrough(),
      )
      .optional()
      .describe("Groups assigned to the current principal."),
  })
  .passthrough()
  .describe("Databricks Current User API response.");

const ScimUsersResponseSchema = z
  .object({
    Resources: z
      .array(CurrentUserResponseSchema)
      .optional()
      .describe("Workspace users matching the SCIM filter."),
  })
  .passthrough()
  .describe("Databricks SCIM user search response.");

const ExperimentPermissionsResponseSchema = z
  .object({
    access_control_list: z
      .array(
        z
          .object({
            user_name: z.string().optional().describe("User principal name."),
            group_name: z.string().optional().describe("Group principal name."),
            service_principal_name: z
              .string()
              .optional()
              .describe("Service principal application id."),
            all_permissions: z
              .array(
                z
                  .object({
                    permission_level: z.string().describe("Effective experiment permission level."),
                  })
                  .passthrough(),
              )
              .optional()
              .describe("Direct and inherited permissions for this principal."),
          })
          .passthrough(),
      )
      .optional()
      .describe("Experiment access control entries."),
  })
  .passthrough()
  .describe("Databricks experiment permissions response.");

/** Tracking URI for direct local MLflow tracing, with CLI-profile auth injected. */
export function directMlflowTrackingUri(): string | undefined {
  if (isDatabricksAppEnv()) return undefined;
  const configured = process.env.MLFLOW_TRACKING_URI?.trim();
  if (configured && configured !== "databricks") return configured;
  const profile = process.env.DATABRICKS_CONFIG_PROFILE?.trim();
  return profile ? `databricks://${profile}` : "databricks";
}

/** Parse the optional UC table-prefix location used by direct local tracing. */
export function directMlflowTraceLocation(): UnityCatalogLocation | undefined {
  return ucTraceLocation(configuredUcTracePrefix() ?? undefined);
}

/** Whether the local direct-to-experiment MLflow SDK has enough configuration. */
export function directMlflowTracingConfigured(): boolean {
  return Boolean(
    !isDatabricksAppEnv() && configuredMlflowExperiment().id && directMlflowTrackingUri(),
  );
}

/** Whether a Databricks App can promote OTLP spans into full MLflow trace info. */
export function appMlflowTraceInfoConfigured(): boolean {
  const { id, name } = configuredMlflowExperiment();
  return Boolean(
    isDatabricksAppEnv() && (id || name) && configuredOtlpEndpoints().hasNonblankEndpoint,
  );
}

/** Report once across startup and request retries. Never log raw workspace errors. */
function reportTraceInfoFailure(reason: string): void {
  if (reportedTraceInfoFailure) return;
  reportedTraceInfoFailure = true;
  logger.warn(`Databricks Apps MLflow trace-info promotion unavailable. ${reason}`);
}

/** Initialize the App service-principal client used to persist V4 trace tags and metadata. */
export async function initializeAppMlflowTraceInfo(
  client?: WorkspaceClient,
  options: { retainClient?: boolean } = {},
): Promise<boolean> {
  if (configuredUcTracePrefix() === null) return false;
  if (appMlflowTraceInfoClient && appMlflowTracePrefix) return true;
  if (appMlflowTraceInfoInitStarted || !appMlflowTraceInfoConfigured()) return false;
  appMlflowTraceInfoInitStarted = true;
  try {
    // Explicit UC prefixes skip experiment discovery but still need the SDK to persist tags.
    mlflowRuntime();
  } catch {
    reportTraceInfoFailure(
      "Install the compatible @mlflow/core peer dependency for trace promotion and MLflow feedback.",
    );
    return false;
  }
  try {
    const retainClient = options.retainClient ?? true;
    const resolvedClient = client ?? (await createWorkspaceClient());
    const prefix = await resolveUcTracePrefix(resolvedClient);
    if (!prefix) {
      reportTraceInfoFailure(
        "The experiment has no readable Unity Catalog trace location. Grant CAN_READ on it, link it to a Unity Catalog table prefix, or set MLFLOW_UC_TRACE_PREFIX to catalog.schema.prefix.",
      );
      return false;
    }
    // A request-scoped client may discover the prefix, but only the app-owned
    // service-principal client is retained for asynchronous promotion. Reuse
    // AppKit's initialized service context when available so the host stays on
    // the current app workspace instead of an arbitrary local profile.
    appMlflowTraceInfoClient ??= retainClient
      ? resolvedClient
      : ServiceContext.isInitialized()
        ? ServiceContext.get().client
        : await createWorkspaceClient();
    appMlflowTracePrefix = prefix;
    logger.info("Databricks Apps MLflow trace-info promotion enabled", { prefix });
    return true;
  } catch {
    reportTraceInfoFailure(
      "Check the app's workspace connection and CAN_READ permission on the MLflow experiment.",
    );
    return false;
  }
}

/**
 * Retry Apps trace-location discovery once with a request-scoped workspace
 * client after service-principal startup discovery failed.
 */
export async function initializeRequestMlflowTraceInfo(client: WorkspaceClient): Promise<boolean> {
  if (appMlflowTraceInfoClient && appMlflowTracePrefix) return true;
  if (appMlflowTraceInfoRequestInitStarted || !appMlflowTraceInfoConfigured()) return false;
  appMlflowTraceInfoRequestInitStarted = true;
  appMlflowTraceInfoInitStarted = false;
  return initializeAppMlflowTraceInfo(client, { retainClient: false });
}

/** Trace-level values persisted beside spans already exported by the Apps OTLP sidecar. */
export type AppMlflowTraceInfo = Pick<
  TraceInfo,
  "traceId" | "requestTime" | "tags" | "requestPreview" | "responsePreview"
> &
  Required<Pick<TraceInfo, "executionDuration">> & {
    error: boolean;
    user?: string;
    sessionId?: string;
  };

/** Persist MLflow V4 trace info for one Databricks Apps OTel root without re-exporting spans. */
export function persistAppMlflowTraceInfo(params: AppMlflowTraceInfo): void {
  const client = appMlflowTraceInfoClient;
  const prefix = appMlflowTracePrefix;
  if (!client || !prefix || pendingAppMlflowTraceInfo.size >= MAX_PENDING_TRACE_PROMOTIONS) return;
  const [catalogName, schemaName, tablePrefix] = prefix.split(".");
  if (!catalogName || !schemaName || !tablePrefix) return;
  const { TraceLocationType, TraceMetadataKey } = mlflowRuntime().core;
  const { TraceInfo } = mlflowRuntime().traceInfo;
  const { TraceState } = mlflowRuntime().traceState;
  const traceInfo = new TraceInfo({
    traceId: `trace:/${prefix}/${params.traceId}`,
    traceLocation: {
      type: TraceLocationType.UC_TABLE_PREFIX,
      ucTablePrefix: { catalogName, schemaName, tablePrefix },
    },
    requestTime: params.requestTime,
    executionDuration: params.executionDuration,
    state: params.error ? TraceState.ERROR : TraceState.OK,
    ...(params.requestPreview ? { requestPreview: params.requestPreview } : {}),
    ...(params.responsePreview ? { responsePreview: params.responsePreview } : {}),
    traceMetadata: {
      [TraceMetadataKey.SCHEMA_VERSION]: "4",
      ...(params.user ? { [TraceMetadataKey.TRACE_USER]: params.user } : {}),
      ...(params.sessionId ? { [TraceMetadataKey.TRACE_SESSION]: params.sessionId } : {}),
    },
    tags: params.tags,
    assessments: [],
  });
  const path = `/api/4.0/mlflow/traces/${encodeURIComponent(prefix)}/${params.traceId}/info`;
  const pending = databricksFetch(client, path, {
    method: "POST",
    body: traceInfo.toJson(),
    signal: AbortSignal.timeout(TRACE_PROMOTION_TIMEOUT_MS),
  })
    .then((response) => {
      if (response.ok) return;
      logger.warn("Databricks Apps MLflow trace-info promotion failed", {
        status: response.status,
      });
    })
    .catch(() => {
      logger.warn("Databricks Apps MLflow trace-info promotion failed or timed out");
    })
    .finally(() => pendingAppMlflowTraceInfo.delete(pending));
  pendingAppMlflowTraceInfo.add(pending);
}

/** Reset Apps trace-info promotion state for tests. */
export function resetAppMlflowTraceInfo(): void {
  reportedTraceInfoFailure = false;
  appMlflowTraceInfoInitStarted = false;
  appMlflowTraceInfoRequestInitStarted = false;
  appMlflowTraceInfoClient = undefined;
  appMlflowTracePrefix = undefined;
  pendingAppMlflowTraceInfo.clear();
  invalidTraceDestinationReported = false;
}

async function detectedDirectMlflowTraceLocation(
  mlflow: MlflowModule,
  trackingUri: string,
  experimentId: string,
  host: string | undefined,
): Promise<UnityCatalogLocation | undefined> {
  const explicit = configuredUcTracePrefix();
  if (explicit !== undefined) return ucTraceLocation(explicit ?? undefined);
  try {
    const authProvider = mlflow.createAuthProvider({
      trackingUri,
      ...(host ? { host } : {}),
    });
    const client = new mlflow.MlflowClient({ trackingUri, authProvider });
    const experiment = await client.getExperiment(experimentId);
    if (!experiment) return undefined;
    const { ucLocationFromExperimentTags } = mlflowRuntime().destination;
    const { ucTablePrefixLocationString } = mlflowRuntime().traceLocation;
    const location = ucLocationFromExperimentTags(experiment.tags);
    if (!location?.tablePrefix) return undefined;
    return ucTraceLocation(ucTablePrefixLocationString(location));
  } catch (err) {
    logger.warn("direct MLflow UC trace-location detection failed", {
      experimentId,
      error: toError(err),
    });
    return undefined;
  }
}

/**
 * Start the MLflow Node tracer for local development when AppKit has no OTLP
 * exporter. This provider is never started in the deployed Apps path, avoiding
 * a second global OTel provider racing AppKit's telemetry manager.
 */
export async function initializeDirectMlflowTracing(): Promise<boolean> {
  if (directMlflow) return true;
  if (directMlflowInitStarted || !directMlflowTracingConfigured()) return false;
  directMlflowInitStarted = true;

  const experimentId = configuredMlflowExperiment().id!;
  const trackingUri = directMlflowTrackingUri()!;
  try {
    const mlflow = await import("@mlflow/core");
    const rawHost = process.env.DATABRICKS_HOST?.trim();
    const host = rawHost
      ? /^https?:\/\//i.test(rawHost)
        ? rawHost
        : `https://${rawHost}`
      : undefined;
    const traceLocation = await detectedDirectMlflowTraceLocation(
      mlflow,
      trackingUri,
      experimentId,
      host,
    );
    if (!traceLocation) {
      throw new ConfigurationError(
        "Direct local MLflow tracing requires a UC-linked experiment or MLFLOW_UC_TRACE_PREFIX.",
      );
    }
    const [{ DatabricksUCTableSpanExporter, DatabricksUCTableSpanProcessor }, sdk] =
      await Promise.all([
        import("@mlflow/core/dist/exporters/uc_table.js"),
        import("@opentelemetry/sdk-trace-node"),
      ]);
    const authProvider = mlflow.createAuthProvider({
      trackingUri,
      ...(host ? { host } : {}),
    });
    const client = new mlflow.MlflowClient({ trackingUri, authProvider });
    const exporter = new DatabricksUCTableSpanExporter(client);
    const processor = new AgentTraceSpanProcessor(
      new DatabricksUCTableSpanProcessor(exporter, traceLocation),
    );
    const provider = new sdk.NodeTracerProvider({ spanProcessors: [processor] });
    provider.register();
    directMlflow = mlflow;
    directMlflowProvider = provider;
    directMlflowProcessor = processor;
    logger.info("direct MLflow tracing enabled", {
      experimentId,
      trackingUri,
      traceLocation,
    });
    return true;
  } catch (err) {
    logger.warn("direct MLflow tracing disabled", {
      error: toError(err),
    });
    return false;
  }
}

/** Persist trace-level fields on the direct MLflow trace in the current OTel context. */
export function updateActiveMlflowTrace(options: UpdateCurrentTraceOptions): void {
  directMlflow?.updateCurrentTrace(options);
}

/** Persist tags on the direct MLflow trace active in the current OTel context. */
export function updateActiveMlflowTraceTags(tags: Record<string, string>): void {
  updateActiveMlflowTrace({ tags });
}

/** Whether this process owns the filtered local MLflow tracer provider. */
export function directMlflowTracingActive(): boolean {
  return directMlflowProcessor !== undefined;
}

/** Flush pending direct local trace exports during graceful shutdown. */
export async function flushDirectMlflowTracing(): Promise<void> {
  await Promise.all([...pendingAppMlflowTraceInfo]);
  await directMlflowProcessor?.forceFlush();
  await directMlflowProvider?.forceFlush();
}

/**
 * Whether MLflow feedback logging is available for this deployment.
 *
 * Enabled when an MLflow experiment is configured and traces have an export
 * path: AppKit OTLP in a Databricks App, or the direct MLflow Node SDK outside
 * one. Both paths are selected from standard environment values.
 */
export function mlflowEnabled(): boolean {
  const { id, name } = configuredMlflowExperiment();
  return Boolean(
    (id || name) &&
    (configuredOtlpEndpoints().hasNonblankEndpoint || directMlflowTracingConfigured()),
  );
}

/**
 * Return the configured experiment URL only when the active Databricks
 * viewer has effective read access. Permission lookup is
 * intentionally best-effort so Apps environments that do not expose the
 * required APIs simply omit the debug affordance.
 */
export async function mlflowExperimentManagerUrl(
  client: WorkspaceClient,
  viewer: { userName?: string; userId?: string; workspaceUser?: boolean } = {},
): Promise<string | undefined> {
  return withLookupDeadline((signal) =>
    resolveMlflowExperimentManagerUrl(client, viewer, signal),
  ).catch(() => undefined);
}

/**
 * Return the configured experiment URL only when this client can read the
 * experiment itself. Use this with the active user's OBO client so the Debug
 * affordance exactly matches whether that user can open the experiment.
 */
export async function mlflowExperimentViewerUrl(
  client: WorkspaceClient,
): Promise<string | undefined> {
  return withLookupDeadline(async (signal) => {
    const experiment = await fetchExperiment(client, signal);
    if (!experiment) return undefined;
    return workspaceObjectUrl(await client.getHost(), {
      kind: "experiment",
      id: experiment.experiment_id,
    });
  }).catch(() => undefined);
}

/**
 * Run experiment lookups under one deadline, returning `undefined` when it
 * expires. The race also covers `getHost()`, which takes no signal.
 */
async function withLookupDeadline<T>(
  lookup: (signal: AbortSignal) => Promise<T>,
): Promise<T | undefined> {
  const signal = AbortSignal.timeout(EXPERIMENT_LOOKUP_TIMEOUT_MS);
  const pending = lookup(signal);
  try {
    return await Promise.race([pending, aborted(signal, pending).then(() => undefined)]);
  } catch (error) {
    if (signal.aborted) return undefined;
    throw error;
  }
}

async function resolveMlflowExperimentManagerUrl(
  client: WorkspaceClient,
  viewer: { userName?: string; userId?: string; workspaceUser?: boolean },
  signal: AbortSignal,
): Promise<string | undefined> {
  const experimentId = await resolveExperimentId(client, signal);
  if (!experimentId) return undefined;

  const viewerUserName = viewer.userName?.trim();
  const viewerUserId = viewer.userId?.trim();
  const currentPrincipalPath = viewerUserName
    ? `/api/2.0/preview/scim/v2/Users?filter=${encodeURIComponent(
        `userName eq "${viewerUserName.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`,
      )}`
    : viewerUserId
      ? `/api/2.0/preview/scim/v2/Users/${encodeURIComponent(viewerUserId)}`
      : "/api/2.0/preview/scim/v2/Me";

  const [currentResponse, permissionsResponse] = await Promise.all([
    databricksFetch(client, currentPrincipalPath, { method: "GET", signal }),
    databricksFetch(
      client,
      `/api/2.0/permissions/experiments/${encodeURIComponent(experimentId)}`,
      { method: "GET", signal },
    ),
  ]);
  if (!permissionsResponse.ok) return undefined;

  let currentUser: z.infer<typeof CurrentUserResponseSchema> | undefined;
  if (currentResponse.ok) {
    const currentRaw = await readResponseJson(currentResponse);
    if (viewerUserName) {
      const users = ScimUsersResponseSchema.safeParse(currentRaw);
      currentUser = users.success
        ? users.data.Resources?.find(
            (candidate) => candidate.userName?.toLowerCase() === viewerUserName.toLowerCase(),
          )
        : undefined;
    } else {
      const current = CurrentUserResponseSchema.safeParse(currentRaw);
      currentUser = current.success ? current.data : undefined;
    }
  }
  const permissions = ExperimentPermissionsResponseSchema.safeParse(
    await readResponseJson(permissionsResponse),
  );
  const hasForwardedViewer = Boolean(viewerUserName || viewerUserId);
  if (!permissions.success || (!hasForwardedViewer && !currentUser)) return undefined;

  const userNames = new Set(
    [
      viewerUserName,
      ...(currentUser
        ? [currentUser.userName, currentUser.applicationId, currentUser.displayName]
        : []),
    ]
      .map((value) => value?.trim())
      .filter((value): value is string => Boolean(value)),
  );
  const groupNames = new Set(
    (currentUser?.groups ?? []).flatMap(({ value, display }) =>
      [value, display].filter((entry): entry is string => Boolean(entry)),
    ),
  );
  if (viewer.workspaceUser) groupNames.add("users");
  const canView = (permissions.data.access_control_list ?? []).some((entry) => {
    const matches =
      (entry.user_name !== undefined && userNames.has(entry.user_name)) ||
      (entry.service_principal_name !== undefined && userNames.has(entry.service_principal_name)) ||
      (entry.group_name !== undefined && groupNames.has(entry.group_name));
    return (
      matches &&
      (entry.all_permissions ?? []).some(
        (permission) =>
          permission.permission_level === "CAN_READ" ||
          permission.permission_level === "CAN_EDIT" ||
          permission.permission_level === "CAN_MANAGE",
      )
    );
  });
  if (!canView) return undefined;

  return workspaceObjectUrl(await client.getHost(), { kind: "experiment", id: experimentId });
}

async function fetchExperiment(
  client: WorkspaceClient,
  signal: AbortSignal,
): Promise<z.infer<typeof MlflowExperimentResponseSchema>["experiment"] | undefined> {
  const experiment = configuredMlflowExperiment();
  const path = experiment.id
    ? `/api/2.0/mlflow/experiments/get?experiment_id=${encodeURIComponent(experiment.id)}`
    : experiment.name
      ? `/api/2.0/mlflow/experiments/get-by-name?experiment_name=${encodeURIComponent(
          experiment.name,
        )}`
      : undefined;
  if (!path) return undefined;
  const response = await databricksFetch(client, path, { method: "GET", signal });
  if (!response.ok) return undefined;
  const parsed = MlflowExperimentResponseSchema.safeParse(await readResponseJson(response));
  return parsed.success ? parsed.data.experiment : undefined;
}

async function resolveExperimentId(
  client: WorkspaceClient,
  signal: AbortSignal,
): Promise<string | undefined> {
  const configured = configuredMlflowExperiment();
  if (configured.id) return configured.id;
  return (await fetchExperiment(client, signal))?.experiment_id;
}

/** Parameters for {@link logFeedback}. */
export type LogFeedbackParams = MlflowFeedbackRequest & {
  /** Identity the feedback is attributed to (user email / id). */
  sourceId?: string;
};

/**
 * Log a HUMAN feedback assessment to a trace. Returns the created
 * assessment id on success, or `undefined` when the trace can't be
 * found (even after retrying for export lag) or the request otherwise
 * fails - callers surface that as a soft "not recorded" rather than an
 * error, keeping the chat usable.
 */
export async function logFeedback(
  client: WorkspaceClient,
  params: LogFeedbackParams,
): Promise<string | undefined> {
  // A comment with no thumbs value is logged as text feedback; a value
  // (with an optional comment as the rationale) is the thumbs path.
  const hasValue = params.value !== undefined;
  const name = params.name?.trim() || (hasValue ? DEFAULT_FEEDBACK_NAME : DEFAULT_COMMENT_NAME);
  const value = hasValue ? params.value : params.comment;
  const prefix = await resolveUcTracePrefix(client);
  const location = ucTraceLocation(prefix);
  const rawTraceId = params.traceId.replace(/^tr-/, "");
  const { ucTablePrefixLocationString } = mlflowRuntime().traceLocation;
  const assessmentTraceId = location
    ? mlflowAssessmentTraceId(rawTraceId, ucTablePrefixLocationString(location))
    : params.traceId;
  const assessment: Record<string, unknown> = {
    trace_id: location ? rawTraceId : assessmentTraceId,
    assessment_name: name,
    ...(location
      ? {
          trace_location: {
            type: "UC_TABLE_PREFIX",
            uc_table_prefix: {
              catalog_name: location.catalogName,
              schema_name: location.schemaName,
              table_prefix: location.tablePrefix,
            },
          },
        }
      : {}),
    source: {
      source_type: "HUMAN",
      source_id: params.sourceId?.trim() || "user",
    },
    feedback: { value },
    ...(hasValue && params.comment?.trim() ? { rationale: params.comment } : {}),
  };
  const body = location
    ? {
        ...assessment,
        create_time: new Date().toISOString(),
        last_update_time: new Date().toISOString(),
        valid: true,
      }
    : { assessment };
  const path = location
    ? ucAssessmentsPath(ucTablePrefixLocationString(location), rawTraceId)
    : assessmentsPath(assessmentTraceId);
  let mlflow: MlflowClient;
  try {
    mlflow = await appKitMlflowClient(client);
  } catch (err) {
    logger.warn("feedback client initialization failed", {
      traceId: params.traceId,
      assessmentTraceId,
      error: toError(err),
    });
    return undefined;
  }

  for (let attempt = 0; attempt <= NOT_FOUND_RETRIES; attempt++) {
    try {
      const parsed = await mlflow.post<Record<string, unknown>>(path, body);
      const assessmentId =
        (parsed.assessment as { assessment_id?: unknown } | undefined)?.assessment_id ??
        parsed.assessment_id;
      return typeof assessmentId === "string" ? assessmentId : "";
    } catch (err) {
      const status = mlflowPostStatus(err);
      if (status === 404 && attempt < NOT_FOUND_RETRIES) {
        await sleep(NOT_FOUND_BACKOFF_MS * (attempt + 1));
        continue;
      }
      logger.warn("feedback request failed", {
        traceId: params.traceId,
        assessmentTraceId,
        status,
        error: toError(err),
      });
      return undefined;
    }
  }
  return undefined;
}

/** Build AppKit's beta MLflow REST owner from the active workspace client. */
async function appKitMlflowClient(client: WorkspaceClient): Promise<MlflowClient> {
  const headers = new Headers();
  await client.authenticate(headers);
  const authorization = headers.get("authorization")?.trim();
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!token) throw new Error("Databricks workspace authentication did not produce a bearer token");
  return new MlflowClient(String(await client.getHost()), token);
}

/** Extract the HTTP status from AppKit MlflowClient's documented error format. */
function mlflowPostStatus(error: unknown): number | undefined {
  const match = error instanceof Error ? error.message.match(/ -> (\d{3})(?:\s|$)/) : undefined;
  return match?.[1] ? Number(match[1]) : undefined;
}
