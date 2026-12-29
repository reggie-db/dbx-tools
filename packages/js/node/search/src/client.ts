/**
 * Search extension client. Reads delegate to the registered AppKit-compatible
 * `aiSearch` provider; this module owns federated fan-out and the Vector Search
 * lifecycle APIs AppKit does not expose.
 *
 * `client.search(query, opts)` searches the default index; `client.index(name)`
 * returns a handle bound to one index; `client.universalSearch(query)` fans a
 * query across several indexes and merges the results (Meilisearch's federated
 * / multi-search, the "universal search" the caller asked for). Everything is
 * async and cancellable and returns the browser-safe shapes from
 * `@dbx-tools/shared-search`. Lifecycle methods cross AppKit's explicit legacy
 * client handoff because the public facade does not yet expose index creation,
 * sync, or deletion.
 *
 * Autocomplete is just a search with a small `limit` and the raw query text -
 * hybrid mode already prefix-matches, so no separate endpoint is needed; the
 * {@link SearchIndex.autocomplete} helper is a thin, self-documenting alias.
 *
 * @module
 */

import { ExecutionError } from "@databricks/appkit";
import { Context } from "@databricks/sdk-experimental";
import { type appkit, resolveCaller } from "@dbx-tools/appkit";
import {
  createWorkspaceClientFromAuthentication,
  toContext,
  type WorkspaceClient,
} from "@dbx-tools/databricks";
import { createModelCatalogClient } from "@dbx-tools/dbx-model-catalog";
import { invoke, selection, modelCatalog } from "@dbx-tools/model";
import { log, parseRecord, poll, toError, trimToEmpty, trimToNull } from "@dbx-tools/shared-core";
import type {
  IndexInfo,
  SearchDocument,
  SearchHit,
  SearchMode,
  SearchRequest,
  SearchResult,
  UpsertResult,
} from "@dbx-tools/shared-search";
import {
  DEFAULT_MODE,
  DEFAULT_PAGE_SIZE,
  DEFAULT_TIMEOUT_MS,
  indexConfigFor,
  resolveIndexName,
  type ResolvedSearchConfig,
} from "./config.ts";

type WorkspaceClientLike = WorkspaceClient;
const logger = log.logger("search/client");

/** Query backend used when AppKit owns the Vector Search execution path. */
export interface SearchReadBackend {
  /** Whether Vector Search lifecycle methods are valid for this provider. */
  supportsLifecycle: boolean;
  /** Whether execution must enter AppKit's on-behalf-of-user scope. */
  requiresUserContext: boolean;
  search(index: string, query: string, options?: SearchOptions): Promise<SearchResult>;
  addDocuments?(
    index: string,
    documents: SearchDocument[],
    signal?: AbortSignal,
  ): Promise<UpsertResult>;
}

/** Options accepted by a single-index search. */
export interface SearchOptions {
  /** Maximum hits to return. Defaults to the configured page size. */
  limit?: number;
  /** Match mode. Defaults to the configured mode (hybrid). */
  mode?: SearchMode;
  /** Columns to return per hit. Defaults to the index's configured columns. */
  columns?: readonly string[];
  /** AppKit AI Search scalar/array filters. */
  filter?: SearchRequest["filter"];
  /** Drop hits below this score. */
  scoreThreshold?: number;
  /** External cancellation. */
  signal?: AbortSignal;
}

/** Options accepted by a universal (federated) search. */
export interface UniversalSearchOptions {
  /** Indexes to search. Defaults to every known index. */
  indexes?: readonly string[];
  /** Maximum hits per index before merging. */
  limit?: number;
  /** Match mode. */
  mode?: SearchMode;
  /** External cancellation. */
  signal?: AbortSignal;
}

/**
 * A handle bound to one index. Modeled on Meilisearch's `client.index(uid)`:
 * `search` / `autocomplete` read, `addDocuments` / `deleteDocuments` write (to
 * a direct-access index), and `info` fetches the live definition.
 */
export class SearchIndex {
  constructor(
    readonly name: string,
    private readonly client: SearchClient,
  ) {}

