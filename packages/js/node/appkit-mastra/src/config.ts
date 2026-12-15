/**
 * Plugin configuration types and shared `RequestContext` keys.
 *
 * Owns the typed {@link MastraPluginConfig} (the plugin's slice of AppKit
 * config) and {@link MASTRA_CONFIG_SCHEMA}, the JSON Schema the manifest
 * publishes for it so scaffolding tools and agents can read the option set.
 *
 * Precedence per field is explicit plugin config, then the environment
 * variable named on the field, then a built-in default.
 *
 * Kept in a leaf module so `plugin.ts`, `server.ts`, `model.ts`, and
 * `memory.ts` can import them without creating a cycle.
 *
 * @module
 */

import {
  getExecutionContext,
  type BasePluginConfig,
  type ConfigSchema,
  type ExecutionContext,
  type WorkspaceClient,
} from "@databricks/appkit";
import { type IdentityMode, IDENTITY_MODES } from "@dbx-tools/appkit";
import { configUtils, type ConfigOptions } from "@dbx-tools/core";
import type { BrandContext } from "@dbx-tools/shared-core";
import {
  type FeedbackModeOption,
  type GenieVisualizationMode,
  GenieVisualizationModeSchema,
} from "@dbx-tools/shared-mastra";
import type { AgentConfig } from "@mastra/core/agent";
import type {
  SkillSearchProcessorOptions,
  ToolSearchProcessorOptions,
} from "@mastra/core/processors";
import type { RequestContext } from "@mastra/core/request-context";
import { MASTRA_RESOURCE_ID_KEY, MASTRA_THREAD_ID_KEY } from "@mastra/core/request-context";
import type { ServerMCPConfig } from "@mastra/core/server";
import type { CodeModeConfig } from "@mastra/core/tools";
import type { AnyWorkflow } from "@mastra/core/workflows";
import type {
  WorkspaceSandbox,
  WorkspaceSandboxResolver,
  WorkspaceToolsConfig,
} from "@mastra/core/workspace";
import type { PgVectorConfig, PostgresStoreConfig } from "@mastra/pg";
import { z } from "zod";

import type { AnyMastraAgentDefinition, MastraTools } from "./agents.ts";
import type { GenieSpacesConfig } from "./genie.ts";
import type { LocalSkillMount, RemoteSkillsOption } from "./remote-skills.ts";

/** Opt-in availability policy for request-scoped Genie One API tools. */
export const GenieOneModeSchema = z
  .union([z.boolean(), z.literal("auto")])
  .default(false)
  .describe(
    'Genie One API tools. Defaults to false. "auto" checks API access with the caller\'s OBO identity once per workspace, user, and OAuth scope set; true enables tools without an availability probe. Requires genie OAuth scope. No service-principal fallback.',
  );

/** Availability policy for ai_decide checks after the initial model-step budget. */
export const AgentMaxStepsCheckSchema = z
  .union([z.boolean(), z.literal("auto")])
  .default("auto")
  .describe(
    'Check continued progress with ai_decide at agentMaxSteps and every agentMaxStepsCheckInterval steps afterward. Checks use the app service principal. "auto" reuses its availability probe; true skips the probe; false preserves the hard step limit. Failed checks stop further steps. Defaults to "auto".',
  );

/** Resolved ai_decide progress-check policy. */
export type AgentMaxStepsCheck = z.infer<typeof AgentMaxStepsCheckSchema>;

/** Number of additional model steps between progress decisions. */
export const AgentMaxStepsCheckIntervalSchema = z
  .number()
  .int()
  .positive()
  .default(5)
  .describe("Additional model steps between ai_decide progress checks. Defaults to 5.");

/** Resolved number of additional steps between progress checks. */
export type AgentMaxStepsCheckInterval = z.infer<typeof AgentMaxStepsCheckIntervalSchema>;

/** Deployment-specific context appended to every ai_decide progress check. */
export const AgentMaxStepsCheckInstructionsSchema = z
  .string()
  .trim()
  .max(4_000)
  .optional()
  .transform((value) => value || undefined)
  .describe(
    "Deployment-specific context appended to the ai_decide progress-check policy, such as which tools legitimately run for many steps. It supplements the built-in continue/stop criteria and cannot replace them or force continuation. Empty or omitted values keep the default policy.",
  );

/** Resolved progress-check context; undefined when not configured. */
export type AgentMaxStepsCheckInstructions = z.output<typeof AgentMaxStepsCheckInstructionsSchema>;

/** MLflow experiment resolved through the shared configuration sources. */
export function configuredMlflowExperiment(options?: ConfigOptions): {
  id?: string;
  name?: string;
} {
  const id = configUtils.text("MLFLOW_EXPERIMENT_ID", options);
  const name = configUtils.text("MLFLOW_EXPERIMENT_NAME", options);
  return { ...(id ? { id } : {}), ...(name ? { name } : {}) };
}

/**
 * `RequestContext` key under which {@link MastraServer} stores the
 * resolved AppKit user. `model.ts` reads it to mint user-scoped
 * Databricks tokens.
 */
export const MASTRA_USER_KEY = "mastra__user";

/**
 * `RequestContext` keys for AppKit user metadata stamped by
 * {@link MastraServer}. Surfaced as trace metadata via
 * {@link TRACE_REQUEST_CONTEXT_KEYS} so traces are filterable by who
 * issued the request without leaking the full user object.
 */
export const MASTRA_USER_NAME_KEY = "mastra__userName";
/** Request-context key containing the authenticated user's email address. */
export const MASTRA_USER_EMAIL_KEY = "mastra__userEmail";
/** Request-context key identifying the Databricks credential used by the turn. */
export const MASTRA_AUTH_MODE_KEY = "mastra__authMode";

