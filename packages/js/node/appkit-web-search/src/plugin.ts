/**
 * AppKit plugin (registered name: `web-search`) that owns the resolved
 * web-search runtime - the URL policy, result / length caps, timeout, and
 * default approval gate its tools read. Registering it resolves and logs the
 * effective config (which URL policy is in force, the caps) so a
 * misconfiguration is visible in the boot logs rather than on the first
 * search. The plugin's `execute()` is captured by its own runtime so every
 * outbound call picks up AppKit's cache / retry / timeout / telemetry chain.
 *
 * The plugin also implements AppKit's `ToolProvider`, so an AppKit agent gets
 * `web_search` / `web_fetch` without going through Mastra. App-integrated
 * Mastra agents consume this provider through `plugins["web-search"].toolkit()`;
 * standalone factories in `tool.ts` use their own explicit runtime or config.
 *
 * @module
 */

import {
  ResourceType,
  toPlugin,
  type PluginManifest,
  type ResourceRequirement,
} from "@databricks/appkit";
import { defineTool, type ToolRegistry } from "@databricks/appkit/beta";
import {
  STREAMING_TOOL_META_KEY,
  type ToolCallerOptions,
  ToolRegistryPlugin,
  AgentToolExecutionContext,
} from "@dbx-tools/appkit";
import { log, trimToNull } from "@dbx-tools/shared-core";
import {
  MODEL_ENV,
  SERVING_ENDPOINT_ENV,
  WEB_SEARCH_CONFIG_SCHEMA,
  type WebSearchPluginConfig,
} from "./config.ts";
import {
  runWebAssetPageFetch,
  runWebFetch,
  runWebFontFetch,
  runWebImageFetch,
  type WebAssetPageFetchRequest,
  type WebFontFetchRequest,
  type WebFontFetchResult,
  type WebImageFetchRequest,
  type WebImageFetchResult,
} from "./fetch.ts";
import { createWebSearchRuntime, type WebSearchRuntime } from "./runtime.ts";
import {
  webFetchRequestSchema,
  webSearchToolRequestSchema,
  WEB_FETCH_TOOL_DESCRIPTION,
  WEB_SEARCH_TOOL_DESCRIPTION,
} from "./schema.ts";
import type {
  WebFetchRequest,
  WebFetchResult,
  WebSearchRequest,
  WebSearchResult,
} from "./schema.ts";
import { resolveWebSearchContext, runWebSearch, WEB_SEARCH_BUDGET_MS } from "./search.ts";

const logger = log.logger("web-search");

/** Tools that make no call with the user's Databricks credential. */
const CREDENTIAL_FREE_CALLER: ToolCallerOptions = { policy: "obo-preferred", budgetMs: false };

/**
 * The Model Serving endpoint the native web-search tool runs on. Declared
 * optional because the plugin resolves a web-search-capable endpoint from the
 * live catalogue when nothing is pinned; {@link WebSearchPlugin.getResourceRequirements}
 * promotes it to required once a deployment names one. `CAN_QUERY` is the
 * weakest permission that can invoke an endpoint.
 */
const SERVING_ENDPOINT_RESOURCE = {
  type: ResourceType.SERVING_ENDPOINT,
  alias: "Web Search Endpoint",
  resourceKey: "web-search-endpoint",
  description:
    "Model Serving endpoint running the native web-search tool. Optional: resolved from the " +
    "workspace catalogue (Gemini, then GPT) when no endpoint is pinned.",
  permission: "CAN_QUERY",
  fields: {
    name: {
      env: SERVING_ENDPOINT_ENV,
      description: `Serving endpoint name for web search. ${MODEL_ENV} overrides it.`,
      discovery: {
        type: "cli",
        cliCommand: "databricks serving-endpoints list --profile <PROFILE> --output json",
        selectField: ".name",
      },
    },
  },
} satisfies Omit<ResourceRequirement, "required">;

