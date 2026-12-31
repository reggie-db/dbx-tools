/**
 * Agent registration for the Mastra AppKit plugin.
 *
 * Mirrors the shape of the AppKit `agents` plugin (`config.agents` map
 * of {@link MastraAgentDefinition}, dual-form `tools` accepting a plain
 * record or a `(plugins) => tools` callback). Resolves each definition
 * into a Mastra `Agent` instance during plugin setup; user-supplied
 * tool callbacks are invoked exactly once with a typed
 * {@link MastraPlugins} map built from registered sibling plugins.
 *
 * When no agents are registered the plugin falls back to a single
 * built-in analyst so the bare `mastra()` call still mounts a working
 * streamable agent for demos.
 *
 * @module
 */

import { ConfigurationError } from "@databricks/appkit";
import type {
  AgentToolDefinition,
  PluginToolkitProvider,
  ToolkitEntry,
  ToolkitOptions as AppKitToolkitOptions,
  ToolProvider,
} from "@databricks/appkit/beta";
import {
  toolkitEntries,
  STREAMING_TOOL_META_KEY,
  type AgentToolHostOptions,
  callerPolicy,
  type CallerPolicy,
  type CallerRequestContext,
  type CallerToolContext,
  MASTRA_AUTH_MODE_KEY,
  type PluginContextLike,
  type AgentToolExecutionContext,
  runAsCaller,
  stampedCaller,
  withCaller,
} from "@dbx-tools/appkit";
import {
  CodeModeTransportError,
  createBudgetedCodeMode,
  isApprovalGatedTool,
  resolveCodeModeTransport,
  type CodeModeProvider,
} from "@dbx-tools/mastra-code-mode";
import type { DatabricksLanguageModel } from "@dbx-tools/model-transport";
import {
  log,
  toError,
  type Logger,
  sequence,
  toUniqueSlug,
  toIdentifier,
  ReauthResumeDataSchema,
} from "@dbx-tools/shared-core";
import { TOOL_PROGRESS_PART_TYPE, ToolProgressEventSchema } from "@dbx-tools/shared-mastra";
import type {
  DelegationCompleteContext,
  AgentConfig,
  AgentExecutionOptions,
  AgentInstructions,
  ModelWithRetries,
  ToolsInput,
} from "@mastra/core/agent";
import { Agent } from "@mastra/core/agent";
import { createDurableAgent, isDurableAgent } from "@mastra/core/agent/durable";
import { SkillSearchProcessor, ToolCallFilter, ToolSearchProcessor } from "@mastra/core/processors";
import type {
  ErrorProcessor,
  InputProcessor,
  OutputProcessor,
  ProcessInputStepResult,
} from "@mastra/core/processors";
import {
  MASTRA_RESOURCE_ID_KEY,
  MASTRA_THREAD_ID_KEY,
  RequestContext,
} from "@mastra/core/request-context";
import { resolveAgentSkills, type InlineSkill } from "@mastra/core/skills";
import type { CodeModeTransport, Tool, ToolHooks } from "@mastra/core/tools";
import { createCodeMode, createTool } from "@mastra/core/tools";
import type { Workspace } from "@mastra/core/workspace";
import {
  createSkillTools,
  createWorkspaceTools,
  WORKSPACE_TOOLS_PREFIX,
} from "@mastra/core/workspace";
import type { PgVectorConfig, PostgresStoreConfig } from "@mastra/pg";
import type { z } from "zod";

import { aiDecideUpgradeProcessor } from "./_ai-decide-upgrade.ts";
import { attachmentReferenceProcessor } from "./_attachments.ts";
import {
  CREDENTIAL_PAUSE_TOOL_ID,
  credentialPauseProcessor,
  credentialPauseTool,
  pausableCodeModeTransport,
  pausableModel,
} from "./_credential-pause.ts";
import { AGENT_MAX_PROCESSOR_RETRIES, emptyAnswerRetryProcessor } from "./_empty-answer-retry.ts";
import { skillDiscoveryProgressProcessor } from "./_skill-progress.ts";
import { stepBudgetOptions } from "./_step-budget.ts";
import { withMastraSpan } from "./_telemetry.ts";
import { buildToolPresentationProcessor } from "./_tool-presentation.ts";
import { toolId } from "./_tools.ts";
import {
  bindDatabricksWorkspaceContext,
  databricksWorkspace,
  type DatabricksWorkspaceOptions,
} from "./_workspaces.ts";
import { buildRenderDataTool } from "./chart.ts";
import { DEFAULT_TOOL_SEARCH_RESULTS } from "./config.ts";
import type { MastraCodeModeConfig, MastraPluginConfig } from "./config.ts";
import {
  buildFollowUpSuggestionsProcessor,
  buildSuggestFollowUpsTool,
  resolveFollowUpSuggestionsConfig,
} from "./follow-up-suggestions.ts";
import { buildGenieOneTools } from "./genie-one.ts";
import { buildGenieToolkitProvider, resolveGenieSpaces } from "./genie.ts";
import { resolveIdentityMode } from "./identity.ts";
import { registerMCP } from "./mcp-client.ts";
import { withRequestMemoryScope, type MemoryBuilder } from "./memory.ts";
import {
  buildModelUsageMessageProcessor,
  emitModelRoutePart,
  emitModelUsagePart,
  modelRoutePartData,
} from "./model-usage.ts";
import {
  aiDecideSessionOf,
  buildModel,
  modelCaller,
  type ModelRoute,
  resolveModelRoute,
} from "./model.ts";
import {
  buildResponsesProviderOptionsProcessor,
  providerHistoryCompatProcessor,
  stripStaleChartsProcessor,
  toolImageProcessor,
} from "./processors.ts";
import {
  MASTRA_DELEGATION_CALL_KEY,
  MASTRA_APPLICATION_USER_KEY,
  MASTRA_ORIGIN_KEY,
} from "./request-context.ts";
import {
  MASTRA_AI_DECIDE_REASONING_EFFORT_KEY,
  MASTRA_AI_DECIDE_SESSION_KEY,
  MASTRA_AI_DECIDE_UPGRADE_KEY,
  MASTRA_MODEL_ROUTE_KEY,
  MASTRA_MODEL_ROUTING_INPUT_KEY,
  MASTRA_RESOLVED_MODEL_KEY,
} from "./serving.ts";
import { TYPOGRAPHY_RULE } from "./style.ts";
import { buildSummarizeTool } from "./summarize.ts";
import { buildTraceMessageProcessor } from "./trace-message.ts";

const codeModeLogger = log.logger("mastra/code-mode");

/** Mastra's default Code Mode tool name. */
const CODE_MODE_TOOL_ID = "execute_typescript";

/** Prefix Mastra gives every workspace tool. */
const WORKSPACE_FILE_TOOL_PREFIX = `${WORKSPACE_TOOLS_PREFIX}_`;

interface ResolvedCodeModeConfig extends Readonly<
  Pick<MastraCodeModeConfig, "id" | "timeout" | "direct">
> {
  readonly provider: CodeModeProvider;
  readonly transport: CodeModeTransport;
}

/**
 * Tool record accepted by every Mastra `Agent.tools` field and by the
 * `tools(plugins)` callback on {@link MastraAgentDefinition}.
 *
 * Alias of Mastra's `ToolsInput`, so it already accepts:
 *
 * - Mastra tools built with {@link createTool} (or `new Tool(...)`)
 * - Mastra tools built with the AppKit-shaped {@link tool} wrapper
 *   below
 * - Vercel AI SDK tools (`tool({ ... })` from `ai`)
 * - Provider-defined tools (e.g. `openai.tools.webSearch(...)`)
 *
 * Existing tool libraries drop in as-is - nothing in this package
 * forces a rebuild.
 */
export type MastraTools = ToolsInput;

/**
 * AppKit-shaped tool factory. Lets users mix-and-match tools across
 * AppKit's `agents` plugin and `mastra` with a single import:
 *
 * ```ts
 * import { tool } from "@dbx-tools/appkit-mastra";
 * import { z } from "zod";
 *
 * get_weather: tool({
 *   description: "Weather",
 *   schema: z.object({ city: z.string() }),
 *   execute: async ({ city }) => `Sunny in ${city}`,
 * }),
 * ```
 *
 * Maps onto Mastra's `createTool`:
 *
 * - `description` -> `description` (required)
 * - `schema` -> `inputSchema` (optional)
 * - `execute(input)` -> `execute(input, ctx)` - Mastra already calls
 *   the first arg with the parsed inputs, so the body shape is
 *   identical. The Mastra `context` arg is forwarded as the second
 *   parameter when the caller declares it.
 * - `id`: optional. Defaults to a stable identifier derived from
 *   `description` (slugified, with a short hash suffix for
 *   uniqueness). Pass an explicit `id` when you need a stable string
 *   for tracing or MCP exposure.
 *
 * Reach for {@link createTool} when you need Mastra-only fields
 * (`outputSchema`, `suspendSchema`, `requireApproval`, `mcp`, etc.).
 */
export function tool(opts: AppKitToolOptions): Tool {
  const id = opts.id ?? deriveToolId(opts.description);
  return createTool({
    id,
    description: opts.description,
    ...(opts.schema ? { inputSchema: opts.schema as never } : {}),
    execute: opts.execute as never,
  });
}

/**
 * Input shape for the AppKit-style {@link tool} factory. A trimmed
 * subset of Mastra's `createTool` options that mirrors the
 * `@databricks/appkit/beta` `tool({ description, schema, execute })`
 * signature.
 *
 * Generics are intentionally absent - inference flows through the
 * caller's `schema` (typically a Zod object), and the `execute` body
 * destructures naturally from that. Reach for {@link createTool} when
 * you need the fully-typed input/output schemas wired explicitly.
 */
export interface AppKitToolOptions {
  /** Optional stable identifier; auto-derived from `description` when omitted. */
  id?: string;
  /** Human-readable description shown to the model. Required. */
  description: string;
  /**
   * Optional input schema (any Standard Schema instance, e.g. Zod).
   * Maps to Mastra's `inputSchema`; passed through to the model
   * verbatim.
   */
  schema?: unknown;
  /**
   * Execute body. First arg is the parsed input (typed off `schema`
   * when supplied), second arg is the full Mastra execution context
   * (request context, abort signal, mastra instance) if you need it.
   */
  execute: (input: any, context?: unknown) => unknown;
}