  /** Search this index. See {@link SearchClient.search}. */
  search(query: string, options?: SearchOptions): Promise<SearchResult> {
    return this.client.search(query, { ...options, index: this.name });
  }

  /**
   * Autocomplete against this index: a search with a small default `limit` and
   * the raw prefix as the query. Hybrid mode already handles prefixes, so this
   * is a self-documenting alias rather than a separate code path.
   */
  autocomplete(prefix: string, options?: SearchOptions): Promise<SearchResult> {
    return this.search(prefix, { limit: 5, ...options });
  }

  /** Add or update documents in this (direct-access) index. */
  addDocuments(documents: SearchDocument[], signal?: AbortSignal): Promise<UpsertResult> {
    return this.client.addDocuments(this.name, documents, signal);
  }

  /** Delete documents from this (direct-access) index by primary key. */
  deleteDocuments(ids: Array<string | number>, signal?: AbortSignal): Promise<UpsertResult> {
    return this.client.deleteDocuments(this.name, ids, signal);
  }

  /** Fetch this index's live definition (primary key, columns, readiness). */
  info(signal?: AbortSignal): Promise<IndexInfo> {
    return this.client.getIndex(this.name, signal);
  }

  /** Trigger a sync of this (Delta Sync) index from its source table. */
  sync(signal?: AbortSignal): Promise<void> {
    return this.client.syncIndex(this.name, signal);
  }

  /** Delete this index. */
  delete(signal?: AbortSignal): Promise<void> {
    return this.client.deleteIndex(this.name, signal);
  }

  /** Create this index if it does not exist, otherwise return the existing one. */
  ensure(options?: CreateIndexOptions): Promise<IndexInfo> {
    return this.client.ensureIndex(this.name, options);
  }
}

/**
 * Options for {@link SearchClient.createIndex} / {@link SearchClient.ensureIndex}.
 * The goal is the same as the rest of the client: name a source table and a
 * text column, and everything else - the endpoint, the embedding model, the
 * index type, the sync mode - has a sensible default that infers from the
 * workspace, overridable when a deployment needs to go deeper.
 */
export interface CreateIndexOptions {
  /**
   * Source Delta table (catalog.schema.table) for a Delta Sync index. Provide
   * this for the common case: Databricks computes and syncs embeddings from it.
   * Omit it (and pass {@link embeddingDimension}) to create a direct-access
   * index you write vectors to yourself.
   */
  sourceTable?: string;
  /** Primary-key column. Defaults to `id`. */
  primaryKey?: string;
  /**
   * The text column embeddings are computed from (Delta Sync). Defaults to the
   * first of `text` / `content` / `body` present, else the caller must set it.
   */
  embeddingSourceColumn?: string;
  /**
   * Embedding model endpoint. A loose name is fuzzy-matched; when omitted the
   * best embedding endpoint in the workspace is chosen ({@link resolveEmbeddingModel}).
   */
  embeddingModel?: string;
  /** Vector Search endpoint to host the index on. Defaults to the plugin's `endpoint`. */
  endpoint?: string;
  /** For a direct-access index: the embedding vector dimension (self-managed vectors, no source table). */
  embeddingDimension?: number;
  /** For a direct-access index: the column the vector is stored in. Defaults to `embedding`. */
  embeddingVectorColumn?: string;
  /**
   * The column-name -> type map used to build a direct-access index's
   * `schema_json` (types: `string`, `int`, `long`, `float`, `double`,
   * `boolean`, `date`, `timestamp`). Must include the primary key and any
   * columns you upsert. Defaults to `{ id: "string", text: "string" }`. The
   * embedding vector column is added automatically.
   */
  schema?: Record<string, string>;
  /** Sync mode for a Delta Sync index. `TRIGGERED` (default) syncs on demand; `CONTINUOUS` keeps fresh. */
  pipelineType?: "TRIGGERED" | "CONTINUOUS";
  /** Extra columns to sync alongside the embedding source (Delta Sync). */
  columnsToSync?: string[];
  /** External cancellation. */
  signal?: AbortSignal;
}

