/**
 * Brand tools for a local process: no AppKit server, cache or workflow storage.
 *
 * @module
 */

import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import {
  createWebSearchRuntime,
  runWebAssetPageFetch,
  runWebFetch,
  runWebFontFetch,
  runWebImageFetch,
  runWebSearch,
  type WebSearchPluginConfig,
} from "@dbx-tools/appkit-web-search";
import type { AgentToolExecutionContext } from "@dbx-tools/appkit";
import {
  BrandHistoryEntrySchema,
  BrandPackageSchema,
  type BrandGenerationRequest,
  type BrandHistoryEntry,
  type BrandPackage,
} from "@dbx-tools/shared-generator";
import type { createWorkspaceClient } from "@dbx-tools/appkit";

import { updateBrandHistory } from "./brand-history.ts";
import { BRAND_HISTORY_LIMIT } from "./defaults.ts";
import { GeneratorOperations } from "./operations.ts";
import { GeneratorPlugin } from "./plugin.ts";
import type { BrandResearchClient } from "./research.ts";

type WorkspaceClient = Awaited<ReturnType<typeof createWorkspaceClient>>;

/** Web search and fetch for brand research with an explicit workspace client. */
export async function createLocalResearchClient(
  workspaceClient: WorkspaceClient,
  config: WebSearchPluginConfig = {},
): Promise<BrandResearchClient> {
  const host = await workspaceClient.getHost();
  const runtime = createWebSearchRuntime(config);
  return {
    search: (request, signal, writeProgress) =>
      runWebSearch(request, runtime, { client: workspaceClient, host }, signal, writeProgress),
    fetch: (request, signal) => runWebFetch(request, runtime, signal),
    fetchAssetPage: (request, signal) => runWebAssetPageFetch(request, runtime, signal),
    fetchImage: (request, signal) => runWebImageFetch(request, runtime, signal),
    fetchFont: (request, signal) => runWebFontFetch(request, runtime, signal),
  };
}

/** Options for {@link createLocalGeneratorPlugin}. */
export interface LocalGeneratorOptions {
  workspaceClient: WorkspaceClient;
  /** Brands the caller already has, newest first. */
  brands?: readonly BrandHistoryEntry[];
}

/** The generator plugin with its saved brands held in memory. */
export class LocalGeneratorPlugin extends GeneratorPlugin {
  /** Saved brands, including any generated during this process. */
  brands: BrandHistoryEntry[] = [];

  private research!: BrandResearchClient;

  /** Prepare the plugin without AppKit setup. */
  async open(options: LocalGeneratorOptions): Promise<this> {
    this.research = await createLocalResearchClient(options.workspaceClient);
    this.brands = [...(options.brands ?? [])];
    this.operations = new GeneratorOperations({
      config: this.resolved,
      researchClient: this.research,
      modelWorkspaceClient: options.workspaceClient,
    });
    return this;
  }

  protected override researchClient(): BrandResearchClient {
    return this.research;
  }

  protected override async readBrandHistory(): Promise<BrandHistoryEntry[]> {
    return this.brands;
  }

  protected override async generateSavedBrand(
    _userKey: string,
    request: BrandGenerationRequest,
    context?: AgentToolExecutionContext,
    signal?: AbortSignal,
  ): Promise<BrandPackage> {
    const brandPackage = await this.requireOperations().generateBrand(
      request,
      signal,
      this.reportBrandProgress(context),
    );
    this.brands = updateBrandHistory(this.brands, request, brandPackage, BRAND_HISTORY_LIMIT);
    return brandPackage;
  }
}

/** Brand tools for a command line or script. */
export function createLocalGeneratorPlugin(
  options: LocalGeneratorOptions,
): Promise<LocalGeneratorPlugin> {
  return new LocalGeneratorPlugin({}).open(options);
}

/** Read a saved brand entry, or make one from an exported brand package or its directory. */
export async function readBrandEntry(path: string): Promise<BrandHistoryEntry> {
  const file = (await stat(path)).isDirectory() ? join(path, "brand-package.json") : path;
  const value: unknown = JSON.parse(await readFile(file, "utf8"));
  const entry = BrandHistoryEntrySchema.safeParse(value);
  if (entry.success) return entry.data;
  const brandPackage = BrandPackageSchema.parse(value);
  const [saved] = updateBrandHistory(
    [],
    { name: brandPackage.brand.name },
    brandPackage,
    BRAND_HISTORY_LIMIT,
  );
  return saved!;
}