/**
 * Build a deterministic Mastra tool id from a description.
 * Delegates to {@link string.toUniqueSlug}: slug + always-on
 * 6-char FNV-1a base-32 suffix so two tools with the same leading
 * words don't collide in traces. Stable across runs.
 */
function deriveToolId(description: string): string {
  return toUniqueSlug(description, { fallbackPrefix: "tool" });
}

/**
 * Identity helper that brands a definition as a Mastra agent. Mirrors
 * AppKit's `createAgent(def)` so the registration shape matches:
 *
 * ```ts
 * const support = createAgent({
 *   instructions: "...",
 *   model: "databricks-claude-sonnet-4-6",
 *   tools(plugins) { return { ... }; },
 * });
 * ```
 *
 * Adds the package's default workspace when the definition omits one. That
 * workspace carries Databricks skill mounts while command execution stays
 * disabled until a sandbox is selected explicitly. An explicit workspace
 * remains the caller's complete override.
 */
export function createAgent<
  TRequestContext extends Record<string, unknown> | unknown = unknown,
  TDefinition extends MastraAgentDefinition<TRequestContext> =
    MastraAgentDefinition<TRequestContext>,
>(def: TDefinition): TDefinition {
  if (def.workspace) return { ...def };
  const workspace = databricksWorkspace();
  markDefaultWorkspace(workspace);
  return { ...def, workspace };
}

/**
 * Brand for a {@link Workspace} that `createAgent` built with no caller
 * options, so {@link buildAgents} may rebuild it with startup-provisioned
 * `extraSkillMounts` (a caller-supplied workspace is never touched).
 */
const defaultWorkspaces = new WeakSet<Workspace>();

/** Brand `workspace` as the auto-created default. */
function markDefaultWorkspace(workspace: Workspace): void {
  defaultWorkspaces.add(workspace);
}

/** Whether `workspace` was auto-created by {@link createAgent}. */
function isDefaultWorkspace(workspace: Workspace | undefined): boolean {
  return workspace !== undefined && defaultWorkspaces.has(workspace);
}

/**
 * Filter / rename options accepted by every plugin's `.toolkit()`
 * method, directly sourced from AppKit's public beta contract.
 */
export type ToolkitOptions = AppKitToolkitOptions;

/**
 * Toolkit provider shape every entry in the {@link MastraPlugins} map
 * exposes. Identical to AppKit's `PluginToolkitProvider` - any AppKit
 * plugin that implements the standard `ToolProvider` interface
 * (`getAgentTools` + `executeAgentTool` + `toolkit`) is reachable
 * through this surface automatically.
 */
export interface MastraPluginToolkitProvider {
  /**
   * Returns a Mastra-shaped tools record adapted from the plugin's
   * agent tools. Each tool dispatches back through the plugin's
   * `executeAgentTool` so OBO auth and telemetry spans stay intact.
   */
  toolkit(opts?: ToolkitOptions): MastraTools | Promise<MastraTools>;
}

/**
 * Plugin map handed to the function form of
 * {@link MastraAgentDefinition.tools}. Mirrors AppKit's `Plugins`
 * type exactly: a string-keyed record where every value exposes
 * `.toolkit(opts)`.
 *
 * Implemented as a runtime Proxy that auto-discovers any registered
 * AppKit plugin implementing the standard `ToolProvider` interface
 * (`analytics`, `files`, `lakebase`, `genie`, plus any third-party
 * plugin that does the same). Unknown names resolve to `undefined`
 * at runtime, so guard with `?.` and `?? {}` when spreading from a
 * plugin that may not be registered in every environment.
 *
 * @example
 * ```ts
 * createAgent({
 *   instructions: "...",
 *   async tools(plugins) {
 *     return {
 *       ...(await plugins.analytics.toolkit()),
 *       ...(await plugins.files.toolkit({ only: ["uploads.read"] })),
 *       get_weather: tool({
 *         description: "Weather",
 *         schema: z.object({ city: z.string() }),
 *         execute: async ({ city }) => `Sunny in ${city}`,
 *       }),
 *     };
 *   },
 * });
 * ```
 */
export type MastraPlugins = Record<string, MastraPluginToolkitProvider>;

/** Function form of {@link MastraAgentDefinition.tools}. */
export type MastraAgentTools<TRequestContext extends Record<string, unknown> | unknown = unknown> =
  NonNullable<AgentConfig<string, ToolsInput, undefined, TRequestContext>["tools"]>;

/** One-time plugin-aware setup callback for static or Mastra-native dynamic tools. */
export type MastraToolsFn<TRequestContext extends Record<string, unknown> | unknown = unknown> = (
  plugins: MastraPlugins,
) => MastraAgentTools<TRequestContext> | Promise<MastraAgentTools<TRequestContext>>;

/** Function form of {@link MastraAgentDefinition.workspace}; `undefined` disables it for this agent. */
export type MastraAgentWorkspaceResolver = () => Workspace | undefined;

/** What a completion check may use on behalf of the run's caller. */
export interface CompletionCheckContext {
  /** The agent's MCP tools, scoped to this caller. */
  tools(): Promise<MastraTools>;
  /**
   * Model for a reviewing agent, which uses the first id and moves to a later one when it is
   * limited or fails. Give the reviewer one self-contained prompt.
   */
  models(...modelIds: string[]): Promise<ModelWithRetries[]>;
}

/** One tool a delegated agent ran, as Mastra reports it to the calling agent. */
export type DelegatedToolResult = NonNullable<
  DelegationCompleteContext["result"]["subAgentToolResults"]
>[number];

/**
 * A code-defined Mastra agent. Mirrors the shape AppKit's `agents`
 * plugin uses for `AgentDefinition`. The registry key under
 * `config.agents` is the `agentId` the client streams against; `name`
 * is purely informational (defaults to the key).
 */
export interface MastraAgentDefinition<
  TRequestContext extends Record<string, unknown> | unknown = unknown,
> {
  /** Display name used as `Agent.name`. Defaults to the registry key. */
  name?: string;
  /** Optional long-form description; surfaced as `Agent.description`. */
  description?: string;
  /** Static or request-context-aware system instructions. */
  instructions: AgentConfig<string, ToolsInput, undefined, TRequestContext>["instructions"];
  /** Native Mastra schema that validates and types application request context. */
  requestContextSchema?: AgentConfig<
    string,
    ToolsInput,
    undefined,
    TRequestContext
  >["requestContextSchema"];
  /**
   * Mastra-native per-call approval gate for this agent's tools. Supports an
   * async Classifier-backed function; tool-level approval remains authoritative.
   */
  requireToolApproval?: AgentExecutionOptions["requireToolApproval"];
  /**
   * Per-agent model override.
   *
   * - `undefined` (default): falls back to the workspace
   *   `/serving-endpoints` resolver that {@link buildModel} configures
   *   from the per-request `WorkspaceClient`.
   * - `string`: shorthand for "use the default resolver but swap the
   *   `modelId`" (e.g. `"databricks-meta-llama-3-3-70b-instruct"`).
   * - `string[]`: the first model, then the ones a run moves to when it is rate
   *   limited, cooling down or still failing after its retries.
   * - Any other Mastra `DynamicArgument<MastraModelConfig>`: passed
   *   straight through to `Agent.model`. Use this when you need full
   *   control over auth or providerId.
   */
  model?:
    | AgentConfig<string, ToolsInput, undefined, TRequestContext>["model"]
    | string
    | readonly string[];
  /** Set to `false` to keep `model` when a request, or a delegating agent's request, picks another. */
  modelOverride?: false;
  /**
   * Per-agent tool record. Either a plain map or a callback that receives the
   * typed {@link MastraPlugins} sibling-plugin index. The callback runs exactly
   * once at agent setup and may return a map or Mastra's native request-context
   * resolver.
   */
  tools?: MastraTools | MastraToolsFn<TRequestContext>;
  /** Inherit plugin-level built-in, skill, and ambient tools. Defaults to true. */
  ambientTools?: boolean;
  /** Per-agent Code Mode override. `false` disables inherited plugin Code Mode. */
  codeMode?: MastraPluginConfig["codeMode"];
  /**
   * MCP services this agent uses, by plugin name. Defaults to every registered service
   * for an agent with ambient tools and none for an agent without them.
   */
  mcpServers?: readonly string[];
  /** Native defaults for the agent's run. */
  defaultOptions?: Pick<AgentExecutionOptions, "maxSteps" | "maxProcessorRetries" | "delegation">;
  /** Native completion checks, built once per run with access to what this caller may use. */
  isTaskComplete?: (run: CompletionCheckContext) => AgentExecutionOptions["isTaskComplete"];
  /** Replace inline images with caller-scoped file references in model prompts. */
  attachmentReferences?: boolean;
  /** Mastra-native error processors. Mastra adds its stability defaults by processor id. */
  errorProcessors?: AgentConfig["errorProcessors"];
  /** Registry ids of agents this one delegates to through Mastra's native subagents. */
  agents?: readonly string[];
  /**
   * Describe work a delegated run of this agent saved before it failed, from the tools it
   * ran. The calling agent receives the text with the failure, so it can still pass it on.
   */
  savedWork?: (toolResults: readonly DelegatedToolResult[]) => string | undefined;
  /** Per-agent durable background-turn override. Defaults to the plugin setting. */
  backgroundTurns?: boolean;
  /**
   * Per-agent semantic recall (PgVector) override. Cascades from
   * `config.memory`; the agent value wins when set.
   *
   * - `undefined` (default): inherit `config.memory`. When that's
   *   enabled, the agent **shares the plugin-level singleton `PgVector`
   *   instance** (cross-agent semantic recall across the same index).
   * - `false`: disable semantic recall for this agent only.
   * - `true`: enable using the shared singleton (same as default when
   *   plugin memory is enabled; useful to opt in when plugin disabled).
   * - {@link MastraMemoryConfig} object: dedicated `PgVector` for this
   *   agent (private recall index). Bypasses the shared singleton.
   */
  memory?: boolean | MastraMemoryConfigOverride;
  /**
   * Per-agent thread/message storage (`PostgresStore`) override.
   * Cascades from `config.storage`; the agent value wins when set.
   *
   * - `undefined` (default): inherit `config.storage`. When that's
   *   enabled, the agent gets its **own per-agent `PostgresStore`**
   *   keyed by {@link agentStorageSchemaName} so threads and
   *   messages stay isolated between agents in the same database.
   * - `false`: disable storage for this agent only (purely in-memory).
   * - `true`: enable with the per-agent default schema.
   * - {@link MastraStorageConfigOverride} object: dedicated
   *   `PostgresStore` config (custom schema, connection, etc.).
   */
  storage?: boolean | MastraStorageConfigOverride;
  /**
   * Mastra {@link Workspace} for this agent (filesystem, sandbox, or other
   * providers). Assistant skills from Databricks workspace paths are wired
   * via {@link databricksWorkspace}.
   */
  workspace?: Workspace | MastraAgentWorkspaceResolver;
}

