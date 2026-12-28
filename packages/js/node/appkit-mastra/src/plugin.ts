/**
 * AppKit plugin that builds one or more Mastra `Agent` instances and
 * mounts the `@mastra/express` server. Clients drive the conversation
 * over the standard Mastra agent stream (`@mastra/client-js`'s
 * `getAgent(id).stream()`), so there's no bespoke chat transport to
 * keep in sync.
 *
 * - Agents: registered through `config.agents` at plugin creation
 *   ({@link MastraAgentDefinition}). Each entry's `tools` field accepts
 *   either a plain record or a `(plugins) => tools` callback that gets
 *   a typed sibling-plugin index ({@link MastraPlugins}). Omit
 *   `config.agents` to get a single built-in `default` analyst.
 * - Model: each agent call resolves a `MastraModelConfig` via
 *   {@link buildModel} from `./model.js`. Per-agent `model` overrides
 *   (`AgentConfig["model"]` or a `modelId` string) flow through
 *   {@link buildAgents}.
 * - Memory / storage: per-agent, built by {@link createMemoryBuilder}
 *   from `./memory.js`. Both auto-default to `true` when the
 *   `lakebase` plugin is registered (unless the caller passed
 *   `false` or a custom config). Storage namespaces per agent via
 *   {@link agentStorageSchemaName} per agent; the vector store is a single
 *   shared singleton across every agent.
 * - Server: the Express subapp wiring lives in `./server.js`.
 * - HTTP: AppKit mounts this plugin under `/api/mastra`. Alongside the
 *   Mastra agent routes, the plugin registers direct Genie conversation routes,
 *   `/models`, `/default-model`, `/suggestions`, `/route/feedback` (log a thumbs / comment to MLflow
 *   when feedback is enabled), and the generic `/embed/:type/:id`
 *   resolver for inline chart / data markers. Each is registered through
 *   AppKit's `route()` so it lands in the plugin's endpoint map, and
 *   every outbound call one makes runs through `execute()` (see
 *   `./defaults.js`). The stock `@mastra/express` surface is gated
 *   by `config.apiAccess` (default `"scoped"`): only agent inference,
 *   read-only agent metadata, the `/route/*` routes, and (when enabled)
 *   the built-in MCP endpoint are dispatched to Mastra; admin / mutating / bulk-export routes
 *   are refused with `403`. See {@link isMastraRequestAllowed}.
 * - MCP: Mastra's built-in Streamable HTTP endpoint exposes agents,
 *   workflows, and the registered safe tool set at `/mcp` under the mount.
 *
 * @module
 */

import {
  ExecutionError,
  genie,
  getExecutionContext,
  lakebase,
  Plugin,
  toPlugin,
  type ExecutionResult,
  type IAppRouter,
  type PluginManifest,
} from "@databricks/appkit";
import {
  pluginRegistry,
  type IdentityMode,
  instance,
  require,
  configureNativeHttpTelemetry,
  excludeUnparentedOutgoingHttpTelemetry,
  deferredNativeTracerProvider,
  requestAccessToken,
  requestUserEmail,
  requestUserId,
  bootTrace,
  responseAbortSignal,
  useServicePrincipal,
} from "@dbx-tools/appkit";
import { resolveProfile } from "@dbx-tools/auth";
import { workspaceClient } from "@dbx-tools/databricks";
import { createModelCatalogClient } from "@dbx-tools/dbx-model-catalog";
import { downloadGenieVisualization, sendGenieMessageFeedback } from "@dbx-tools/genie";
import { modelCatalog } from "@dbx-tools/model";
import {
  combineAbortSignals,
  toError,
  errorContext,
  logger,
  toNumber,
  firstNonEmpty,
} from "@dbx-tools/shared-core";
import {
  type Chart,
  type GenieChatRequest,
  type MastraClientConfig,
  type StatementData,
  type FeedbackDestination,
  MastraFeedbackRequestSchema,
  MastraApprovalSummaryRequestSchema,
  MastraApprovalSummaryResponseSchema,
  MastraSuggestionGenerationRequestSchema,
  type MlflowFeedbackRequest,
  type GenieFeedbackRequest,
  MASTRA_ROUTES,
  MastraClientConfigSchema,
  WorkspaceIndicatorResponseSchema,
  followUpSuggestionSources,
  genieRoutePath,
  GenieChatRequestSchema,
  GenieVisualizationModeSchema,
  GenieDiagnosticRequestSchema,
} from "@dbx-tools/shared-mastra";
import {
  type ModelSource,
  type ServingEndpointSummary,
  toModelDisplayName,
} from "@dbx-tools/shared-model";
import { workflowRoute } from "@mastra/ai-sdk";
import type { Agent } from "@mastra/core/agent";
import { Mastra } from "@mastra/core/mastra";
import type { MCPServerBase } from "@mastra/core/mcp";
import { RequestContext } from "@mastra/core/request-context";
import type { ServerMCPConfig } from "@mastra/core/server";
import type { AnyWorkflow } from "@mastra/core/workflows";
import type { Observability } from "@mastra/observability";
import { pipeUIMessageStreamToResponse } from "ai";
import express from "express";

import { provisionRemoteSkills } from "./_remote-skills.ts";
import type { MastraServer } from "./_server-adapter.ts";
import { attachChatTurnTelemetry, registerAppMlflowTraceInfoProcessor } from "./_telemetry.ts";
import { inlineSkillsFromLocalMounts } from "./_workspaces.ts";
import {
  backgroundTurnsAvailable,
  buildAgents,
  FALLBACK_AGENT_ID,
  type BuiltAgents,
  type MastraOutputProcessorFactory,
} from "./agents.ts";
import { summarizeApproval } from "./approval-summary.ts";
import { fetchChart } from "./chart.ts";
import { agentChatRoutes } from "./chat.ts";
import {
  attributedUserId,
  MASTRA_CONFIG_SCHEMA,
  MastraApiAccessSchema,
  type MastraPluginConfig,
} from "./config.ts";
import {
  chartFetchDefaults,
  feedbackWriteDefaults,
  genieConversationReadDefaults,
  genieConversationWriteDefaults,
  genieSuggestionDefaults,
  modelCatalogueDefaults,
  statementDataDefaults,
} from "./defaults.ts";
import { resolveFeedbackModes } from "./feedback-mode.ts";
import { resolveFollowUpSuggestionsConfig, suggestQuestions } from "./follow-up-suggestions.ts";
import {
  deleteGenieThread,
  deleteGenieThreadMessage,
  genieChatStream,
  listGenieThreadMessages,
  listGenieThreads,
  type GenieChatSpace,
} from "./genie-chat.ts";
import { genieDiagnosticLink } from "./genie-diagnostics.ts";
import { collectSpaceSuggestions, resolveGenieSpaces, type GenieSpaceConfig } from "./genie.ts";
import { resolveIdentityMode } from "./identity.ts";
import { mcpServerOptions, registeredMastraTools } from "./mcp.ts";
import { createMastraLakebasePool, createMemoryBuilder, needsLakebase } from "./memory.ts";
import {
  flushDirectMlflowTracing,
  logFeedback,
  mlflowEnabled,
  mlflowExperimentManagerUrl,
  mlflowExperimentViewerUrl,
  mlflowUcTracePrefix,
} from "./mlflow.ts";
import { closeModelCatalogs, resolveDefaultModelId, withModelRouterEndpoints } from "./model.ts";
import { buildObservability, configureOtelPropagation } from "./observability.ts";
import {
  attachRoutePatchMiddleware,
  attachStaleResumeRecovery,
  clearTrustedRequestContext,
  createRequestContext,
  isMastraRequestAllowed,
  stampRequestContextUser,
} from "./server.ts";
import { resolveServingConfig } from "./serving.ts";
import { fetchStatementEmbedData, STATEMENT_ROW_CAP } from "./statement.ts";
import { invalidFields } from "./validation.ts";

const GENIE_MANIFEST = pluginRegistry.data(genie).plugin.manifest;

/** Ceiling on the `?timeoutMs=` long-poll budget a client may request. */
const MAX_EMBED_POLL_TIMEOUT_MS = 5 * 60_000;

/** Stable client message when the workspace's model catalogue can't be read. */
const MODEL_CATALOGUE_FAILED_MESSAGE = "Could not read the workspace's model catalogue";

/** Stable client message for a feedback body that fails schema validation. */
const INVALID_FEEDBACK_MESSAGE = "Invalid feedback request";

/** Cache namespace for statement result sets, matching the chart cache's form. */
const STATEMENT_CACHE_NAMESPACE = "mastra:statement";

