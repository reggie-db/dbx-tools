/**
 * AppKit-compatible AI Search provider backed by Lakebase full-text search.
 *
 * @module
 */

import {
  lakebase,
  Plugin,
  toPlugin,
  ValidationError,
  type BasePluginConfig,
  type IAppRouter,
  type PluginManifest,
} from "@databricks/appkit";
import type { SearchRequest, SearchResponse } from "@databricks/appkit/beta";
import { bootTrace, require } from "@dbx-tools/appkit";
import { log, isRecord, trimToNull } from "@dbx-tools/shared-core";
import { searchDocumentSchema, type SearchDocument } from "@dbx-tools/shared-search";
import type express from "express";
import type { JSONSchema7 } from "json-schema";
import { z } from "zod";
import { DEFAULT_TEXT_COLUMN, LakebaseSearchBackend } from "./lakebase.ts";

const logger = log.logger("search/lakebase-plugin");

/** Max results per query when neither the request nor the index sets one. */
export const DEFAULT_NUM_RESULTS = 20;

/** Per-alias Lakebase search configuration. */
export const LakebaseAiSearchIndexConfigSchema = z
  .object({
    indexName: z.string().optional().describe("Full-text table name. Defaults to the index alias."),
    columns: z.array(z.string()).optional().describe("Document fields returned for each hit."),
    numResults: z
      .number()
      .default(DEFAULT_NUM_RESULTS)
      .describe("Maximum results per query when the request sets none."),
    queryType: z
      .enum(["full_text"])
      .optional()
      .describe("Search mode. Lakebase supports only full-text queries."),
    auth: z
      .enum(["service-principal", "on-behalf-of-user"])
      .optional()
      .describe("Identity used by the HTTP routes. Defaults to the app service principal."),
    textColumn: z.string().default(DEFAULT_TEXT_COLUMN).describe("Document field indexed first."),
    documents: z
      .array(searchDocumentSchema)
      .optional()
      .describe("Documents used to seed an empty full-text table during setup."),
  })
  .describe("Lakebase full-text index configuration for one alias.");

/** Per-alias Lakebase search configuration. */
export type LakebaseAiSearchIndexConfig = z.input<typeof LakebaseAiSearchIndexConfigSchema>;

/** Options for the Lakebase implementation of AppKit AI Search. */
export const LakebaseAiSearchOptionsSchema = z
  .object({
    indexes: z
      .record(z.string(), LakebaseAiSearchIndexConfigSchema)
      .describe("Full-text indexes keyed by the alias used in routes and queries."),
    schema: z
      .string()
      .optional()
      .describe("PostgreSQL schema that owns the generated full-text tables."),
    allowWrite: z
      .boolean()
      .optional()
      .describe("Enable the document upsert route and the document write methods."),
  })
  .describe("Lakebase AI Search plugin options.");

/**
 * Configuration for the Lakebase implementation of AppKit AI Search. The manifest
 * requires `indexes`, but the plugin also starts with none configured.
 */
export type LakebaseAiSearchConfig = BasePluginConfig &
  Partial<z.input<typeof LakebaseAiSearchOptionsSchema>>;

const CONFIG_SCHEMA = z.toJSONSchema(LakebaseAiSearchOptionsSchema, {
  target: "draft-7",
  io: "input",
}) as JSONSchema7;

interface ResolvedLakebaseIndex {
  alias: string;
  indexName: string;
  numResults: number;
  textColumn: string;
  config: LakebaseAiSearchIndexConfig;
}

function routeParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

/** Lakebase implementation of the native AppKit `aiSearch` contract. */
export class LakebaseAiSearchPlugin extends Plugin<LakebaseAiSearchConfig> {
  static manifest = {
    name: "aiSearch",
    displayName: "Lakebase AI Search",
    description: "AppKit AI Search contract backed by PostgreSQL full-text search",
    stability: "beta",
    resources: { required: [], optional: [] },
    config: { schema: CONFIG_SCHEMA },
  } satisfies PluginManifest<"aiSearch">;