/** Options for {@link SearchClient.ensureEndpoint}. */
export interface EnsureEndpointOptions {
  /** Wait for the endpoint to come online before returning. Defaults to false. */
  wait?: boolean;
  /** External cancellation. */
  signal?: AbortSignal;
}

/** Options for {@link SearchClient.upsertDocuments}. */
export interface UpsertDocumentsOptions {
  /** Column embedded into each row's vector when the row has none. Defaults to `text`. */
  embeddingSourceColumn?: string;
  /** Vector column written on embedded rows. Defaults to `embedding`. */
  embeddingVectorColumn?: string;
  /** Embedding model endpoint. Fuzzy-matched; defaults to the best embedding endpoint. */
  embeddingModel?: string;
  signal?: AbortSignal;
}

/**
 * Options for {@link SearchClient.provision} - a one-call "make this index real
 * and searchable" used at boot or in a seed script. It ensures the endpoint,
 * ensures the index, and (optionally) seeds documents when the index is empty.
 */
export interface ProvisionOptions extends CreateIndexOptions {
  /** Documents to seed when the index has no rows yet. Skipped if it already has data. */
  seed?: SearchDocument[];
  /**
   * Wait for the endpoint AND index to come online before returning (needed
   * before seeding). Defaults to true. Endpoint creation can take many minutes.
   */
  wait?: boolean;
  /** How long to wait for readiness before giving up. Defaults to 20 minutes. */
  timeoutMs?: number;
}

/**
 * The AI Search client. Construct it with {@link createSearchClient} (which
 * reads a resolved config) or directly for one-off use. All reads resolve the
 * OBO workspace client from the active execution context.
 */
export class SearchClient {
  constructor(
    private readonly config: ResolvedSearchConfig = {
      indexes: [],
      pageSize: DEFAULT_PAGE_SIZE,
      mode: DEFAULT_MODE,
      timeoutMs: DEFAULT_TIMEOUT_MS,
      allowWrite: false,
    },
    private readonly workspaceClientFactory: () =>
      WorkspaceClientLike | Promise<WorkspaceClientLike> = defaultWorkspaceClient,
    private readonly readBackend?: SearchReadBackend,
  ) {}

  /** A handle bound to one index (by full UC name or configured alias). */
  index(reference: string): SearchIndex {
    return new SearchIndex(this.exactIndexName(reference) ?? reference, this);
  }

  /**
   * Search one index. `index` may be a full UC name, a configured alias, or
   * omitted to use the default index. Returns hits sorted most-relevant-first.
   */
  async search(
    query: string,
    options: SearchOptions & { index?: string } = {},
  ): Promise<SearchResult> {
    const text = trimToEmpty(query);
    const name = resolveIndexName(this.config, options.index);
    if (name === null) {
      throw new ExecutionError("search: no index configured; set a default index or pass one", {
        context: { operation: "search" },
      });
    }
    if (!this.readBackend) {
      throw new ExecutionError(
        "search: no AI Search provider registered; add aiSearch() or lakebaseAiSearch()",
        { context: { operation: "search" } },
      );
    }
    return this.readBackend.search(name, text, {
      ...options,
      limit: options.limit ?? this.config.pageSize,
    });
  }

  /**
   * Fan a query across several indexes and merge the hits, sorted by score -
   * the "universal search" a single box over many collections needs. Each
   * index is searched concurrently; an index that errors is logged and skipped
   * so one bad index does not sink the whole search.
   */
  async universalSearch(
    query: string,
    options: UniversalSearchOptions = {},
  ): Promise<SearchResult> {
    const text = trimToEmpty(query);
    const names =
      options.indexes && options.indexes.length > 0
        ? options.indexes.map((ref) => resolveIndexName(this.config, ref) ?? ref)
        : this.config.indexes.map((i) => i.name);
    const perIndex = options.limit ?? this.config.pageSize;

    const settled = await Promise.allSettled(
      names.map(async (name) => {
        const result = await this.search(text, {
          index: name,
          limit: perIndex,
          ...(options.mode ? { mode: options.mode } : {}),
          ...(options.signal ? { signal: options.signal } : {}),
        });
        return result.hits.map((hit): SearchHit => ({ ...hit, index: name }));
      }),
    );

    const hits = settled
      .flatMap((outcome, i) => {
        if (outcome.status === "fulfilled") return outcome.value;
        logger.warn("universal-index-failed", { index: names[i], error: toError(outcome.reason) });
        return [];
      })
      .sort((a, b) => b.score - a.score);

    return { query: text, hits, count: hits.length };
  }