/** Type-erased registry member; each definition retains typing at `createAgent`. */
export type AnyMastraAgentDefinition = MastraAgentDefinition<any>;

/**
 * Distributive `Omit` so unions in `PostgresStoreConfig` /
 * `PgVectorConfig` keep their discriminants after the override types
 * strip `id`. The built-in `Omit` collapses unions to one shape with
 * common fields only, which loses the connection-style discriminants.
 */
type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never;

/**
 * `PostgresStoreConfig` minus `id` - per-agent overrides accept any
 * Mastra-supported storage shape. `id` is filled in automatically
 * from the agent registry key so traces stay stable.
 */
export type MastraStorageConfigOverride = DistributiveOmit<PostgresStoreConfig, "id"> & {
  id?: string;
};

/**
 * `PgVectorConfig` minus `id` - per-agent overrides accept any
 * Mastra-supported vector shape. `id` is filled in automatically
 * from the agent registry key.
 */
export type MastraMemoryConfigOverride = DistributiveOmit<PgVectorConfig, "id"> & {
  id?: string;
};

/** How an agent's unpinned model is resolved. */
export type AgentDefaultModel =
  { kind: "auto" } | { kind: "configured"; model: string } | { kind: "dynamic" };

/** Output of {@link buildAgents}: resolved agents plus the default id. */
export interface BuiltAgents {
  agents: Record<string, Agent>;
  defaultAgentId: string;
  /**
   * Default model intent per agent id. An unconfigured agent is `"auto"` and
   * resolves the highest-ranked live endpoint; a string is `"configured"`; a
   * custom function is `"dynamic"`. Consumed by the plugin's
   * `GET /default-model` route.
   */
  defaultModels: Record<string, AgentDefaultModel>;
  /**
   * Ambient tools shared across every agent (the built-in system tools
   * spread with `config.tools`). Registered once on the Mastra instance so
   * the HTTP and MCP tool surfaces use the same definitions as the agents.
   */
  ambientTools: MastraTools;
  /** Close native MCP clients when the owning Mastra application shuts down. */
  disconnectMcpClients: () => Promise<void>;
}

/** Builds one optional output processor for a registered Mastra agent. */
export type MastraOutputProcessorFactory = (agentId: string) => OutputProcessor | undefined;

/** Fallback agent id used when `config.agents` is omitted entirely. */
export const FALLBACK_AGENT_ID = "default";

/**
 * Default initial per-turn step budget applied to every registered agent
 * when {@link MastraPluginConfig.agentMaxSteps} is unset. Sized to
 * fit a decomposed Genie turn (grounding + several `ask_genie`
 * calls + `prepare_chart` per dataset + the final-text reply) with
 * headroom for the model to chain a couple of follow-ups before
 * answering - well above Mastra's own `agent.generate` default of
 * 5, which would cut multi-step orchestration off mid-loop.
 */
export const DEFAULT_AGENT_MAX_STEPS = 25;

/** Native replay retention for on-demand Raw Events downloads after a turn settles. */
const DURABLE_EVENT_REPLAY_MS = 5 * 60_000;

/**
 * Whether the chat client may rely on background-turn reconnect and abort.
 * True only when every registered agent is durable, so a client never
 * reconnects to a run that a plain agent cannot serve. No agents means false.
 */
export function backgroundTurnsAvailable(agents: Readonly<Record<string, unknown>>): boolean {
  const values = Object.values(agents);
  return values.length > 0 && values.every((agent) => isDurableAgent(agent));
}

const FALLBACK_AGENT_INSTRUCTIONS = `You are a data analyst. The user will ask questions about
business metrics and may share personal preferences you should remember across turns.

Rules:

1. Quote numbers exactly. Never invent data.
2. When the user states a preference or durable fact about themselves
   ("I'm in EU so use EUR", "always show me the SQL"), acknowledge that
   you will remember it.
3. If you don't have enough information to answer, ask a clarifying
   question instead of guessing.`;

/** Tool-call guidance appended to every registered agent. */
export const DEFAULT_TOOL_WORKFLOW_INSTRUCTIONS = [
  "Tool workflow:",
  "When the active model supports it, call multiple tools in the same turn when their inputs are independent, including multiple calls to the same tool.",
  "Keep calls sequential when a later input depends on an earlier result or when calls mutate the same resource.",
].join("\n");

/** Standard Skills extension guidance appended when native MCP providers are available. */
export const MCP_SKILL_ROUTING_INSTRUCTIONS = [
  "MCP provider guidance:",
  "When a connected MCP provider may own instructions for the requested work, load and call mcp_list_skills before using provider tools.",
  "Choose a relevant skill from its provider metadata, then call mcp_read_skill for the entrypoint and only the supporting files needed for the task.",
  "Use these standard Skills extension tools instead of provider-specific list, get, or read compatibility aliases. Skill reads provide guidance only and do not authorize writes.",
].join("\n");

/** Hybrid routing guidance appended after Mastra's generated Code Mode contract. */
export const CODE_MODE_ROUTING_INSTRUCTIONS = [
  "Tool routing:",
  "Use search_tools to find relevant tools only when the request needs external capabilities.",
  "Deferred discovery withholds execute_typescript too. Before the first Code Mode call, load execute_typescript by its exact name with load_tool and wait for the successful load result.",
  "Do not call execute_typescript before that load step, even though the Code Mode contract describes it and its external_* declarations.",
  "The native catalog lists available tool names and short descriptions. Call load_tool with an exact catalog toolName or toolNames array to load only the tools you need; keyword search returns suggestions, not executable schemas.",
  "The external_* function declarations above exist only inside execute_typescript code. They are not direct tool names or load_tool aliases. For direct calls, load the exact catalog name with load_tool, wait for a successful load, then call that exact name without adding a prefix.",
  "The native tool catalog lists available names; search for an exact catalog name when a broad query misses it. A top-ranked search result list is not the complete capability list.",
  "Never use execute_typescript merely to wrap a single tool call. Call that tool directly, including generation, search, open, read, and export tools.",
  "Call independent loaded tools directly in parallel when their results do not require code-side transformation.",
  "Keep dependent calls as direct sequential tool calls when code-side transformation is unnecessary.",
  "Use execute_typescript when the user explicitly requests Code Mode or when code is useful for loops, filtering, joins, random selection, aggregation, arithmetic, dynamic fan-out, or keeping substantial intermediate results out of model context.",
  "A single await, return, argument construction, or try/catch around one tool call is not a reason to use Code Mode.",
  "Streaming tools are intentionally unavailable inside Code Mode. Call them directly so they retain their native progress events and execution lifecycle; do not try to reach them through generated stubs.",
  "Approval-gated tools are intentionally direct-only so native human approval cannot be bypassed. Load their exact names and call them directly; they have no external_* declarations and cannot run inside execute_typescript.",
  "Tools with declarations too large for the Code Mode instruction budget are intentionally direct-only. Load their exact names and call them directly instead of looking for external_* stubs.",
].join("\n");

/** Routing guidance for an agent whose other tools exist only inside Code Mode. */
function codeModeOnlyInstructions(directTools: readonly string[]): string {
  return [
    "Tool routing:",
    "Every external_* function exists only inside execute_typescript.",
    "Do as much as possible in each program: loop over items, and carry one result into the next call.",
    ...(directTools.length > 0
      ? [`Call these yourself, not from code: ${directTools.join(", ")}.`]
      : []),
  ].join("\n");
}

/**
 * Style guardrails appended to every agent's `instructions` to curb
 * common LLM-isms (em dashes, emojis, sycophantic openers, excessive
 * hedging, throwaway closers). Appended rather than prepended so the
 * agent's role/context comes first; the model's recency bias then
 * helps the style rules dominate the response surface.
 *
 * Override globally via {@link MastraPluginConfig.styleInstructions}
 * (pass `false` to disable entirely, or a string to replace).
 */
export const DEFAULT_STYLE_INSTRUCTIONS = [
  "Output style:",
  "",
  "Use markdown formatting, including headings, lists, and code blocks.",
  "Avoid lists and headers for short replies.",
  "Plain prose.",
  TYPOGRAPHY_RULE,
  "Skip openers like 'Great question', 'Absolutely', and 'I'd be happy to help'.",
  "Skip closers like 'Let me know if you have any questions'.",
  "Skip self-disclaimers like 'I should mention' and 'It's important to note'.",
  "Answer directly.",
  "Do not include a preamble before the actual answer.",
  "Use lists and headers only when they clarify a multi-part answer.",
].join("\n");

/**
 * Resolve the style block to append to every agent's instructions.
 * Returns `null` when the caller opted out (`styleInstructions: false`).
 */
function resolveStyleInstructions(config: MastraPluginConfig): string | null {
  if (config.styleInstructions === false) return null;
  if (typeof config.styleInstructions === "string") {
    return config.styleInstructions;
  }

  return DEFAULT_STYLE_INSTRUCTIONS;
}

