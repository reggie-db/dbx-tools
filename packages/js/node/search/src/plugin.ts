/**
 * AppKit extension plugin (registered name: `search`) around a sibling
 * `aiSearch` provider. Native AppKit owns Vector Search query execution; this
 * plugin adds the surfaces that remain useful across native and Lakebase
 * providers:
 *
 *   - a `search` / `universal_search` / (opt-in) `add_documents` tool set for
 *     both Mastra and AppKit agents (autocomplete is a small-`limit` search);
 *   - extension routes under `/api/search` (`POST /universal` federated,
 *     `GET /indexes` catalogue, and opt-in document/index lifecycle routes);
 *   - a `clientConfig()` payload so a UI knows the indexes, default, and page
 *     size at boot with no round-trip;
 *   - `exports()` so app code can `appkit.search.search(...)` directly.
 *
 * Vector Search reads delegate to the registered native AppKit `aiSearch`
 * plugin, preserving its OBO, caching, reranking, and response handling. The
 * alternative `lakebaseAiSearch` provider supplies the same query contract
 * over PostgreSQL full-text search.
 *
 * @module
 */

import { toPlugin, type IAppRouter, type PluginManifest } from "@databricks/appkit";
import { aiSearch, defineTool, type ToolRegistry } from "@databricks/appkit/beta";
import { ToolRegistryPlugin, require } from "@dbx-tools/appkit";
import { log, toError, errorMessage, trimToNull } from "@dbx-tools/shared-core";
import {
  SEARCH_DEFAULT_BASE_PATH,
  SEARCH_PLUGIN_NAME,
  SEARCH_ROUTES,
  type SearchClientConfig,
  searchRequestSchema,
  universalSearchRequestSchema,
  searchDocumentSchema,
  createIndexRequestSchema,
  syncIndexRequestSchema,
  type SearchRequest,
  type UniversalSearchRequest,
  type CreateIndexRequest,
  type SyncIndexRequest,
} from "@dbx-tools/shared-search";
import { toSearchOptions, toUniversalSearchOptions } from "./_search-options.ts";
import { SEARCH_CONFIG_SCHEMA, resolveSearchConfig, type SearchPluginConfig } from "./config.ts";
import { toCreateIndexOptions } from "./index-options.ts";
import {
  fileIngestStateStore,
  runDocumentIngest,
  SearchNotReadyError,
  type IngestStatus,
} from "./ingest.ts";
import { nativeAiSearchBackend } from "./native.ts";
import { toDocumentArray } from "./query.ts";
import { createSearchRuntime, setSearchReadBackend, type SearchRuntime } from "./runtime.ts";
import {
  ADD_DOCUMENTS_TOOL_DESCRIPTION,
  CREATE_INDEX_TOOL_DESCRIPTION,
  SEARCH_TOOL_DESCRIPTION,
  SYNC_INDEX_TOOL_DESCRIPTION,
  UNIVERSAL_SEARCH_TOOL_DESCRIPTION,
} from "./schema.ts";

const logger = log.logger("search");

/**
 * AppKit extension plugin for agent tools, federated search, and optional
 * Vector Search lifecycle operations. Register `aiSearch()` or
 * `lakebaseAiSearch()` before this plugin.
 *
 * @example
 * ```ts
 * import { createApp, server } from "@databricks/appkit";
 * import { aiSearch } from "@databricks/appkit/beta";
 * import { search } from "@dbx-tools/search";
 *
 * await createApp({
 *   plugins: [
 *     server(),
 *     aiSearch({
 *       indexes: {
 *         docs: {
 *           indexName: "main.support.docs",
 *           columns: ["id", "title", "body"],
 *         },
 *       },
 *     }),
 *     search({
 *       index: "main.support.docs",
 *       indexes: [{ name: "main.support.docs", alias: "docs" }],
 *     }),
 *   ],
 * });
 * ```
 */
export class SearchPlugin extends ToolRegistryPlugin<SearchPluginConfig> {
  static manifest = {
    name: SEARCH_PLUGIN_NAME,
    displayName: "AI Search",
    description:
      "Search Databricks AI Search (Vector Search) indexes: agent tools, HTTP routes for a " +
      "search box, universal search across indexes, and an opt-in document write surface.",
    stability: "beta",
    resources: {
      required: [],
      optional: [],
    },
    config: { schema: SEARCH_CONFIG_SCHEMA },
  } satisfies PluginManifest<typeof SEARCH_PLUGIN_NAME>;