  /**
   * The index a caller named: a configured alias, the name as given, or the
   * default when blank. Unlike a search, a write or delete aimed at an unknown
   * name must not land on the default index.
   */
  private exactIndexName(reference: string): string | null {
    const name = trimToNull(reference);
    if (name === null) return this.config.defaultIndex ?? null;
    return indexConfigFor(this.config, name)?.name ?? name;
  }

  /**
   * Resolve an index reference (full UC name or configured alias) to the name
   * the API expects, failing fast when it resolves to nothing. Without this a
   * blank reference - what an omitted `index` becomes when no default is
   * configured - reaches the SDK as an empty `index_name`, which builds a
   * URL with the name segment missing and comes back as a confusing
   * `ENDPOINT_NOT_FOUND` instead of naming the real problem.
   */
  private requireIndexName(reference: string, operation: string): string {
    const name = this.exactIndexName(reference);
    if (name === null) {
      throw new ExecutionError(
        `search: no index configured; set a default index or pass one to ${operation}`,
        { context: { operation } },
      );
    }
    return name;
  }

  /** Reject Vector Search lifecycle calls against a non-Vector provider. */
  private requireLifecycle(operation: string): void {
    if (this.readBackend && !this.readBackend.supportsLifecycle) {
      throw new ExecutionError(`search: the registered provider does not support ${operation}`, {
        context: { operation },
      });
    }
  }

  /** Fetch an index's live definition. */
  async getIndex(reference: string, signal?: AbortSignal): Promise<IndexInfo> {
    this.requireLifecycle("getIndex");
    const name = this.requireIndexName(reference, "getIndex");
    const index = await this.withClient("getIndex", signal, (client, context) =>
      client.vectorSearchIndexes.getIndex({ index_name: name }, context),
    );
    const directAccess = index.direct_access_index_spec !== undefined;
    const spec = index.delta_sync_index_spec ?? index.direct_access_index_spec;
    // Delta Sync surfaces its embedding source columns directly; a direct-access
    // index carries its columns in schema_json (minus the vector column).
    let columns = (spec?.embedding_source_columns ?? []).map((c) => c.name ?? "").filter(Boolean);
    const schemaJson = index.direct_access_index_spec?.schema_json;
    if (directAccess && schemaJson) {
      const schema = parseRecord(schemaJson) ?? {};
      const vectorNames = new Set(
        (index.direct_access_index_spec?.embedding_vector_columns ?? [])
          .map((c) => c.name)
          .filter((n): n is string => Boolean(n)),
      );
      columns = Object.keys(schema).filter((c) => !vectorNames.has(c));
    }
    return {
      name: index.name ?? name,
      ...(index.endpoint_name ? { endpoint: index.endpoint_name } : {}),
      ...(index.primary_key ? { primaryKey: index.primary_key } : {}),
      columns,
      ready: index.status?.ready ?? false,
      ...(index.status?.indexed_row_count !== undefined
        ? { rowCount: index.status.indexed_row_count }
        : {}),
      ...(directAccess ? { directAccess: true } : {}),
    };
  }

  /** Add or update documents in a direct-access index. */
  async addDocuments(
    reference: string,
    documents: SearchDocument[],
    signal?: AbortSignal,
  ): Promise<UpsertResult> {
    const name = this.requireIndexName(reference, "addDocuments");
    if (this.readBackend?.addDocuments) {
      return this.readBackend.addDocuments(name, documents, signal);
    }
    this.requireLifecycle("addDocuments");
    await this.withClient("addDocuments", signal, (client, context) =>
      client.vectorSearchIndexes.upsertDataVectorIndex(
        { index_name: name, inputs_json: JSON.stringify(documents) },
        context,
      ),
    );
    return { index: name, count: documents.length };
  }