/**
 * AppKit plugin (registered name: `mastra`) that hosts Mastra agents
 * with optional Lakebase-backed memory and AI SDK chat routes under
 * the plugin mount (typically `/api/mastra`).
 *
 * @example Register the plugin
 * ```ts
 * import { createApp, lakebase } from "@databricks/appkit";
 * import { createAgent, mastra } from "@dbx-tools/appkit-mastra";
 *
 * // `lakebase` first: registering it auto-enables Mastra storage + memory.
 * const app = await createApp({
 *   plugins: [
 *     lakebase(),
 *     mastra({
 *       genieSpaces: { default: process.env.DATABRICKS_GENIE_SPACE_ID! },
 *       agents: createAgent({
 *         name: "analyst",
 *         instructions: "You answer questions about revenue and returns.",
 *         async tools(plugins) {
 *           return { ...(await plugins.genie?.toolkit()) };
 *         },
 *       }),
 *     }),
 *   ],
 * });
 * ```
 *
 * @example Read the agents back off the AppKit instance
 * ```ts
 * const agentIds = app.mastra.list();
 * const endpoints = await app.mastra.listModels();
 * ```
 */
export class MastraPlugin extends Plugin<MastraPluginConfig> {
  // Annotated rather than left to `satisfies`: the config schema's type comes
  // from `@types/json-schema`, which this package does not depend on, so an
  // inferred manifest type cannot be named in the emitted declaration. The
  // `PluginManifest<"mastra">` parameter still carries the literal name into
  // `toPlugin()`'s factory type.
  static manifest: PluginManifest<"mastra"> = {
    name: "mastra",
    displayName: "Mastra",
    description:
      "Builds a Mastra Agent with user-scoped workspace auth (asUser) " +
      "and optional Postgres-backed Mastra Memory via the `lakebase` plugin.",
    stability: "beta",
    resources: {
      required: [],
      optional: [
        // Reuse the Genie space-id binding declared by AppKit's `genie`
        // manifest so the resource-binding shape is identical to AppKit's and
        // an existing `app.yaml` / `genie({ spaces })` wiring keeps working.
        // The built-in Genie tools talk to Genie directly through
        // `@dbx-tools/genie`, so only the binding is shared, not the plugin's
        // tools.
        ...GENIE_MANIFEST.resources.required,
      ],
    },
    config: { schema: MASTRA_CONFIG_SCHEMA },
  };

  private logger = logger(this);
  private built: BuiltAgents | null = null;
  private mastra: Mastra | null = null;
  private mastraApp: express.Express | null = null;
  private mastraServer: MastraServer | null = null;
  private readonly outputProcessorFactories: MastraOutputProcessorFactory[] = [];
  /** Code-defined workflows registered before the Mastra instance is built. */
  private readonly workflows: Record<string, AnyWorkflow> = {
    ...(this.config.workflows ?? {}),
  };
  /** Native MCP servers registered before the hosted Mastra instance is built. */
  private readonly mcpServers: Record<string, MCPServerBase> = {};
  /** Built-in MCP endpoint configuration, or null when disabled. */
  private mcp: ServerMCPConfig | null = null;
  /** Resolved feedback destinations published to server and browser clients. */
  private resolvedFeedbackModes: FeedbackDestination[] = [];
  /**
   * Resolved AppKit identity mode: the identity the chat path's Databricks
   * calls run as. Read once at setup so an invalid `genieIdentity` fails the app
   * boot rather than the first request, and so every request agrees.
   */
  private identityMode: IdentityMode = "user";
  override async setup(): Promise<void> {
    // Resolve the identity mode up front so an invalid `genieIdentity` fails the
    // app boot with a clear message rather than 500-ing the first chat request.
    this.identityMode = resolveIdentityMode(this.config.genieIdentity);
    const spaces = resolveGenieSpaces(this.config, this.context);
    this.resolvedFeedbackModes = resolveFeedbackModes(this.config.feedbackMode, {
      genie: this.config.genieAgentMode !== false && Object.keys(spaces).length > 0,
      mlflow: mlflowEnabled(),
    });
    if (this.config.observability !== false) {
      await configureNativeHttpTelemetry({
        // A low-level request without an active semantic span becomes a noisy
        // standalone trace. Requests inside an agent/tool span remain visible.
        outgoingFilter: excludeUnparentedOutgoingHttpTelemetry,
      });
      await registerAppMlflowTraceInfoProcessor();
    }
    // Wait until sibling plugins (e.g. `lakebase`) finish `setup()` so
    // the lakebase pool is valid when storage/memory are enabled.
    this.context?.onLifecycle("setup:complete", async () => {
      configureOtelPropagation();
      this.applyLakebaseAutoDefaults();
      await bootTrace().step("mastra: setup:complete", () => this.buildAgentAndServer());
      await this.mastra?.startWorkers();
    });
  }

  /**
   * The plugin instance agent-backed Databricks calls should run through for
   * `req`, honoring {@link identityMode}. Direct Genie conversation routes use
   * AppKit OBO through `asUser(req)` instead.
   *
   * In `"user"` mode (the default) this is AppKit's plugin-internal scoped
   * proxy, which runs every call inside `runInUserContext`, so `getExecutionContext()`
   * returns the caller's OBO client. Lakebase remains owned by the sibling
   * `lakebase` plugin and does not make Mastra's user-scoped routes app-only.
   * In `"service-principal"` mode it is `this`
   * unwrapped, so the same methods run in the ambient service context and
   * `getExecutionContext()` returns the app service principal's client - the same
   * "just don't enter user scope" pattern AppKit's own service-context calls use. One
   * helper covers the agent-backed workspace calls (serving catalogue, general
   * suggestions, dispatched `ask_genie`, statement fetch, feedback), so the
   * identity decision lives in one place.
   */
  private scopedSelf(req: express.Request): this {
    return useServicePrincipal(this.identityMode, req) ? this : this._asUserScoped(req);
  }

  /**
   * When the `lakebase` plugin is registered, auto-enable `storage`
   * and `memory` unless the caller opted out explicitly (`false` or a
   * custom config object). Run after `setup:complete` so the lookup
   * is reliable: any plugin that registers itself synchronously is
   * already in the registry by the time this fires.
   */
  private applyLakebaseAutoDefaults(): void {
    const hasLakebase = instance(this.context, lakebase) !== undefined;
    if (!hasLakebase) return;
    if (this.config.storage === undefined) this.config.storage = true;
    if (this.config.memory === undefined) this.config.memory = true;
  }

  /** Drain Mastra resources, then flush pending direct MLflow traces. */
  async shutdown(): Promise<void> {
    try {
      await this.mastra?.shutdown();
    } finally {
      try {
        await Promise.all([
          this.built?.disconnectMcpClients(),
          closeModelCatalogs(),
          flushDirectMlflowTracing(),
        ]);
      } catch (err) {
        this.logger.warn("error closing Mastra resources", {
          error: toError(err),
        });
      }
    }
  }