  /** Runtime owned exclusively by this plugin instance. */
  private readonly runtime: SearchRuntime = createSearchRuntime({ config: this.config });

  /**
   * Cancels background provisioning and seeding started from `setup()`. AppKit
   * calls {@link abortActiveOperations} during shutdown, so a restart does not
   * wait out an index build that polls for up to 20 minutes.
   */
  private readonly backgroundAbort = new AbortController();

  /** Settles when `ensureOnSetup` finishes, so ingest can write into the index it created. */
  private ensureDone: Promise<void> = Promise.resolve();

  /** Progress of the `ingest` write; search operations wait for it to be `ready`. */
  private ingestStatus: IngestStatus = { state: "pending" };

  /** The base path AppKit mounts this plugin's routes under. */
  private get basePath(): string {
    return SEARCH_DEFAULT_BASE_PATH;
  }

  /**
   * The tools this plugin offers to an AppKit agent. `search` /
   * `universal_search` are reads; `add_documents` / `create_index` /
   * `sync_index` are only offered when the write surface is enabled. None is
   * autoInheritable: every tool runs under the caller's identity, so it must be
   * granted explicitly.
   */
  protected get toolRegistry(): ToolRegistry {
    const { config } = this.runtime;
    const readBackend = this.providerBackend();
    const { requiresUserContext } = readBackend;
    const registry: ToolRegistry = {
      search: defineTool({
        description: SEARCH_TOOL_DESCRIPTION,
        schema: searchRequestSchema,
        annotations: { effect: "read", requiresUserContext },
        autoInheritable: false,
        execute: async (args, signal) => this.runSearch(args, signal),
      }),
      universal_search: defineTool({
        description: UNIVERSAL_SEARCH_TOOL_DESCRIPTION,
        schema: universalSearchRequestSchema,
        annotations: { effect: "read", requiresUserContext },
        autoInheritable: false,
        execute: async (args, signal) => this.runUniversalSearch(args, signal),
      }),
    };
    if (config.allowWrite) {
      registry.add_documents = defineTool({
        description: ADD_DOCUMENTS_TOOL_DESCRIPTION,
        schema: searchRequestSchema
          .pick({ index: true })
          .extend({ documents: searchDocumentSchema.array() }),
        annotations: { effect: "write", requiresUserContext },
        autoInheritable: false,
        execute: async (args, signal) => this.runAddDocuments(args, signal),
      });
      if (readBackend?.supportsLifecycle) {
        registry.create_index = defineTool({
          description: CREATE_INDEX_TOOL_DESCRIPTION,
          schema: createIndexRequestSchema,
          annotations: { effect: "write", requiresUserContext: true },
          autoInheritable: false,
          execute: async (args, signal) => this.runCreateIndex(args, signal),
        });
        registry.sync_index = defineTool({
          description: SYNC_INDEX_TOOL_DESCRIPTION,
          schema: syncIndexRequestSchema,
          annotations: { effect: "write", requiresUserContext: true },
          autoInheritable: false,
          execute: async (args, signal) => this.runSyncIndex(args, signal),
        });
      }
    }
    return registry;
  }

  /** Attach the registered provider and log the effective policy at boot. */
  override async setup(): Promise<void> {
    const readBackend = this.providerBackend();
    const { config } = this.runtime;
    logger.info("ready", {
      backend: readBackend.supportsLifecycle ? "appkit-ai-search" : "lakebase-ai-search",
      defaultIndex: config.defaultIndex ?? "(none - pass per request)",
      indexes: config.indexes.map((i) => i.alias),
      pageSize: config.pageSize,
      mode: config.mode,
      allowWrite: config.allowWrite,
      basePath: this.basePath,
      ensureOnSetup: config.ensureOnSetup
        ? (config.ensureOnSetup.index ?? config.defaultIndex)
        : "off",
    });
    // Provision a real index in the BACKGROUND so a slow first-time endpoint or
    // index build never blocks the server from coming up.
    if (config.ensureOnSetup && readBackend.supportsLifecycle) {
      this.ensureDone = this.runEnsureOnSetup(config);
    }
    // Ingest waits for the listener so a slow write never delays first response.
    // Hosts without AppKit lifecycle events start it right away.
    if (config.ingest) {
      if (this.context) this.context.onLifecycle("server:ready", () => this.startIngest());
      else this.startIngest();
    }
  }