  /** Delete documents from a direct-access index by primary key. */
  async deleteDocuments(
    reference: string,
    ids: Array<string | number>,
    signal?: AbortSignal,
  ): Promise<UpsertResult> {
    this.requireLifecycle("deleteDocuments");
    const name = this.requireIndexName(reference, "deleteDocuments");
    await this.withClient("deleteDocuments", signal, (client, context) =>
      client.vectorSearchIndexes.deleteDataVectorIndex(
        { index_name: name, primary_keys: ids.map(String) },
        context,
      ),
    );
    return { index: name, count: ids.length };
  }

  /**
   * Resolve an embedding endpoint id for creating a Delta Sync index. Reuses
   * the model resolver: a configured / passed name is fuzzy-matched against the
   * live catalogue, otherwise the highest-ranked embedding endpoint is chosen.
   */
  async resolveEmbeddingModel(requested?: string, signal?: AbortSignal): Promise<string | null> {
    const explicit = trimToNull(requested ?? this.config.embeddingModel);
    // An explicit name that already looks like an endpoint id (no whitespace)
    // is used verbatim - no need to fetch and fuzzy-match the live catalogue.
    // A genuinely loose name (e.g. "gte large") still resolves against it.
    if (explicit && !/\s/.test(explicit)) return explicit;
    signal?.throwIfAborted();
    const client = defaultAppKitWorkspaceClient();
    const host = await client.getHost();
    await using catalog = await createModelCatalogClient(undefined, {
      modelServingClient: modelCatalog.modelServingClientOption(client, host),
      workspaceCache: { refreshAfterMs: modelCatalog.DEFAULT_MODEL_CACHE_TTL_MS },
    });
    const endpoints = await modelCatalog.loadServingEndpointSummaries(catalog);
    signal?.throwIfAborted();
    const { modelId } = selection.resolveModel(endpoints, {
      ...(explicit ? { explicit } : { task: "llm/v1/embeddings" }),
    });
    return trimToNull(modelId);
  }

  /**
   * Embed text via a Databricks embedding serving endpoint, returning one
   * vector per input. Used to seed a direct-access index and to turn a search
   * query into a query vector - Databricks only manages embeddings for Delta
   * Sync indexes, so a direct-access index (no Delta table, no warehouse) needs
   * the client to embed on write and on query. The endpoint is resolved the
   * same way as for index creation when not named.
   */
  async embed(texts: string[], model?: string, signal?: AbortSignal): Promise<number[][]> {
    if (texts.length === 0) return [];
    const endpoint = await this.resolveEmbeddingModel(model, signal);
    if (!endpoint) {
      throw new ExecutionError("search: could not resolve an embedding model to embed text", {
        context: { operation: "embed" },
      });
    }
    return this.withClient("embed", signal, async (client) => {
      const host = (await client.config.getHost()).toString();
      const url = invoke.invocationsUrl(host, endpoint);
      const headers = await invoke.authHeaders(client);
      const response = await fetch(url, {
        method: "POST",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({ input: texts }),
        ...(signal ? { signal } : {}),
      });
      if (!response.ok) {
        throw new ExecutionError(
          `search: embedding endpoint ${endpoint} failed (${response.status})`,
          { context: { operation: "embed" } },
        );
      }
      const body = (await response.json()) as { data?: Array<{ embedding: number[] }> };
      const vectors = (body.data ?? []).map((row) => row.embedding);
      if (vectors.length !== texts.length) {
        throw new ExecutionError("search: embedding response did not match the input count", {
          context: { operation: "embed" },
        });
      }
      return vectors;
    });
  }

  /** The vector dimension a model produces (embeds a probe string once). */
  private async embeddingDimension(model?: string, signal?: AbortSignal): Promise<number> {
    const [vector] = await this.embed(["dimension probe"], model, signal);
    if (!vector || vector.length === 0) {
      throw new ExecutionError("search: could not determine the embedding dimension", {
        context: { operation: "createIndex" },
      });
    }
    return vector.length;
  }