/** Append shared workflow and style blocks without narrowing Mastra's instruction shapes. */
function appendDefaultInstructions(
  instructions: AgentInstructions,
  style: string | null,
  mcpSkills: boolean,
): AgentInstructions {
  const workflow = mcpSkills
    ? `${DEFAULT_TOOL_WORKFLOW_INSTRUCTIONS}\n\n${MCP_SKILL_ROUTING_INSTRUCTIONS}`
    : DEFAULT_TOOL_WORKFLOW_INSTRUCTIONS;
  return appendInstructionBlock(instructions, style ? `${workflow}\n\n${style}` : workflow);
}

/**
 * Compose static or request-context-aware instructions with shared workflow
 * and style guidance while preserving Mastra's native generic inference.
 */
function composeInstructions<TRequestContext extends Record<string, unknown> | unknown>(
  agentId: string,
  agentInstructions: AgentConfig<string, ToolsInput, undefined, TRequestContext>["instructions"],
  style: string | null,
  resolveCodeMode?: CodeModeResolver<TRequestContext>,
  mcpSkills = false,
  directTools?: readonly string[],
): AgentConfig<string, ToolsInput, undefined, TRequestContext>["instructions"] {
  const append = (instructions: AgentInstructions, codeModeInstructions?: string) => {
    const composed = appendDefaultInstructions(instructions, style, mcpSkills);
    return codeModeInstructions
      ? appendInstructionBlock(
          composed,
          `${codeModeInstructions}\n\n${
            directTools ? codeModeOnlyInstructions(directTools) : CODE_MODE_ROUTING_INSTRUCTIONS
          }`,
        )
      : composed;
  };
  if (typeof agentInstructions !== "function" && !resolveCodeMode) {
    return append(agentInstructions) as AgentConfig<
      string,
      ToolsInput,
      undefined,
      TRequestContext
    >["instructions"];
  }
  return ((args) =>
    withMastraSpan(
      "mastra.agent.resolve_instructions",
      { "appkit.mastra.agent.id": agentId },
      async () => {
        const [instructions, codeMode] = await Promise.all([
          typeof agentInstructions === "function"
            ? withMastraSpan(
                "mastra.agent.resolve_user_instructions",
                { "appkit.mastra.agent.id": agentId },
                async () => agentInstructions(args),
              )
            : agentInstructions,
          resolveCodeMode?.(args),
        ]);
        return append(instructions, codeMode?.instructions);
      },
    )) as AgentConfig<string, ToolsInput, undefined, TRequestContext>["instructions"];
}

/** Append one system instruction block while preserving Mastra's accepted shapes. */
function appendInstructionBlock(instructions: AgentInstructions, block: string): AgentInstructions {
  if (typeof instructions === "string") return `${instructions.trimEnd()}\n\n${block}`;
  if (Array.isArray(instructions)) {
    if (instructions.every((instruction) => typeof instruction === "string")) {
      return [...instructions, block] as AgentInstructions;
    }
    return [...instructions, { role: "system", content: block }] as AgentInstructions;
  }
  return [instructions, { role: "system", content: block }] as AgentInstructions;
}

/** Normalize the public Code Mode shorthand into one startup configuration. */
function normalizeCodeModeConfig(
  codeMode: MastraPluginConfig["codeMode"],
): MastraCodeModeConfig | undefined {
  if (codeMode === undefined || codeMode === false) return undefined;
  return typeof codeMode === "string" ? { transport: codeMode } : codeMode;
}

/** Resolve the configured optional transport once during plugin startup. */
async function resolveCodeModeConfig(
  codeMode: MastraPluginConfig["codeMode"],
): Promise<ResolvedCodeModeConfig | undefined> {
  const config = normalizeCodeModeConfig(codeMode);
  if (!config) return undefined;
  let resolved: Awaited<ReturnType<typeof resolveCodeModeTransport>>;
  try {
    resolved = await resolveCodeModeTransport(config.transport, { logger: codeModeLogger });
  } catch (caught) {
    if (caught instanceof CodeModeTransportError) {
      throw new ConfigurationError(`mastra: ${caught.message}`, { cause: caught });
    }
    throw caught;
  }
  return resolved
    ? { ...resolved, id: config.id, timeout: config.timeout, direct: config.direct }
    : undefined;
}

type MastraToolsResolver<TRequestContext extends Record<string, unknown> | unknown = unknown> =
  Extract<MastraAgentTools<TRequestContext>, (...args: never[]) => unknown>;

type MastraToolsResolverArgs<TRequestContext extends Record<string, unknown> | unknown = unknown> =
  Parameters<MastraToolsResolver<TRequestContext>>[0];

type CodeModeResolver<TRequestContext extends Record<string, unknown> | unknown = unknown> = (
  args: MastraToolsResolverArgs<TRequestContext>,
  resolvedTools?: MastraTools,
) => Promise<ReturnType<typeof createCodeMode> | undefined>;

async function resolveMastraTools<
  TRequestContext extends Record<string, unknown> | unknown = unknown,
>(
  tools: MastraAgentTools<TRequestContext>,
  args: MastraToolsResolverArgs<TRequestContext>,
): Promise<MastraTools> {
  return typeof tools === "function" ? tools(args) : tools;
}

/**
 * Tell each delegated run which call started it, and give it its own step budget. The calling
 * model fills in `maxSteps` as a guess, and a low one ends the run with its work unfinished.
 * A failed run still reports what its agent saved. The calling agent's system prompt stays out of
 * the shared conversation, because it names tools and rules the delegated agent does not have.
 * The agent's own delegation hooks still apply.
 */
function trackedDelegation(
  delegation: AgentExecutionOptions["delegation"],
  maxStepsFor: (agentId: string) => Promise<number>,
  savedWorkFor: (agentId: string) => MastraAgentDefinition["savedWork"],
): NonNullable<AgentExecutionOptions["delegation"]> {
  return {
    ...delegation,
    messageFilter: (context) => {
      const messages = context.messages.filter(({ role }) => role !== "system");
      return delegation?.messageFilter?.({ ...context, messages }) ?? messages;
    },
    onDelegationComplete: async (context) => {
      const result = await delegation?.onDelegationComplete?.(context);
      if (context.success) return result;
      const saved = savedWorkFor(context.primitiveId)?.(context.result.subAgentToolResults ?? []);
      // Mastra uses `resultText` as the failure message the calling agent reads.
      return saved
        ? { ...result, resultText: `${toError(context.error).message}\n${saved}` }
        : result;
    },
    onDelegationStart: async (context) => {
      const { requestContext, prompt, threadId, toolCallId } = context;
      requestContext.set(MASTRA_DELEGATION_CALL_KEY, toolCallId);
      // The copied context describes the calling agent's task and model.
      requestContext.set(MASTRA_MODEL_ROUTING_INPUT_KEY, {
        messages: [{ role: "user", content: prompt }],
      });
      requestContext.delete(MASTRA_MODEL_ROUTE_KEY);
      requestContext.delete(MASTRA_RESOLVED_MODEL_KEY);
      requestContext.delete(MASTRA_AI_DECIDE_REASONING_EFFORT_KEY);
      const session = aiDecideSessionOf(requestContext)?.key ?? threadId;
      if (session) {
        requestContext.set(MASTRA_AI_DECIDE_SESSION_KEY, { key: session, agent: toolCallId });
      }
      const result = await delegation?.onDelegationStart?.(context);
      return { modifiedMaxSteps: await maxStepsFor(context.primitiveId), ...result };
    },
  };
}

function composeMastraTools<TRequestContext extends Record<string, unknown> | unknown = unknown>(
  staticTools: MastraTools,
  configuredTools: MastraAgentTools<TRequestContext>,
): MastraAgentTools<TRequestContext> {
  if (typeof configuredTools !== "function") return { ...staticTools, ...configuredTools };
  return async (args) => ({
    ...staticTools,
    ...(await configuredTools(args)),
  });
}

/** Build request-scoped native Code Mode over executable, non-streaming context tools. */
async function buildCodeMode<TRequestContext extends Record<string, unknown> | unknown>(
  agentId: string,
  config: ResolvedCodeModeConfig,
  tools: MastraTools,
  workspace: Workspace | undefined,
  requestContext: RequestContext<TRequestContext>,
): Promise<ReturnType<typeof createCodeMode> | undefined> {
  const workspaceTools = workspace
    ? await withMastraSpan(
        "mastra.agent.resolve_workspace_tools",
        { "appkit.mastra.agent.id": agentId },
        async () => createWorkspaceTools(workspace, { requestContext, workspace }),
      )
    : {};
  const contextTools = { ...tools, ...workspaceTools };
  const transport = pausableCodeModeTransport(
    config.transport,
    contextTools,
    requestContext as CallerRequestContext,
  );
  const codeMode = createBudgetedCodeMode(contextTools as ToolsInput, transport, {
    ...(config.id !== undefined ? { id: config.id } : {}),
    ...(config.timeout !== undefined ? { timeout: config.timeout } : {}),
    exclude: (tool, name) =>
      config.direct?.includes(name) === true ||
      isApprovalGatedTool(tool) ||
      (typeof tool === "object" &&
        tool !== null &&
        "mcp" in tool &&
        (tool as { mcp?: { _meta?: Record<string, unknown> } }).mcp?._meta?.[
          STREAMING_TOOL_META_KEY
        ] === true),
    logger: codeModeLogger,
    logContext: { agentId },
  });
  if (!codeMode) return undefined;
  if (!("mastra_workspace_read_file" in workspaceTools)) return codeMode;
  return {
    ...codeMode,
    instructions: `${codeMode.instructions}\n\nWorkspace file content note:\nText returned by external_mastra_workspace_read_file starts with one metadata line containing the path and size. Exclude that first line before calculating content character counts, hashes, or other content-only values.`,
  };
}

/** Resolve Code Mode lazily so workspace and dynamic tool policy follow each request. */
function codeModeResolver<TRequestContext extends Record<string, unknown> | unknown>(
  agentId: string,
  config: ResolvedCodeModeConfig | undefined,
  tools: MastraAgentTools<TRequestContext>,
  workspace: Workspace | undefined,
): CodeModeResolver<TRequestContext> | undefined {
  if (!config) return undefined;
  // Keyed by the context object, not stored on it, so a resumed run rebuilds its
  // tools for the resuming request and nothing unserializable is persisted.
  const resolved = new WeakMap<object, ReturnType<typeof buildCodeMode>>();
  return (args, resolvedTools) => {
    const key = args.requestContext as object;
    let pending = resolved.get(key);
    if (!pending) {
      pending = withMastraSpan(
        "mastra.agent.resolve_code_mode",
        { "appkit.mastra.agent.id": agentId },
        async () =>
          buildCodeMode(
            agentId,
            config,
            resolvedTools ?? (await resolveMastraTools(tools, args)),
            workspace,
            args.requestContext,
          ),
      );
      resolved.set(key, pending);
      void pending.catch(() => {
        if (resolved.get(key) === pending) resolved.delete(key);
      });
    }
    return pending;
  };
}

