/**
 * Request-scoped Databricks model discovery for the AppKit gateway.
 *
 * @module
 */

import { getExecutionContext, type WorkspaceClient } from "@databricks/appkit";
import { createModelCatalogClient } from "@dbx-tools/dbx-model-catalog";
import type { ModelCatalogClient, SelectionFeed } from "@dbx-tools/dbx-model-catalog";
import {
  endpointCapabilities,
  modelCatalogPolicyRecordFor,
  modelCatalog,
  policy,
  selection,
} from "@dbx-tools/model";
import { log } from "@dbx-tools/shared-core";
import type { ResolveModelInput, ServingEndpointSummary } from "@dbx-tools/shared-model";
import type {
  ModelCapabilities,
  ModelCapabilityOverride,
  ModelTarget,
} from "@dbx-tools/shared-model-gateway";

const DEFAULT_CACHE_TTL_MS = 60_000;
const logger = log.logger("appkit/model-gateway/registry");

/** Resolution controls passed through to the model policy owner. */
export type ModelRegistryResolveOptions = Pick<
  ResolveModelInput,
  "modelGroup" | "requiresTools" | "task"
>;

/** Dynamic model catalogue used by request routing and model-list responses. */
export interface ModelRegistry {
  list(): Promise<ModelTarget[]>;
  selection?(): Promise<SelectionFeed>;
  search(query: string): Promise<ModelTarget[]>;
  resolve(model?: string, options?: ModelRegistryResolveOptions): Promise<ModelTarget | undefined>;
  refresh(): Promise<void>;
  close?(): Promise<void>;
}

/** Configuration for {@link DatabricksModelRegistry}. */
export interface ModelRegistryOptions {
  readonly ttlMs?: number;
  readonly overrides?: readonly ModelCapabilityOverride[];
  readonly preferSystemModels?: boolean;
  /** Discover models with this client instead of the AppKit execution context. */
  readonly client?: WorkspaceClient;
  /**
   * Clients tried in order when the workspace inventory of `client` is unavailable, such as
   * fallback profiles that serve the same models while the primary workspace is unreachable.
   */
  readonly fallbackClients?: readonly WorkspaceClient[];
}

interface RegistryContext {
  readonly client: WorkspaceClient;
  readonly host: string;
  readonly catalogKey: string;
}

/** Model registry backed by the active AppKit execution context. */
export class DatabricksModelRegistry implements ModelRegistry {
  private readonly ttlMs: number;
  private readonly overrides: readonly ModelCapabilityOverride[];
  private readonly preferSystemModels: boolean;
  private readonly client: WorkspaceClient | undefined;
  private readonly fallbackClients: readonly WorkspaceClient[];
  private readonly catalogs = new Map<string, Promise<ModelCatalogClient>>();

  constructor(options: ModelRegistryOptions = {}) {
    this.ttlMs = positiveTtl(options.ttlMs);
    this.overrides = options.overrides ?? [];
    this.preferSystemModels = options.preferSystemModels ?? false;
    this.client = options.client;
    this.fallbackClients = options.client ? (options.fallbackClients ?? []) : [];
  }

  async list(): Promise<ModelTarget[]> {
    const { context, catalog } = await this.availableCatalog();
    logger.debug("loading catalogue", { host: context.host, ttlMs: this.ttlMs });
    const endpoints = await modelCatalog.loadServingEndpointSummaries(catalog);
    const targets = endpoints.map((endpoint) => this.target(endpoint));
    logger.debug("loaded catalogue", {
      endpointCount: endpoints.length,
      host: context.host,
      targetCount: targets.length,
    });
    return targets;
  }

  async selection(): Promise<SelectionFeed> {
    const { catalog } = await this.availableCatalog();
    return structuredClone(await catalog.selection());
  }