  /**
   * Write the configured document set in the background, once the index exists.
   * Progress lands in {@link ingestStatus}; failures are logged and keep search
   * not-ready rather than returning silently empty results.
   */
  private startIngest(): void {
    const ingest = this.runtime.config.ingest;
    const index = trimToNull(ingest?.index) ?? this.runtime.config.defaultIndex;
    if (!ingest || !index) {
      this.ingestStatus = {
        state: "failed",
        error: "no index name (set `ingest.index` or the plugin `index`)",
      };
      logger.warn("ingest-skipped", { reason: this.ingestStatus.state });
      return;
    }
    const { signal } = this.backgroundAbort;
    void (async () => {
      try {
        await this.ensureDone;
        signal.throwIfAborted();
        const written = await runDocumentIngest({
          index,
          documents: ingest.documents,
          store: fileIngestStateStore(),
          signal,
          write: (documents, writeSignal) =>
            this.runtime.client.upsertDocuments(index, documents, { signal: writeSignal }),
          onStatus: (status) => {
            this.ingestStatus = status;
          },
        });
        logger.info("ingest-ready", { index, count: ingest.documents.length, written });
      } catch (cause) {
        if (signal.aborted) {
          logger.info("ingest-cancelled", { index });
          return;
        }
        this.ingestStatus = { state: "failed", error: errorMessage(cause) };
        logger.warn("ingest-failed", { index, error: toError(cause) });
      }
    })();
  }

  /** Reject search while a configured ingest has not succeeded. */
  private assertReady(): void {
    if (!this.runtime.config.ingest || this.ingestStatus.state === "ready") return;
    throw new SearchNotReadyError(this.ingestStatus);
  }

  /** Resolve the registered AppKit-compatible AI Search provider. */
  private resolveProviderBackend(): ReturnType<typeof nativeAiSearchBackend> {
    const provider = require(this.context, aiSearch, this).exports();
    return nativeAiSearchBackend(provider, resolveSearchConfig(this.config));
  }

  /** Resolve and cache the provider before AppKit snapshots agent tool annotations. */
  private providerBackend(): ReturnType<typeof nativeAiSearchBackend> {
    if (this.runtime.readBackend) return this.runtime.readBackend;
    const readBackend = this.resolveProviderBackend();
    setSearchReadBackend(this.runtime, readBackend);
    return readBackend;
  }

  /**
   * Ensure the endpoint + index exist and seed them, honoring `ensureOnSetup`.
   * Uses boot-time SDK auth (env / config profile) via the client's
   * out-of-request fallback. Failures are logged, never thrown - a search app
   * should still start even if provisioning is slow or a permission is missing.
   */
  private async runEnsureOnSetup(config: SearchRuntime["config"]): Promise<void> {
    const spec = config.ensureOnSetup;
    if (!spec) return;
    const index = trimToNull(spec.index) ?? config.defaultIndex;
    if (!index) {
      logger.warn("ensure-skipped", {
        reason: "no index name (set `index` or `ensureOnSetup.index`)",
      });
      return;
    }
    const documents = spec.documents ?? [];
    // Infer a managed-direct-access schema from the first seed row when not given.
    const schema =
      spec.schema ??
      (documents.length > 0 && !spec.sourceTable
        ? this.inferSchema(documents[0], spec.primaryKey ?? "id", spec.textColumn ?? "text")
        : undefined);
    const { signal } = this.backgroundAbort;
    try {
      logger.info("ensure-start", { index });
      const { client } = this.runtime;
      const info = await client.provision(index, {
        ...(spec.endpoint ? { endpoint: spec.endpoint } : {}),
        ...(spec.primaryKey ? { primaryKey: spec.primaryKey } : {}),
        ...(spec.textColumn ? { embeddingSourceColumn: spec.textColumn } : {}),
        ...(spec.embeddingModel ? { embeddingModel: spec.embeddingModel } : {}),
        ...(spec.sourceTable ? { sourceTable: spec.sourceTable } : {}),
        ...(schema ? { schema } : {}),
        ...(spec.timeoutMs ? { timeoutMs: spec.timeoutMs } : {}),
        ...(documents.length > 0 ? { seed: documents } : {}),
        signal,
      });
      logger.info("ensure-ready", {
        index: info.name,
        ready: info.ready,
        rowCount: info.rowCount ?? 0,
      });
    } catch (cause) {
      if (signal.aborted) {
        logger.info("ensure-cancelled", { index });
        return;
      }
      logger.warn("ensure-failed", { index, error: toError(cause) });
    }
  }