/**
 * Generated description for an agent whose definition omits one. Kept
 * generic (the agent's own name is the only reliable signal at build
 * time) so it reads sensibly as the `ask_<id>` MCP tool's description
 * and in agent metadata.
 */
function defaultAgentDescription(name: string): string {
  return `Conversational AI agent "${name}".`;
}

/**
 * Resolve every entry in `config.agents` into a Mastra `Agent`
 * instance. When `config.agents` is omitted the plugin registers a
 * single built-in `default` analyst so the bare `mastra()` call still
 * yields a working agent.
 *
 * Per-agent tool callbacks are invoked once with a typed
 * {@link MastraPlugins} index built from registered sibling plugins
 * (currently `genie`; extend `MastraPlugins` to surface more).
 *
 * @throws when `config.defaultAgent` is set to an id that isn't in the
 *   resolved registry; this is a wiring bug, not a runtime condition.
 */
export async function buildAgents(opts: {
  config: MastraPluginConfig;
  context: PluginContextLike | undefined;
  memoryBuilder?: MemoryBuilder;
  outputProcessorFactories?: readonly MastraOutputProcessorFactory[];
  log: Logger;
  /**
   * Local skill filesystems mounted into every auto-created default workspace.
   * Skill activation comes from {@link standardSkills}, not workspace search.
   */
  extraSkillMounts?: DatabricksWorkspaceOptions["extraSkillMounts"];
  /** Fast in-memory skills passed through Mastra's standard agent skill tools. */
  standardSkills?: readonly InlineSkill[];
  /** Standard skill names omitted from slower Databricks workspace search. */
  excludedWorkspaceSkillNames?: readonly string[];
}): Promise<BuiltAgents> {
  const {
    config,
    context,
    memoryBuilder,
    outputProcessorFactories = [],
    log,
    extraSkillMounts,
    standardSkills = [],
    excludedWorkspaceSkillNames = [],
  } = opts;
  const codeModeConfig = await resolveCodeModeConfig(config.codeMode);
  const definitions = resolveDefinitions(config);
  const maxStepsOf = (definition: AnyMastraAgentDefinition | undefined): number =>
    definition?.defaultOptions?.maxSteps ?? config.agentMaxSteps ?? DEFAULT_AGENT_MAX_STEPS;
  const ids = Object.keys(definitions);
  const defaultAgentId = config.defaultAgent ?? ids[0] ?? FALLBACK_AGENT_ID;

  const plugins = buildPluginsMap(config, context);
  const genieOneTools = buildGenieOneTools(config.genieOne);
  // System-default ambient tools every agent gets out of the box:
  // `render_data` for inline visualizations and `summarize` for
  // offloading text condensing to the fast / small chat tier. The
  // user can shadow either by including a same-named tool in their own
  // `config.tools` or per-agent `tools`. Merge order is
  // `system -> standard skills -> user-ambient -> per-agent`, last write wins.
  const followUps = resolveFollowUpSuggestionsConfig(config.followUpSuggestions);
  const followUpProcessor = buildFollowUpSuggestionsProcessor(config);
  const systemTools: MastraTools = {
    render_data: buildRenderDataTool(config),
    summarize: buildSummarizeTool(config),
    ...(followUps?.exposeTool && followUps.mode !== "genie"
      ? { suggest_follow_ups: buildSuggestFollowUpsTool(config) }
      : {}),
  };
  let standardSkillTools: MastraTools = {};
  if (standardSkills.length > 0) {
    const processSkills = resolveAgentSkills([...standardSkills]);
    // These skills are immutable startup snapshots. Build their shared BM25
    // catalogue while the app initializes so no chat session pays the first
    // parse/index cost. Workspace-file skills retain their separate dynamic,
    // non-blocking refresh path below.
    await processSkills.list();
    const { skill_search, skill_read, ...requiredSkillTools } = createSkillTools(processSkills);
    standardSkillTools = {
      ...requiredSkillTools,
      ...(config.skillTools?.search === false ? {} : { skill_search }),
      ...(config.skillTools?.read === false ? {} : { skill_read }),
    };
  }
  const inheritedPluginTools: MastraTools = {};
  const mcpRegistries = new Map<string, ReturnType<typeof registerMCP>>();
  for (const plugin of context?.getPlugins().values() ?? []) {
    const provider = plugin as ContextualToolProvider;
    if (typeof provider.toolkit !== "function" || typeof provider.executeAgentTool !== "function") {
      continue;
    }
    const entries = await provider.toolkit();
    const inherited = Object.fromEntries(
      Object.entries(entries).filter(([, entry]) => entry.autoInheritable === true),
    );
    Object.assign(
      inheritedPluginTools,
      toolkitEntriesToMastraTools(
        inherited,
        provider,
        callerPolicy(resolveIdentityMode(config.genieIdentity)),
      ),
    );
  }
  const ambientTools = {
    ...inheritedPluginTools,
    ...systemTools,
    ...standardSkillTools,
    ...(config.tools ?? {}),
  };
  const style = resolveStyleInstructions(config);
  // Apply provider-aware reasoning defaults and compatibility guards before
  // filtering large or turn-scoped values from replayed history.
  const inputProcessors = [
    buildResponsesProviderOptionsProcessor(config.sendReasoning !== false),
    providerHistoryCompatProcessor,
    toolImageProcessor,
    // `render_data` can carry hundreds of inline rows. Keep the complete call
    // in Memory and the UI transcript, but use Mastra's native prompt-stage
    // filter to omit prior calls/results from later model requests. Current
    // turn calls remain available to the agent loop.
    new ToolCallFilter({ exclude: ["render_data"] }),
    ...(config.stripStaleCharts === false ? [] : [stripStaleChartsProcessor]),
  ];
  const agents: Record<string, Agent> = {};
  const defaultModels: Record<string, AgentDefaultModel> = {};
  const approvalGatedByAgent: Array<{ agentId: string; toolIds: string[] }> = [];

  for (const [id, def] of Object.entries(definitions)) {
    const configuredTools = await resolveUserTools(def.tools, plugins);
    const staticTools = def.ambientTools === false ? {} : ambientTools;
    const explicitTools = composeMastraTools(staticTools, configuredTools);
    const servers = def.mcpServers ?? (def.ambientTools === false ? [] : undefined);
    const scope = JSON.stringify(servers ?? null);
    const nativeMcpTools = mcpRegistries.get(scope) ?? registerMCP(context, servers);
    mcpRegistries.set(scope, nativeMcpTools);
    const usesMcp = nativeMcpTools.available;
    const requestGenieTools =
      def.ambientTools !== false && typeof genieOneTools === "function" ? genieOneTools : undefined;
    const tools: MastraAgentTools =
      requestGenieTools || usesMcp
        ? async (args) => ({
            ...(usesMcp ? await nativeMcpTools.resolve(args.requestContext) : {}),
            ...(await requestGenieTools?.(args)),
            ...(await resolveMastraTools(explicitTools, args)),
          })
        : explicitTools;
    const staticApprovalTools =
      typeof configuredTools === "function" ? staticTools : { ...staticTools, ...configuredTools };
    let workspace = resolveAgentWorkspace(def.workspace);
    let skillSearchWorkspace = workspace;
    if ((def.workspace === undefined && !workspace) || isDefaultWorkspace(workspace)) {
      const workspaceOptions: DatabricksWorkspaceOptions = {
        extraSkillMounts,
        excludeSkillNames: excludedWorkspaceSkillNames,
        fallbackToTmp: config.workspaceFallbackToTmp,
        ...(config.workspaceTools !== undefined ? { tools: config.workspaceTools } : {}),
        pluginContext: context,
        sandbox: config.sandbox,
      };
      skillSearchWorkspace =
        config.workspaceSkills === false ? undefined : databricksWorkspace(workspaceOptions);
      workspace = databricksWorkspace({ ...workspaceOptions, skills: [] });
      markDefaultWorkspace(workspace);
    } else if (workspace) {
      workspace = bindDatabricksWorkspaceContext(workspace, context, excludedWorkspaceSkillNames);
      skillSearchWorkspace = workspace;
    }
    const gated = approvalGatedToolIds(staticApprovalTools);
    if (gated.length > 0) approvalGatedByAgent.push({ agentId: id, toolIds: gated });
    const memory = memoryBuilder?.forAgent(id, def);
    const agentCodeModeConfig =
      def.codeMode === undefined ? codeModeConfig : await resolveCodeModeConfig(def.codeMode);
    const resolveCodeMode = codeModeResolver(id, agentCodeModeConfig, tools, workspace);
    const directTools = agentCodeModeConfig?.direct;
    const toolSearchProcessor =
      resolveCodeMode && !directTools
        ? new ToolSearchProcessor({
            tools: {},
            includeResolvedTools: true,
            injectCatalog: true,
            search: {
              topK: config.toolSearch?.topK ?? DEFAULT_TOOL_SEARCH_RESULTS,
              minScore: config.toolSearch?.minScore ?? 0,
              autoLoad: false,
            },
            filter: ({ toolName }) => toolName !== CREDENTIAL_PAUSE_TOOL_ID,
            storage: "context",
          })
        : undefined;
    const modelUsageProcessor = buildModelUsageMessageProcessor();
    const runModel = resolveRunModel(config, def);
    const pauseTools: MastraTools = runModel.processor
      ? { [CREDENTIAL_PAUSE_TOOL_ID]: credentialPauseTool }
      : {};
    const agent = new Agent({
      id,
      name: def.name ?? id,
      // Always carry a non-empty description: it's surfaced to MCP
      // clients (which reject a description-less agent) and in agent
      // metadata. Fall back to a generated one when the definition
      // omits it.
      description: def.description?.trim() || defaultAgentDescription(def.name ?? id),
      instructions: composeInstructions(
        id,
        def.instructions,
        style,
        resolveCodeMode,
        usesMcp && !directTools,
        directTools,
      ),
      ...(def.requestContextSchema ? { requestContextSchema: def.requestContextSchema } : {}),
      model: runModel.model,
      defaultOptions: async ({ requestContext }) => {
        const budget = await stepBudgetOptions(config, maxStepsOf(def));
        // `budget` already carries the definition's step count; spreading it again would cap the run.
        const { maxSteps: _budgeted, ...definitionOptions } = def.defaultOptions ?? {};
        let lastModel: string | undefined;
        const options: AgentExecutionOptions<undefined> = {
          ...budget,
          hooks: {
            ...(usesMcp ? nativeMcpTools.approvalHooks(requestContext) : {}),
            beforeToolCall: credentialToolHook(agentCodeModeConfig),
          },
          async prepareStep(args) {
            await budget.prepareStep?.(args);
            const route = modelRoutePartData(requestContext, args.runId);
            if (!route || route.model === lastModel || !args.writer) return;
            lastModel = route.model;
            await emitModelRoutePart(requestContext, args.writer, args.runId);
          },
          onFinish: (event, context) =>
            emitModelUsagePart(requestContext, event.totalUsage, context?.writer, event.runId),
          onChunk: (part) => {
            if (part.type !== "tool-error") return;
            log.error("tool execution failed", {
              toolName: part.payload.toolName,
              toolCallId: part.payload.toolCallId,
              error: toError(part.payload.error),
            });
          },
          ...(def.requireToolApproval !== undefined
            ? { requireToolApproval: def.requireToolApproval }
            : {}),
          ...definitionOptions,
          ...(def.agents?.length
            ? {
                delegation: trackedDelegation(
                  def.defaultOptions?.delegation,
                  async (agentId) => {
                    const { maxSteps } = await stepBudgetOptions(
                      config,
                      maxStepsOf(definitions[agentId]),
                    );
                    // Mastra cannot clear the calling model's own guess, so lift it instead.
                    return maxSteps ?? Number.MAX_SAFE_INTEGER;
                  },
                  (agentId) => definitions[agentId]?.savedWork,
                ),
              }
            : {}),
          ...(def.isTaskComplete
            ? {
                isTaskComplete: def.isTaskComplete({
                  tools: () => nativeMcpTools.resolve(requestContext),
                  models: async (...modelIds) => [
                    modelEntry(
                      await buildModel(
                        { ...config, modelOverride: false },
                        new RequestContext(requestContext.entries()),
                        { modelIds },
                      ),
                    ),
                  ],
                }),
              }
            : {}),
        };
        return withRequestMemoryScope(options, memory ? requestContext : undefined);
      },
      tools:
        resolveCodeMode || typeof tools === "function"
          ? (args) =>
              withMastraSpan(
                "mastra.agent.resolve_tools",
                { "appkit.mastra.agent.id": id },
                async () => {
                  const resolvedTools = await resolveMastraTools(tools, args);
                  const codeMode = await resolveCodeMode?.(args, resolvedTools);
                  return {
                    ...(codeMode && directTools
                      ? Object.fromEntries(
                          Object.entries(resolvedTools).filter(([name]) =>
                            directTools.includes(name),
                          ),
                        )
                      : resolvedTools),
                    ...(codeMode ? { [codeMode.tool.id]: codeMode.tool } : {}),
                    ...pauseTools,
                  };
                },
              )
          : { ...tools, ...pauseTools },
      ...(memory ? { memory } : {}),
      ...(workspace ? { workspace } : {}),
      inputProcessors: [
        ...(usesMcp ? [nativeMcpTools.readinessProcessor()] : []),
        ...(runModel.processor ? [runModel.processor] : []),
        modelUsageProcessor,
        ...inputProcessors,
        ...(def.attachmentReferences ? [attachmentReferenceProcessor] : []),
        ...(toolSearchProcessor ? [toolSearchProcessor] : []),
        ...workspaceSkillInputProcessors(skillSearchWorkspace, config),
        ...(runModel.processor
          ? [
              credentialPauseProcessor(
                agentCodeModeConfig ? (agentCodeModeConfig.id ?? CODE_MODE_TOOL_ID) : undefined,
              ),
            ]
          : []),
        aiDecideUpgradeProcessor(config),
      ],
      maxProcessorRetries: AGENT_MAX_PROCESSOR_RETRIES,
      ...withModelFailover(def.errorProcessors, runModel.failover),
      ...(def.agents?.length
        ? { agents: () => Object.fromEntries(def.agents!.map((key) => [key, agents[key]!])) }
        : {}),
      outputProcessors: [
        buildToolPresentationProcessor(log),
        buildTraceMessageProcessor(),
        modelUsageProcessor,
        emptyAnswerRetryProcessor(log),
        ...(followUpProcessor ? [followUpProcessor] : []),
        ...outputProcessorFactories.flatMap((factory) => {
          const processor = factory(id);
          return processor ? [processor] : [];
        }),
      ],
    });
    const backgroundSetting = def.backgroundTurns ?? config.backgroundTurns;
    // Durable execution needs a numeric ceiling even when the agent's stopWhen owns the budget.
    agents[id] =
      backgroundSetting === false
        ? agent
        : (createDurableAgent({
            agent,
            maxSteps: Number.MAX_SAFE_INTEGER,
            cleanupTimeoutMs: DURABLE_EVENT_REPLAY_MS,
          }) as unknown as Agent);
    // Surface the effective default model per agent so operators can
    // see at a glance which endpoint each agent points at without
    // having to fire a request and inspect a trace. The value is the
    // *static* default; per-request overrides (header / query /
    // body) and the workspace-catalogue fuzzy match still apply at
    // call time.
    const defaultModel = describeAgentDefaultModel(config, def);
    defaultModels[id] = defaultModel;
    log.info("agent registered", {
      id,
      name: def.name ?? id,
      defaultModel:
        defaultModel.kind === "configured" ? defaultModel.model : `<${defaultModel.kind}>`,
      tools: [
        ...(typeof tools === "function"
          ? [...Object.keys(staticTools), "<dynamic-tools>"]
          : Object.keys(tools)),
        ...(resolveCodeMode ? ["<dynamic-code-mode>"] : []),
      ],
    });
  }

  for (const [id, def] of Object.entries(definitions)) {
    const unknown = def.agents?.filter((key) => !agents[key]) ?? [];
    if (unknown.length > 0) {
      throw new ConfigurationError(
        `mastra: agent "${id}" delegates to unknown ${unknown.join(", ")}`,
      );
    }
  }

  if (!agents[defaultAgentId]) {
    throw ConfigurationError.resourceNotFound(
      `mastra defaultAgent "${defaultAgentId}"`,
      `Registered agents: ${ids.join(", ") || "none"}.`,
    );
  }

  assertApprovalGatedToolsHaveStorage(approvalGatedByAgent, memoryBuilder);

  log.info("agents ready", { ids, defaultAgentId });
  return {
    agents,
    defaultAgentId,
    defaultModels,
    ambientTools,
    disconnectMcpClients: async () => {
      await Promise.all([...mcpRegistries.values()].map((registry) => registry.shutdown()));
    },
  };
}

