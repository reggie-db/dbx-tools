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
  type AgentToolModelOutput,
  type PluginContextLike,
  AgentToolExecutionContext,
} from "@dbx-tools/appkit";
import {
  log,
  toError,
  type Logger,
  sequence,
  toUniqueSlug,
  toIdentifier,
} from "@dbx-tools/shared-core";
import { TOOL_PROGRESS_PART_TYPE, ToolProgressEventSchema } from "@dbx-tools/shared-mastra";
import type {
  AgentConfig,
  AgentExecutionOptions,
  AgentInstructions,
  ToolsInput,
} from "@mastra/core/agent";
import { Agent } from "@mastra/core/agent";
import { createDurableAgent, isDurableAgent } from "@mastra/core/agent/durable";
import { SkillSearchProcessor, ToolCallFilter, ToolSearchProcessor } from "@mastra/core/processors";
import type { InputProcessor, OutputProcessor } from "@mastra/core/processors";
import { MASTRA_RESOURCE_ID_KEY, MASTRA_THREAD_ID_KEY } from "@mastra/core/request-context";
import type { RequestContext } from "@mastra/core/request-context";
import { resolveAgentSkills, type InlineSkill } from "@mastra/core/skills";
import type { CodeModeTransport, Tool } from "@mastra/core/tools";
import { createCodeMode, createTool } from "@mastra/core/tools";
import type { Workspace } from "@mastra/core/workspace";
import { createSkillTools, createWorkspaceTools } from "@mastra/core/workspace";
import type { PgVectorConfig, PostgresStoreConfig } from "@mastra/pg";

import { AGENT_MAX_PROCESSOR_RETRIES, emptyAnswerRetryProcessor } from "./_empty-answer-retry.ts";
import { skillDiscoveryProgressProcessor } from "./_skill-progress.ts";
import { stepBudgetOptions } from "./_step-budget.ts";
import { withMastraSpan } from "./_telemetry.ts";
import { buildToolPresentationProcessor } from "./_tool-presentation.ts";
import {
  bindDatabricksWorkspaceContext,
  databricksWorkspace,
  type DatabricksWorkspaceOptions,
} from "./_workspaces.ts";
import { buildRenderDataTool } from "./chart.ts";
import { DEFAULT_TOOL_SEARCH_RESULTS } from "./config.ts";
import type {
  MastraCodeModeConfig,
  MastraCodeModeTransport,
  MastraPluginConfig,
} from "./config.ts";
import {
  buildFollowUpSuggestionsProcessor,
  buildSuggestFollowUpsTool,
  resolveFollowUpSuggestionsConfig,
} from "./follow-up-suggestions.ts";
import { buildGenieOneTools } from "./genie-one.ts";
import { buildGenieToolkitProvider, resolveGenieSpaces } from "./genie.ts";
import { registerMCP } from "./mcp-client.ts";
import { withRequestMemoryScope, type MemoryBuilder } from "./memory.ts";
import {
  buildModelUsageMessageProcessor,
  emitModelRoutePart,
  emitModelUsagePart,
  modelRoutePartData,
} from "./model-usage.ts";
import { buildModel } from "./model.ts";
import {
  buildResponsesProviderOptionsProcessor,
  providerHistoryCompatProcessor,
  stripStaleChartsProcessor,
} from "./processors.ts";
import {
  MASTRA_APPLICATION_USER_KEY,
  MASTRA_ORIGIN_KEY,
  MASTRA_RESOLVED_CODE_MODE_KEY,
} from "./request-context.ts";
import { MASTRA_RESOLVED_MODEL_KEY } from "./serving.ts";
import { TYPOGRAPHY_RULE } from "./style.ts";
import { buildSummarizeTool } from "./summarize.ts";
import { buildTraceMessageProcessor } from "./trace-message.ts";

const codeModeLogger = log.logger("mastra/code-mode");
const ISOLATED_VM_PACKAGE = "@mastra/isolated-vm";
const QUICKJS_PACKAGE = "@mastra/quickjs";
let isolatedVmDependency: Promise<typeof import("@mastra/isolated-vm")> | undefined;
let quickJsDependency: Promise<typeof import("@mastra/quickjs")> | undefined;