  /** Build a Vector Search `schema_json` map from a seed document's value types. */
  private inferSchema(
    doc: Record<string, unknown>,
    primaryKey: string,
    textColumn: string,
  ): Record<string, string> {
    const schema: Record<string, string> = { [primaryKey]: "string", [textColumn]: "string" };
    for (const [key, value] of Object.entries(doc)) {
      if (key in schema) continue;
      schema[key] =
        typeof value === "number"
          ? Number.isInteger(value)
            ? "int"
            : "double"
          : typeof value === "boolean"
            ? "boolean"
            : "string";
    }
    return schema;
  }

  /** Release this plugin's instance-owned runtime. */
  shutdown(): void {
    return;
  }

  override abortActiveOperations(): void {
    this.backgroundAbort.abort(new DOMException("search plugin is shutting down", "AbortError"));
    super.abortActiveOperations();
  }

  /**
   * Mount extension routes under `/api/search`. Single-index queries stay on
   * the provider's native `/api/ai-search/:alias/query` surface.
   */
  override injectRoutes(router: IAppRouter): void {
    this.route(router, {
      name: "universalSearch",
      method: "post",
      path: SEARCH_ROUTES.universal,
      handler: async (req, res) => {
        await this.respond(res, "universalSearch", () => {
          const request = universalSearchRequestSchema.parse(req.body ?? {});
          return this.requestScope(req).runUniversalSearch(request);
        });
      },
    });
    this.route(router, {
      name: "indexes",
      method: "get",
      path: SEARCH_ROUTES.indexes,
      handler: async (_req, res) => {
        res.json(this.clientConfig());
      },
    });
    this.route(router, {
      name: "documents",
      method: "post",
      path: SEARCH_ROUTES.documents,
      handler: async (req, res) => {
        const { config } = this.runtime;
        if (!config.allowWrite) {
          res.status(403).json({ error: "the document write surface is disabled" });
          return;
        }
        await this.respond(res, "addDocuments", () =>
          this.requestScope(req).runAddDocuments(req.body ?? {}),
        );
      },
    });
    this.route(router, {
      name: "createIndex",
      method: "post",
      path: SEARCH_ROUTES.index,
      handler: async (req, res) => {
        const { config, readBackend } = this.runtime;
        if (!config.allowWrite || !readBackend?.supportsLifecycle) {
          res.status(403).json({ error: "the index write surface is disabled" });
          return;
        }
        await this.respond(res, "createIndex", () =>
          this._asUserScoped(req).runCreateIndex(req.body ?? {}),
        );
      },
    });
    this.route(router, {
      name: "syncIndex",
      method: "post",
      path: SEARCH_ROUTES.indexSync,
      handler: async (req, res) => {
        const { config, readBackend } = this.runtime;
        if (!config.allowWrite || !readBackend?.supportsLifecycle) {
          res.status(403).json({ error: "the index write surface is disabled" });
          return;
        }
        await this.respond(res, "syncIndex", () =>
          this._asUserScoped(req).runSyncIndex(req.body ?? {}),
        );
      },
    });
  }

  /**
   * Run a route body, turning a failure into a JSON error response.
   *
   * AppKit's `route()` registers the handler as-is, so a rejection escapes as
   * an unhandled promise rejection and takes the whole process down rather than
   * failing the one request. Every route here goes through this, so a bad index
   * name or a Vector Search API error returns 500 with a message instead of
   * killing the server.
   */
  private async respond(
    res: Parameters<Parameters<IAppRouter["post"]>[1]>[1],
    operation: string,
    run: () => Promise<unknown>,
  ): Promise<void> {
    try {
      res.json(await run());
    } catch (cause) {
      const message = errorMessage(cause);
      if (cause instanceof SearchNotReadyError) {
        res.status(503).json({ error: message, state: cause.status.state });
        return;
      }
      logger.warn("route-failed", {
        operation,
        error: toError(cause),
      });
      res.status(500).json({ error: message });
    }
  }