function workspaceSkillInputProcessors(
  workspace: Workspace | undefined,
  config: MastraPluginConfig,
): InputProcessor[] {
  if (!workspace || config.workspaceSkills === false) return [];
  const options = typeof config.workspaceSkills === "object" ? config.workspaceSkills : undefined;
  if (!workspace.skills) return [];
  return [
    skillDiscoveryProgressProcessor(workspace),
    new SkillSearchProcessor({
      workspace,
      search: {
        topK: options?.topK ?? 5,
        minScore: options?.minScore ?? 0.1,
      },
      ...(options?.ttlMs !== undefined ? { ttl: options.ttlMs } : {}),
      blockingRefresh: false,
    }),
  ];
}

/**
 * Tool ids on `tools` that are approval-gated (`requireApproval` / `needsApproval`).
 * Keys are used as a fallback when a tool omits an explicit `id`.
 */
export function approvalGatedToolIds(tools: MastraTools): string[] {
  if (!tools || typeof tools !== "object") return [];
  return [
    ...sequence(Object.entries(tools))
      .filter(([, tool]) => isApprovalGatedTool(tool))
      .map(([key, tool]) => toolId(tool, key)),
  ];
}

/**
 * Approval-gated tools suspend the agent loop until a human approves.
 * Mastra persists those suspended runs in Mastra-instance-level storage
 * (`memoryBuilder.instanceStorage()`), not per-agent memory - so boot
 * must fail fast when such a tool is registered without storage.
 */
function assertApprovalGatedToolsHaveStorage(
  gated: Array<{ agentId: string; toolIds: string[] }>,
  memoryBuilder: MemoryBuilder | undefined,
): void {
  if (gated.length === 0) return;
  if (memoryBuilder?.instanceStorage()) return;

  const detail = gated
    .map(({ agentId, toolIds }) => `${agentId}: ${toolIds.join(", ")}`)
    .join("; ");
  throw new ConfigurationError(
    "mastra: approval-gated tools require plugin storage (PostgresStore) to persist suspended runs. " +
      `Affected agents/tools: ${detail}. ` +
      "Register lakebase() before mastra() so storage auto-enables, or pass storage: true explicitly.",
  );
}

/**
 * Describe how an agent resolves its unpinned model:
 *
 *   1. Per-agent `def.model` (string sugar is configured; a function is
 *      dynamic).
 *   2. Plugin-level `config.defaultModel` (same rules).
 *   3. `DATABRICKS_SERVING_ENDPOINT_NAME` env var.
 *   4. Automatic live-catalogue ranking when none is set.
 *
 * Used for the startup `agent registered` log so operators can see
 * `defaultModelFallbacks` remains an operator-pinned candidate list inside the
 * automatic live lookup; it is not advertised as a model until availability is
 * checked.
 */