  async resolve(
    model: string | undefined,
    options: ModelRegistryResolveOptions = {},
  ): Promise<ModelTarget | undefined> {
    const requested = model === undefined ? undefined : unqualifiedModel(model);
    const targets = await this.list();
    const exactId =
      requested === undefined
        ? undefined
        : targets.find(
            (target) =>
              target.id.localeCompare(requested, undefined, { sensitivity: "accent" }) === 0,
          );
    const exactAlias =
      requested === undefined
        ? undefined
        : targets.find((target) =>
            target.aliases.some(
              (alias) => alias.localeCompare(requested, undefined, { sensitivity: "accent" }) === 0,
            ),
          );
    const exact = exactId ?? exactAlias;
    if (exact && matchesResolveOptions(exact, options)) {
      logger.debug("resolved exact model", { requested, resolved: exact.id });
      return exact;
    }

    const endpoints = targets
      .map((target) => target.endpoint)
      .filter((endpoint): endpoint is ServingEndpointSummary => endpoint !== undefined);
    const resolved = selection.resolveModel(
      endpoints,
      {
        ...(requested !== undefined ? { explicit: requested } : {}),
        ...options,
      },
      {
        preferSystemModels: this.preferSystemModels,
      },
    );
    const target = targets.find((candidate) => candidate.id === resolved.modelId);
    logger.debug("resolved fuzzy model", {
      requested,
      resolved: target?.id,
      source: resolved.source,
    });
    return target;
  }

  async search(query: string): Promise<ModelTarget[]> {
    const targets = await this.list();
    const byId = new Map(targets.map((target) => [target.id, target]));
    const endpoints = targets
      .map((target) => target.endpoint)
      .filter((endpoint): endpoint is ServingEndpointSummary => endpoint !== undefined);
    const ranked = [
      ...selection.lookupModels(
        endpoints,
        { search: query },
        {
          preferSystemModels: this.preferSystemModels,
        },
      ),
      ...selection.lookupModels(
        endpoints,
        {
          search: query,
          task: "llm/v1/embeddings",
        },
        {
          preferSystemModels: this.preferSystemModels,
        },
      ),
    ].sort((left, right) => (left.score ?? 0) - (right.score ?? 0));
    return ranked
      .map(({ endpoint }) => byId.get(endpoint.name))
      .filter((target): target is ModelTarget => target !== undefined)
      .filter(
        (target, index, all) => all.findIndex((candidate) => candidate.id === target.id) === index,
      );
  }

  async refresh(): Promise<void> {
    const context = await this.context();
    logger.debug("refreshing catalogue", { host: context.host });
    const catalog = await this.catalog(context);
    await catalog.refreshWorkspace();
    logger.debug("refreshed catalogue", { host: context.host });
  }

  async close(): Promise<void> {
    const catalogs = [...this.catalogs.values()];
    this.catalogs.clear();
    await Promise.all(catalogs.map(async (catalog) => (await catalog).close()));
  }

  /**
   * The primary catalog, or the first fallback whose workspace inventory is available when the
   * primary reports none. Falls back to the primary when every workspace is unavailable.
   */
  private async availableCatalog(): Promise<{
    context: RegistryContext;
    catalog: ModelCatalogClient;
  }> {
    const primary = await this.context();
    const primaryCatalog = await this.catalog(primary);
    if (this.fallbackClients.length === 0) return { context: primary, catalog: primaryCatalog };
    const primaryStatus = await primaryCatalog.workspaceStatus();
    if (primaryStatus.status !== "unavailable") {
      return { context: primary, catalog: primaryCatalog };
    }
    for (const [index, client] of this.fallbackClients.entries()) {
      const context = await clientContext(client, `fallback:${index}`).catch(() => undefined);
      if (!context) continue;
      const catalog = await this.catalog(context);
      const status = await catalog.workspaceStatus();
      if (status.status !== "unavailable") {
        logger.warn("primary workspace catalogue unavailable; using fallback profile", {
          primaryHost: primary.host,
          fallbackHost: context.host,
          error: primaryStatus.error,
        });
        return { context, catalog };
      }
    }
    return { context: primary, catalog: primaryCatalog };
  }