/**
 * `RequestContext` key for the per-HTTP-request id stamped by
 * {@link MastraServer}. Reads `X-Request-Id` from the incoming
 * headers when present (so an upstream load balancer / API gateway
 * can keep its trace correlation), falls back to a freshly minted
 * UUID. Echoed back on the response and surfaced on every span via
 * {@link TRACE_REQUEST_CONTEXT_KEYS} so logs and traces share a
 * join key.
 */
export const MASTRA_REQUEST_ID_KEY = "mastra__requestId";

/**
 * `RequestContext` key for Databricks OAuth scopes parsed from the forwarded
 * access token by {@link MastraServer.configureRequestContextScopes}.
 * Workspace mounts that touch Databricks workspace files require
 * `workspace` or `all-apis` in this list.
 *
 * This must not use Mastra's `mastra__scopes` key. Mastra reserves that key
 * for agent address scopes such as `resource:user-1` and rejects raw OAuth
 * scopes before model invocation.
 */
export const DATABRICKS_OAUTH_SCOPES_KEY = "dbx_tools__databricksOAuthScopes";

/**
 * Canonical list of `RequestContext` keys we want Mastra to extract
 * as metadata on every observability span (agent runs, model calls,
 * tool invocations, workflow steps).
 *
 * Mirrors {@link https://mastra.ai/docs/observability/tracing/overview#automatic-metadata-from-requestcontext}:
 * passed verbatim into `Observability.configs[*].requestContextKeys`,
 * so any key listed here is read from `RequestContext` at trace
 * start and attached as scalar span metadata. Keep the set to plain
 * scalars - never include {@link MASTRA_USER_KEY} (it carries the
 * full AppKit execution context with a `WorkspaceClient` reference).
 *
 * Order is purely cosmetic; Mastra de-dupes internally.
 */
export const TRACE_REQUEST_CONTEXT_KEYS: readonly string[] = [
  MASTRA_RESOURCE_ID_KEY,
  MASTRA_THREAD_ID_KEY,
  MASTRA_REQUEST_ID_KEY,
  MASTRA_USER_NAME_KEY,
  MASTRA_USER_EMAIL_KEY,
  MASTRA_AUTH_MODE_KEY,
  // Model override key is owned by `serving.ts`; spelled inline here
  // so this module stays leaf-level (no cycles with `serving.ts`).
  "mastra__model_override",
];

/** AppKit execution context plus the canonical user id. */
export interface User {
  id: string;
  executionContext: ExecutionContext;
}

/**
 * Canonical identity for an AppKit execution context: the OBO user id on a
 * user-scoped call, the service principal id otherwise.
 */
export function executionContextUserId(context: ExecutionContext): string {
  if ("principal" in context) return context.principal.userId;
  if ("userId" in context) return context.userId;
  return context.serviceUserId;
}

/**
 * Who a turn is ATTRIBUTED to, which is not always whose Databricks credential
 * runs it. An OBO context's own user id is authoritative. Under the service
 * principal, every caller shares one credential, so the forwarded user id is
 * what keeps memory threads and per-user cache namespaces distinct; the service
 * principal id is the floor when no user was forwarded.
 *
 * This rule has to be identical everywhere a cache key is built, so both the
 * write side (the `RequestContext` user stamped by `stampRequestContextUser`)
 * and the read side (the plugin's own AppKit routes, which have a request but
 * no `RequestContext`) derive their key from this one function. When the two
 * disagreed, a chart written under the forwarded user id was read back under
 * the service principal id and the embed route answered 404, which the chat UI
 * renders as an expired chart.
 */
export function attributedUserId(
  executionContext: ExecutionContext,
  forwardedUserId?: string,
): string {
  if ("principal" in executionContext || "isUserContext" in executionContext) {
    return executionContextUserId(executionContext);
  }
  return forwardedUserId ?? executionContextUserId(executionContext);
}

/**
 * Identity every per-user cache entry is namespaced under, so an OBO result
 * cannot be read back by another caller.
 *
 * Prefers the {@link User} that {@link MastraServer} stamps on the request
 * context, whose id already follows {@link attributedUserId}. The MCP transport
 * routes do not thread that context into tool execution, so those fall back to
 * the ambient execution context (the active OBO scope, or the service
 * principal). A caller holding an express request should build its key from
 * {@link attributedUserId} instead, so the forwarded user is not lost.
 */
export function resolveUserKey(requestContext?: RequestContext): string {
  const user = requestContext?.get(MASTRA_USER_KEY) as User | undefined;
  return user?.id ?? executionContextUserId(getExecutionContext());
}

/** PgVector config with an optional Mastra store id. */
export type MastraMemoryConfig = PgVectorConfig & {
  id?: string;
};

/** Native skill-search options with defaults of 5 matches and a 0.1 minimum score. */
export interface MastraWorkspaceSkillsConfig extends NonNullable<
  SkillSearchProcessorOptions["search"]
> {
  /** Loaded-skill thread-state TTL in milliseconds. Defaults to one hour. */
  ttlMs?: SkillSearchProcessorOptions["ttl"];
}

/** Standard process-memory skill tools exposed alongside configured skills. */
export interface MastraSkillToolsConfig {
  /** Expose `skill_search`. Defaults to true. */
  search?: boolean;
  /** Expose `skill_read`. Defaults to true. */
  read?: boolean;
}

/** Native Mastra Code Mode execution transport. */
export type MastraCodeModeTransport = "auto" | "isolated-vm" | "quickjs";