  /**
   * Create an AI Search index with as little ceremony as possible. Two shapes:
   *
   *   - **Delta Sync** (the default): pass `sourceTable`; Databricks computes
   *     embeddings from the text column and keeps the index synced. The
   *     embedding model is resolved automatically when not named.
   *   - **Direct Access**: omit `sourceTable` and pass `embeddingDimension`;
   *     you write vectors yourself via {@link addDocuments}.
   *
   * Everything else infers: the endpoint from the plugin config, the primary
   * key (`id`), the text column (`text` / `content` / `body`), and the vector
   * column (`embedding`). Returns the created index's {@link IndexInfo}.
   */
  async createIndex(name: string, options: CreateIndexOptions = {}): Promise<IndexInfo> {
    this.requireLifecycle("createIndex");
    const endpoint = options.endpoint ?? this.config.endpoint;
    if (!endpoint) {
      throw new ExecutionError(
        "search: no Vector Search endpoint configured; pass `endpoint` or set it on the plugin",
        { context: { operation: "createIndex" } },
      );
    }
    const primaryKey = options.primaryKey ?? "id";
    const direct = !options.sourceTable;
    const sourceColumn = options.embeddingSourceColumn ?? "text";
    const vectorColumn = options.embeddingVectorColumn ?? "embedding";

    // Delta Sync lets Databricks embed a source column, so it needs an embedding
    // model. A direct-access index stores vectors YOU supply (Databricks only
    // supports managed embeddings on Delta Sync), so it needs a dimension; we
    // resolve one from the embedding model when not given so a direct-access
    // index still works with zero extra config (embed via `embed()` on seed +
    // query - see `provision` / `search`).
    const embeddingModel =
      (await this.resolveEmbeddingModel(options.embeddingModel, options.signal)) ?? undefined;
    if (!embeddingModel) {
      throw new ExecutionError(
        "search: could not resolve an embedding model; pass `embeddingModel`",
        { context: { operation: "createIndex" } },
      );
    }
    const schema = {
      [primaryKey]: "string",
      [sourceColumn]: "string",
      ...(options.schema ?? {}),
    };

    const directSpec = direct && {
      direct_access_index_spec: {
        embedding_vector_columns: [
          {
            name: vectorColumn,
            embedding_dimension:
              options.embeddingDimension ??
              (await this.embeddingDimension(embeddingModel, options.signal)),
          },
        ],
        schema_json: JSON.stringify({ ...schema, [vectorColumn]: `array<float>` }),
      },
    };

    await this.withClient("createIndex", options.signal, (client, context) =>
      client.vectorSearchIndexes.createIndex(
        {
          name,
          endpoint_name: endpoint,
          primary_key: primaryKey,
          index_type: direct ? "DIRECT_ACCESS" : "DELTA_SYNC",
          ...(direct
            ? directSpec
            : {
                delta_sync_index_spec: {
                  source_table: options.sourceTable,
                  pipeline_type: options.pipelineType ?? "TRIGGERED",
                  embedding_source_columns: [
                    { name: sourceColumn, embedding_model_endpoint_name: embeddingModel },
                  ],
                  ...(options.columnsToSync && options.columnsToSync.length > 0
                    ? { columns_to_sync: options.columnsToSync }
                    : {}),
                },
              }),
        },
        context,
      ),
    );
    logger.info("index-created", {
      index: name,
      endpoint,
      type: direct ? "DIRECT_ACCESS" : "DELTA_SYNC",
    });
    return this.getIndex(name, options.signal);
  }

  /**
   * Create the index if it does not already exist, otherwise return the
   * existing one. Idempotent - safe to call on every boot to guarantee an
   * index is present.
   */
  async ensureIndex(name: string, options: CreateIndexOptions = {}): Promise<IndexInfo> {
    this.requireLifecycle("ensureIndex");
    try {
      return await this.getIndex(name, options.signal);
    } catch {
      return this.createIndex(name, options);
    }
  }

