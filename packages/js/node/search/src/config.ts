/**
 * Configuration for the AI Search plugin: the typed
 * {@link SearchPluginConfig} (the plugin's slice of AppKit config), the JSON
 * Schema the manifest publishes for it, and {@link resolveSearchConfig}
 * which layers that config over environment defaults into the concrete
 * {@link ResolvedSearchConfig} the runtime, client, tools, and routes read.
 *
 * The design goal is "one index, zero config": name a default index (or set
 * `DATABRICKS_VECTOR_SEARCH_INDEX`) and everything else - the columns to
 * return, the page size, the match mode, and the embedding model used when
 * creating an index - has a sensible default that can be
 * overridden when a deployment needs to go deeper.
 *
 * Which index / endpoint is used follows the standard precedence: explicit
 * plugin config, then environment, then a default.
 *
 * Env fallbacks: `DATABRICKS_VECTOR_SEARCH_INDEX` (the default index),
 * `SEARCH_INDEX`, `SEARCH_ENDPOINT`, `SEARCH_COLUMNS`,
 * `SEARCH_PAGE_SIZE`, `SEARCH_MODE`, `SEARCH_EMBEDDING_MODEL`,
 * `SEARCH_TIMEOUT_MS`, `SEARCH_WRITE`.
 *
 * @module
 */

import type { BasePluginConfig } from "@databricks/appkit";
import { configUtils } from "@dbx-tools/core";
import {
  optional,
  optionalTrimmedText,
  parseList,
  positiveIntSchema,
  trimToNull,
} from "@dbx-tools/shared-core";
import { searchDocumentSchema, searchModeSchema, type SearchMode } from "@dbx-tools/shared-search";
import type { JSONSchema7 } from "json-schema";
import { z } from "zod";

/** The default index, honoring AppKit's standard Vector Search binding name. */
export const INDEX_ENV = "SEARCH_INDEX";

/** AppKit's standard environment name for a Vector Search index binding. */
export const DATABRICKS_INDEX_ENV = "DATABRICKS_VECTOR_SEARCH_INDEX";

/** Dedicated override for the Vector Search serving endpoint that hosts indexes. */
export const ENDPOINT_ENV = "SEARCH_ENDPOINT";

/** Default match mode when a request does not name one. Hybrid suits most search boxes. */
export const DEFAULT_MODE: SearchMode = "hybrid";

/** Default number of hits a search returns (a good autocomplete / results-list size). */
export const DEFAULT_PAGE_SIZE = 10;

/** Default per-call timeout for a search / index operation. */
export const DEFAULT_TIMEOUT_MS = 30_000;

/** Options read only from explicit plugin configuration. */
const NO_ENV = { env: [] as string[] };

const columnListSchema = z.array(z.string()).describe("Column names in display order.");

export const SearchIndexConfigSchema = z
  .object({
    name: z.string().describe("Unity Catalog name of the index (catalog.schema.index)."),
    alias: z
      .string()
      .optional()
      .describe("Short alias a caller may use in place of `name`; defaults to the last segment."),
    primaryKey: z
      .string()
      .optional()
      .describe("Primary-key column. Resolved from the index definition when omitted."),
    columns: columnListSchema
      .optional()
      .describe("Columns to return per hit. Defaults to every indexed column."),
  })
  .describe(
    "A configured index. Only `name` is required; the rest is resolved from the live index definition.",
  );

/** A configured index the plugin knows about ahead of time. */
export type SearchIndexConfig = z.input<typeof SearchIndexConfigSchema>;

export const SearchIngestConfigSchema = z
  .object({
    index: z
      .string()
      .optional()
      .describe("Index the documents are written to. Defaults to the plugin's default index."),
    documents: z.array(searchDocumentSchema).describe("The document set to keep in the index."),
  })
  .describe(
    "Keep a document set in the default index. Written in the background after setup, and only when the documents changed since the last successful ingest.",
  );

/** Background document ingest for the plugin's default index. */
export type SearchIngestConfig = z.input<typeof SearchIngestConfigSchema>;