/** Native Mastra Code Mode settings for sandboxed multi-tool orchestration. */
export interface MastraCodeModeConfig extends Pick<CodeModeConfig, "id" | "timeout"> {
  /** Code Mode execution transport. */
  transport: MastraCodeModeTransport;
}

/** Built-in Mastra MCP endpoint settings. */
export interface MastraMcpConfig {
  /** Agents that receive dedicated `agent_<id>` tools in addition to `call_agent`. */
  featuredAgents?: string[];
  /** Workflows that receive dedicated `workflow_<id>` tools. */
  featuredWorkflows?: string[];
  /** Expose non-read tools that do not require approval. Defaults to false. */
  allowWrites?: boolean;
  /** Identity and instructions reported by the MCP endpoint. */
  serverInfo?: ServerMCPConfig["serverInfo"];
}

/** Optional post-turn follow-up suggestion policy. */
export interface FollowUpSuggestionsConfig {
  /** Native Genie only, ChatFast generated only, or automatic selection when true. */
  mode: true | "generated" | "genie";
  /** Maximum questions emitted for one turn. Defaults to 3, maximum 10. */
  limit?: number;
  /** Tail-generation timeout in milliseconds. */
  timeoutMs?: number;
  /** Also expose the generator as an explicitly callable agent tool. */
  exposeTool?: boolean;
}

/** Default maximum matches returned by native deferred tool discovery. */
export const DEFAULT_TOOL_SEARCH_RESULTS = 10;