function describeAgentDefaultModel(
  config: MastraPluginConfig,
  def: AnyMastraAgentDefinition,
): AgentDefaultModel {
  const modelIds = modelIdsOf(def.model ?? config.defaultModel);
  if (!modelIds) return { kind: "dynamic" };
  if (modelIds[0]) return { kind: "configured", model: modelIds[0] };
  const environment = process.env.DATABRICKS_SERVING_ENDPOINT_NAME;
  return environment ? { kind: "configured", model: environment } : { kind: "auto" };
}

/**
 * Normalize `config.agents` into a `Record<id, definition>`. Accepts
 * any of the three shapes documented on
 * {@link MastraPluginConfig.agents}:
 *
 * - Record - returned as-is when non-empty.
 * - Single definition (detected via the required `instructions`
 *   field) - keyed by `slugify(def.name)` or `FALLBACK_AGENT_ID`.
 * - Array - keyed by `slugify(def.name)` or `agent_${i}`; duplicate
 *   slugs fail loudly so users know to set explicit names.
 *
 * Omitted or empty inputs fall back to a single built-in analyst so
 * the bare `mastra()` call still mounts a working chat route.
 */
function resolveDefinitions(config: MastraPluginConfig): Record<string, AnyMastraAgentDefinition> {
  const input = config.agents;
  if (!input) return fallbackDefinitions();

  if (Array.isArray(input)) {
    if (input.length === 0) return fallbackDefinitions();
    const out: Record<string, AnyMastraAgentDefinition> = {};
    input.forEach((def, i) => {
      const key = deriveAgentKey(def, i);
      if (out[key]) {
        throw new ConfigurationError(
          `mastra: duplicate agent id "${key}" derived from name "${def.name ?? ""}"; ` +
            `set unique \`name\`s on each definition`,
        );
      }
      out[key] = def;
    });
    return out;
  }

  // Single-definition shorthand: an agent owns the required `instructions`
  // field (static or dynamic); a record-of-agents never owns it directly.
  if ("instructions" in input) {
    const def = input as AnyMastraAgentDefinition;
    const key = deriveAgentKey(def);
    return { [key]: def };
  }

  const record = input as Record<string, AnyMastraAgentDefinition>;
  if (Object.keys(record).length === 0) return fallbackDefinitions();
  return record;
}

/** Derive a registry id from a definition's `name`, with a fallback. */
function deriveAgentKey(def: AnyMastraAgentDefinition, index?: number): string {
  if (def.name) {
    const slug = toIdentifier(def.name);
    if (slug) return slug;
  }
  return index === undefined ? FALLBACK_AGENT_ID : `agent_${index}`;
}

/** Built-in fallback registry used when `agents` is omitted / empty. */
function fallbackDefinitions(): Record<string, AnyMastraAgentDefinition> {
  return {
    [FALLBACK_AGENT_ID]: {
      name: "Default Agent",
      instructions: FALLBACK_AGENT_INSTRUCTIONS,
    },
  };
}

/** The engine owns retries and failover, so Mastra tries its one model once. */
function modelEntry(model: DatabricksLanguageModel): ModelWithRetries {
  return { id: model.modelId, model, maxRetries: 0 };
}

/** Endpoint names in `model`, or undefined for a model the application provides itself. */
function modelIdsOf(model: AnyMastraAgentDefinition["model"]): readonly string[] | undefined {
  if (model === undefined) return [];
  if (typeof model === "string") return [model];
  if (!Array.isArray(model)) return undefined;
  const ids = (model as readonly unknown[]).filter((entry) => typeof entry === "string");
  return ids.length === model.length ? ids : undefined;
}

/** Models of one request context, as resolved for the credential and upgrade it carries. */
interface RunRoute {
  readonly route: Promise<ModelRoute>;
  /** Value of {@link MASTRA_AI_DECIDE_UPGRADE_KEY} when the route was resolved. */
  readonly upgrade: unknown;
  /** Whether a step has already used the route. */
  used: boolean;
}

/** An agent's model and the processors that keep it on the engine's current choice. */
interface RunModel {
  readonly model: AgentConfig["model"];
  readonly processor?: InputProcessor;
  readonly failover?: ErrorProcessor;
}

/**
 * Resolve an agent's model, in order: `def.model`, `config.defaultModel`, then the
 * automatic resolver. Endpoint names go through {@link resolveModelRoute}, so fuzzy matching
 * and the request's own model choice apply. Any other Mastra model passes through and
 * manages its own credentials.
 *
 * Mastra resolves a model once and keeps it for the whole run, so it cannot see a cooldown
 * that starts later or a renewed credential. The engine's route is therefore consulted
 * before every step, and a failed step runs again on the next model with a prompt
 * prepared for that model.
 */
function resolveRunModel(config: MastraPluginConfig, def: AnyMastraAgentDefinition): RunModel {
  const effective = def.model ?? config.defaultModel;
  const modelIds = modelIdsOf(effective);
  if (!modelIds) return { model: effective as AgentConfig["model"] };
  const modelConfig = def.modelOverride === false ? { ...config, modelOverride: false } : config;
  const runs = new WeakMap<object, RunRoute>();
  const start = (requestContext: RequestContext, startWith?: string): RunRoute => {
    const run: RunRoute = {
      route: resolveModelRoute(modelConfig, requestContext, {
        modelIds,
        requiresTools: true,
        ...(startWith ? { startWith } : {}),
      }),
      upgrade: requestContext.get(MASTRA_AI_DECIDE_UPGRADE_KEY),
      used: false,
    };
    runs.set(requestContext, run);
    void run.route.catch(() => {
      if (runs.get(requestContext) === run) runs.delete(requestContext);
    });
    return run;
  };
  const current = ({ native }: ModelRoute, requestContext: RequestContext) =>
    pausableModel(native.current.model, modelCaller(config, requestContext));
  return {
    model: async ({ requestContext }) => {
      const route = await (runs.get(requestContext) ?? start(requestContext)).route;
      route.record(requestContext);
      return [modelEntry(current(route, requestContext))];
    },
    processor: {
      id: "databricks-run-model",
      description: "Uses the engine's current model and the request's credential for each step.",
      async processInputStep({ model: held, requestContext }) {
        if (!requestContext) return undefined;
        let run = runs.get(requestContext) ?? start(requestContext, held.modelId);
        let route = await run.route;
        if (!run.used && route.native.current.model.modelId !== held.modelId) {
          // A resumed run still holds the model it started with; keep its prompt cache.
          run = start(requestContext, held.modelId);
          route = await run.route;
        } else if (
          route.selection.kind === "ai-decide" &&
          run.upgrade !== requestContext.get(MASTRA_AI_DECIDE_UPGRADE_KEY)
        ) {
          run = start(requestContext);
          route = await run.route;
        }
        run.used = true;
        await route.native.prepare();
        route.record(requestContext);
        return {
          model: current(route, requestContext) as unknown as ProcessInputStepResult["model"],
        };
      },
    },
    failover: {
      id: "databricks-model-failover",
      description: "Runs a failed step again on the engine's next model.",
      async processAPIError({ requestContext }) {
        const run = requestContext && runs.get(requestContext);
        if (!run) return undefined;
        return { retry: await (await run.route).native.advance() };
      },
    },
  };
}

/** Put model failover ahead of the agent's own error processors, which may wait and retry. */
function withModelFailover(
  configured: AgentConfig["errorProcessors"],
  failover: ErrorProcessor | undefined,
): Pick<AgentConfig, "errorProcessors"> {
  if (!failover) return configured ? { errorProcessors: configured } : {};
  if (typeof configured !== "function") {
    return { errorProcessors: [failover, ...(configured ?? [])] };
  }
  return { errorProcessors: async (args) => [failover, ...(await configured(args))] };
}

/** Longest a workspace file tool is expected to need the user's credential. */
const WORKSPACE_TOOL_BUDGET_MS = 30_000;

/** Default run time allowed for one Code Mode program; matches Mastra's timeout. */
const CODE_MODE_BUDGET_MS = 30_000;

/**
 * Pause Mastra-owned tools that use the user's credential before it expires.
 * Workspace file tools and Code Mode have no `execute` of ours to guard, and
 * tools called from inside a Code Mode program cannot suspend on their own.
 */
function credentialToolHook(
  codeMode: ResolvedCodeModeConfig | undefined,
): NonNullable<ToolHooks["beforeToolCall"]> {
  const codeModeId = codeMode ? (codeMode.id ?? CODE_MODE_TOOL_ID) : undefined;
  return async ({ toolName, context }) => {
    const isCodeMode = toolName === codeModeId;
    if (!isCodeMode && !toolName.startsWith(WORKSPACE_FILE_TOOL_PREFIX)) return undefined;
    const call = context as
      (Pick<CallerToolContext, "requestContext"> & CallerToolContext["agent"]) | undefined;
    if (call?.requestContext?.get(MASTRA_AUTH_MODE_KEY) !== "obo") return undefined;
    let ready = false;
    await withCaller(
      { requestContext: call.requestContext, agent: call },
      {
        tool: toolName,
        policy: "obo-required",
        budgetMs: isCodeMode
          ? (codeMode?.timeout ?? CODE_MODE_BUDGET_MS)
          : WORKSPACE_TOOL_BUDGET_MS,
      },
      () => {
        ready = true;
      },
    );
    return ready ? undefined : { proceed: false, output: undefined };
  };
}

/**
 * Resolve only the tools explicitly supplied by one agent definition.
 * Callback errors propagate verbatim so the original stack survives - the
 * caller already knows which agent was registering.
 */
async function resolveUserTools<
  TRequestContext extends Record<string, unknown> | unknown = unknown,
>(
  defTools: MastraAgentDefinition<TRequestContext>["tools"],
  plugins: MastraPlugins,
): Promise<MastraAgentTools<TRequestContext>> {
  if (!defTools) return {};
  return typeof defTools === "function" ? defTools(plugins) : defTools;
}

function resolveAgentWorkspace(
  workspace: AnyMastraAgentDefinition["workspace"],
): Workspace | undefined {
  if (!workspace) return undefined;
  return typeof workspace === "function" ? workspace() : workspace;
}