export const EnsureOnSetupConfigSchema = z
  .object({
    index: z
      .string()
      .optional()
      .describe("UC name of the index to ensure. Defaults to the plugin's `index`."),
    endpoint: z
      .string()
      .optional()
      .describe("Vector Search endpoint to host it on. Defaults to the plugin's `endpoint`."),
    primaryKey: z.string().optional().describe("Primary-key column. Defaults to `id`."),
    textColumn: z
      .string()
      .optional()
      .describe("Text column Databricks embeds (managed direct-access). Defaults to `text`."),
    embeddingModel: z
      .string()
      .optional()
      .describe(
        "Embedding model endpoint. Fuzzy-matched; defaults to the best embedding endpoint.",
      ),
    sourceTable: z
      .string()
      .optional()
      .describe("Source Delta table for a Delta Sync index instead of managed direct-access."),
    schema: z
      .record(z.string(), z.string())
      .optional()
      .describe("Column to type map for the managed direct-access schema; inferred when omitted."),
    documents: z
      .array(searchDocumentSchema)
      .optional()
      .describe("Documents to seed when the index is empty."),
    timeoutMs: z
      .number()
      .optional()
      .describe("Max time to wait for endpoint and index readiness. Defaults to 20 minutes."),
  })
  .describe(
    "Provision a real index at boot: ensure the endpoint and index exist and seed documents when empty. Runs in the background during setup using boot-time auth.",
  );

/** Boot-time provisioning and seeding for a single index. */
export type EnsureOnSetupConfig = z.input<typeof EnsureOnSetupConfigSchema>;

export const SearchPluginOptionsSchema = z
  .object({
    index: optionalTrimmedText(
      "Default index to search (catalog.schema.index or a configured alias).",
    ).meta({ env: [INDEX_ENV, DATABRICKS_INDEX_ENV] }),
    indexes: z
      .array(z.union([z.string(), SearchIndexConfigSchema]))
      .optional()
      .describe("Indexes the plugin knows about, for aliases, universal search, and the UI.")
      .meta(NO_ENV),
    endpoint: optionalTrimmedText(
      "Vector Search serving endpoint indexes live on (needed only to create one).",
    ).meta({ env: ENDPOINT_ENV }),
    columns: columnListSchema
      .optional()
      .describe("Default columns to return per hit. Falls back to each index's own columns.")
      .meta({ env: "SEARCH_COLUMNS" }),
    pageSize: positiveIntSchema
      .default(DEFAULT_PAGE_SIZE)
      .describe("Default number of hits per search.")
      .meta({ env: "SEARCH_PAGE_SIZE" }),
    mode: searchModeSchema
      .default(DEFAULT_MODE)
      .describe("Default match mode.")
      .meta({ env: "SEARCH_MODE" }),
    embeddingModel: optionalTrimmedText(
      "Embedding endpoint used when creating a Delta Sync index (fuzzy-matched).",
    ).meta({ env: "SEARCH_EMBEDDING_MODEL" }),
    timeoutMs: positiveIntSchema
      .default(DEFAULT_TIMEOUT_MS)
      .describe("Per-call timeout in milliseconds.")
      .meta({ env: "SEARCH_TIMEOUT_MS" }),
    allowWrite: z
      .boolean()
      .default(false)
      .describe("Enable the document write surface (add_documents tool and route).")
      .meta({ env: "SEARCH_WRITE" }),
    ensureOnSetup: EnsureOnSetupConfigSchema.optional().meta(NO_ENV),
    ingest: SearchIngestConfigSchema.optional().meta(NO_ENV),
  })
  .describe("AI Search plugin options. Every field is optional.");

/** The AI Search plugin's slice of AppKit config. */
export type SearchPluginConfig = BasePluginConfig & z.input<typeof SearchPluginOptionsSchema>;

/** A fully resolved index entry (the plugin-known form). */
export type ResolvedIndexConfig = Omit<z.output<typeof SearchIndexConfigSchema>, "alias"> & {
  alias: string;
};

