/**
 * The `search`, `create_index`, and `sync_index` Mastra tools.
 *
 * App-integrated agents should consume the plugin's native toolkit so calls
 * retain that plugin's config and provider backend. These standalone factories
 * capture an explicit runtime or build an isolated one from config plus a
 * provider. They run under the caller's OBO scope (the client resolves the
 * execution context's workspace client), so search runs as the requesting user
 * and Unity Catalog ACLs apply.
 *
 * The same tools are exposed to AppKit's own agents through the plugin's
 * `ToolProvider` (see `plugin.ts`).
 *
 * @module
 */

import { type CallerPolicy, type CallerToolContext, withCaller } from "@dbx-tools/appkit";
import { ReauthResumeDataSchema } from "@dbx-tools/shared-core";
import {
  createIndexRequestSchema,
  indexInfoSchema,
  searchRequestSchema,
  searchResultSchema,
  syncIndexRequestSchema,
} from "@dbx-tools/shared-search";
import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { toSearchOptions } from "./_search-options.ts";
import type { SearchReadBackend } from "./client.ts";
import type { SearchPluginConfig } from "./config.ts";
import { toCreateIndexOptions } from "./index-options.ts";
import { createSearchRuntime, type SearchRuntime } from "./runtime.ts";
import {
  CREATE_INDEX_TOOL_DESCRIPTION,
  SEARCH_TOOL_DESCRIPTION,
  SYNC_INDEX_TOOL_DESCRIPTION,
} from "./schema.ts";

/** Options accepted by every standalone tool factory. */
export interface SearchToolOptions {
  /** Override the tool id (defaults per tool). */
  id?: string;
  /** Isolated runtime used by this standalone tool. Mutually exclusive with config/backend. */
  runtime?: SearchRuntime;
  /** Config used to create an isolated runtime. */
  config?: SearchPluginConfig;
  /** Provider used when creating a runtime from config. */
  readBackend?: SearchReadBackend;
  /**
   * Credential the tool accepts. Defaults to `obo-preferred`: the signed-in
   * user's when the host stamped one, otherwise the app's service principal.
   * Providers with app-owned storage ignore it.
   */
  policy?: CallerPolicy;
}

/** Resolve the isolated runtime captured by one standalone tool factory. */
function toolRuntime(options: SearchToolOptions): SearchRuntime {
  if (options.runtime && (options.config || options.readBackend)) {
    throw new TypeError("search tool options accept runtime or config/readBackend, not both");
  }
  return (
    options.runtime ??
    createSearchRuntime({
      config: options.config,
      readBackend: options.readBackend,
    })
  );
}

/** Run one tool call as its caller, unless the provider reads app-owned storage. */
function withSearchCaller<T>(
  context: CallerToolContext | undefined,
  options: SearchToolOptions,
  runtime: SearchRuntime,
  call: { tool: string; replaySafe: boolean },
  fn: () => Promise<T>,
): Promise<T | undefined> {
  if (runtime.readBackend && !runtime.readBackend.requiresUserContext) return fn();
  return withCaller(context, { ...call, policy: options.policy ?? "obo-preferred" }, fn);
}

/**
 * Build the `search` tool. Spread it into any agent that should be able to look
 * things up in an index.
 *
 * @example
 * ```ts
 * import { searchTool } from "@dbx-tools/search";
 * import { createAgent } from "@dbx-tools/appkit-mastra";
 *
 * const support = createAgent({
 *   instructions: "Answer from the docs. Use `search` to find them.",
 *   tools: () => ({ search: searchTool() }),
 * });
 * ```
 */
export function searchTool(options: SearchToolOptions = {}) {
  const runtime = toolRuntime(options);
  return createTool({
    id: options.id ?? "search",
    description: SEARCH_TOOL_DESCRIPTION,
    inputSchema: searchRequestSchema,
    outputSchema: searchResultSchema,
    resumeSchema: ReauthResumeDataSchema,
    execute: async (input, context) => {
      const request = searchRequestSchema.parse(input);
      return withSearchCaller(context, options, runtime, { tool: "search", replaySafe: true }, () =>
        runtime.client.search(request.query, toSearchOptions(request, context?.abortSignal)),
      );
    },
  });
}

/**
 * Build the opt-in `create_index` tool (provision a Vector Search index).
 * Only install it when the plugin's write surface is enabled. Delegates to
 * {@link SearchClient.createIndex}, inferring the endpoint, embedding model,
 * key, and columns from the request + plugin config.
 */
export function createIndexTool(options: SearchToolOptions = {}) {
  const runtime = toolRuntime(options);
  return createTool({
    id: options.id ?? "create_index",
    description: CREATE_INDEX_TOOL_DESCRIPTION,
    inputSchema: createIndexRequestSchema,
    outputSchema: indexInfoSchema,
    resumeSchema: ReauthResumeDataSchema,
    execute: async (input, context) => {
      const request = createIndexRequestSchema.parse(input);
      const call = { tool: "create_index", replaySafe: false };
      return withSearchCaller(context, options, runtime, call, () =>
        runtime.client.createIndex(
          request.name,
          toCreateIndexOptions(request, context?.abortSignal),
        ),
      );
    },
  });
}

/** Output schema for the `sync_index` tool. */
const syncIndexResultSchema = z.object({
  index: z.string().describe("The index that was synced."),
  synced: z.boolean().describe("True once the sync was triggered."),
});

/**
 * Build the opt-in `sync_index` tool (refresh a Delta Sync index from its
 * source table). Only install it when the plugin's write surface is enabled.
 */
export function syncIndexTool(options: SearchToolOptions = {}) {
  const runtime = toolRuntime(options);
  return createTool({
    id: options.id ?? "sync_index",
    description: SYNC_INDEX_TOOL_DESCRIPTION,
    inputSchema: syncIndexRequestSchema,
    outputSchema: syncIndexResultSchema,
    resumeSchema: ReauthResumeDataSchema,
    execute: async (input, context) => {
      const request = syncIndexRequestSchema.parse(input);
      const { client, config } = runtime;
      const index = request.index ?? config.defaultIndex ?? "";
      const call = { tool: "sync_index", replaySafe: false };
      return withSearchCaller(context, options, runtime, call, async () => {
        await client.syncIndex(index, context?.abortSignal);
        return { index, synced: true };
      });
    },
  });
}