  /**
   * Ensure an index exists, is online, and (optionally) holds seed data - the
   * "wire up a real index on boot" path. Idempotent and cheap to call every
   * boot: it creates the endpoint and index only if missing, waits for them to
   * come online, and seeds documents ONLY when the index is still empty.
   *
   * For the demo/dummy-data case this needs no Delta table and no warehouse:
   * the default is a MANAGED direct-access index (Databricks embeds the `text`
   * column on write and query), so seeding is just an `addDocuments` of plain
   * rows and search-by-text works immediately.
   */
  async provision(name: string, options: ProvisionOptions = {}): Promise<IndexInfo> {
    this.requireLifecycle("provision");
    const wait = options.wait ?? true;
    const timeoutMs = options.timeoutMs ?? 20 * 60 * 1000;
    const endpoint = options.endpoint ?? this.config.endpoint;
    if (endpoint) await this.ensureEndpoint(endpoint, { wait, signal: options.signal });

    const { seed: _seed, wait: _wait, timeoutMs: _timeoutMs, ...createOptions } = options;
    let info = await this.ensureIndex(name, createOptions);

    if (wait && !info.ready) info = await this.waitForIndexReady(name, timeoutMs, options.signal);

    const seed = options.seed ?? [];
    if (seed.length > 0 && (info.rowCount ?? 0) === 0) {
      await this.upsertDocuments(name, seed, options);
      logger.info("index-seeded", { index: name, count: seed.length });
      info = await this.getIndex(name, options.signal);
    }
    return info;
  }

  /**
   * Write documents to an index. A native direct-access index stores vectors
   * the caller supplies, so rows without one get a vector embedded from
   * `embeddingSourceColumn` first. Providers that own their own write path
   * (`readBackend.addDocuments`) receive the rows unchanged.
   */
  async upsertDocuments(
    name: string,
    documents: SearchDocument[],
    options: UpsertDocumentsOptions = {},
  ): Promise<UpsertResult> {
    if (this.readBackend?.addDocuments) return this.addDocuments(name, documents, options.signal);
    const sourceColumn = options.embeddingSourceColumn ?? "text";
    const vectorColumn = options.embeddingVectorColumn ?? "embedding";
    const needEmbed = documents.some((doc) => doc[vectorColumn] === undefined);
    let rows = documents;
    if (needEmbed) {
      const texts = documents.map((doc) => trimToEmpty(String(doc[sourceColumn] ?? "")));
      const vectors = await this.embed(texts, options.embeddingModel, options.signal);
      rows = documents.map((doc, i) =>
        doc[vectorColumn] === undefined ? { ...doc, [vectorColumn]: vectors[i] } : doc,
      );
    }
    return this.addDocuments(name, rows, options.signal);
  }