  override exports() {
    return {
      /**
       * Ids of every registered agent in registration order. Matches
       * AppKit `agents.list()` so callers can iterate the registry the
       * same way under both plugins.
       */
      list: (): string[] => Object.keys(this.built?.agents ?? {}),
      /**
       * Look up a registered agent by id. Returns `null` (not
       * undefined) when unknown so call sites can early-return without
       * a separate `in` check.
       */
      get: (id: string): Agent | null => this.built?.agents[id] ?? null,
      /**
       * The agent the client converses with when it doesn't name one.
       * Resolves to `config.defaultAgent`, the first registered id, or
       * the built-in `default` fallback.
       */
      getDefault: (): Agent | null =>
        (this.built && this.built.agents[this.built.defaultAgentId]) ?? null,
      /**
       * Register an output-processor factory before agents are built.
       *
       * Deferred sibling plugins use this generic extension point without
       * adding provider-specific behavior to the Mastra plugin.
       */
      registerOutputProcessor: (factory: MastraOutputProcessorFactory): void => {
        if (this.built) {
          throw new Error("Mastra output processors must be registered before agents are built");
        }
        this.outputProcessorFactories.push(factory);
      },
      /** Register a workflow before the hosted Mastra instance is built. */
      registerWorkflow: (key: string, workflow: AnyWorkflow): void => {
        if (this.mastra) {
          throw new Error("Mastra workflows must be registered before the instance is built");
        }
        if (this.workflows[key]) {
          throw new Error(`Mastra workflow key "${key}" is already registered`);
        }
        this.workflows[key] = workflow;
      },
      /** Registered workflow keys in insertion order. */
      listWorkflows: (): string[] => Object.keys(this.workflows),
      /** Register a native MCP server before the hosted Mastra instance is built. */
      registerMCPServer: (key: string, server: MCPServerBase): void => {
        if (this.mastra) {
          throw new Error("Mastra MCP servers must be registered before the instance is built");
        }
        if (this.mcpServers[key]) {
          throw new Error(`Mastra MCP server key "${key}" is already registered`);
        }
        this.mcpServers[key] = server;
      },
      /** Registered native MCP server keys in insertion order. */
      listMCPServers: (): string[] => Object.keys(this.mcpServers),
      /** Underlying Mastra instance for advanced use (custom routes etc.). */
      getMastra: () => this.mastra,
      /**
       * Build the `RequestContext` an agent turn driven from OUTSIDE this
       * plugin's routes needs, such as another plugin's endpoint or a scheduled
       * job.
       *
       * Mastra's user-scoped tools - `ask_genie` most visibly - read the AppKit
       * user off the request context, which only the HTTP middleware stamps.
       * Calling `agent.generate` with a raw prompt therefore answers "the data
       * source is unreachable" where the chat routes answer with real data.
       * Passing this as `requestContext` closes that gap, so an out-of-band turn
       * has exactly the capabilities a chat turn has.
       *
       * Must be called INSIDE an `asUser(req)` scope to inherit the caller's
       * OBO identity; outside one it resolves to the service principal.
       */
      createRequestContext: (
        options: { threadId?: string; resourceId?: string; requestId?: string } = {},
      ): Promise<RequestContext> => createRequestContext(options),
      /** Express subapp Mastra is mounted on; mostly for tests. */
      getMastraServer: () => this.mastraServer,
      /**
       * Fetch the workspace's Model Serving endpoints (cached). Same
       * payload the `GET /models` route returns; surfaced here so
       * other plugins / scripts can introspect the catalogue without
       * an HTTP round-trip. AppKit wraps this with `asUser(req)` for
       * OBO scoping automatically. Throws when the listing fails, since
       * there is no status code to hand back on this surface.
       */
      listModels: (): Promise<ServingEndpointSummary[]> => this.listModels(),
      /** Evict the active workspace and principal's catalog-owned overlay. */
      clearModelsCache: async (): Promise<void> => {
        const context = getExecutionContext();
        const host = await context.client.getHost();
        await using catalog = await createModelCatalogClient(undefined, {
          modelServingClient: modelCatalog.modelServingClientOption(context.client, host),
        });
        await catalog.evictWorkspace();
      },
    };
  }

  /**
   * Absolute mount this plugin's routes answer on. AppKit mounts every plugin
   * at `/api/<plugin.name>` and `this.name` honors a `config.name` override,
   * so the per-route segments (`routes.MASTRA_ROUTES`) hang off this.
   */
  private get basePath(): string {
    return `/api/${this.name}`;
  }

  override clientConfig(): Record<string, unknown> {
    // Publishing `basePath` is enough for the client to stay correct under a
    // custom mount id: the per-route segments are fixed
    // (`routes.MASTRA_ROUTES`) and the client (`MastraPluginClient`) derives
    // every endpoint from `basePath`.
    // Return widens to `Record<string, unknown>` to satisfy the
    // base-class signature; consumers read it through the typed
    // `MastraClientConfig` shape via `usePluginClientConfig<...>(...)`.
    const followUps = resolveFollowUpSuggestionsConfig(this.config.followUpSuggestions);
    const config: MastraClientConfig = MastraClientConfigSchema.parse({
      basePath: this.basePath,
      defaultAgent: this.built?.defaultAgentId ?? FALLBACK_AGENT_ID,
      agents: Object.keys(this.built?.agents ?? {}),
      feedbackModes: this.feedbackModes(),
      // Reflect the agents actually registered so the browser never reconnects
      // to a run owned by a plain agent.
      backgroundTurns: backgroundTurnsAvailable(this.built?.agents ?? {}),
      development: process.env.NODE_ENV === "development",
      followUpSources: followUpSuggestionSources(followUps?.mode ?? "none"),
      followUpSuggestionLimit: followUps?.limit,
      // In `service-principal` mode the chat works for any caller who can open
      // the app, so a UI that hides chat behind an OBO-token probe should show
      // it regardless. `"user"` mode keeps the OBO-gated behavior.
      chatAlwaysAvailable: this.identityMode === "service-principal",
    });
    return config as unknown as Record<string, unknown>;
  }

  /** Resolve the feedback destinations exposed for per-message routing. */
  private feedbackModes(): FeedbackDestination[] {
    return this.resolvedFeedbackModes;
  }

  /** Whether one feedback destination is enabled. */
  private feedbackEnabled(mode: FeedbackDestination): boolean {
    return this.resolvedFeedbackModes.includes(mode);
  }

  override injectRoutes(router: IAppRouter): void {
    this.registerModelRoutes(router);
    this.registerEmbedRoutes(router);
    this.registerApprovalSummaryRoute(router);
    this.registerSuggestionRoutes(router);
    this.registerGenieChatRoutes(router);
    this.registerFeedbackRoutes(router);
    this.registerMlflowExperimentRoute(router);
    this.registerWorkspaceIndicatorRoute(router);
    this.registerAgentRoutes(router);
  }

  /** Publish a best-effort local workspace / configured profile label. */
  private registerWorkspaceIndicatorRoute(router: IAppRouter): void {
    this.route(router, {
      name: "workspaceIndicator",
      method: "get",
      path: MASTRA_ROUTES.workspaceIndicator,
      handler: async (_req, res) => {
        const configuredProfile = process.env.DATABRICKS_CONFIG_PROFILE?.trim();
        const resolvedProfile =
          resolveProfile(configuredProfile ? { profile: configuredProfile } : {})?.name ??
          configuredProfile;

        let workspaceName: string | null = null;
        try {
          workspaceName = await workspaceClient.tryGetWorkspaceName(
            resolvedProfile ? { profile: resolvedProfile } : {},
          );
        } catch {
          // Best-effort only: if workspace lookup fails, still show the configured profile.
          workspaceName = null;
        }

        res.json(
          WorkspaceIndicatorResponseSchema.parse({
            label: workspaceName ?? resolvedProfile ?? null,
          }),
        );
      },
    });
  }