interface ResolvedCodeModeConfig extends Readonly<Pick<MastraCodeModeConfig, "id" | "timeout">> {
  readonly provider: Exclude<MastraCodeModeTransport, "auto">;
  readonly transport: CodeModeTransport;
}

type CodeModeFailureCategory =
  "unsupported-runtime" | "dependency-unavailable" | "construction-failed";

interface CodeModeFailure {
  readonly category: CodeModeFailureCategory;
  readonly error?: Error;
  readonly provider: Exclude<MastraCodeModeTransport, "auto">;
}

/** Return whether this boot environment matches isolated-vm's supported app shape. */
function supportsIsolatedVmTransport(): boolean {
  if (process.versions.bun || process.release.name !== "node" || process.platform !== "linux") {
    return false;
  }
  const nodeMajor = Number.parseInt(process.versions.node.split(".")[0] ?? "", 10);
  if (!Number.isFinite(nodeMajor) || nodeMajor < 20 || nodeMajor >= 25) return false;
  const nodeOptions = process.env.NODE_OPTIONS?.split(/\s+/) ?? [];
  return [...process.execArgv, ...nodeOptions].includes("--no-node-snapshot");
}

/** Return whether the current runtime satisfies QuickJS' published engine floor. */
function supportsQuickJsTransport(): boolean {
  if (process.versions.bun) return true;
  if (process.release.name !== "node") return false;
  const [majorText, minorText] = process.versions.node.split(".");
  const major = Number.parseInt(majorText ?? "", 10);
  const minor = Number.parseInt(minorText ?? "", 10);
  return (
    Number.isFinite(major) &&
    Number.isFinite(minor) &&
    (major > 20 || (major === 20 && minor >= 19))
  );
}

/** Import the optional native transport at most once for this process. */
function loadIsolatedVmDependency(): Promise<typeof import("@mastra/isolated-vm")> {
  isolatedVmDependency ??= import(/* @vite-ignore */ ISOLATED_VM_PACKAGE) as Promise<
    typeof import("@mastra/isolated-vm")
  >;
  return isolatedVmDependency;
}

