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
  expireModelServices,
  modelCatalogPolicyRecordFor,
  modelCatalog,
  policy,
  selection,
} from "@dbx-tools/model";
import { log, toError } from "@dbx-tools/shared-core";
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
  /**
   * Indexes, in profile order, of the profiles that serve `model`. Undefined when the registry
   * does not track profile membership, in which case every profile is eligible.
   */
  profilesFor?(model: string): readonly number[] | undefined;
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
   * Fallback profile clients, in order after `client`. Their models are merged into the catalogue
   * so a model served by only one profile is still listed and routable, and a profile whose
   * workspace inventory is unavailable contributes nothing.
   */
  readonly fallbackClients?: readonly WorkspaceClient[];
}

interface RegistryContext {
  readonly client: WorkspaceClient;
  readonly host: string;
  readonly catalogKey: string;
}

/** A registry context with its position in the configured profile order. */
interface ProfileContext {
  readonly index: number;
  readonly context: RegistryContext;
}

/** Model registry backed by the active AppKit execution context. */
export class DatabricksModelRegistry implements ModelRegistry {
  private readonly ttlMs: number;
  private readonly overrides: readonly ModelCapabilityOverride[];
  private readonly preferSystemModels: boolean;
  private readonly client: WorkspaceClient | undefined;
  private readonly fallbackClients: readonly WorkspaceClient[];
  private readonly catalogs = new Map<string, Promise<ModelCatalogClient>>();
  private profileMembership = new Map<string, readonly number[]>();

  constructor(options: ModelRegistryOptions = {}) {
    this.ttlMs = positiveTtl(options.ttlMs);
    this.overrides = options.overrides ?? [];
    this.preferSystemModels = options.preferSystemModels ?? false;
    this.client = options.client;
    this.fallbackClients = options.client ? (options.fallbackClients ?? []) : [];
  }

  async list(): Promise<ModelTarget[]> {
    const profiles = await this.profileContexts();
    logger.debug("loading catalogue", { hosts: profiles.map(({ context }) => context.host) });
    const loaded = await Promise.allSettled(
      profiles.map(async ({ index, context }) => {
        const catalog = await this.catalog(context);
        const endpoints = await modelCatalog.loadServingEndpointSummaries(catalog, context.client, {
          modelServiceTtlMs: this.ttlMs,
        });
        return { index, context, endpoints };
      }),
    );
    const available = loaded.flatMap((result, index) => {
      if (result.status === "fulfilled") return [result.value];
      logger.warn("profile catalogue unavailable", {
        host: profiles[index]?.context.host,
        error: toError(result.reason),
      });
      return [];
    });
    if (available.length === 0) {
      throw new Error("No configured model profile could load its catalog");
    }
    const merged = new Map<string, ServingEndpointSummary>();
    const membership = new Map<string, number[]>();
    for (const { index, context, endpoints } of available) {
      if (index > 0 && merged.size > 0) {
        logger.debug("merging fallback profile catalogue", { host: context.host });
      }
      for (const endpoint of endpoints) {
        // A service-only identity must use Unity Gateway even when another
        // profile also publishes a legacy endpoint with the same name.
        if (!merged.has(endpoint.name) || endpoint.unityGatewayOnly) {
          merged.set(endpoint.name, endpoint);
        }
        const indexes = membership.get(endpoint.name) ?? [];
        indexes.push(index);
        membership.set(endpoint.name, indexes);
      }
    }
    this.profileMembership = membership;
    const targets = [...merged.values()].map((endpoint) => this.target(endpoint));
    logger.debug("loaded catalogue", {
      endpointCount: merged.size,
      profileCount: available.length,
      targetCount: targets.length,
    });
    return targets;
  }

  profilesFor(model: string): readonly number[] | undefined {
    return this.profileMembership.get(model);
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
    const profiles = await this.profileContexts();
    logger.debug("refreshing catalogue", { hosts: profiles.map(({ context }) => context.host) });
    await Promise.all(
      profiles.map(async ({ context }) => {
        await (await this.catalog(context)).refreshWorkspace();
        await expireModelServices(context.client);
      }),
    );
    logger.debug("refreshed catalogue");
  }

  async close(): Promise<void> {
    const catalogs = [...this.catalogs.values()];
    this.catalogs.clear();
    await Promise.all(catalogs.map(async (catalog) => (await catalog).close()));
  }

  /** Every configured profile that resolves, in order, tagged with its profile index. */
  private async profileContexts(): Promise<ProfileContext[]> {
    const primary = await this.context();
    const contexts: ProfileContext[] = [{ index: 0, context: primary }];
    for (const [offset, client] of this.fallbackClients.entries()) {
      const context = await clientContext(client, `fallback:${offset}`).catch(() => undefined);
      if (context) contexts.push({ index: offset + 1, context });
    }
    return contexts;
  }

  /**
   * The primary catalog, or the first fallback whose workspace inventory is available when the
   * primary reports none. Falls back to the primary when every workspace is unavailable.
   */
  private async availableCatalog(): Promise<{
    context: RegistryContext;
    catalog: ModelCatalogClient;
  }> {
    const [first, ...rest] = await this.profileContexts();
    const primaryCatalog = await this.catalog(first!.context);
    if (rest.length === 0) return { context: first!.context, catalog: primaryCatalog };
    const primaryStatus = await primaryCatalog.workspaceStatus();
    if (primaryStatus.status !== "unavailable") {
      return { context: first!.context, catalog: primaryCatalog };
    }
    for (const { context } of rest) {
      const catalog = await this.catalog(context);
      const status = await catalog.workspaceStatus();
      if (status.status !== "unavailable") {
        logger.warn("primary workspace catalogue unavailable; using fallback profile", {
          primaryHost: first!.context.host,
          fallbackHost: context.host,
          error: primaryStatus.error,
        });
        return { context, catalog };
      }
    }
    return { context: first!.context, catalog: primaryCatalog };
  }

  private catalog(context: RegistryContext): Promise<ModelCatalogClient> {
    let catalog = this.catalogs.get(context.catalogKey);
    if (!catalog) {
      catalog = createModelCatalogClient(undefined, {
        modelServingClient: modelCatalog.modelServingClientOption(context.client, context.host),
        workspaceCache: { refreshAfterMs: this.ttlMs },
      });
      this.catalogs.set(context.catalogKey, catalog);
      void catalog.catch(() => {
        if (this.catalogs.get(context.catalogKey) === catalog) {
          this.catalogs.delete(context.catalogKey);
        }
      });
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