/** Configuration accepted by the Mastra AppKit plugin. */
export interface MastraPluginConfig extends BasePluginConfig {
  /**
   * Run turns through Mastra's local durable agent so execution continues after
   * a browser disconnect and can be observed again by run id. Mastra uses an
   * in-memory replay cache when no shared replay cache and recovery policy are
   * configured; instance storage persists run state, but restart and
   * cross-process replay require explicit Mastra recovery configuration.
   * Defaults to `true`.
   */
  backgroundTurns?: boolean;
  /** Request and include model reasoning parts for supported models. Defaults to true. */
  sendReasoning?: boolean;
  /** AI SDK provider-options namespace. Defaults to `"openai"`; no env fallback. */
  providerId?: string;
  /**
   * PostgresStore for Mastra threads/messages. `true` derives a dedicated,
   * lifecycle-isolated service-principal pool from the `lakebase` plugin; an
   * object opens a separately configured store.
   */
  storage?: boolean | PostgresStoreConfig;
  /**
   * PgVector store for Mastra memory recall. `true` derives a dedicated,
   * lifecycle-isolated service-principal pool from the `lakebase` plugin; an
   * object opens a separately configured store.
   */
  memory?: boolean | MastraMemoryConfig;
  /**
   * Expose executable tools available to the current request through native
   * Mastra Code Mode. Defaults to `false`. `auto` selects an installed,
   * runtime-supported optional transport during startup and leaves Code Mode
   * disabled when none is available. Explicit transport values fail startup
   * when their optional dependency or runtime support is unavailable. These
   * transports do not execute through the workspace command sandbox; SSH is
   * used only when an exposed SSH-backed tool is called.
   */
  codeMode?: false | MastraCodeModeTransport | MastraCodeModeConfig;
  /** Native tool-search ranking options. Defaults to ten matches and zero minimum score. */
  toolSearch?: Pick<NonNullable<ToolSearchProcessorOptions["search"]>, "topK" | "minScore">;
  /**
   * Sandbox for auto-created agent workspaces. Defaults to Monty. `false`
   * disables command execution; `true` or `"monty"` selects Monty; an explicit
   * Mastra sandbox or resolver supplies a remote transport. An agent with an
   * explicit custom `workspace` keeps that workspace and its sandbox.
   */
  sandbox?: boolean | "monty" | WorkspaceSandbox | WorkspaceSandboxResolver;
  /** Add user-scoped `/tmp` only when no configured workspace path mounts writable. */
  workspaceFallbackToTmp?: boolean;
  /** Native Mastra workspace tool availability, approval, and hook configuration. */
  workspaceTools?: WorkspaceToolsConfig;
  /**
   * Use Mastra's native workspace-file skill manager. Defaults to true. Pass
   * false to disable workspace-file discovery on auto-created workspaces, or
   * an object to tune its process-cached, asynchronously refreshed index.
   */
  workspaceSkills?: boolean | MastraWorkspaceSkillsConfig;
  /** Select optional standard tools for process-memory skills. */
  skillTools?: MastraSkillToolsConfig;
  /**
   * Code-defined agents. Accepts three shapes for convenience:
   *
   * - **Record**: `{ analyst: def, helper: def }` - keys become the
   *   registered ids and the first key is the default.
   * - **Single definition**: `def` - registered under
   *   `slugify(def.name)` (or `"default"` when `name` is omitted) and
   *   automatically marked as the default agent.
   * - **Array**: `[def1, def2]` - each registered under
   *   `slugify(def.name)` (or `agent_${i}` when `name` is omitted);
   *   the first entry is the default.
   *
   * Each entry becomes a Mastra `Agent` reachable at
   * `/api/<plugin>/route/chat/<id>` (the chat route also matches
   * `:agentId`). When `agents` is omitted entirely, the plugin
   * registers a single built-in `default` analyst so the bare
   * `mastra()` call still mounts a working chat endpoint.
   *
   * @example Single-agent shorthand
   * ```ts
   * mastra({
   *   agents: createAgent({ instructions: "..." }),
   * });
   * ```
   *
   * @example Array
   * ```ts
   * mastra({
   *   agents: [
   *     createAgent({ name: "analyst", instructions: "..." }),
   *     createAgent({ name: "helper", instructions: "..." }),
   *   ],
   * });
   * ```
   *
   * @example Record (explicit ids)
   * ```ts
   * mastra({
   *   agents: {
   *     analyst: createAgent({ instructions: "..." }),
   *     helper: createAgent({ instructions: "..." }),
   *   },
   *   defaultAgent: "analyst",
   * });
   * ```
   */
  agents?:
    | Record<string, AnyMastraAgentDefinition>
    | AnyMastraAgentDefinition
    | AnyMastraAgentDefinition[];
  /**
   * Ambient tools spread into every registered agent's tools record;
   * per-agent tools win on key collision. Use for a small shared
   * library; for per-agent tools set `agents[id].tools` instead.
   */
  tools?: MastraTools;
  /**
   * Code-defined Mastra workflows registered on the hosted instance.
   * Deferred sibling plugins may also register through the plugin export
   * before the instance is built.
   */
  workflows?: Record<string, AnyWorkflow>;
  /**
   * Agent id used when the client doesn't specify one (the bare,
   * un-suffixed history / suggestions routes resolve to it).
   * Defaults to the first key in `agents` (or `"default"` when
   * `agents` is omitted). Must match an id in `agents` when both are
   * set; a mismatch throws at setup with the available candidates.
   */
  defaultAgent?: string;
  /**
   * Plugin-level default model applied to every agent that omits its
   * own `model`. Mirrors AppKit's `agents({ defaultModel })`.
   *
   * - `string`: shorthand for "use the OBO auto-resolver but swap the
   *   `modelId`" (e.g. `"databricks-claude-sonnet-4-6"`).
   * - Any other Mastra `DynamicArgument<MastraModelConfig>`: passed
   *   through verbatim. Use this when you need full control over auth
   *   or `providerId`.
   *
   * Resolution order per agent: `def.model` → `defaultModel` →
   * `DATABRICKS_SERVING_ENDPOINT_NAME` → built-in `/serving-endpoints`
   * resolver.
   */
  defaultModel?: AgentConfig["model"] | string;
  /**
   * Explicit Databricks workspace client for every model-backed plugin capability,
   * including primary agents, summaries, titles, charts, follow-up suggestions,
   * approval explanations, and image-model discovery. Use this when the request/OBO
   * workspace is a customer data plane that must not provide Model Serving.
   * Per-call `buildModel` overrides retain precedence.
   */
  modelWorkspaceClient?: WorkspaceClient;
  /**
   * Fuzzy-match loose model names (`"claude sonnet"`) against the workspace's
   * Model Serving endpoints. Defaults to `true`; no env fallback.
   *
   * Set `false` to require exact endpoint names everywhere.
   */
  modelFuzzyMatch?: boolean;
  /**
   * Fuse.js score threshold for the fuzzy matcher, 0 (exact) to 1 (anything).
   * Defaults to `0.4`; no env fallback.
   *
   * Lower values reject loose matches; raise it if you have a sprawling
   * endpoint catalogue with similar-looking names.
   */
  modelFuzzyThreshold?: number;
  /**
   * TTL for the in-memory serving-endpoints list cache, in milliseconds.
   * Defaults to 5 minutes; no env fallback.
   *
   * The cache is per workspace host and shared across users; concurrent
   * callers coalesce on a single in-flight fetch.
   */
  modelCacheTtlMs?: number;
  /**
   * Let clients pick the backing endpoint per request. Defaults to `true`;
   * no env fallback.
   *
   * Reads the `X-Mastra-Model` header, the `?model=` query string, or a
   * `model` body field, in that order. Disable when running multi-tenant
   * where untrusted clients shouldn't choose the endpoint.
   */
  modelOverride?: boolean;
  /**
   * Priority-ordered list of endpoint names tried *first* when no
   * agent / plugin / env / request-override model id is set, ahead of
   * the dynamic score-classified catalogue. The resolver picks the
   * first id that is actually present in the workspace's
   * `/serving-endpoints` listing.
   *
   * When unset, resolution is driven by the live Foundation Model API
   * `quality` / `speed` scores and blended `cost` rate: endpoints are classified into
   * chat classes (`classifyEndpoints`) and walked best-first
   * (ChatThinking -> ChatBalanced -> ChatFast). The automatic default is
   * live-only and fails when no matching endpoint is currently available.
   * Set this to pin a regulated workspace to an approved subset, or to put
   * custom endpoints in front of the auto-classified catalogue.
   */
  defaultModelFallbacks?: readonly string[];
  /**
   * When `true` (default), every agent gets a built-in input
   * processor that strips `chartId` fields from prior assistant
   * tool-invocation results before they reach the model. This
   * prevents the model from reusing turn-scoped chartIds it sees
   * in memory recall (which would leave `[chart:<id>]` markers
   * pointing at writer events that no longer exist).
   *
   * Set to `false` to opt out - useful if a non-default agent
   * needs full visibility into prior chartIds (e.g. an audit
   * agent reasoning about chart lineage).
   */
  stripStaleCharts?: boolean;
  /**
   * Style guardrails appended to every agent's `instructions` to curb
   * common LLM-isms (em dashes, emojis, sycophantic openers, throwaway
   * closers, excessive hedging).
   *
   * - `undefined` (default): use the built-in
   *   `DEFAULT_STYLE_INSTRUCTIONS` from `agents.ts`.
   * - `string`: replace the default with the supplied block.
   * - `false`: disable entirely (agents see only their bespoke
   *   `instructions`).
   *
   * Appended (not prepended) so the agent's role and rules come first
   * and the style block leans on the model's recency bias.
   */
  styleInstructions?: string | false;
  /**
   * Genie spaces this plugin's agents can delegate to. One Mastra
   * tool is registered per alias (`genie` for the well-known
   * `default` alias, `genie_<alias>` otherwise). Each tool spins
   * up a per-question Genie sub-agent that runs Databricks
   * "agent mode" against the space, broadcasts wire events to the
   * UI, fetches statement rows for non-empty results, and returns
   * a `(string | data | chart)[]` summary the host UI renders
   * inline.
   *
   * Entries accept either a full {@link GenieSpaceConfig} object
   * or a bare `space_id` string when no extras are needed:
   *
   * ```ts
   * mastra({
   *   genieSpaces: {
   *     default: "01ef0d3c0e1b1f4a8d2c3e4f5a6b7c8d",
   *     forecasts: { spaceId: "01ef...", hint: "weekly demand forecasts" },
   *   },
   * });
   * ```
   *
   * Reach the spaces from an agent's `tools(plugins)` callback via
   * `plugins.genie?.toolkit()`; the resulting tools accept
   * `{ content, conversationId? }` and return a hydrated summary.
   *
   * **Fallback discovery** (highest precedence first): if this
   * field is omitted, the Genie agent also picks up spaces from
   * (1) the AppKit `genie({ spaces: { ... } })` plugin instance
   * when registered, and (2) the `DATABRICKS_GENIE_SPACE_ID`
   * env var (registered under the `default` alias). This keeps
   * existing AppKit deployments working without restating the
   * spaces config in two places.
   */
  genieSpaces?: GenieSpacesConfig;
  /**
   * Add streaming Genie One API tools to agents that inherit ambient tools.
   * Defaults to `false`. `"auto"` checks API access using the caller's OBO
   * identity once per workspace, user, and OAuth scope set. `true` enables
   * tools without an availability probe. No data question is submitted by
   * the check, and no service-principal fallback
   * is permitted, including when `genieIdentity` selects that identity.
   */
  genieOne?: z.input<typeof GenieOneModeSchema>;
  /**
   * Use the streaming Genie Agent Mode API for `ask_genie`. Defaults to `true`.
   * Set `false` to force the legacy Conversation API polling driver. A
   * pre-stream feature-disabled or preview-toggle response falls back
   * automatically. Direct Genie chat always requires Agent Mode and ignores
   * this option.
   */
  genieAgentMode?: boolean;
  /**
   * Direct Genie charts use AppKit inference by default. Set `"image"` to
   * display Genie's original PNG in the Chart tab and keep the query's Table
   * tab. Uses the same Agent Mode conversation and OBO identity; no chart
   * planner, MCP, or image transformation is involved.
   */
  genieVisualization?: GenieVisualizationMode;
  /**
   * TTL for the in-memory Genie space metadata cache, in
   * milliseconds. Defaults to 5 minutes. The Genie agent calls
   * `client.genie.getSpace(...)` on every cold-start to get the
   * title / description / warehouse id; cached responses skip the
   * round-trip and concurrent callers coalesce on a single
   * in-flight fetch. Drop to a smaller value when analysts are
   * actively editing space metadata and you want changes visible
   * within seconds; raise it to amortise the round-trip when
   * space metadata is effectively frozen.
   *
   * Backed by AppKit's `CacheManager`, so the cache participates
   * in telemetry spans (`cache.getOrExecute`) and benefits from
   * Lakebase persistence when the `lakebase` plugin is wired up.
   */
  genieSpaceCacheTtlMs?: number;
  /**
   * Initial model-step budget each agent gets per turn. A step is one
   * model call plus all tools it calls; parallel tool calls do not
   * each consume a separate step. A final-text model call also counts.
   * Applies to every agent registered through
   * {@link MastraPluginConfig.agents}; per-agent overrides are not surfaced.
   *
   * Defaults to {@link DEFAULT_AGENT_MAX_STEPS} (25), sized to fit
   * a decomposed Genie turn (grounding + several `ask_genie` calls
   * + `prepare_chart` per dataset + the final-text reply) with
   * headroom for the model to chain a couple of follow-ups before
   * answering. Mastra's own default is 5 model steps when neither
   * `maxSteps` nor `stopWhen` is set.
   *
   * With {@link MastraPluginConfig.agentMaxStepsCheck} enabled, this is the
   * first progress checkpoint rather than a hard limit. Otherwise it remains
   * a hard limit.
   */
  agentMaxSteps?: number;
  /** ai_decide progress-check policy. Defaults to "auto". */
  agentMaxStepsCheck?: z.input<typeof AgentMaxStepsCheckSchema>;
  /** Additional steps between progress checks. Defaults to 5. */
  agentMaxStepsCheckInterval?: z.input<typeof AgentMaxStepsCheckIntervalSchema>;
  /**
   * Context appended to each progress check, for example describing tools
   * whose long-running work is expected. It supplements, and cannot replace,
   * the built-in progress criteria.
   */
  agentMaxStepsCheckInstructions?: z.input<typeof AgentMaxStepsCheckInstructionsSchema>;
  /**
   * Optional post-turn follow-up questions. `true` selects sources
   * automatically; `"generated"` or `"genie"` pins one source; `false` or
   * omission disables follow-ups.
   */
  followUpSuggestions?: false | true | "generated" | "genie" | FollowUpSuggestionsConfig;
  /**
   * Wire Mastra spans into AppKit's global OTel pipeline via
   * `@mastra/otel-bridge`.
   *
   * - `undefined` (default, auto): on only when
   *   `OTEL_EXPORTER_OTLP_ENDPOINT` or
   *   `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` is set. When unset, the
   *   bridge is skipped so Mastra does not log
   *   `[OtelBridge] No OTEL span found` on the noop tracer.
   * - `true`: force on even without an OTLP endpoint.
   * - `false`: force off.
   */
  observability?: boolean;
  /**
   * Feedback destinations. `auto` enables MLflow for traced agent responses and
   * also Genie for responses backed by a Genie message when each capability is
   * available.
   * Explicit `genie` or `mlflow` restricts feedback to that destination and
   * fails startup when unavailable.
   */
  feedbackMode?: FeedbackModeOption;
  /**
   * Serve Mastra's built-in Streamable HTTP MCP endpoint at
   * `/api/<plugin>/mcp`. Enabled by default for agents and workflows. Registered
   * read-only tools are exposed by default; write tools require `allowWrites`,
   * and approval-gated tools are never exposed directly.
   */
  mcp?: boolean | MastraMcpConfig;
  /**
   * How much of the stock `@mastra/express` management API is reachable
   * through the plugin mount. `@mastra/express` registers its full route
   * table (agent inference plus admin / mutating routes: direct tool
   * execution, workflow control, raw memory read/write, telemetry, logs,
   * scores). AppKit already authenticates every request as the OBO user,
   * but nothing there restricts *which* of those operations the browser
   * client may invoke.
   *
   * - `"scoped"` (default): only the routes the chat client legitimately
   *   needs are dispatched to Mastra - agent inference
   *   (`stream` / `generate` / `network`), read-only agent metadata, this
   *   plugin's own OBO- and resource-scoped `/route/*` routes (history /
   *   threads), and, when {@link mcp} is enabled, the MCP transport.
   *   Everything else (tool execution, workflow control, raw memory,
   *   telemetry, logs, scores, and other mutations) is rejected with
   *   `403` before it reaches Mastra.
   * - `"full"`: dispatch the entire stock Mastra API. Use only for a
   *   trusted first-party console that genuinely needs the management
   *   surface.
   */
  apiAccess?: z.input<typeof MastraApiAccessSchema>;
  /**
   * Which Databricks identity the agents' workspace calls run as: the
   * serving-endpoint catalogue behind the model picker, Genie suggestions,
   * `ask_genie`, and the Statement Execution fetch behind a `[data:<id>]`
   * embed. Falls back to `MASTRA_GENIE_IDENTITY`, then `"user"`.
   *
   * On-behalf-of (OBO) auth requires the caller to be a member of the
   * WORKSPACE, not just of the Databricks account. An app shared with an
   * account-level group can be opened by someone whose token is valid but whose
   * every workspace call fails with `Unauthorized access to Org: <id>` - and
   * granting workspace membership is not always possible, since a workspace
   * caps membership well below the size of a large account's user group. The
   * app's service principal already holds the grants the app was deployed with.
   *
   * - `"user"` (default): always OBO. Per-user attribution, and Genie / Unity
   *   Catalog row filters apply per user. Correct when every caller is a
   *   workspace member.
   * - `"service-principal"`: always the app service principal. Needs no OBO
   *   scopes and works for any caller who can open the app, at the cost of
   *   per-user attribution in Genie / Unity Catalog.
   * - `"auto"`: OBO when the request carries an OBO token, the service principal
   *   when it does not. For an app serving BOTH the platform front door and a
   *   door that has no token to forward - a `@dbx-tools/tunnel` gate, a
   *   separately authenticated webhook or bot channel - where AppKit's `asUser`
   *   would otherwise throw `AuthenticationError` outside
   *   `NODE_ENV=development`.
   *
   * The service-principal path changes only the Databricks CREDENTIAL. Memory
   * threads, the per-user cache namespace, and trace metadata still key off the
   * forwarded user, so callers sharing the service principal's data access keep
   * separate conversations and cannot read each other's threads or charts.
   * Direct Genie chat does not use this option: its conversations and messages
   * always run under AppKit OBO so Genie remains the per-user state owner.
   *
   * @example An app any account user can open
   * ```ts
   * mastra({ genieIdentity: "service-principal", genieSpaces: { default: spaceId } });
   * ```
   *
   * @example One app behind both the front door and a public tunnel
   * ```ts
   * mastra({ genieIdentity: "auto", genieSpaces: { default: spaceId } });
   * ```
   */
  genieIdentity?: IdentityMode;
  /**
   * Optional brand context applied to charts produced by the built-in
   * `render_data` / `prepare_chart` tools. When set, the chart planner's
   * Echarts output is themed with the brand's palette (series colors derived
   * from `colors.primary` / `colors.accent`) and sans font
   * (`typography.sans`) instead of Echarts' defaults. Omit for the default
   * Echarts look.
   *
   * Pass the portable {@link BrandContext} shared across the UI and
   * libraries (e.g. `brand.defaultBrandContext` from `@dbx-tools/shared-core`,
   * or a customer brand) - the same object the email add-on and the UI
   * `BrandProvider` consume, so a host themes charts, email, and UI from one
   * source.
   */
  brand?: BrandContext;
  /**
   * Remote Agent-Skill sources materialized once at app startup. A single
   * source, a list, or a `{ sources, failOnError?, ... }` bag.
   *
   * Each source is a GitHub `owner/repo`, a git / GitLab URL, or a direct
   * `SKILL.md` / archive download URL. Resolution prefers the OPTIONAL `skills`
   * npm CLI (a peer dep) which is copied into a temp dir and then persisted;
   * without it, a URL source is fetched directly. A source that resolves
   * through neither fails startup unless `failOnError: false`.
   *
   * AI Tools is cached daily with `@dbx-tools/cache` and served to every
   * auto-created workspace from the shared `/.databricks/skills` memory mount.
   * Other sources are written to the Databricks user's Assistant skills folder
   * when writable, with a read-only local-memory fallback.
   *
   * @example
   * ```ts
   * mastra({ remoteSkills: "vercel-labs/agent-skills" });
   * mastra({
   *   remoteSkills: {
   *     sources: ["vercel-labs/agent-skills", "https://example.com/skill.md"],
   *     failOnError: false,
   *   },
   * });
   * ```
   */
  remoteSkills?: RemoteSkillsOption;
  /** Read-only local skill trees mounted for files, searchable by path, and passed as standard agent-level skills. */
  localSkillMounts?: LocalSkillMount[];
}