  /** Register the model-backed fallback used when a tool has no display transform. */
  private registerApprovalSummaryRoute(router: IAppRouter): void {
    this.route(router, {
      name: "approvalSummary",
      method: "post",
      path: MASTRA_ROUTES.approvalSummary,
      handler: async (req, res) => {
        const parsed = MastraApprovalSummaryRequestSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            error: "Approval request is invalid",
            fields: invalidFields(parsed.error),
          });
          return;
        }
        const signal = responseAbortSignal(res);
        try {
          const summary = await this.scopedSelf(req).approvalSummary(
            parsed.data.toolName,
            parsed.data.input,
            signal,
          );
          if (!signal.aborted) {
            res.json(MastraApprovalSummaryResponseSchema.parse({ summary }));
          }
        } catch (error) {
          this.logger.warn("approval-summary:error", { error: toError(error) });
          if (!signal.aborted) res.status(502).json({ error: "Could not explain this request" });
        }
      },
    });
  }

  /** Register model catalogue and per-agent default-model routes. */
  private registerModelRoutes(router: IAppRouter): void {
    // `GET /models` exposes the cached endpoint list so clients can
    // populate model pickers, validate `?model=` choices, etc. Must
    // be registered before the catch-all that forwards everything to
    // the Mastra subapp.
    this.route(router, {
      name: "models",
      method: "get",
      path: MASTRA_ROUTES.models,
      handler: async (req, res) => {
        const requestedSource = firstNonEmpty(req.query.modelSource);
        if (
          requestedSource !== null &&
          requestedSource !== "all" &&
          requestedSource !== "foundation" &&
          requestedSource !== "custom"
        ) {
          res.status(400).json({ error: "modelSource must be foundation, custom, or all" });
          return;
        }
        const result = await this.scopedSelf(req).listModelsResult();
        if (!result.ok) {
          this.sendFailure(res, result, "models", MODEL_CATALOGUE_FAILED_MESSAGE);
          return;
        }
        const source: ModelSource | undefined =
          requestedSource === "all" ? undefined : (requestedSource ?? "foundation");
        const endpoints = source
          ? result.data.filter((endpoint) => endpoint.modelSource === source)
          : result.data;
        const search = firstNonEmpty(req.query.search);
        const ranked = search
          ? modelCatalog
              .searchServingEndpoints(search, endpoints, source ? { modelSource: source } : {})
              .map((match) => match.endpoint)
          : endpoints;
        const limit = parseModelLimit(req.query.limit);
        res.json({ endpoints: limit === undefined ? ranked : ranked.slice(0, limit) });
      },
    });

    // `GET /default-model` (and `/default-model/:agentId`) reports what an
    // unpinned turn will use. A configured string is returned directly; an
    // automatic default resolves the highest-ranked currently available GPT
    // (or general chat fallback) from the same OBO-scoped live catalogue as
    // `/models`; a custom dynamic resolver remains null because it is call-time
    // application code.
    const handleDefaultModel = async (
      req: express.Request,
      res: express.Response,
    ): Promise<void> => {
      const requested = firstNonEmpty(req.params.agentId);
      if (requested !== null && !this.built?.agents[requested]) {
        res.status(404).json({ error: this.unknownAgentMessage(requested) });
        return;
      }
      const agentId = requested ?? this.built?.defaultAgentId ?? FALLBACK_AGENT_ID;
      const intent = this.built?.defaultModels[agentId];
      let model: string | null = null;
      if (intent?.kind === "configured") {
        model = intent.model;
      } else if (intent?.kind === "auto") {
        const result = await this.scopedSelf(req).listModelsResult();
        if (!result.ok) {
          this.sendFailure(res, result, "default-model", MODEL_CATALOGUE_FAILED_MESSAGE);
          return;
        }
        if (result.data.length > 0) {
          model = resolveDefaultModelId(this.config, result.data);
        }
      }
      res.json({
        agentId,
        model,
        displayName: model ? toModelDisplayName(model) : null,
      });
    };
    this.route(router, {
      name: "defaultModel",
      method: "get",
      path: MASTRA_ROUTES.defaultModel,
      handler: handleDefaultModel,
    });
    this.route(router, {
      name: "defaultModelByAgent",
      method: "get",
      path: `${MASTRA_ROUTES.defaultModel}/:agentId`,
      handler: handleDefaultModel,
    });
  }

  /** Register the generic chart and statement embed resolver. */
  private registerEmbedRoutes(router: IAppRouter): void {
    // `GET /embed/:type/:id` is the single resolver for every embed
    // marker the agent emits in prose (`[chart:<id>]`,
    // `[data:<id>]`, ...). `:type` selects a resolver from the
    // registry below; `:id` is that resolver's lookup key. The marker grammar
    // is type-agnostic; the client still chooses how each registered type
    // renders.
    //
    // Status codes:
    //   - 200 with the resolver's JSON body when the id resolves.
    //   - 404 when `:type` isn't registered (unsupported embed
    //     type) OR a registered resolver can't find `:id` (unknown
    //     / expired - e.g. a chart past its 1h TTL or a fabricated
    //     id the model never minted).
    //   - 400 when `:id` is empty.
    //
    // Per-type query knobs and behavior:
    //   - `chart`: long-polls the chart cache until the entry
    //     settles (`result` / `error`) or the budget elapses (then
    //     returns the still-processing entry to poll again).
    //     `?timeoutMs=<n>` (default 60s, capped 5min) tunes it.
    //   - `data`: one Statement Execution fetch under `genieIdentity`.
    //   - `visualization`: the same payload under mandatory OBO identity for
    //     direct Genie chat, whose conversations belong to the signed-in user.
    //     `?limit=<n>` caps rows (clamped to STATEMENT_ROW_CAP).
    //
    // Built once (this handler is registered once) and keyed by the
    // raw `:type` token. Each resolver gets the request (for query
    // parsing + OBO scoping) and an `AbortSignal` bridged off the
    // connection `close` event so a long-poll unblocks the instant
    // the client disconnects. `undefined` from a resolver maps to a
    // clean 404; thrown errors bubble through `next(err)`.
    const embedResolvers: Record<string, EmbedResolver> = {
      chart: (req, id, signal) => {
        const timeoutMs = parseTimeoutMs(req.query.timeoutMs);
        return this.scopedSelf(req).fetchChartEntry(req, id, {
          ...(timeoutMs !== undefined ? { timeoutMs } : {}),
          signal,
        });
      },
      data: (req, id, signal) => {
        const limit = parseStatementLimit(req.query.limit);
        return this.scopedSelf(req).fetchStatement(id, {
          ...(limit !== undefined ? { limit } : {}),
          signal,
        });
      },
      visualization: (req, id, signal) => {
        const limit = parseStatementLimit(req.query.limit);
        return this._asUserScoped(req).fetchStatement(id, {
          ...(limit !== undefined ? { limit } : {}),
          signal,
        });
      },
    };

    this.route(router, {
      name: "embed",
      method: "get",
      path: `${MASTRA_ROUTES.embed}/:type/:id`,
      handler: async (req, res) => {
        const type = req.params.type as string;
        const id = req.params.id as string;
        const resolve = embedResolvers[type];
        if (!resolve) {
          this.logger.warn("embed:unsupported", {
            status: 404,
            type,
            id,
            method: req.method,
            path: req.path,
          });
          res.status(404).json({ error: `unsupported embed type: ${type}` });
          return;
        }
        // Bridge response close onto an AbortSignal so a client disconnect
        // releases long-poll and workspace calls immediately.
        const signal = responseAbortSignal(res);
        const result = await resolve(req, id, signal);
        if (signal.aborted) return;
        if (!result.ok) {
          this.sendFailure(res, result, `embed:${type}`, `Could not resolve the ${type} embed`);
          return;
        }
        if (result.data === undefined) {
          // A cache miss is security-deliberately ambiguous: unknown, expired,
          // or owned by another identity all map to the same 404. Log the
          // opaque id and those possible causes so a fabricated marker is
          // diagnosable from the server without disclosing which cause applied.
          this.logger.warn(`embed:${type}:not-found`, {
            status: 404,
            type,
            id,
            method: req.method,
            path: req.path,
            reason: "unknown, expired, or owned by another identity",
          });
          res.status(404).json({ error: `${type} not found` });
          return;
        }
        res.json(result.data);
      },
    });
  }

  /** Register default and agent-qualified suggestion routes. */
  private registerSuggestionRoutes(router: IAppRouter): void {
    // `GET /suggestions` (and `/suggestions/:agentId`) returns the
    // curated starter questions for the agent's Genie space(s) - the
    // author-configured `sample_questions`, surfaced as one-tap
    // prompts on the chat empty state. Returns `{ questions: [] }`
    // when no Genie space is wired so the client renders a bare
    // empty state (no built-in example prompts). The `:agentId`
    // segment is accepted for URL symmetry with the chat / history
    // routes; Genie spaces are resolved per-plugin, not per-agent,
    // so it doesn't change the result. The space lookup uses the configured
    // agent-backed identity.
    const handleSuggestions = async (
      req: express.Request,
      res: express.Response,
    ): Promise<void> => {
      const signal = responseAbortSignal(res);
      const result = await this.scopedSelf(req).fetchSuggestions(signal);
      if (signal.aborted) return;
      if (!result.ok) {
        // Suggestions are a non-critical enhancement; a lookup failure should
        // leave the chat usable with a bare empty state rather than surfacing
        // the upstream status. Log and degrade.
        this.logger.warn("suggestions:error", {
          status: result.status,
          error: toError(result.message),
        });
        res.json({ questions: [] });
        return;
      }
      res.json({ questions: result.data });
    };
    this.route(router, {
      name: "suggestions",
      method: "get",
      path: MASTRA_ROUTES.suggestions,
      handler: handleSuggestions,
    });
    this.route(router, {
      name: "suggestionsByAgent",
      method: "get",
      path: `${MASTRA_ROUTES.suggestions}/:agentId`,
      handler: handleSuggestions,
    });
    this.route(router, {
      name: "suggestionGeneration",
      method: "post",
      path: MASTRA_ROUTES.suggestionGeneration,
      handler: async (req, res) => {
        const parsed = MastraSuggestionGenerationRequestSchema.safeParse(req.body);
        if (!parsed.success) {
          this.logger.warn("suggestions:generate-invalid", { error: parsed.error });
          res.status(400).json({
            error: "Suggestion context or options are invalid",
            fields: invalidFields(parsed.error),
          });
          return;
        }
        const signal = responseAbortSignal(res);
        const questions = await this.scopedSelf(req).generateSuggestions(parsed.data, signal);
        if (!signal.aborted) res.json({ questions });
      },
    });
  }

  /**
   * Register the direct Genie chat routes. Each route is scoped to one Genie
   * space alias and sits directly on the Genie APIs under AppKit's OBO user
   * context: conversations are threads, Genie messages are history, and a turn
   * streams the same AI SDK chunks as an agent's `ask_genie` call. Nothing is
   * written to Mastra Memory.
   */
  private registerGenieChatRoutes(router: IAppRouter): void {
    const path = (...parts: string[]) => genieRoutePath(":alias", ...parts);
    const { chat: chatSegment, messages, suggestions, threads } = MASTRA_ROUTES;
    /** Resolve the route's alias, answering 404 when no such space is configured. */
    const spaceFor = (req: express.Request, res: express.Response): GenieChatSpace | undefined => {
      const alias = req.params.alias as string;
      const configured = resolveGenieSpaces(this.config, this.context)[alias];
      if (configured) {
        return {
          alias,
          spaceId: configured.spaceId,
          visualization: this.config.genieVisualization,
        };
      }
      res.status(404).json({ error: `Unknown Genie space alias "${alias}"` });
      return undefined;
    };
    const requestVisualization = (req: express.Request): GenieChatSpace["visualization"] => {
      const raw = typeof req.query.visualization === "string" ? req.query.visualization : undefined;
      if (!raw) return undefined;
      const parsed = GenieVisualizationModeSchema.safeParse(raw);
      return parsed.success ? parsed.data : undefined;
    };
    this.route(router, {
      name: "genieDiagnostic",
      method: "get",
      path: path(threads, ":threadId", MASTRA_ROUTES.diagnostic),
      handler: async (req, res) => {
        res.setHeader("Cache-Control", "private, no-store");
        const space = spaceFor(req, res);
        if (!space) return;
        const parsed = GenieDiagnosticRequestSchema.safeParse({
          conversationId: req.params.threadId,
        });
        if (!parsed.success || !requestAccessToken(req)) {
          res.json({ url: null });
          return;
        }
        try {
          const result = await this._asUserScoped(req).fetchGenieDiagnosticLink(
            space.spaceId,
            parsed.data.conversationId,
            responseAbortSignal(res),
          );
          res.json(result);
        } catch {
          res.json({ url: null });
        }
      },
    });
    this.route(router, {
      name: "genieChat",
      method: "post",
      path: path(chatSegment),
      handler: async (req, res) => {
        const space = spaceFor(req, res);
        if (!space) return;
        const parsed = GenieChatRequestSchema.safeParse(req.body);
        if (!parsed.success) {
          res
            .status(400)
            .json({ error: "question is required", fields: invalidFields(parsed.error) });
          return;
        }
        const request = parsed.data;
        await this._asUserScoped(req).streamGenieChat(
          res,
          {
            ...space,
            visualization: request.visualization ?? space.visualization,
          },
          request,
          responseAbortSignal(res),
        );
      },
    });
    this.route(router, {
      name: "genieThreads",
      method: "get",
      path: path(threads),
      handler: async (req, res) => {
        const space = spaceFor(req, res);
        if (!space) return;
        const result = await this._asUserScoped(req).genieConversationRead((client) =>
          listGenieThreads(client, space),
        );
        if (!result.ok) {
          this.sendFailure(res, result, "genie-threads", "Could not list Genie conversations");
          return;
        }
        res.json({ threads: result.data });
      },
    });
    this.route(router, {
      name: "genieThreadMessages",
      method: "get",
      path: path(threads, ":threadId", messages),
      handler: async (req, res) => {
        const space = spaceFor(req, res);
        if (!space) return;
        const threadId = req.params.threadId as string;
        const result = await this._asUserScoped(req).genieConversationRead((client) =>
          listGenieThreadMessages({
            client,
            space: {
              ...space,
              visualization: requestVisualization(req) ?? space.visualization,
            },
            conversationId: threadId,
          }),
        );
        if (!result.ok) {
          this.sendFailure(res, result, "genie-messages", "Could not load the Genie conversation");
          return;
        }
        res.json({ messages: result.data });
      },
    });
    this.route(router, {
      name: "genieVisualization",
      method: "get",
      path: path(
        threads,
        ":threadId",
        messages,
        ":messageId",
        MASTRA_ROUTES.attachments,
        ":attachmentId",
        MASTRA_ROUTES.visualization,
      ),
      handler: async (req, res) => {
        const space = spaceFor(req, res);
        if (!space) return;
        const signal = responseAbortSignal(res);
        const result = await this._asUserScoped(req).genieConversationRead((client) =>
          downloadGenieVisualization(
            {
              space_id: space.spaceId,
              conversation_id: req.params.threadId as string,
              message_id: req.params.messageId as string,
              attachment_id: req.params.attachmentId as string,
            },
            { workspaceClient: client, context: signal },
          ),
        );
        if (signal.aborted) return;
        res.setHeader("Cache-Control", "private, no-store");
        res.setHeader("X-Content-Type-Options", "nosniff");
        if (!result.ok) {
          this.sendFailure(
            res,
            result,
            "genie-visualization",
            "Could not download the Genie visualization",
          );
          return;
        }
        res.type("image/png").send(Buffer.from(result.data));
      },
    });
    this.route(router, {
      name: "genieThreadDelete",
      method: "delete",
      path: path(threads, ":threadId"),
      handler: async (req, res) => {
        const space = spaceFor(req, res);
        if (!space) return;
        const threadId = req.params.threadId as string;
        const result = await this._asUserScoped(req).genieConversationWrite((client) =>
          deleteGenieThread(client, space, threadId),
        );
        if (!result.ok) {
          this.sendFailure(
            res,
            result,
            "genie-thread-delete",
            "Could not delete the Genie conversation",
          );
          return;
        }
        res.status(204).end();
      },
    });
    this.route(router, {
      name: "genieThreadMessageDelete",
      method: "delete",
      path: path(threads, ":threadId", messages, ":messageId"),
      handler: async (req, res) => {
        const space = spaceFor(req, res);
        if (!space) return;
        const threadId = req.params.threadId as string;
        const messageId = req.params.messageId as string;
        const result = await this._asUserScoped(req).genieConversationWrite((client) =>
          deleteGenieThreadMessage(client, space, threadId, messageId),
        );
        if (!result.ok) {
          this.sendFailure(
            res,
            result,
            "genie-message-delete",
            "Could not delete the Genie message",
          );
          return;
        }
        res.status(204).end();
      },
    });
    this.route(router, {
      name: "genieSuggestions",
      method: "get",
      path: path(suggestions),
      handler: async (req, res) => {
        const space = spaceFor(req, res);
        if (!space) return;
        const result = await this._asUserScoped(req).fetchSuggestions(undefined, {
          [space.alias]: { spaceId: space.spaceId },
        });
        res.json({ questions: result.ok ? result.data : [] });
      },
    });
  }

  /**
   * Stream one direct Genie turn to `res` under AppKit's OBO user context.
   * Direct conversations cannot use the shared service principal because Genie
   * owns them under the Databricks caller.
   */
  private async streamGenieChat(
    res: express.Response,
    space: GenieChatSpace,
    request: GenieChatRequest,
    signal: AbortSignal,
  ): Promise<void> {
    const context = getExecutionContext();
    const client = context.client;
    const requestContext = new RequestContext<unknown>(
      Object.entries(request.requestContext ?? {}),
    );
    clearTrustedRequestContext(requestContext);
    const applicationContext = requestContext.toJSON();
    await stampRequestContextUser(requestContext);
    const memory = await this.built?.agents[this.built.defaultAgentId]?.getMemory({
      requestContext,
    });
    await pipeUIMessageStreamToResponse({
      response: res,
      stream: genieChatStream({
        client,
        space,
        request: {
          question: request.question,
          ...(request.conversationId ? { conversationId: request.conversationId } : {}),
          ...(Object.keys(applicationContext).length > 0
            ? { requestContext: applicationContext }
            : {}),
        },
        ...(memory ? { memory } : {}),
        requestContext,
        signal,
      }),
    });
  }

  /** Resolve diagnostics only under the signed-in caller's manager capability. */
  private fetchGenieDiagnosticLink(spaceId: string, conversationId: string, signal: AbortSignal) {
    return genieDiagnosticLink(spaceId, conversationId, signal);
  }

  /** Run one Genie conversation read under the active request identity. */
  private genieConversationRead<T>(
    read: (client: ReturnType<typeof getExecutionContext>["client"]) => Promise<T>,
  ): Promise<ExecutionResult<T>> {
    const client = getExecutionContext().client;
    return this.execute(() => read(client), genieConversationReadDefaults);
  }

  /** Run one Genie conversation write under the active request identity. */
  private genieConversationWrite(
    write: (client: ReturnType<typeof getExecutionContext>["client"]) => Promise<void>,
  ): Promise<ExecutionResult<void>> {
    const client = getExecutionContext().client;
    return this.execute(() => write(client), genieConversationWriteDefaults);
  }

  /** Register every feedback destination enabled by plugin mode. */
  private registerFeedbackRoutes(router: IAppRouter): void {
    this.route(router, {
      name: "feedback",
      method: "post",
      path: MASTRA_ROUTES.feedback,
      handler: async (req, res) => {
        if (this.resolvedFeedbackModes.length === 0) {
          res.status(404).json({ ok: false });
          return;
        }
        const parsed = MastraFeedbackRequestSchema.safeParse(req.body);
        if (!parsed.success) {
          // A Zod issue string quotes the received body back, so only the
          // offending field names travel; the full issue list is logged.
          this.logger.warn("feedback:invalid", { error: parsed.error });
          res.status(400).json({
            ok: false,
            error: INVALID_FEEDBACK_MESSAGE,
            fields: invalidFields(parsed.error),
          });
          return;
        }
        if (!this.feedbackEnabled(parsed.data.mode)) {
          res.status(400).json({ ok: false, error: INVALID_FEEDBACK_MESSAGE });
          return;
        }
        if (parsed.data.mode === "genie") {
          const result = await this.scopedSelf(req).sendGenieFeedback(parsed.data);
          if (!result.ok) {
            this.sendFailure(res, result, "genie-feedback", "Feedback could not be recorded");
            return;
          }
          res.json({ ok: true });
          return;
        }
        const sourceId = requestUserEmail(req) ?? requestUserId(req);
        const result = await this.logFeedback(parsed.data, sourceId);
        if (!result.ok) {
          this.sendFailure(res, result, "feedback", "Feedback could not be recorded");
          return;
        }
        const assessmentId = result.data;
        res.json({
          ok: assessmentId !== undefined,
          ...(assessmentId ? { assessmentId } : {}),
        });
      },
    });
  }

  /** Register the best-effort per-viewer MLflow experiment debug link. */
  private registerMlflowExperimentRoute(router: IAppRouter): void {
    this.route(router, {
      name: "mlflowExperiment",
      method: "get",
      path: MASTRA_ROUTES.mlflowExperiment,
      handler: async (req, res) => {
        if (!mlflowEnabled()) {
          res.json({ url: null, tracePrefix: null });
          return;
        }
        const hasOboToken = requestAccessToken(req) !== undefined;
        const userName = requestUserEmail(req);
        const userId = requestUserId(req);
        const viewer = {
          ...(userName ? { userName } : {}),
          ...(userId ? { userId } : {}),
          ...(hasOboToken ? { workspaceUser: true } : {}),
        };
        let result = hasOboToken
          ? await this._asUserScoped(req).fetchMlflowExperimentViewerUrl()
          : undefined;
        if (!result?.ok || !result.data) {
          result = await this.fetchMlflowExperimentUrl(viewer);
        }
        const url = result.ok ? (result.data ?? null) : null;
        if (!url) {
          res.json({ url: null, tracePrefix: null });
          return;
        }
        const tracePrefix = await this.fetchMlflowTracePrefix();
        res.json({
          url,
          tracePrefix: tracePrefix.ok ? (tracePrefix.data ?? null) : null,
        });
      },
    });
  }

  /** Register the gated Mastra catch-all after every explicit route. */
  private registerAgentRoutes(router: IAppRouter): void {
    // Middleware rather than `this.route`: this is the catch-all that hands
    // every remaining method / path pair to the Mastra sub-app, so it has no
    // single method or path to register under.
    router.use((req, res, next) => {
      if (!this.mastraApp) return res.status(503).end();
      // Gate the stock Mastra surface before dispatch. In the default
      // "scoped" mode only agent inference, read-only agent metadata, this
      // plugin's own `/route/*` routes, and (when enabled) MCP reach Mastra;
      // admin / mutating / bulk-export routes are refused here. `req.path`
      // is mount-relative under the plugin mount. See `server.ts`.
      if (
        !isMastraRequestAllowed(req.method, req.path, {
          access: MastraApiAccessSchema.parse(this.config.apiAccess),
          mcpPath: this.mcp?.path ?? null,
          mcpServerIds: new Set(Object.keys(this.mcpServers)),
        })
      ) {
        res.status(403).json({ error: "Endpoint not exposed to the client (apiAccess=scoped)" });
        return;
      }
      // Dispatch through a real method, NOT the `mastraApp` property. The
      // AppKit `asUser(req)` proxy wraps function-valued props with
      // `value.bind(target)`. `mastraApp` is an express app whose `.bind` is
      // the HTTP BIND route registrar (express defines a method per HTTP verb,
      // and BIND is one), not `Function.prototype.bind` - so binding it through
      // the proxy registers a bogus route and crashes `pathToRegexp`
      // ("path must be a string ..."). This only manifests in production where
      // an OBO token makes `scopedSelf` return the proxy. `dispatchMastra`
      // is a plain method (its `.bind` is the normal one) and invokes
      // `this.mastraApp` off the real target, keeping the OBO scope active.
      return this.scopedSelf(req).dispatchMastra(req, res, next);
    });
  }

  /**
   * Map a failed {@link ExecutionResult} onto the response: the status the
   * execution pipeline resolved, paired with `clientMessage` rather than the
   * result's own text, which can carry upstream detail. The full message is
   * logged under `<operation>:error`.
   */
  private sendFailure(
    res: express.Response,
    result: { status: number; message: string },
    operation: string,
    clientMessage: string,
  ): void {
    this.logger.warn(`${operation}:error`, {
      status: result.status,
      error: toError(result.message),
    });
    if (res.headersSent) return;
    res.status(result.status).json({ error: clientMessage });
  }

  /** 404 body for a request naming an agent that isn't registered. */
  private unknownAgentMessage(agentId: string): string {
    const registered = Object.keys(this.built?.agents ?? {});
    return `Unknown agent "${agentId}". Registered agents: ${registered.join(", ") || "none"}`;
  }

  /**
   * Invoke the Mastra express sub-app. Exists as a method (instead of reading
   * `this.mastraApp` through the `asUser(req)` proxy at the call site) so the
   * proxy binds this plain method - whose `.bind` is `Function.prototype.bind`
   * - rather than the express app, whose `.bind` is the HTTP BIND route
   * registrar (see the note in `injectRoutes`). Runs inside the user scope so
   * `getExecutionContext()` returns the OBO client for the agent/model
   * resolvers.
   */
  private dispatchMastra(
    req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ): void {
    this.mastraApp!(req, res, next);
  }

  /**
   * Implementation backing the `/suggestions` route. Runs inside the
   * AppKit user-context proxy so `getExecutionContext()` returns the
   * OBO-scoped client. Resolves the plugin's Genie spaces and merges
   * their curated `sample_questions` (see {@link collectSpaceSuggestions}).
   * `only` narrows the lookup to the given spaces (the direct Genie chat
   * passes its own). Returns `[]` when no Genie space is configured so the
   * client shows a bare empty state instead of built-in example prompts.
   */
  private async fetchSuggestions(
    signal?: AbortSignal,
    only?: Record<string, GenieSpaceConfig>,
  ): Promise<ExecutionResult<string[]>> {
    const spaces = only ?? resolveGenieSpaces(this.config, this.context);
    if (Object.keys(spaces).length === 0) return { ok: true, data: [] };
    const client = getExecutionContext().client;
    return this.execute((executeSignal) => {
      const combined = combineAbortSignals(signal, executeSignal);
      return collectSpaceSuggestions({
        spaces,
        client,
        ...(combined ? { signal: combined } : {}),
      });
    }, genieSuggestionDefaults);
  }

  /** Generate bounded next questions through the shared ChatFast suggestion service. */
  private async generateSuggestions(
    request: ReturnType<typeof MastraSuggestionGenerationRequestSchema.parse>,
    signal?: AbortSignal,
  ): Promise<string[]> {
    const requestContext = await createRequestContext();
    return suggestQuestions(this.config, request.context, {
      maxSuggestions: request.maxSuggestions,
      maxTokens: request.maxTokens,
      existingSuggestions: request.existingSuggestions,
      ...(request.instructions ? { instructions: request.instructions } : {}),
      requestContext,
      ...(signal ? { abortSignal: signal } : {}),
    });
  }

  /** Generate one grounded approval explanation through the shared fast model. */
  private async approvalSummary(
    toolName: string,
    input: unknown,
    signal?: AbortSignal,
  ): Promise<string> {
    return summarizeApproval(this.config, toolName, input, {
      requestContext: await createRequestContext(),
      ...(signal ? { abortSignal: signal } : {}),
    });
  }

  /**
   * Implementation backing the `/route/feedback` route. Runs inside the
   * AppKit request context. The workspace client writes the assessment and
   * the trusted forwarded identity attributes it to the signed-in user.
   * Returns the
   * created assessment id on success, or `undefined` on a soft failure
   * (see {@link logFeedback} in `./mlflow.js`).
   */
  private async logFeedback(
    feedback: MlflowFeedbackRequest,
    attributedSourceId?: string,
  ): Promise<ExecutionResult<string | undefined>> {
    const ctx = getExecutionContext();
    const sourceId =
      attributedSourceId ??
      ("userEmail" in ctx && ctx.userEmail
        ? ctx.userEmail
        : "userId" in ctx
          ? ctx.userId
          : ctx.serviceUserId);
    return this.execute(
      () =>
        logFeedback(ctx.client, {
          ...feedback,
          ...(sourceId ? { sourceId } : {}),
        }),
      feedbackWriteDefaults,
    );
  }

  /** Send Agent Mode rating and comment directly to the originating Genie message. */
  private sendGenieFeedback(input: GenieFeedbackRequest): Promise<ExecutionResult<void>> {
    const client = getExecutionContext().client;
    return this.execute(
      (signal) =>
        sendGenieMessageFeedback(
          {
            space_id: input.spaceId,
            conversation_id: input.conversationId,
            message_id: input.messageId,
            rating: input.rating,
            ...(input.comment ? { comment: input.comment } : {}),
          },
          {
            workspaceClient: client,
            ...(signal ? { context: signal } : {}),
          },
        ),
      feedbackWriteDefaults,
    );
  }

  /**
   * Resolve an experiment link under the active request identity. The helper
   * returns no URL unless the viewer has effective read access.
   */
  private async fetchMlflowExperimentUrl(
    viewer: { userName?: string; userId?: string; workspaceUser?: boolean } = {},
  ): Promise<ExecutionResult<string | undefined>> {
    const client = getExecutionContext().client;
    return this.execute(() => mlflowExperimentManagerUrl(client, viewer), feedbackWriteDefaults);
  }

  /** Verify experiment visibility through the active user's OBO client. */
  private async fetchMlflowExperimentViewerUrl(): Promise<ExecutionResult<string | undefined>> {
    const client = getExecutionContext().client;
    return this.execute(() => mlflowExperimentViewerUrl(client), feedbackWriteDefaults);
  }

  /** Resolve the configured UC trace prefix for an authorized Debug link. */
  private async fetchMlflowTracePrefix(): Promise<ExecutionResult<string | undefined>> {
    const client = getExecutionContext().client;
    return this.execute(() => mlflowUcTracePrefix(client), feedbackWriteDefaults);
  }

  /**
   * Implementation backing the `data` embed resolver
   * (`GET /embed/data/:id`). Runs inside the AppKit user-context proxy so
   * `getExecutionContext()` returns the OBO-scoped workspace
   * client, then reuses the same `fetchStatementData` pipeline
   * the `get_statement` tool runs so the LLM and the UI see the
   * exact same shape for the same statement.
   *
   * Resolves to `undefined` data for upstream 404s so the route can map them
   * to a clean HTTP 404; any other failure comes back as a non-`ok` result
   * carrying the status to answer with.
   */
  private async fetchStatement(
    statementId: string,
    options: { limit?: number; signal?: AbortSignal } = {},
  ): Promise<ExecutionResult<StatementData | undefined>> {
    const client = getExecutionContext().client;
    const limit = Math.min(options.limit ?? STATEMENT_ROW_CAP, STATEMENT_ROW_CAP);
    const result = await this.execute(
      async (executeSignal) => {
        const combined = combineAbortSignals(options.signal, executeSignal);
        try {
          const { data, visualization } = await fetchStatementEmbedData(client, statementId, {
            limit,
            ...(combined ? { signal: combined } : {}),
          });
          return {
            columns: data.columns,
            rows: data.rows,
            rowCount: data.rowCount,
            truncated: data.rows.length < data.rowCount,
            visualization,
          };
        } catch (err) {
          // AppKit's persistent cache serializes callback results with
          // JSON.stringify. `undefined` cannot be serialized into its BYTEA
          // value, so keep a cache-safe null sentinel inside execute() and
          // translate it to the route's `undefined` not-found contract below.
          if (errorContext(err).notAccessible) return null;
          throw err;
        }
      },
      {
        default: {
          ...statementDataDefaults.default,
          // Namespaced so the key can't collide with another cache sharing the
          // manager, and keyed on `limit` because the slice is part of the
          // payload.
          cache: {
            ...statementDataDefaults.default.cache,
            cacheKey: [STATEMENT_CACHE_NAMESPACE, statementId, limit],
          },
        },
      },
    );
    if (!result.ok) return result;
    return { ok: true, data: result.data ?? undefined };
  }

  /**
   * Implementation backing the `chart` embed resolver
   * (`GET /embed/chart/:id`). Runs inside the AppKit user-context proxy so the
   * lookup is namespaced to the calling identity: a chart minted for another
   * user is indistinguishable from an unknown id, and the route answers 404.
   *
   * The key is built from {@link attributedUserId} - the same rule that named
   * the identity the chart was written under - rather than from the ambient
   * execution context alone. In `service-principal` mode the ambient context is
   * the SP for every caller, so keying off it alone missed every chart the
   * turn had written under the forwarded user and the UI showed each one as
   * expired. `req` is read inside the method, not at the call site, so the
   * execution context is the scoped one.
   */
  private async fetchChartEntry(
    req: express.Request,
    chartId: string,
    options: { timeoutMs?: number; signal: AbortSignal },
  ): Promise<ExecutionResult<Chart | undefined>> {
    const userKey = attributedUserId(getExecutionContext(), requestUserId(req));
    return this.execute(
      (executeSignal) =>
        fetchChart(chartId, {
          userKey,
          ...(options.timeoutMs !== undefined ? { timeoutMs: options.timeoutMs } : {}),
          signal: combineAbortSignals(options.signal, executeSignal) ?? options.signal,
        }),
      chartFetchDefaults,
    );
  }

  /**
   * Implementation backing the `/models` route. Runs inside the AppKit
   * user-context proxy so `getExecutionContext()` returns the OBO-scoped
   * client and the catalogue reflects what the caller can invoke.
   */
  private async listModelsResult(): Promise<ExecutionResult<ServingEndpointSummary[]>> {
    return this.execute(async () => {
      const context = getExecutionContext();
      const client = context.client;
      const host = await client.getHost();
      const serving = resolveServingConfig(this.config);
      await using catalog = await createModelCatalogClient(undefined, {
        modelServingClient: modelCatalog.modelServingClientOption(client, host),
        workspaceCache: { refreshAfterMs: serving.ttlMs },
      });
      const endpoints = await modelCatalog.loadServingEndpointSummaries(catalog);
      return await withModelRouterEndpoints(endpoints, client);
    }, modelCatalogueDefaults);
  }

  /**
   * Implementation backing the `listModels` export. The programmatic surface
   * carries no status code, so a failed execution becomes a throw with a
   * stable message; the routes branch on the {@link ExecutionResult} instead.
   */
  private async listModels(): Promise<ServingEndpointSummary[]> {
    const result = await this.listModelsResult();
    if (result.ok) return result.data;
    this.logger.warn("listModels:error", {
      status: result.status,
      error: toError(result.message),
    });
    throw new ExecutionError(MODEL_CATALOGUE_FAILED_MESSAGE);
  }

  /**
   * Wire Mastra's tracer into OTel through `@mastra/otel-bridge`. Deployed Apps
   * use the provider AppKit registered during `createApp`; local direct MLflow
   * tracing uses its own global provider when no OTLP exporter exists.
   */
  private async buildObservabilityFromConfig(): Promise<Observability | undefined> {
    return buildObservability({
      serviceName: this.name,
      enabled: this.config.observability,
      tracerProvider: await deferredNativeTracerProvider(),
    });
  }

  private async buildAgentAndServer(): Promise<void> {
    const memoryPool = needsLakebase(this.config)
      ? createMastraLakebasePool(
          require(this.context, lakebase, this.config).exports().getPgConfig(),
        )
      : undefined;
    const memoryBuilder = createMemoryBuilder(this.config, memoryPool);

    // Build every agent declared in `config.agents` (or the built-in
    // fallback when none are declared). Each agent's `model` resolves
    // workspace URL + bearer at call time so concurrent requests get
    // distinct user identities; the `asUser(req)` scope around
    // `handleChat` is what lets `getExecutionContext()` return the
    // right user inside the resolver.
    // Materialize any remote Agent-Skill sources ONCE at startup. Runs
    // outside a request scope, so it uses the app service principal's client
    // and defaults to the shared workspace Assistant skills tree; a source
    // backed by local or memory storage is converted into native agent-level
    // skills; Databricks workspace directories remain search-discovered.
    // Remote skills and the observability build share no inputs, so they run
    // together. Agent construction and Mastra init below still wait for both.
    const boot = bootTrace();
    const [provisioned, observability] = await Promise.all([
      boot.step("mastra: provisionRemoteSkills", () =>
        provisionRemoteSkills(this.config.remoteSkills),
      ),
      boot.step("mastra: buildObservability", () => this.buildObservabilityFromConfig()),
    ]);
    if (provisioned.skillNames.length > 0) {
      this.logger.info("remote skills configured", {
        skills: provisioned.skillNames,
        databricksBasePath: provisioned.databricksBasePath,
        localSkillMounts: provisioned.localSkillMounts.length,
        standardSkillMounts: provisioned.standardSkillMounts.length,
      });
    }

    const localSkillMounts = [
      ...(this.config.localSkillMounts ?? []),
      ...provisioned.localSkillMounts,
    ];
    const standardSkills = await inlineSkillsFromLocalMounts([
      ...(this.config.localSkillMounts ?? []),
      ...provisioned.standardSkillMounts,
    ]);
    this.built = await boot.step("mastra: buildAgents", () =>
      buildAgents({
        config: this.config,
        context: this.context,
        memoryBuilder,
        outputProcessorFactories: this.outputProcessorFactories,
        log: this.logger,
        extraSkillMounts: localSkillMounts,
        standardSkills,
        excludedWorkspaceSkillNames: provisioned.skillNames,
      }),
    );

    // `mastra.server.apiRoutes` is only honored by Mastra's standalone
    // dev server. Since we're hosting Mastra inside our own Express
    // subapp via `@mastra/express`, custom routes must be passed to
    // the `MastraServer` constructor directly.
    //
    // `storage` here is *Mastra-instance-level* and persists workflow
    // snapshots (where suspended `requireApproval` tool calls live).
    // It's separate from each agent's `Memory.storage`, which only
    // covers thread / message history. Without it,
    // `agent.resumeStream()` errors with "could not find a suspended
    // run" and the approval UI hangs after the user clicks Approve.
    const instanceStorage = memoryBuilder?.instanceStorage();
    const registeredTools = registeredMastraTools(this.built.ambientTools);
    const mcpConfig = typeof this.config.mcp === "object" ? this.config.mcp : undefined;
    this.mcp =
      this.config.mcp === false
        ? null
        : mcpServerOptions({
            tools: registeredTools,
            ...(mcpConfig ? { config: mcpConfig } : {}),
            name: MastraPlugin.manifest.displayName,
          });
    this.mastra = new Mastra({
      agents: this.built.agents,
      ...(Object.keys(this.workflows).length > 0 ? { workflows: this.workflows } : {}),
      ...(Object.keys(this.mcpServers).length > 0 ? { mcpServers: this.mcpServers } : {}),
      tools: registeredTools,
      ...(instanceStorage ? { storage: instanceStorage } : {}),
      ...(observability ? { observability } : {}),
      server: { mcp: this.mcp ?? { enabled: false } },
    });
    this.mastraApp = express();
    attachRoutePatchMiddleware(this.mastraApp);
    // Stamp chat request/response onto the HTTP root span so MLflow's
    // UC `*_trace_unified` view can surface them (Mastra's own
    // `mastra.agent_run.*` attributes sit on a child span the view
    // never reads). Must run before `MastraServer.init` so the layer
    // sits ahead of the agent routes.
    attachChatTurnTelemetry(this.mastraApp, {
      identity: (request) =>
        useServicePrincipal(this.identityMode, request) ? "service-principal" : "obo",
    });
    const { MastraServer } = await import("./_server-adapter.ts");
    const mastraServer = new MastraServer(
      this.config,
      { mlflowFeedback: this.feedbackEnabled("mlflow") },
      {
        app: this.mastraApp,
        mastra: this.mastra,
        prefix: "",
        customApiRoutes: [
          ...agentChatRoutes(this.config),
          workflowRoute({
            path: MASTRA_ROUTES.workflowStream,
            version: "v7",
          }),
        ],
      },
    );
    this.mastraServer = mastraServer;
    await boot.step("mastra: server init", () => mastraServer.init());
    attachStaleResumeRecovery(this.mastraApp);
    this.logger.info("ready", {
      agents: Object.keys(this.built.agents),
      workflows: Object.keys(this.workflows),
      defaultAgent: this.built.defaultAgentId,
      backgroundTurns: backgroundTurnsAvailable(this.built.agents),
      apiAccess: MastraApiAccessSchema.parse(this.config.apiAccess),
      mcp: this.mcp ? `${this.basePath}${this.mcp.path}` : "off",
      lakebase: memoryPool !== undefined,
      feedback: this.feedbackModes(),
      observability: observability !== undefined ? "mlflow" : "off",
    });
  }
}