/**
 * AppKit plugin that resolves and holds the web-search runtime config used
 * by the `web_search` / `web_fetch` tools.
 *
 * @example
 * ```ts
 * import { createApp, server } from "@databricks/appkit";
 * import { webSearch } from "@dbx-tools/appkit-web-search";
 *
 * await createApp({
 *   plugins: [
 *     server(),
 *     webSearch({
 *       model: "gemini",
 *       urlPolicy: "allowlist",
 *       allowedUrls: ["*.databricks.com"],
 *     }),
 *   ],
 * });
 * ```
 */
export class WebSearchPlugin extends ToolRegistryPlugin<WebSearchPluginConfig> {
  static manifest = {
    name: "web-search",
    displayName: "Web Search",
    description:
      "Searches the web through the Databricks native web-search tool on its own " +
      "web-capable serving endpoint, and fetches pages with browser impersonation, behind an " +
      "optional URL allow-list and per-tool approval gating.",
    stability: "beta",
    resources: {
      required: [],
      optional: [SERVING_ENDPOINT_RESOURCE],
    },
    config: { schema: WEB_SEARCH_CONFIG_SCHEMA },
  } satisfies PluginManifest<"web-search">;

  /** Runtime owned exclusively by this plugin instance. */
  private readonly runtime: WebSearchRuntime = createWebSearchRuntime(this.config, (fn, settings) =>
    this.execute(fn, settings),
  );

  /**
   * Promote the serving endpoint to a required resource once a deployment
   * pins one, through plugin config or either environment name. Left optional
   * otherwise, because the plugin picks a web-search-capable endpoint out of
   * the live catalogue on its own.
   */
  static getResourceRequirements(config: WebSearchPluginConfig): ResourceRequirement[] {
    const pinned =
      trimToNull(config.model) ??
      trimToNull(process.env[MODEL_ENV]) ??
      trimToNull(process.env[SERVING_ENDPOINT_ENV]);
    return pinned === null ? [] : [{ ...SERVING_ENDPOINT_RESOURCE, required: true }];
  }

  /**
   * The tools this plugin offers to an AppKit agent. Both are reads and both
   * run under the caller's identity.
   *
   * Neither is `autoInheritable`. `web_fetch` reaches a URL the model chose,
   * which is reachable from inside the workspace network, so it must only
   * appear in an agent that asked for it and accepted the URL policy that
   * comes with it. `web_search` is safer but still spends serving tokens on
   * every call, so it is opt-in for cost rather than for safety.
   *
   * `execute` re-parses its arguments with the local schema: AppKit validates
   * against the same schema first, but re-parsing is what gives the body typed
   * arguments instead of `unknown`.
   */
  protected readonly toolRegistry: ToolRegistry = {
    web_search: Object.assign(
      defineTool({
        description: WEB_SEARCH_TOOL_DESCRIPTION,
        schema: webSearchToolRequestSchema,
        annotations: { effect: "read", requiresUserContext: true },
        autoInheritable: false,
        execute: async (args, signal) =>
          this.search(webSearchToolRequestSchema.parse(args), signal),
      }),
      {
        mcp: { _meta: { [STREAMING_TOOL_META_KEY]: true } },
        caller: this.config.modelWorkspaceClient
          ? CREDENTIAL_FREE_CALLER
          : { budgetMs: WEB_SEARCH_BUDGET_MS, replaySafe: true },
      },
    ),
    web_fetch: Object.assign(
      defineTool({
        description: WEB_FETCH_TOOL_DESCRIPTION,
        schema: webFetchRequestSchema,
        annotations: { effect: "read", requiresUserContext: true },
        autoInheritable: false,
        execute: async (args, signal) => this.fetch(webFetchRequestSchema.parse(args), signal),
      }),
      { caller: CREDENTIAL_FREE_CALLER },
    ),
  };

  /** Dispatch with the actual calling model and optional host progress sink. */
  override executeAgentTool(
    name: string,
    args: unknown,
    signal?: AbortSignal,
    context?: AgentToolExecutionContext,
  ): Promise<unknown> {
    if (name !== "web_search") return super.executeAgentTool(name, args, signal, context);
    const request = webSearchToolRequestSchema.parse(args);
    return this.search(
      {
        ...request,
        ...(context?.model ? { model: context.model } : {}),
      },
      signal,
      context?.writeProgress,
    );
  }