  private catalog(context: RegistryContext): Promise<ModelCatalogClient> {
    let catalog = this.catalogs.get(context.catalogKey);
    if (!catalog) {
      catalog = createModelCatalogClient(undefined, {
        modelServingClient: modelCatalog.modelServingClientOption(context.client, context.host),
        workspaceCache: { refreshAfterMs: this.ttlMs },
      });
      this.catalogs.set(context.catalogKey, catalog);
    }
    return catalog;
  }

  private target(endpoint: ServingEndpointSummary): ModelTarget {
    const published = modelCatalogPolicyRecordFor(endpoint);
    const catalogCapabilities = published?.capabilities;
    const family = endpoint.family?.toLowerCase();
    const openAiFamily = family === "gpt" || family === "openai" || endpoint.name.includes("codex");
    const modelServiceName = policy.modelServiceName(endpoint.modelServiceName);
    const endpointCapability = endpointCapabilities(endpoint);
    const embeddings = endpointCapability.embedding;
    const capabilities: ModelCapabilities = {
      responses: !embeddings && (openAiFamily || catalogCapabilities?.responses === true),
      openResponses: !embeddings && !openAiFamily,
      chat: !embeddings,
      anthropic: family === "claude",
      embeddings,
      aiGatewayCodex:
        !embeddings && Boolean(modelServiceName) && family !== "claude" && family !== "gemini",
      tools: endpoint.supportsTools === true,
      reasoning:
        Boolean(endpoint.reasoningEfforts?.length) ||
        catalogCapabilities?.reasoning?.supported === true,
      streaming: true,
      parallelTools: endpoint.supportsTools === true,
      customTools: catalogCapabilities?.apply_patch === true || endpoint.name.includes("codex"),
      structuredOutput: true,
      webSearch: catalogCapabilities?.web_search === true,
      imageInput: published?.modalities.input.includes("image") === true,
      applyPatch: catalogCapabilities?.apply_patch === true,
    };
    const aliases = new Set(
      [
        endpoint.name,
        endpoint.displayName,
        endpoint.modelServiceName,
        modelServiceName,
        ...Object.values(endpoint.serviceNames ?? {}),
      ].filter((value): value is string => Boolean(value?.trim())),
    );
    const override = this.overrides.find(
      (candidate) =>
        candidate.model === endpoint.name ||
        [...aliases].some((alias) => alias === candidate.model),
    );
    return {
      id: endpoint.name,
      aliases: [...aliases],
      displayName: endpoint.displayName ?? endpoint.name,
      ...(endpoint.family ? { family: endpoint.family } : {}),
      ...(modelServiceName ? { modelServiceName } : {}),
      endpoint,
      capabilities: { ...capabilities, ...override?.capabilities },
      reasoningEfforts: endpoint.reasoningEfforts ?? [],
      ...(endpoint.defaultReasoningEffort
        ? { defaultReasoningEffort: endpoint.defaultReasoningEffort }
        : {}),
    };
  }

  private async context(): Promise<RegistryContext> {
    if (this.client) return clientContext(this.client, "injected");
    return registryContext();
  }
}

async function clientContext(
  client: WorkspaceClient,
  catalogKey: string,
): Promise<RegistryContext> {
  const host = await client.getHost();
  return { client, host, catalogKey };
}

async function registryContext(): Promise<RegistryContext> {
  const context = getExecutionContext();
  const host = await context.client.getHost();
  return {
    client: context.client,
    host,
    catalogKey: `execution:${"userId" in context ? context.userId : context.serviceUserId}`,
  };
}

function unqualifiedModel(model: string): string {
  return model.trim().replace(/^(?:dbx|databricks)\//i, "");
}

function positiveTtl(value = DEFAULT_CACHE_TTL_MS): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error("Model registry ttlMs must be a positive finite number");
  }
  return value;
}

function matchesResolveOptions(target: ModelTarget, options: ModelRegistryResolveOptions): boolean {
  if (options.requiresTools && !target.capabilities.tools) return false;
  if (options.task !== undefined && target.endpoint?.task !== options.task) return false;
  if (
    options.modelGroup !== undefined &&
    !target.endpoint?.catalog?.tiers?.some(({ tier }) => tier === options.modelGroup)
  ) {
    return false;
  }
  return true;
}