/** The concrete config the runtime, client, tools, and routes read. */
export type ResolvedSearchConfig = Omit<
  z.output<typeof SearchPluginOptionsSchema>,
  "index" | "indexes"
> & {
  defaultIndex?: string;
  indexes: ResolvedIndexConfig[];
};

/** JSON Schema the plugin manifest publishes for {@link SearchPluginConfig}. */
export const SEARCH_CONFIG_SCHEMA = z.toJSONSchema(SearchPluginOptionsSchema, {
  target: "draft-7",
  io: "input",
}) as JSONSchema7;

/** Derive the default alias for an index name (its last dotted segment). */
export function defaultAlias(name: string): string {
  const segments = name.split(".").filter(Boolean);
  return segments.length > 0 ? segments[segments.length - 1] : name;
}

/** Normalize a config index entry (string or object) into a {@link ResolvedIndexConfig}. */
function toResolvedIndex(entry: string | SearchIndexConfig): ResolvedIndexConfig | null {
  const raw = typeof entry === "string" ? { name: entry } : entry;
  const name = trimToNull(raw.name);
  if (name === null) return null;
  return {
    name,
    alias: trimToNull(raw.alias) ?? defaultAlias(name),
    ...(raw.primaryKey ? { primaryKey: raw.primaryKey } : {}),
    ...(raw.columns && raw.columns.length > 0 ? { columns: [...raw.columns] } : {}),
  };
}

/**
 * Resolve plugin config over environment defaults into the concrete
 * {@link ResolvedSearchConfig}. The default index is unioned into the known
 * indexes so it always appears in the catalogue, aliases are de-duplicated,
 * and an invalid configured value (for example an unknown mode) throws an
 * error naming the field and its source.
 */
export function resolveSearchConfig(config: SearchPluginConfig = {}): ResolvedSearchConfig {
  const {
    index: defaultIndexRaw,
    indexes: entries,
    ...resolved
  } = configUtils.resolveOpts(SearchPluginOptionsSchema, config, configUtils.ENV_ONLY);

  const configured = (entries ?? [])
    .map(toResolvedIndex)
    .filter((entry): entry is ResolvedIndexConfig => entry !== null);

  // Ensure the default index is represented in the known set.
  if (defaultIndexRaw && !configured.some((i) => i.name === defaultIndexRaw)) {
    configured.unshift({
      name: defaultIndexRaw,
      alias: defaultAlias(defaultIndexRaw),
      ...optional("columns", resolved.columns),
    });
  }

  const seenAliases = new Set<string>();
  const indexes = configured.map((entry) => {
    let alias = entry.alias;
    while (seenAliases.has(alias)) alias = `${alias}_`;
    seenAliases.add(alias);
    return { ...entry, alias };
  });

  const { columns, ...rest } = resolved;
  const defaultColumns = parseList(columns);
  return {
    ...rest,
    ...optional("defaultIndex", defaultIndexRaw ?? indexes[0]?.name),
    indexes,
    ...optional("columns", defaultColumns.length > 0 ? defaultColumns : undefined),
  };
}

/**
 * Resolve a caller-supplied index reference (a full UC name or a configured
 * alias) into a concrete index name. Falls back to the default index when the
 * reference is empty. Returns `null` when nothing can be resolved so callers
 * raise a stable, user-facing error rather than calling a phantom index.
 */
export function resolveIndexName(
  config: ResolvedSearchConfig,
  reference: string | undefined,
): string | null {
  const ref = trimToNull(reference);
  if (ref === null) return config.defaultIndex ?? null;
  const byAlias = config.indexes.find((i) => i.alias === ref || i.name === ref);
  if (byAlias) return byAlias.name;
  // Accept an unregistered but fully-qualified UC name (three dotted parts).
  if (ref.split(".").filter(Boolean).length === 3) return ref;
  return config.defaultIndex ?? null;
}

/** The known config for an index name, when the plugin was told about it. */
export function indexConfigFor(
  config: ResolvedSearchConfig,
  name: string,
): ResolvedIndexConfig | undefined {
  return config.indexes.find((i) => i.name === name || i.alias === name);
}