  /**
   * Log the effective policy so an active allow-list and caps are obvious at
   * boot. Runtime construction already resolved config and captured this
   * plugin's interceptor chain.
   */
  override async setup(): Promise<void> {
    const { config } = this.runtime;
    logger.info("ready", {
      model: config.model ?? `fallbacks:[${config.modelFallbacks.join(", ")}]`,
      modelSource: config.modelSource,
      urlPolicy: config.urlPolicy,
      ...(config.allowList.restricted ? { allowedUrls: config.allowList.patterns } : {}),
      maxCitations: config.maxCitations,
      fetchMaxLength: config.fetchMaxLength,
      approval: config.approval.mode,
      scrapeFallback: config.scrapeFallback,
    });
  }

  /**
   * No runtime resources require draining. The instance-owned config and
   * executor become unreachable with this plugin.
   */
  shutdown(): void {
    return;
  }

  /** Abort in-flight work owned by this plugin instance. */
  override abortActiveOperations(): void {
    super.abortActiveOperations();
  }

  override exports() {
    return {
      /**
       * Run a web search directly (bypassing the agent tool). Resolves the
       * OBO client from the active execution context and reads this plugin's
       * runtime config.
       */
      search: (
        request: WebSearchRequest,
        signal?: AbortSignal,
        writeProgress?: AgentToolExecutionContext["writeProgress"],
      ): Promise<WebSearchResult> => this.search(request, signal, writeProgress),
      /**
       * Fetch one URL directly (bypassing the agent tool). Enforces the
       * configured URL policy.
       */
      fetch: (request: WebFetchRequest, signal?: AbortSignal): Promise<WebFetchResult> =>
        this.fetch(request, signal),
      /** Fetch expanded HTML for in-process asset discovery. */
      fetchAssetPage: (
        request: WebAssetPageFetchRequest,
        signal?: AbortSignal,
      ): Promise<WebFetchResult> => runWebAssetPageFetch(request, this.runtime, signal),
      /** Fetch one image for in-process visual research. */
      fetchImage: (
        request: WebImageFetchRequest,
        signal?: AbortSignal,
      ): Promise<WebImageFetchResult> => runWebImageFetch(request, this.runtime, signal),
      /** Fetch one font for in-process portable brand packaging. */
      fetchFont: (
        request: WebFontFetchRequest,
        signal?: AbortSignal,
      ): Promise<WebFontFetchResult> => runWebFontFetch(request, this.runtime, signal),
    };
  }

  private async search(
    request: WebSearchRequest,
    signal?: AbortSignal,
    writeProgress?: AgentToolExecutionContext["writeProgress"],
  ): Promise<WebSearchResult> {
    return runWebSearch(
      request,
      this.runtime,
      await resolveWebSearchContext(this.config.modelWorkspaceClient),
      signal,
      writeProgress,
    );
  }

  private async fetch(request: WebFetchRequest, signal?: AbortSignal): Promise<WebFetchResult> {
    return runWebFetch(request, this.runtime, signal);
  }
}

/**
 * Register the web-search runtime with AppKit.
 *
 * @example
 * ```ts
 * import { createApp, server } from "@databricks/appkit";
 * import { webSearch } from "@dbx-tools/appkit-web-search";
 * import { agents, mastra } from "@dbx-tools/appkit-mastra";
 *
 * const researcher = agents.createAgent({
 *   instructions: "Research questions with web_search, then read sources with web_fetch.",
 *   async tools(plugins) {
 *     return { ...(await plugins["web-search"].toolkit()) };
 *   },
 * });
 *
 * await createApp({
 *   plugins: [
 *     server(),
 *     webSearch({ model: "gemini" }),
 *     mastra({ agents: researcher }),
 *   ],
 * });
 * ```
 */
export const webSearch = toPlugin(WebSearchPlugin);