  declare protected config: LakebaseAiSearchConfig;
  private servicePrincipalBackend: LakebaseSearchBackend | undefined;
  private userBackend: LakebaseSearchBackend | undefined;

  override async setup(): Promise<void> {
    const indexes = this.indexes();
    for (const index of indexes) this.validateAuth(index);
    this.context?.onLifecycle("setup:complete", async () => {
      const lake = require(this.context, lakebase, this);
      const schema = trimToNull(this.config.schema) ?? "public";
      const servicePrincipalPoolConfig = lake.exports().getPgConfig();
      const servicePrincipalBackend = new LakebaseSearchBackend(
        () => servicePrincipalPoolConfig,
        schema,
      );
      this.servicePrincipalBackend = servicePrincipalBackend;
      this.userBackend = new LakebaseSearchBackend(
        { managedPool: () => lake.exports().pool },
        schema,
      );
      await bootTrace().step("search: lakebase provision", async () => {
        // Sequential on purpose: indexes in one schema race on CREATE SCHEMA IF NOT EXISTS.
        for (const index of indexes) {
          await servicePrincipalBackend.provision(index.indexName, {
            textColumn: index.textColumn,
            ...(index.config.documents ? { seed: index.config.documents } : {}),
          });
        }
      });
      logger.info("ready", {
        indexes: this.indexes().map((index) => index.alias),
        schema,
      });
    });
  }

  override injectRoutes(router: IAppRouter): void {
    this.route(router, {
      name: "query",
      method: "post",
      path: "/:alias/query",
      handler: async (req: express.Request, res: express.Response) => {
        try {
          const alias = routeParam(req.params.alias);
          const index = this.resolveIndex(alias);
          const { columns: _untrustedColumns, ...request } = isRecord(req.body) ? req.body : {};
          res.json(await this.routeRuntime(index, req).query(alias, request as SearchRequest));
        } catch (error) {
          res.status(400).json({
            error: error instanceof Error ? error.message : "Search failed",
            plugin: this.name,
          });
        }
      },
    });
    this.route(router, {
      name: "getConfig",
      method: "get",
      path: "/:alias/config",
      handler: async (req: express.Request, res: express.Response) => {
        const index = this.resolveIndex(routeParam(req.params.alias));
        res.json({
          alias: index.alias,
          columns: index.config.columns,
          queryType: "full_text",
          numResults: index.numResults,
          reranker: false,
          pagination: false,
        });
      },
    });
    if (this.config.allowWrite) {
      this.route(router, {
        name: "addDocuments",
        method: "post",
        path: "/:alias/documents",
        handler: async (req: express.Request, res: express.Response) => {
          const alias = routeParam(req.params.alias);
          const index = this.resolveIndex(alias);
          const documents = Array.isArray(req.body?.documents)
            ? req.body.documents.filter(isRecord)
            : [];
          res.json(await this.routeRuntime(index, req).addDocuments(alias, documents));
        },
      });
    }
  }

  /** Query one configured Lakebase full-text index using AppKit's response shape. */
  async query(
    alias: string,
    request: SearchRequest,
  ): Promise<SearchResponse<Record<string, unknown>>> {
    if (!request.queryText) {
      throw new ValidationError("Lakebase AI Search requires queryText");
    }
    if (request.queryVector) {
      throw new ValidationError("Lakebase AI Search does not accept queryVector");
    }
    if (request.queryType && request.queryType !== "full_text") {
      throw new ValidationError("Lakebase AI Search supports only full_text queries");
    }
    const index = this.resolveIndex(alias);
    const startedAt = performance.now();
    const result = await this.requireBackend(index).search(index.indexName, request.queryText, {
      limit: request.numResults ?? index.numResults,
      ...(request.filters ? { filter: request.filters } : {}),
    });
    const columns = request.columns ?? index.config.columns;
    return {
      results: result.hits.map((hit) => ({
        score: hit.score,
        data: this.project({ id: hit.id, ...hit.fields }, columns),
      })),
      totalCount: result.count,
      queryTimeMs: Math.max(0, performance.now() - startedAt),
      queryType: "full_text",
      nextPageToken: null,
    };
  }