/** Import the optional portable transport at most once for this process. */
function loadQuickJsDependency(): Promise<typeof import("@mastra/quickjs")> {
  quickJsDependency ??= import(/* @vite-ignore */ QUICKJS_PACKAGE) as Promise<
    typeof import("@mastra/quickjs")
  >;
  return quickJsDependency;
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
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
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
   * - Any other Mastra `DynamicArgument<MastraModelConfig>`: passed
   *   straight through to `Agent.model`. Use this when you need full
   *   control over auth or providerId.
   */
  model?: AgentConfig<string, ToolsInput, undefined, TRequestContext>["model"] | string;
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

const DURABLE_CONSTRUCTOR_MODEL = {
  specificationVersion: "v3",
  provider: "dbx-tools",
  modelId: "deferred",
  supportedUrls: {},
  async doGenerate() {
    throw new Error("Deferred durable constructor model must not execute");
  },
  async doStream() {
    throw new Error("Deferred durable constructor model must not execute");
  },
} as never;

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

/**
 * `DurableAgent` delegates model resolution to the wrapped agent at execution
 * time, but its constructor also probes an untyped `__model` slot and otherwise
 * calls `getModel()` with an empty request context. Temporarily filling that
 * probe avoids an eager service-principal lookup while preserving the wrapped
 * agent's request-scoped model resolver for real turns.
 */
function createBackgroundAgent(agent: Agent): Agent {
  const modelSlot = "__model";
  const descriptor = Object.getOwnPropertyDescriptor(agent, modelSlot);
  Object.defineProperty(agent, modelSlot, {
    configurable: true,
    value: DURABLE_CONSTRUCTOR_MODEL,
  });
  try {
    // Durable Mastra requires a numeric ceiling even with stopWhen. The wrapped
    // agent's request-resolved options own the real budget and continuation checks.
    return createDurableAgent({
      agent,
      maxSteps: Number.MAX_SAFE_INTEGER,
      cleanupTimeoutMs: DURABLE_EVENT_REPLAY_MS,
    }) as unknown as Agent;
  } finally {
    if (descriptor) Object.defineProperty(agent, modelSlot, descriptor);
    else delete (agent as Agent & { __model?: unknown }).__model;
  }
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

/** Maximum generated Code Mode contract retained in one agent instruction. */
export const CODE_MODE_INSTRUCTION_CHARACTER_BUDGET = 120_000;

/** Maximum generated Code Mode contract attributable to one tool. */
export const CODE_MODE_TOOL_INSTRUCTION_CHARACTER_BUDGET = 24_000;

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
  const suffix = style ? `${workflow}\n\n${style}` : workflow;
  if (typeof instructions === "string") {
    return `${instructions.trimEnd()}\n\n${suffix}`;
  }
  if (Array.isArray(instructions)) {
    if (instructions.every((instruction) => typeof instruction === "string")) {
      return [...instructions, suffix] as AgentInstructions;
    }
    return [...instructions, { role: "system", content: suffix }] as AgentInstructions;
  }
  return [instructions, { role: "system", content: suffix }] as AgentInstructions;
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
): AgentConfig<string, ToolsInput, undefined, TRequestContext>["instructions"] {
  const append = (instructions: AgentInstructions, codeModeInstructions?: string) => {
    const composed = appendDefaultInstructions(instructions, style, mcpSkills);
    return codeModeInstructions
      ? appendInstructionBlock(
          composed,
          `${codeModeInstructions}\n\n${CODE_MODE_ROUTING_INSTRUCTIONS}`,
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

/** Try one optional Code Mode transport without applying fallback policy. */
async function tryCodeModeTransport(
  provider: Exclude<MastraCodeModeTransport, "auto">,
): Promise<ResolvedCodeModeConfig | CodeModeFailure> {
  if (provider === "isolated-vm") {
    if (!supportsIsolatedVmTransport()) {
      return { category: "unsupported-runtime", provider };
    }
    let module: typeof import("@mastra/isolated-vm");
    try {
      module = await loadIsolatedVmDependency();
    } catch (caught) {
      return {
        category: "dependency-unavailable",
        error: toError(caught),
        provider,
      };
    }
    try {
      return { provider, transport: new module.IsolatedVmCodeModeTransport() };
    } catch (caught) {
      return {
        category: "construction-failed",
        error: toError(caught),
        provider,
      };
    }
  }

  if (!supportsQuickJsTransport()) {
    return { category: "unsupported-runtime", provider };
  }
  let module: typeof import("@mastra/quickjs");
  try {
    module = await loadQuickJsDependency();
  } catch (caught) {
    return {
      category: "dependency-unavailable",
      error: toError(caught),
      provider,
    };
  }
  try {
    return { provider, transport: new module.QuickJsCodeModeTransport() };
  } catch (caught) {
    return {
      category: "construction-failed",
      error: toError(caught),
      provider,
    };
  }
}

function isCodeModeFailure(
  result: ResolvedCodeModeConfig | CodeModeFailure,
): result is CodeModeFailure {
  return "category" in result;
}

/** Produce the actionable startup error for an explicitly required transport. */
function requiredCodeModeError(failure: CodeModeFailure): ConfigurationError {
  const runtime = process.versions.bun
    ? `Bun ${process.versions.bun}`
    : `${process.release.name} ${process.versions.node}`;
  const install = `bun add ${failure.provider === "isolated-vm" ? ISOLATED_VM_PACKAGE : QUICKJS_PACKAGE}`;
  const reason =
    failure.category === "unsupported-runtime"
      ? `is not supported by ${runtime}`
      : failure.category === "dependency-unavailable"
        ? "could not be loaded"
        : "could not be initialized";
  return new ConfigurationError(
    `mastra: codeMode transport "${failure.provider}" ${reason}. Install the optional transport with \`${install}\` and use a supported runtime.`,
    failure.error ? { cause: failure.error } : undefined,
  );
}

/** Resolve the configured optional transport once during plugin startup. */
async function resolveCodeModeConfig(
  codeMode: MastraPluginConfig["codeMode"],
): Promise<ResolvedCodeModeConfig | undefined> {
  const config = normalizeCodeModeConfig(codeMode);
  if (!config) return undefined;

  const providers: readonly Exclude<MastraCodeModeTransport, "auto">[] =
    config.transport === "auto" ? ["isolated-vm", "quickjs"] : [config.transport];
  const failures: CodeModeFailure[] = [];
  for (const provider of providers) {
    const result = await tryCodeModeTransport(provider);
    if (!isCodeModeFailure(result)) {
      codeModeLogger.info("transport selected", { provider });
      return { ...result, id: config.id, timeout: config.timeout };
    }
    failures.push(result);
    if (config.transport !== "auto") throw requiredCodeModeError(result);
    const fields = {
      category: result.category,
      provider,
      ...(result.error ? { error: result.error } : {}),
    };
    if (result.category === "unsupported-runtime") {
      codeModeLogger.info("automatic transport unsupported", fields);
    } else {
      codeModeLogger.warn("automatic transport unavailable", fields);
    }
  }

  codeModeLogger.info("automatic Code Mode disabled", {
    reasons: failures.map(({ category, provider }) => ({ category, provider })),
  });
  return undefined;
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
  const executableTools = Object.fromEntries(
    Object.entries(contextTools).filter(
      ([, tool]) =>
        typeof tool === "object" &&
        tool !== null &&
        "execute" in tool &&
        typeof tool.execute === "function" &&
        !isApprovalGatedTool(tool) &&
        !("mcp" in tool && tool.mcp?._meta?.[STREAMING_TOOL_META_KEY] === true),
    ),
  ) as ToolsInput;
  if (Object.keys(executableTools).length === 0) return undefined;

  const create = (selectedTools: ToolsInput) =>
    createCodeMode(
      {
        tools: selectedTools,
        ...(config.id !== undefined ? { id: config.id } : {}),
        ...(config.timeout !== undefined ? { timeout: config.timeout } : {}),
      },
      config.transport,
    );
  const baseInstructionCharacters = create({}).instructions.length;
  let selectedInstructionCharacters = baseInstructionCharacters;
  const selectedEntries: Array<[string, ToolsInput[string]]> = [];
  const excludedTools: string[] = [];
  for (const [name, executableTool] of Object.entries(executableTools)) {
    const singleToolMode = create({ [name]: executableTool });
    const toolInstructionCharacters = Math.max(
      0,
      singleToolMode.instructions.length - baseInstructionCharacters,
    );
    if (toolInstructionCharacters > CODE_MODE_TOOL_INSTRUCTION_CHARACTER_BUDGET) {
      excludedTools.push(name);
      continue;
    }
    if (
      selectedInstructionCharacters + toolInstructionCharacters >
      CODE_MODE_INSTRUCTION_CHARACTER_BUDGET
    ) {
      excludedTools.push(name);
      continue;
    }
    selectedEntries.push([name, executableTool]);
    selectedInstructionCharacters += toolInstructionCharacters;
  }
  if (selectedEntries.length === 0) return undefined;
  let selectedTools = Object.fromEntries(selectedEntries) as ToolsInput;
  let codeMode = create(selectedTools);
  while (
    codeMode.instructions.length > CODE_MODE_INSTRUCTION_CHARACTER_BUDGET &&
    selectedEntries.length > 1
  ) {
    const [excluded] = selectedEntries.pop()!;
    excludedTools.push(excluded);
    selectedTools = Object.fromEntries(selectedEntries) as ToolsInput;
    codeMode = create(selectedTools);
  }
  if (excludedTools.length > 0) {
    codeModeLogger.info("tools excluded from Code Mode instruction budget", {
      agentId,
      excludedTools,
      includedToolCount: selectedEntries.length,
      instructionCharacters: codeMode.instructions.length,
    });
  }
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
  return (args, resolvedTools) => {
    const requestContext = args.requestContext as unknown as {
      get: (key: string) => unknown;
      set: (key: string, value: unknown) => void;
    };
    let pending = requestContext.get(MASTRA_RESOLVED_CODE_MODE_KEY) as
      | Promise<Awaited<ReturnType<typeof buildCodeMode>>>
      | undefined;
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
      requestContext.set(MASTRA_RESOLVED_CODE_MODE_KEY, pending);
      void pending.catch(() => {
        if (requestContext.get(MASTRA_RESOLVED_CODE_MODE_KEY) === pending) {
          requestContext.set(MASTRA_RESOLVED_CODE_MODE_KEY, undefined);
        }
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
  const nativeMcpTools = registerMCP(context);
  for (const plugin of context?.getPlugins().values() ?? []) {
    const provider = plugin as ContextualToolProvider;
    if (typeof provider.toolkit !== "function" || typeof provider.executeAgentTool !== "function") {
      continue;
    }
    const entries = await provider.toolkit();
    const inherited = Object.fromEntries(
      Object.entries(entries).filter(([, entry]) => entry.autoInheritable === true),
    );
    Object.assign(inheritedPluginTools, toolkitEntriesToMastraTools(inherited, provider));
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
    const tools: MastraAgentTools =
      def.ambientTools !== false &&
      (typeof genieOneTools === "function" || nativeMcpTools.available)
        ? async (args) => ({
            ...(await nativeMcpTools.resolve(args.requestContext)),
            ...(typeof genieOneTools === "function" ? await genieOneTools(args) : {}),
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
    const toolSearchProcessor = resolveCodeMode
      ? new ToolSearchProcessor({
          tools: {},
          includeResolvedTools: true,
          injectCatalog: true,
          search: {
            topK: config.toolSearch?.topK ?? DEFAULT_TOOL_SEARCH_RESULTS,
            minScore: config.toolSearch?.minScore ?? 0,
            autoLoad: false,
          },
          storage: "context",
        })
      : undefined;
    const modelUsageProcessor = buildModelUsageMessageProcessor();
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
        nativeMcpTools.available,
      ),
      ...(def.requestContextSchema ? { requestContextSchema: def.requestContextSchema } : {}),
      model: resolveModel(config, def.model),
      defaultOptions: async ({ requestContext }) => {
        const budget = await stepBudgetOptions(
          config,
          config.agentMaxSteps ?? DEFAULT_AGENT_MAX_STEPS,
        );
        let lastModel: string | undefined;
        const options: AgentExecutionOptions<undefined> = {
          ...budget,
          ...(def.ambientTools !== false && nativeMcpTools.available
            ? { hooks: nativeMcpTools.approvalHooks(requestContext) }
            : {}),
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
                  return codeMode
                    ? { ...resolvedTools, [codeMode.tool.id]: codeMode.tool }
                    : resolvedTools;
                },
              )
          : tools,
      ...(memory ? { memory } : {}),
      ...(workspace ? { workspace } : {}),
      inputProcessors: [
        ...(def.ambientTools !== false && nativeMcpTools.available
          ? [nativeMcpTools.readinessProcessor()]
          : []),
        modelUsageProcessor,
        ...inputProcessors,
        ...(toolSearchProcessor ? [toolSearchProcessor] : []),
        ...workspaceSkillInputProcessors(skillSearchWorkspace, config),
      ],
      maxProcessorRetries: AGENT_MAX_PROCESSOR_RETRIES,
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
    agents[id] = backgroundSetting !== false ? createBackgroundAgent(agent) : agent;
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
    disconnectMcpClients: nativeMcpTools.shutdown,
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
 * Tool ids on `tools` that are approval-gated (`requireApproval: true`).
 * Keys are used as a fallback when a tool omits an explicit `id`.
 */
export function approvalGatedToolIds(tools: MastraTools): string[] {
  if (!tools || typeof tools !== "object") return [];
  return [
    ...sequence(Object.entries(tools))
      .filter(([, tool]) => isApprovalGatedTool(tool))
      .map(([key, tool]) => resolveToolId(tool, key)),
  ];
}

/** True when a Mastra / AI SDK tool pauses for human approval before execute. */
function isApprovalGatedTool(tool: unknown): boolean {
  if (!tool || typeof tool !== "object") return false;
  return (tool as { requireApproval?: boolean }).requireApproval === true;
}

function resolveToolId(tool: unknown, fallbackKey: string): string {
  if (tool && typeof tool === "object" && typeof (tool as { id?: string }).id === "string") {
    return (tool as { id: string }).id;
  }
  return fallbackKey;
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
  const effective = def.model ?? config.defaultModel;
  if (typeof effective === "string") return { kind: "configured", model: effective };
  if (effective !== undefined) return { kind: "dynamic" };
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

/**
 * Pick the effective model spec for an agent. Fallback ladder, in
 * order:
 *
 *   1. Per-agent `def.model` (string sugar or `DynamicArgument`).
 *   2. Plugin-level `config.defaultModel` (string sugar or
 *      `DynamicArgument`) - mirrors AppKit's `agents({ defaultModel })`.
 *   3. The auto-resolver that mints user-scoped tokens against
 *      `/serving-endpoints` via {@link buildModel}.
 *
 * String values are treated as `modelId` sugar and threaded through
 * `buildModel`'s override hook so the runtime fuzzy matcher and the
 * per-request `X-Mastra-Model` override layer on top of the static
 * choice. Non-string `DynamicArgument`s are passed through verbatim;
 * callers that need full control over `providerId` / `headers` /
 * `modelId` bypass the resolver pipeline entirely.
 */
function resolveModel(
  config: MastraPluginConfig,
  override: AnyMastraAgentDefinition["model"],
): AgentConfig["model"] {
  const effective = override ?? config.defaultModel;
  if (effective === undefined) {
    return ({ requestContext }) => buildModel(config, requestContext);
  }
  if (typeof effective === "string") {
    const modelId = effective;
    return ({ requestContext }) => buildModel(config, requestContext, { modelId });
  }
  return effective;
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
  return adaptPluginToolkit(plugin, propName);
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
        return entries.then((resolved) => toolkitEntriesToMastraTools(resolved, p));
      }
      return toolkitEntriesToMastraTools(entries, p);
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
): MastraTools {
  const tools: MastraTools = {};
  for (const [key, entry] of Object.entries(entries)) {
    tools[key] = toolkitEntryToMastraTool(entry, plugin);
  }
  return tools;
}

/**
 * Wrap a single {@link AppKitToolkitEntry} as a Mastra tool whose
 * `execute` dispatches back through `plugin.executeAgentTool(...)` so
 * AppKit's OBO auth (`asUser`), telemetry spans, and the Mastra memory resource
 * id stay intact. JSON Schema parameters pass through unchanged - Mastra's
 * `PublicSchema` accepts `JSONSchema7` directly via `@mastra/schema-compat`.
 */
function toolkitEntryToMastraTool(entry: ToolkitEntry, plugin: ContextualToolProvider): Tool {
  const annotations = entry.annotations ?? entry.def.annotations;
  const definition = entry.def as AgentToolDefinition &
    Pick<Tool, "mcp"> & { toModelOutput?: AgentToolModelOutput };
  const mcpMeta = definition.mcp?._meta;
  const effect = annotations?.effect;
  const requiresApproval = effect === "destructive" || annotations?.destructive === true;
  return createTool({
    id: `${entry.pluginName}__${entry.localName}`,
    description: entry.def.description,
    ...(entry.def.parameters ? { inputSchema: entry.def.parameters as never } : {}),
    ...(typeof definition.toModelOutput === "function"
      ? { toModelOutput: definition.toModelOutput }
      : {}),
    ...(requiresApproval ? { requireApproval: true } : {}),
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
            agent?: { toolCallId?: string };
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
      return plugin.executeAgentTool!(entry.localName, input, execution?.abortSignal, {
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
                    data: { toolCallId, event: parsed },
                    ...(options?.transient ? { transient: true } : {}),
                  })
                  .catch(() => undefined);
              },
            }
          : {}),
      });
    },
  });
}