/**
 * Resolver for one embed `<type>` behind the generic
 * `GET /embed/:type/:id` route. Returns the JSON body to send on
 * success, or `undefined` to signal a 404 (unknown / expired id).
 * `signal` aborts when the client disconnects so long-polling
 * resolvers (e.g. `chart`) unblock immediately.
 */
type EmbedResolver = (
  req: express.Request,
  id: string,
  signal: AbortSignal,
) => Promise<ExecutionResult<unknown>>;

/**
 * Parse the optional `?timeoutMs=<n>` query parameter from a
 * `GET /embed/chart/:id` request. Accepts a positive integer up
 * to {@link MAX_EMBED_POLL_TIMEOUT_MS} (clamped) and rejects everything else
 * as `undefined` so {@link fetchChart} falls back to its default.
 * Express produces `string | string[] | undefined`; we normalize
 * to the first scalar before parsing.
 */
function parseTimeoutMs(raw: unknown): number | undefined {
  const v = Array.isArray(raw) ? raw[0] : raw;
  if (typeof v !== "string") return undefined;
  const n = toNumber(v);
  if (n === undefined || n <= 0) return undefined;
  return Math.min(Math.floor(n), MAX_EMBED_POLL_TIMEOUT_MS);
}

/**
 * Parse the optional `?limit=<n>` query parameter from a
 * `GET /embed/data/:id` request. Accepts a non-negative
 * integer and lets the route clamp to `STATEMENT_ROW_CAP`;
 * rejects anything else as `undefined` so the route falls back
 * to the server-side cap.
 */