  /** Add or update documents in one configured Lakebase full-text index. */
  async addDocuments(alias: string, documents: SearchDocument[]) {
    if (!this.config.allowWrite) {
      throw new ValidationError("Lakebase AI Search writes are disabled");
    }
    const index = this.resolveIndex(alias);
    return this.requireBackend(index).addDocuments(
      index.indexName,
      documents.filter(isRecord),
      index.textColumn,
    );
  }

  /**
   * Delete documents by primary key from one configured Lakebase full-text index.
   *
   * In-process only: no HTTP route is mounted for it. Gated by `allowWrite` like
   * {@link addDocuments}, so an app that rebuilds an index can remove what the
   * rebuild no longer produces instead of leaving stale rows searchable.
   */
  async deleteDocuments(alias: string, ids: Array<string | number>) {
    if (!this.config.allowWrite) {
      throw new ValidationError("Lakebase AI Search writes are disabled");
    }
    const index = this.resolveIndex(alias);
    if (ids.length === 0) return { index: index.indexName, count: 0 };
    return this.requireBackend(index).deleteDocuments(index.indexName, ids);
  }

  override clientConfig() {
    return {
      indexes: this.indexes().map((index) => ({
        alias: index.alias,
        queryType: "full_text" as const,
        pagination: false,
      })),
    };
  }

  override exports() {
    return {
      providerKind: "lakebase" as const,
      query: this.query.bind(this),
      addDocuments: this.addDocuments.bind(this),
      deleteDocuments: this.deleteDocuments.bind(this),
    };
  }

  async shutdown(): Promise<void> {
    await Promise.all([this.servicePrincipalBackend?.close(), this.userBackend?.close()]);
    this.servicePrincipalBackend = undefined;
    this.userBackend = undefined;
  }

  private indexes(): ResolvedLakebaseIndex[] {
    return Object.entries(this.config.indexes ?? {}).map(([alias, config]) => ({
      alias,
      indexName: trimToNull(config.indexName) ?? alias,
      numResults: config.numResults ?? DEFAULT_NUM_RESULTS,
      textColumn: trimToNull(config.textColumn) ?? DEFAULT_TEXT_COLUMN,
      config,
    }));
  }

  private resolveIndex(alias: string): ResolvedLakebaseIndex {
    const index = this.indexes().find((candidate) => candidate.alias === alias);
    if (!index) throw new ValidationError(`Unknown AI Search index alias "${alias}"`);
    return index;
  }

  private validateAuth(index: ResolvedLakebaseIndex): void {
    if (!LakebaseAiSearchIndexConfigSchema.shape.auth.safeParse(index.config.auth).success) {
      throw new ValidationError(`Unknown AI Search auth mode for "${index.alias}"`);
    }
  }

  private routeRuntime(index: ResolvedLakebaseIndex, req: express.Request): this {
    return index.config.auth === "on-behalf-of-user" ? this._asUserScoped(req) : this;
  }

  private requireBackend(index: ResolvedLakebaseIndex): LakebaseSearchBackend {
    const backend =
      index.config.auth === "on-behalf-of-user" ? this.userBackend : this.servicePrincipalBackend;
    if (!backend) throw new ValidationError("Lakebase AI Search is not initialized");
    return backend;
  }

  private project(
    data: Record<string, unknown>,
    columns: string[] | undefined,
  ): Record<string, unknown> {
    if (!columns?.length) return data;
    return Object.fromEntries(
      columns.filter((column) => column in data).map((column) => [column, data[column]]),
    );
  }
}

/** AppKit-compatible Lakebase AI Search provider. */
export const lakebaseAiSearch = toPlugin(LakebaseAiSearchPlugin);