/**
 * Build the {@link MastraPlugins} runtime proxy handed to
 * `tools(plugins)` callbacks.
 *
 * Implemented as a `Proxy` over the AppKit plugin context so
 * `plugins.<name>` resolves at first access. Any sibling plugin that
 * implements AppKit's standard `ToolProvider` interface
 * (`toolkit(opts?)` + `executeAgentTool(name, args, signal?, context?)`) is
 * auto-adapted into Mastra tools. Unknown names return `undefined`,
 * matching AppKit's `Plugins` semantics so `plugins.foo?.toolkit()`
 * remains safe in environments where `foo` isn't registered.
 *
 * `genie` is special-cased to swap the generic AppKit toolkit (which
 * runs `executeAgentTool` and only emits a single final `tool-result`
 * chunk per call) for the streaming-aware tools built by
 * {@link buildGenieToolkitProvider}. The streaming variant forwards each
 * Genie wire event (status, SQL, row counts, errors) out through the
 * Mastra `ctx.writer`, so the UI gets `tool-output` chunks in real
 * time instead of staring at a spinner for the full Genie round-trip.
 */
function buildPluginsMap(
  config: MastraPluginConfig,
  context: PluginContextLike | undefined,
): MastraPlugins {
  const cache = new Map<string, MastraPluginToolkitProvider | null>();
  return new Proxy({} as MastraPlugins, {
    get(_target, propName) {
      if (typeof propName !== "string") return undefined;
      if (cache.has(propName)) return cache.get(propName) ?? undefined;
      const provider = resolveProvider(config, context, propName);
      cache.set(propName, provider);
      return provider ?? undefined;
    },
  });
}

/**
 * Pick the right {@link MastraPluginToolkitProvider} for a sibling
 * plugin lookup. Returns the Genie agent-backed adapter when
 * the caller asks for `genie` AND at least one space is reachable
 * via {@link resolveGenieSpaces} (the explicit
 * `config.genieSpaces`, the registered AppKit `genie()` plugin's
 * `spaces` config, or the `DATABRICKS_GENIE_SPACE_ID` env var).
 * Falls back to the generic AppKit `ToolProvider` adapter for
 * every other plugin name. `config` is threaded through so the
 * Genie agent inherits the same model resolver / fallback
 * ladder the calling agents use.
 *
 * The Genie tools talk to Genie directly through `@dbx-tools/genie`
 * (`genieEventChat`) and the workspace `statementExecution.getStatement`
 * API; AppKit's stock `genie` plugin contributes only its resource
 * manifest and `spaces` config, so an `app.yaml` resource binding and a
 * `genie({ spaces })` record have the same meaning here as they do there.
 */
function resolveProvider(
  config: MastraPluginConfig,
  context: PluginContextLike | undefined,
  propName: string,
): MastraPluginToolkitProvider | null {
  if (propName === "genie") {
    const spaces = resolveGenieSpaces(config, context);
    if (Object.keys(spaces).length === 0) return null;
    return buildGenieToolkitProvider({
      spaces,
      config,
    }) as MastraPluginToolkitProvider;
  }
  const plugin = context?.getPlugins().get(propName);
  return adaptPluginToolkit(
    plugin,
    propName,
    callerPolicy(resolveIdentityMode(config.genieIdentity)),
  );
}

type ContextualToolProvider = Partial<Pick<ToolProvider, "getAgentTools">> & {
  toolkit?: (
    opts?: ToolkitOptions,
  ) =>
    | ReturnType<PluginToolkitProvider["toolkit"]>
    | Promise<ReturnType<PluginToolkitProvider["toolkit"]>>;
  executeAgentTool?: (
    name: string,
    args: unknown,
    signal?: AbortSignal,
    context?: AgentToolExecutionContext,
  ) => Promise<unknown>;
};

/**
 * Adapt an AppKit `ToolProvider` plugin instance into a
 * {@link MastraPluginToolkitProvider}. Returns `null` for any plugin
 * that doesn't implement `executeAgentTool` plus either AppKit's native
 * `toolkit` or `getAgentTools` surface.
 */
function adaptPluginToolkit(
  plugin: unknown,
  pluginName: string,
  userPolicy: CallerPolicy,
): MastraPluginToolkitProvider | null {
  if (!plugin || typeof plugin !== "object") return null;
  const p = plugin as ContextualToolProvider;
  if (
    typeof p.executeAgentTool !== "function" ||
    (typeof p.toolkit !== "function" && typeof p.getAgentTools !== "function")
  ) {
    return null;
  }
  return {
    toolkit(opts?: ToolkitOptions): MastraTools | Promise<MastraTools> {
      const entries =
        typeof p.toolkit === "function"
          ? p.toolkit(opts)
          : toolkitEntriesFromDefinitions(pluginName, p.getAgentTools!(), opts);
      if (isPromiseLike(entries)) {
        return entries.then((resolved) => toolkitEntriesToMastraTools(resolved, p, userPolicy));
      }
      return toolkitEntriesToMastraTools(entries, p, userPolicy);
    },
  };
}

function toolkitEntriesFromDefinitions(
  pluginName: string,
  definitions: AgentToolDefinition[],
  options: ToolkitOptions = {},
): Record<string, ToolkitEntry> {
  return toolkitEntries.entries(pluginName, definitions, options);
}

function isPromiseLike<T>(value: T | Promise<T>): value is Promise<T> {
  return typeof (value as { then?: unknown })?.then === "function";
}

function toolkitEntriesToMastraTools(
  entries: Record<string, ToolkitEntry>,
  plugin: ContextualToolProvider,
  userPolicy: CallerPolicy,
): MastraTools {
  const tools: MastraTools = {};
  for (const [key, entry] of Object.entries(entries)) {
    tools[key] = toolkitEntryToMastraTool(entry, plugin, userPolicy);
  }
  return tools;
}

/**
 * Wrap a single {@link AppKitToolkitEntry} as a Mastra tool whose
 * `execute` dispatches back through `plugin.executeAgentTool(...)` so
 * telemetry spans and the Mastra memory resource id stay intact. The call runs in
 * the AppKit scope of the request context's user, under the tool's declared
 * `caller` policy or, for `requiresUserContext` tools, the policy of the
 * configured identity mode. JSON Schema parameters pass through unchanged - Mastra's
 * `PublicSchema` accepts `JSONSchema7` directly via `@mastra/schema-compat`.
 */
function toolkitEntryToMastraTool(
  entry: ToolkitEntry,
  plugin: ContextualToolProvider,
  userPolicy: CallerPolicy,
): Tool {
  const annotations = entry.annotations ?? entry.def.annotations;
  const definition = entry.def as AgentToolDefinition & Pick<Tool, "mcp"> & AgentToolHostOptions;
  const mcpMeta = definition.mcp?._meta;
  const effect = annotations?.effect;
  const caller = definition.caller;
  const policy = caller?.policy ?? (annotations?.requiresUserContext ? userPolicy : undefined);
  const replaySafe = caller?.replaySafe ?? (effect === "read" || annotations?.readOnly === true);
  const requiresApproval = effect === "destructive" || annotations?.destructive === true;
  return createTool({
    id: `${entry.pluginName}__${entry.localName}`,
    description: entry.def.description,
    ...(entry.def.parameters ? { inputSchema: entry.def.parameters as never } : {}),
    ...(typeof definition.toModelOutput === "function"
      ? { toModelOutput: definition.toModelOutput }
      : {}),
    ...(requiresApproval ? { requireApproval: true } : {}),
    ...(policy ? { resumeSchema: ReauthResumeDataSchema as z.ZodType<unknown> } : {}),
    ...(annotations || mcpMeta
      ? {
          mcp: {
            ...(annotations
              ? {
                  annotations: {
                    readOnlyHint: effect === "read" || annotations.readOnly === true,
                    destructiveHint: effect === "destructive" || annotations.destructive === true,
                    idempotentHint: annotations.idempotent,
                  },
                }
              : {}),
            ...(mcpMeta ? { _meta: mcpMeta } : {}),
          },
        }
      : {}),
    execute: async (input: unknown, context: unknown) => {
      const execution = context as
        | {
            agent?: CallerToolContext["agent"] & { toolCallId?: string };
            abortSignal?: AbortSignal;
            requestContext?: { get(key: string): unknown };
            writer?: {
              custom(part: { type: string; data: unknown; transient?: boolean }): Promise<void>;
            };
          }
        | undefined;
      const applicationUserId = execution?.requestContext?.get(MASTRA_APPLICATION_USER_KEY);
      const resourceId = execution?.requestContext?.get(MASTRA_RESOURCE_ID_KEY);
      const threadId = execution?.requestContext?.get(MASTRA_THREAD_ID_KEY);
      const model = execution?.requestContext?.get(MASTRA_RESOLVED_MODEL_KEY);
      const origin = execution?.requestContext?.get(MASTRA_ORIGIN_KEY);
      const toolCallId = execution?.agent?.toolCallId;
      const writer = execution?.writer;
      const run = () =>
        plugin.executeAgentTool!(entry.localName, input, execution?.abortSignal, {
          ...(typeof applicationUserId === "string" || applicationUserId === null
            ? { applicationUserId }
            : {}),
          ...(typeof resourceId === "string" ? { resourceId } : {}),
          ...(typeof threadId === "string" ? { threadId } : {}),
          ...(typeof model === "string" ? { model } : {}),
          ...(typeof origin === "string" ? { origin } : {}),
          ...(writer && toolCallId
            ? {
                writeProgress: async (event, options) => {
                  const parsed = ToolProgressEventSchema.parse(event);
                  await writer
                    .custom({
                      type: TOOL_PROGRESS_PART_TYPE,
                      data: { toolCallId: options?.callId ?? toolCallId, event: parsed },
                      ...(options?.transient ? { transient: true } : {}),
                    })
                    .catch(() => undefined);
                },
              }
            : {}),
        });
      if (policy) {
        return withCaller(
          execution,
          {
            tool: `${entry.pluginName}.${entry.localName}`,
            policy,
            replaySafe,
            ...(caller?.budgetMs !== undefined ? { budgetMs: caller.budgetMs } : {}),
          },
          run,
        );
      }
      const stamped = stampedCaller(execution?.requestContext);
      return stamped ? runAsCaller(stamped, run) : run();
    },
  });
}