function parseStatementLimit(raw: unknown): number | undefined {
  const v = Array.isArray(raw) ? raw[0] : raw;
  if (typeof v !== "string") return undefined;
  const n = toNumber(v);
  if (n === undefined || n < 0) return undefined;
  return Math.floor(n);
}

/** Parse the optional positive `?limit=<n>` used by the model catalogue route. */
function parseModelLimit(raw: unknown): number | undefined {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== "string") return undefined;
  const parsed = toNumber(value);
  if (parsed === undefined || parsed <= 0) return undefined;
  return Math.floor(parsed);
}

/**
 * Register the Mastra plugin on an AppKit app. Mounts the agents, the
 * `/route/*` chat surface, and (unless disabled) the MCP transport under
 * `/api/mastra`.
 *
 * @example Minimal app
 * ```ts
 * import { createApp } from "@dbx-tools/appkit";
 * import { mastra } from "@dbx-tools/appkit-mastra";
 *
 * // No `agents`: a single built-in `default` analyst is registered, so the
 * // chat endpoint works out of the box.
 * const app = await createApp({ plugins: [mastra()] });
 * ```
 *
 * @example Two agents, a pinned model, and Genie
 * ```ts
 * import { lakebase } from "@databricks/appkit";
 * import { createApp } from "@dbx-tools/appkit";
 * import { createAgent, mastra } from "@dbx-tools/appkit-mastra";
 *
 * const app = await createApp({
 *   plugins: [
 *     lakebase(),
 *     mastra({
 *       defaultModel: "databricks-claude-sonnet-4-6",
 *       defaultAgent: "analyst",
 *       genieSpaces: { sales: { spaceId: "01ef...", hint: "orders, returns" } },
 *       agents: {
 *         analyst: createAgent({
 *           instructions: "You answer questions about sales.",
 *           async tools(plugins) {
 *             return { ...(await plugins.genie?.toolkit()) };
 *           },
 *         }),
 *         helper: createAgent({ instructions: "You explain the analyst's answers." }),
 *       },
 *     }),
 *   ],
 * });
 * ```
 */
export const mastra = toPlugin(MastraPlugin);