  /** Poll an index until it reports ready, or throw after {@link timeoutMs}. */
  private async waitForIndexReady(
    name: string,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<IndexInfo> {
    const initial = await this.getIndex(name, signal);
    try {
      for await (const info of poll<IndexInfo>(
        ({ attempt, signal: pollSignal }) =>
          attempt === 0 ? Promise.resolve(initial) : this.getIndex(name, pollSignal),
        {
          intervalMs: 5_000,
          predicate: (info) => !info.ready,
          signal,
          timeoutMs,
        },
      )) {
        if (info.ready) return info;
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "TimeoutError") {
        throw new ExecutionError(`search: index ${name} did not come online in time`, {
          context: { operation: "provision" },
        });
      }
      throw error;
    }
    throw new ExecutionError(`search: index ${name} did not come online in time`, {
      context: { operation: "provision" },
    });
  }

  /** Trigger a sync of a Delta Sync index from its source table. */
  async syncIndex(reference: string, signal?: AbortSignal): Promise<void> {
    this.requireLifecycle("syncIndex");
    const name = this.requireIndexName(reference, "syncIndex");
    await this.withClient("syncIndex", signal, (client, context) =>
      client.vectorSearchIndexes.syncIndex({ index_name: name }, context),
    );
    logger.info("index-synced", { index: name });
  }

  /** Delete an index. */
  async deleteIndex(reference: string, signal?: AbortSignal): Promise<void> {
    this.requireLifecycle("deleteIndex");
    const name = this.requireIndexName(reference, "deleteIndex");
    await this.withClient("deleteIndex", signal, (client, context) =>
      client.vectorSearchIndexes.deleteIndex({ index_name: name }, context),
    );
    logger.info("index-deleted", { index: name });
  }

  /** List the indexes hosted on a Vector Search endpoint (name + type only). */
  async listIndexes(endpoint?: string, signal?: AbortSignal): Promise<string[]> {
    this.requireLifecycle("listIndexes");
    const endpointName = endpoint ?? this.config.endpoint;
    if (!endpointName) {
      throw new ExecutionError("search: no endpoint configured to list indexes", {
        context: { operation: "listIndexes" },
      });
    }
    return this.withClient("listIndexes", signal, async (client, context) => {
      const names: string[] = [];
      for await (const index of client.vectorSearchIndexes.listIndexes(
        { endpoint_name: endpointName },
        context,
      )) {
        if (index.name) names.push(index.name);
      }
      return names;
    });
  }

  /**
   * Ensure a Vector Search endpoint exists, creating a `STANDARD` one when it
   * does not. Optionally wait for it to come online. Idempotent.
   */
  async ensureEndpoint(name?: string, options: EnsureEndpointOptions = {}): Promise<void> {
    this.requireLifecycle("ensureEndpoint");
    const endpoint = name ?? this.config.endpoint;
    if (!endpoint) {
      throw new ExecutionError("search: no endpoint name to ensure", {
        context: { operation: "ensureEndpoint" },
      });
    }
    await this.withClient("ensureEndpoint", options.signal, async (client, context) => {
      try {
        await client.vectorSearchEndpoints.getEndpoint({ endpoint_name: endpoint }, context);
        return;
      } catch {
        const waiter = await client.vectorSearchEndpoints.createEndpoint(
          { name: endpoint, endpoint_type: "STANDARD" },
          context,
        );
        logger.info("endpoint-created", { endpoint });
        // The SDK waiter takes no abort signal, so stop waiting on cancellation.
        if (options.wait) await untilAborted(waiter.wait(), options.signal);
      }
    });
  }

  /**
   * Resolve the workspace client and run one call under a bounded timeout. The
   * caller's signal (if any) and a timeout are merged into one SDK `Context`
   * via {@link appkit.databricks.toContext}, so either unwinds the request.
   */
  private async withClient<T>(
    operation: string,
    signal: AbortSignal | undefined,
    fn: (client: WorkspaceClientLike, context?: Context) => Promise<T>,
  ): Promise<T> {
    const client = await this.workspaceClientFactory();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);
    const context = toContext(controller, signal);
    try {
      return await fn(client, context);
    } catch (err) {
      if (signal?.aborted) throw ExecutionError.canceled();
      logger.warn("execution-failed", { operation });
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
}

/** Settle with `work`, or reject with the signal's reason as soon as `signal` aborts. */
function untilAborted<T>(work: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return work;
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
}

/** Client for the credential in AppKit's current scope. */
function defaultWorkspaceClient(): Promise<WorkspaceClientLike> {
  return createWorkspaceClientFromAuthentication(defaultAppKitWorkspaceClient());
}

/**
 * Agent tools and routes open the caller's scope before they reach this client,
 * so the service principal applies only to startup work such as `ensureOnSetup`.
 */
function defaultAppKitWorkspaceClient(): appkit.WorkspaceClientLike {
  return resolveCaller(undefined, { policy: "obo-preferred" }).client;
}

/** Construct a {@link SearchClient} from a resolved config. */
export function createSearchClient(
  config?: ResolvedSearchConfig,
  workspaceClientFactory?: () => WorkspaceClientLike | Promise<WorkspaceClientLike>,
  readBackend?: SearchReadBackend,
): SearchClient {
  return new SearchClient(config, workspaceClientFactory, readBackend);
}