  private requestScope(req: Parameters<Parameters<IAppRouter["post"]>[1]>[0]): this {
    return this.providerBackend().requiresUserContext ? this._asUserScoped(req) : this;
  }

  /** Surface the index catalogue + defaults so a search box needs no round-trip. */
  override clientConfig(): Record<string, unknown> {
    const { config } = this.runtime;
    const payload: SearchClientConfig = {
      indexes: config.indexes.map((index) => ({
        name: index.name,
        alias: index.alias,
        ...(index.primaryKey ? { primaryKey: index.primaryKey } : {}),
        ...(index.columns ? { columns: index.columns } : {}),
        ...(index.name === config.defaultIndex ? { isDefault: true } : {}),
      })),
      ...(config.defaultIndex ? { defaultIndex: config.defaultIndex } : {}),
      pageSize: config.pageSize,
      basePath: this.basePath,
    };
    return payload as unknown as Record<string, unknown>;
  }

  override exports() {
    return {
      /** Search one index (default when omitted). Runs as the current context user. */
      search: (request: SearchRequest, signal?: AbortSignal) => this.runSearch(request, signal),
      /** Search across every configured index and merge the hits. */
      universalSearch: (request: UniversalSearchRequest, signal?: AbortSignal) =>
        this.runUniversalSearch(request, signal),
      /** Add or update documents in a direct-access index (throws when writes are disabled). */
      addDocuments: (request: { index?: string; documents: unknown }, signal?: AbortSignal) =>
        this.runAddDocuments(request, signal),
      /** Create a Vector Search index (throws when writes are disabled). */
      createIndex: (request: CreateIndexRequest, signal?: AbortSignal) =>
        this.runCreateIndex(request, signal),
      /** Sync a Delta Sync index from its source table (throws when writes are disabled). */
      syncIndex: (request: SyncIndexRequest, signal?: AbortSignal) =>
        this.runSyncIndex(request, signal),
    };
  }

  private async runSearch(args: unknown, signal?: AbortSignal) {
    this.assertReady();
    const request = searchRequestSchema.parse(args);
    const { client } = this.runtime;
    return client.search(request.query, toSearchOptions(request, signal));
  }

  private async runUniversalSearch(args: unknown, signal?: AbortSignal) {
    this.assertReady();
    const request = universalSearchRequestSchema.parse(args);
    const { client } = this.runtime;
    return client.universalSearch(request.query, toUniversalSearchOptions(request, signal));
  }

  private async runAddDocuments(args: unknown, signal?: AbortSignal) {
    const record = (args ?? {}) as { index?: string; documents: unknown };
    const { client, config } = this.runtime;
    const documents = toDocumentArray(record.documents);
    const index = record.index ?? config.defaultIndex ?? "";
    return client.addDocuments(index, documents, signal);
  }

  private async runCreateIndex(args: unknown, signal?: AbortSignal) {
    const request = createIndexRequestSchema.parse(args);
    const { client } = this.runtime;
    return client.createIndex(request.name, toCreateIndexOptions(request, signal));
  }

  private async runSyncIndex(args: unknown, signal?: AbortSignal) {
    const request = syncIndexRequestSchema.parse(args);
    const { client, config } = this.runtime;
    const index = request.index ?? config.defaultIndex ?? "";
    await client.syncIndex(index, signal);
    return { index, synced: true };
  }
}

/**
 * Register the AI Search plugin with AppKit.
 *
 * @example
 * ```ts
 * import { createApp, server } from "@databricks/appkit";
 * import { search } from "@dbx-tools/search";
 * import { agents, mastra } from "@dbx-tools/appkit-mastra";
 *
 * const support = agents.createAgent({
 *   instructions: "Answer from the docs; use `search` to find them.",
 *   async tools(plugins) {
 *     return { ...(await plugins.search.toolkit()) };
 *   },
 * });
 *
 * await createApp({
 *   plugins: [
 *     server(),
 *     search({ index: "main.support.docs" }),
 *     mastra({ agents: support }),
 *   ],
 * });
 * ```
 */
export const search = toPlugin(SearchPlugin);