const jsonObject = z.record(z.string(), z.unknown()).describe("JSON object.");

/** How much of the stock `@mastra/express` API is reachable through the mount. */
export const MastraApiAccessSchema = z
  .enum(["scoped", "full"])
  .default("scoped")
  .describe(
    'How much of the stock @mastra/express API is reachable through the mount. "scoped" allows agent inference, read-only agent metadata, this plugin\'s own routes, and MCP; "full" dispatches the entire management surface.',
  );

/**
 * JSON-expressible Mastra plugin options published on the manifest's
 * `config.schema`. `agents`, `tools`, and a `defaultModel` passed as a Mastra
 * `DynamicArgument` are code-defined (functions / class instances), so they
 * carry no schema entry; `defaultModel` describes its string form.
 */
export const MastraPluginOptionsSchema = z
  .object({
    backgroundTurns: z
      .boolean()
      .optional()
      .describe(
        "Run turns through Mastra local durable execution so they continue after browser disconnects and remain reconnectable by run id. Instance storage persists run state, but restart and cross-process replay require explicit Mastra recovery configuration. Defaults to true.",
      ),
    sendReasoning: z
      .boolean()
      .optional()
      .describe(
        "Request and include model reasoning parts for supported models. Defaults to true.",
      ),
    providerId: z
      .string()
      .optional()
      .describe('AI SDK provider-options namespace. Defaults to "openai".'),
    remoteSkills: z
      .union([z.string(), z.array(z.unknown()), jsonObject])
      .optional()
      .describe(
        'Remote Agent-Skill sources provisioned at startup and passed through Mastra standard agent-level skill tools: "aitools" for Databricks\' own skill set, a GitHub owner/repo, a git/GitLab URL, or a direct SKILL.md/archive URL. Sources retain a process-memory copy even when persisted to the Databricks user Assistant skills folder.',
      ),
    storage: z
      .union([z.boolean(), jsonObject])
      .optional()
      .describe(
        "PostgresStore for Mastra threads / messages. `true` derives a dedicated lifecycle-isolated service-principal pool from the `lakebase` plugin; an object opens a separately configured store. Auto-enabled when the `lakebase` plugin is registered.",
      ),
    memory: z
      .union([z.boolean(), jsonObject])
      .optional()
      .describe(
        "PgVector store for Mastra semantic recall. `true` derives a dedicated lifecycle-isolated service-principal pool from the `lakebase` plugin; an object opens a separately configured store. Auto-enabled when the `lakebase` plugin is registered.",
      ),
    codeMode: z
      .union([z.boolean(), z.string(), jsonObject])
      .default(false)
      .describe(
        'Expose executable non-streaming request tools through native Mastra Code Mode for TypeScript batching, aggregation, and arithmetic. Streaming capabilities declared in tool MCP metadata remain direct-only. Use "auto" to select an installed supported optional transport or stay disabled, "isolated-vm" to require the native transport, "quickjs" to require the portable transport, or an object with transport plus id and timeout. Neither transport runs through the workspace command sandbox.',
      ),
    sandbox: z
      .union([z.boolean(), z.string(), jsonObject])
      .optional()
      .describe(
        'Command sandbox for auto-created agent workspaces. Defaults to Monty. False disables command execution; true or "monty" selects Monty; an explicit sandbox or resolver supplies another transport.',
      ),
    toolSearch: z
      .object({
        topK: z
          .number()
          .int()
          .default(DEFAULT_TOOL_SEARCH_RESULTS)
          .describe(
            "Maximum tool suggestions returned by one search; full schemas load only on selection.",
          ),
        minScore: z
          .number()
          .default(0)
          .describe("Native BM25 relevance threshold; only scores above it are returned."),
      })
      .optional()
      .describe(
        "Native deferred tool-search ranking options when Code Mode is enabled; explicit limits override the defaults.",
      ),
    workspaceFallbackToTmp: z
      .boolean()
      .optional()
      .describe(
        "Add user-scoped /tmp to auto-created agent workspaces only when no configured Databricks path mounts writable. Defaults to false.",
      ),
    workspaceSkills: z
      .union([z.boolean(), jsonObject])
      .optional()
      .describe(
        "Use Mastra's native process-cached workspace-file skill search with asynchronous refresh. Defaults to true; false disables workspace-file discovery on auto-created workspaces.",
      ),
    skillTools: z
      .object({
        search: z.boolean().optional().describe("Expose the skill_search tool. Defaults to true."),
        read: z.boolean().optional().describe("Expose the skill_read tool. Defaults to true."),
      })
      .optional()
      .describe(
        "Select optional standard tools for process-memory skills. The activation tool is always present; search and read default to enabled.",
      ),
    workspaceTools: jsonObject
      .optional()
      .describe(
        "Native Mastra workspace tool configuration for availability, approvals, read-before-write, output limits, and hooks.",
      ),
    defaultAgent: z
      .string()
      .optional()
      .describe(
        "Agent id used when the client names none. Defaults to the first registered agent, else the built-in `default`.",
      ),
    defaultModel: z
      .string()
      .optional()
      .describe(
        "Serving endpoint applied to every agent that omits its own model. Falls back to DATABRICKS_SERVING_ENDPOINT_NAME, then the highest-ranked currently available catalogue endpoint.",
      ),
    defaultModelFallbacks: z
      .array(z.string())
      .optional()
      .describe(
        "Priority-ordered endpoint names tried before the score-classified catalogue when nothing else pins a model.",
      ),
    modelFuzzyMatch: z
      .boolean()
      .optional()
      .describe("Fuzzy-match loose model names against the workspace catalogue. Defaults to true."),
    modelFuzzyThreshold: z
      .number()
      .optional()
      .describe(
        "Fuse.js score threshold for the fuzzy matcher, 0 (exact) to 1 (anything). Defaults to 0.4.",
      ),
    modelCacheTtlMs: z
      .number()
      .optional()
      .describe(
        "TTL in ms for the serving-endpoints list cache, per workspace host. Defaults to 5 minutes.",
      ),
    modelOverride: z
      .boolean()
      .optional()
      .describe(
        "Honor a per-request model override from the X-Mastra-Model header, ?model= query, or a `model` body field. Defaults to true.",
      ),
    genieSpaces: z
      .record(z.string(), z.union([z.string(), jsonObject]))
      .optional()
      .describe(
        "Genie spaces the agents can delegate to, keyed by alias (the tool-name suffix). Each value is a space id or `{ spaceId, hint }`. Falls back to the `genie` plugin's own `spaces` config, then DATABRICKS_GENIE_SPACE_ID under the `default` alias.",
      ),
    genieOne: GenieOneModeSchema,
    genieAgentMode: z
      .boolean()
      .optional()
      .describe(
        "Use the streaming Genie Agent Mode API for agent-backed ask_genie. Defaults to true; false forces legacy polling. Feature-disabled or preview-toggle responses fall back automatically before streaming. Direct Genie chat always requires Agent Mode.",
      ),
    genieVisualization: GenieVisualizationModeSchema.optional().describe(
      "Direct Genie chart renderer. Defaults to appkit; image displays Genie's original PNG with the backing query in the Table tab, using the same Agent Mode conversation and OBO identity.",
    ),
    genieSpaceCacheTtlMs: z
      .number()
      .optional()
      .describe("TTL in ms for the Genie space metadata cache. Defaults to 5 minutes."),
    agentMaxSteps: z
      .number()
      .optional()
      .describe(
        "Initial model-step budget per turn, or a hard limit when agentMaxStepsCheck is disabled or unavailable. A step is one model call plus its tools, not one step per tool. Defaults to 25.",
      ),
    agentMaxStepsCheck: AgentMaxStepsCheckSchema,
    agentMaxStepsCheckInterval: AgentMaxStepsCheckIntervalSchema,
    agentMaxStepsCheckInstructions: AgentMaxStepsCheckInstructionsSchema,
    followUpSuggestions: z
      .union([z.boolean(), z.string(), jsonObject])
      .optional()
      .describe(
        'Optional post-turn follow-ups. True selects sources automatically; "generated" or "genie" pins one source; an object adds a limit, timeout, and optional tool exposure. Defaults off.',
      ),
    stripStaleCharts: z
      .boolean()
      .optional()
      .describe(
        "Strip chartIds from recalled assistant tool results so the model cannot reuse a turn-scoped chart marker. Defaults to true.",
      ),
    styleInstructions: z
      .union([z.string(), z.boolean()])
      .optional()
      .describe(
        "Style guardrails appended to every agent's instructions. A string replaces the built-in block, `false` disables it.",
      ),
    observability: z
      .boolean()
      .optional()
      .describe(
        "Bridge Mastra spans into AppKit's OTel pipeline. Defaults to on only when OTEL_EXPORTER_OTLP_ENDPOINT or OTEL_EXPORTER_OTLP_TRACES_ENDPOINT is set.",
      ),
    feedbackMode: z
      .enum(["auto", "genie", "mlflow", "none"])
      .optional()
      .describe(
        "Feedback destinations. Auto writes traced agent feedback to MLflow and also to Genie when a response is backed by a Genie message. Explicit unavailable modes fail startup.",
      ),
    mcp: z
      .union([z.boolean(), jsonObject])
      .optional()
      .describe(
        "Serve the built-in Streamable HTTP MCP endpoint. Defaults to agents, workflows, and registered read-only tools; an object can feature selected primitives, allow non-approval writes, and set server identity.",
      ),
    // Derived from the resolver's own list, so a mode can never be accepted at
    // runtime while the published schema (and the UI built from it) omits it.
    genieIdentity: z
      .enum(IDENTITY_MODES as [IdentityMode, ...IdentityMode[]])
      .optional()
      .describe(
        'Which Databricks identity agent-backed workspace calls (serving catalogue, Genie, statement execution) run as. Direct Genie chat always uses OBO. "user" (default) is always OBO, so callers must be workspace members; "service-principal" always uses the app service principal, so any caller who can open the app works, at the cost of per-user attribution; "auto" uses OBO when the request carries an OBO token and the service principal when it does not, for an app that also serves a tunnel or webhook door. Falls back to MASTRA_GENIE_IDENTITY.',
      ),
    apiAccess: MastraApiAccessSchema,
    brand: jsonObject
      .optional()
      .describe(
        "Portable brand context applied to generated charts (series palette from colors.primary / colors.accent, base font from typography.sans).",
      ),
  })
  .describe("JSON-expressible Mastra plugin options.");

/** JSON Schema published on the manifest's `config.schema`. */
export const MASTRA_CONFIG_SCHEMA = z.toJSONSchema(MastraPluginOptionsSchema, {
  target: "draft-7",
  io: "input",
}) as ConfigSchema;
