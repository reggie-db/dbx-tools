/**
 * Request-scoped Databricks model discovery for the in-process gateway core.
 *
 * @module
 */

import { createHash } from "node:crypto";

import { workspace, type WorkspaceFetchClient } from "@dbx-tools/auth-fetch";
import { createLoadingCache, projectCache, type LoadingCache } from "@dbx-tools/cache";
import { createModelCatalogClient } from "@dbx-tools/dbx-model-catalog";
import type { ModelCatalogClient, SelectionFeed } from "@dbx-tools/dbx-model-catalog";
import {
  endpointCapabilities,
  expireModelServices,
  image,
  modelCatalogPolicyRecordFor,
  modelServices,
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
  UpstreamProtocol,
} from "@dbx-tools/shared-model-gateway";

import { PACKAGE_IDENTIFIER, PACKAGE_VERSION } from "../index.ts";
import {
  encryptedAgentMessageRoutes,
  readEncryptedAgentMessageProbe,
} from "./_encrypted-agent-messages.ts";

const DEFAULT_CACHE_TTL_MS = 5 * 60_000;
/** Refresh interval while an inventory is missing or only retained from an earlier load. */
const INCOMPLETE_RETRY_MS = 60_000;
/** Keep refreshing the catalogue for this long after its last use. */
const ACTIVE_WINDOW_MS = 30 * 60_000;
/** Longest time an inventory that cannot be reloaded stays listed. */
const STALE_TTL_MS = 7 * 24 * 60 * 60_000;
/** Nothing waits for a background refresh, so it allows slow workspace listings to finish. */
const REFRESH_TIMEOUT_MS = 30_000;
const logger = log.logger("model-runtime/registry");

/** Resolution controls passed through to the model policy owner. */
export type ModelRegistryResolveOptions = Omit<ResolveModelInput, "explicit">;

/** Dynamic model catalogue used by request routing and model-list responses. */
export interface ModelRegistry {
  list(): Promise<ModelTarget[]>;
  /**
   * Indexes, in profile order, of the profiles that serve `model`. Undefined when the registry
   * does not track profile membership, in which case every profile is eligible.
   */
  profilesFor?(model: string): readonly number[] | undefined;
  selection?(): Promise<SelectionFeed>;
  /** Image-generation targets, best first. They are never part of {@link list}. */
  imageModels?(): Promise<ModelTarget[]>;
  search(query: string): Promise<ModelTarget[]>;
  resolve(model?: string, options?: ModelRegistryResolveOptions): Promise<ModelTarget | undefined>;
  refresh(): Promise<void>;
  close?(): Promise<void>;
}

/** Configuration for {@link DatabricksModelRegistry}. */
export interface ModelRegistryOptions {
  /** Age after which the current catalogue is served while a refresh runs. Defaults to 5 minutes. */
  readonly ttlMs?: number;
  /**
   * Save the catalogue on disk under this identity so a restarted process can serve it at once.
   * The identity must name every configured profile. Applies only with `client`.
   */
  readonly persistKey?: string;
  /** Override the cache directory used with `persistKey`, primarily for tests. */
  readonly cacheDir?: string;
  readonly overrides?: readonly ModelCapabilityOverride[];
  /**
   * Local probe record of routes that read Codex encrypted agent messages.
   * Without one, every model is unsupported. `ModelGateway` passes the file
   * beside the gateway token.
   */
  readonly encryptedAgentMessageProbeFile?: string | false;
  readonly preferSystemModels?: boolean;
  /** Discover models with this explicit workspace client. */
  readonly client?: WorkspaceFetchClient;
  /**
   * Fallback profile clients, in order after `client`. Their models are merged into the catalogue
   * so a model served by only one profile is still listed and routable, and a profile whose
   * workspace inventory is unavailable contributes nothing.
   */
  readonly fallbackClients?: readonly WorkspaceFetchClient[];
}

interface RegistryContext {
  readonly client: WorkspaceFetchClient;
  readonly host: string;
  readonly catalogKey: string;
}

/** A registry context with its position in the configured profile order. */
interface ProfileContext {
  readonly index: number;
  readonly context: RegistryContext;
}

/** One profile's models and when both of its inventories last loaded. */
interface ProfileCatalogue {
  readonly endpoints: readonly ServingEndpointSummary[];
  /** False when an inventory was unavailable during the most recent load. */
  readonly complete: boolean;
  readonly loadedAt: number;
}

/** Catalogues by profile index; null when a profile has never loaded. */
type CatalogueSnapshot = readonly (ProfileCatalogue | null)[];

/** Model registry backed by explicit workspace clients. */
export class DatabricksModelRegistry implements ModelRegistry {
  private readonly ttlMs: number;
  private readonly overrides: readonly ModelCapabilityOverride[];
  private readonly encryptedAgentMessageProbeFile: string | false;
  private readonly preferSystemModels: boolean;
  private readonly client: WorkspaceFetchClient | undefined;
  private readonly fallbackClients: readonly WorkspaceFetchClient[];
  private readonly catalogs = new Map<string, Promise<ModelCatalogClient>>();
  /** Holds catalogue snapshots for explicit clients only. */
  private readonly snapshots: LoadingCache | undefined;
  private profileMembership = new Map<string, readonly number[]>();

  constructor(options: ModelRegistryOptions = {}) {
    this.ttlMs = positiveTtl(options.ttlMs);
    this.overrides = options.overrides ?? [];
    this.encryptedAgentMessageProbeFile = options.encryptedAgentMessageProbeFile ?? false;
    this.preferSystemModels = options.preferSystemModels ?? false;
    this.client = options.client;
    this.fallbackClients = options.client ? (options.fallbackClients ?? []) : [];
    this.snapshots = options.client
      ? createLoadingCache(
          options.persistKey
            ? { cache: snapshotStore(options.persistKey, options.cacheDir) }
            : { useClone: false },
        )
      : undefined;
  }

  async list(): Promise<ModelTarget[]> {
    const snapshot = await this.snapshot();
    const merged = new Map<string, ServingEndpointSummary>();
    const membership = new Map<string, number[]>();
    for (const [index, profile] of snapshot.entries()) {
      for (const endpoint of profile?.endpoints ?? []) {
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
    const probe = this.encryptedAgentMessageProbeFile
      ? readEncryptedAgentMessageProbe(this.encryptedAgentMessageProbeFile)
      : undefined;
    const hostByIndex = probe
      ? new Map((await this.profileContexts()).map(({ index, context }) => [index, context.host]))
      : new Map<number, string>();
    const targets = [...merged.values()].map((endpoint) => {
      // Support counts only when every workspace that serves the model passed the probe.
      const hosts = (membership.get(endpoint.name) ?? []).map((index) => hostByIndex.get(index));
      const routes = hosts.every((host): host is string => host !== undefined)
        ? encryptedAgentMessageRoutes(probe, hosts, endpoint.name)
        : [];
      return this.target(endpoint, routes);
    });
    logger.debug("loaded catalogue", {
      endpointCount: merged.size,
      profileCount: snapshot.filter(Boolean).length,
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

  async imageModels(): Promise<ModelTarget[]> {
    const { context, catalog } = await this.availableCatalog();
    // A missing service listing still leaves the workspace's own image endpoints.
    const services = await modelServices.listImageModelServices(context.client, {
      ttlMs: this.ttlMs,
    });
    const candidates = image.imageGenerationModelCandidates(
      await catalog.effectiveCatalog(),
      services ?? [],
    );
    logger.debug("image models selected", {
      models: candidates.map(({ modelId, source }) => ({ modelId, source })),
    });
    return candidates.map((candidate) => this.imageTarget(candidate));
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
    if (
      exact &&
      matchesResolveOptions(exact, options) &&
      (!exact.endpoint ||
        selection.lookupModels([exact.endpoint], options, {
          preferSystemModels: this.preferSystemModels,
        }).length > 0)
    ) {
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
    const found = targets.find((candidate) => candidate.id === resolved.modelId);
    // The fallback floor names catalog ids, so recheck the forced tool choice rule here.
    const target = found && matchesResolveOptions(found, options) ? found : undefined;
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
    if (this.snapshots) {
      await this.snapshot();
      await this.snapshots.refresh();
      return;
    }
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
    await this.snapshots?.close();
    const catalogs = [...this.catalogs.values()];
    this.catalogs.clear();
    await Promise.all(catalogs.map(async (catalog) => (await catalog).close()));
  }

  /** The retained catalogue, or a first load when none is retained. */
  private async snapshot(): Promise<CatalogueSnapshot> {
    if (!this.snapshots) return this.loadSnapshot();
    const snapshot = await this.snapshots.getOrSet<CatalogueSnapshot>(
      // A release can change the stored shape, so each version loads its own.
      PACKAGE_VERSION,
      (previous) => this.loadSnapshot(previous),
      {
        ttl: STALE_TTL_MS,
        refreshAfterWrite: (value) =>
          value.every((profile) => profile?.complete)
            ? this.ttlMs
            : Math.min(this.ttlMs, INCOMPLETE_RETRY_MS),
        activeWindow: ACTIVE_WINDOW_MS,
        throwErrors: true,
      },
    );
    return snapshot!;
  }

  /** Load every profile, keeping the previous models of an inventory that is unavailable now. */
  private async loadSnapshot(previous?: CatalogueSnapshot): Promise<CatalogueSnapshot> {
    const profiles = await this.profileContexts();
    logger.debug("loading catalogue", { hosts: profiles.map(({ context }) => context.host) });
    const loaded = await Promise.allSettled(
      profiles.map(({ index, context }) => this.loadProfile(context, previous?.[index])),
    );
    if (loaded.every(({ status }) => status === "rejected")) {
      throw new Error("No configured model profile could load its catalog");
    }
    const snapshot: (ProfileCatalogue | null)[] = Array.from(
      { length: this.fallbackClients.length + 1 },
      (_, index) => {
        const kept = retained(previous?.[index]);
        return kept ? { ...kept, complete: false } : null;
      },
    );
    for (const [position, result] of loaded.entries()) {
      const { index, context } = profiles[position]!;
      if (result.status === "fulfilled") {
        snapshot[index] = result.value;
      } else {
        logger.warn("profile catalogue unavailable", {
          host: context.host,
          error: toError(result.reason),
        });
      }
    }
    return snapshot;
  }

  private async loadProfile(
    context: RegistryContext,
    previous?: ProfileCatalogue | null,
  ): Promise<ProfileCatalogue> {
    const catalog = await this.catalog(context);
    const unavailable = new Set<"endpoints" | "services">();
    const endpoints = await modelCatalog.loadServingEndpointSummaries(catalog, context.client, {
      modelServiceTtlMs: this.ttlMs,
      onUnavailable: (inventory) => unavailable.add(inventory),
      ...(previous ? { refresh: true, modelServiceTimeoutMs: REFRESH_TIMEOUT_MS } : {}),
    });
    const complete = unavailable.size === 0;
    const kept = complete ? undefined : retained(previous);
    if (!kept) return { endpoints, complete, loadedAt: Date.now() };
    const names = new Set(endpoints.map(({ name }) => name));
    return {
      endpoints: [
        ...endpoints,
        ...kept.endpoints.filter(
          (endpoint) =>
            !names.has(endpoint.name) &&
            unavailable.has(endpoint.unityGatewayOnly ? "services" : "endpoints"),
        ),
      ],
      complete,
      loadedAt: kept.loadedAt,
    };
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

  private target(
    endpoint: ServingEndpointSummary,
    encryptedAgentMessages: readonly UpstreamProtocol[] = [],
  ): ModelTarget {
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
      ...(catalogCapabilities?.forced_tool_choice == null
        ? {}
        : { forcedToolChoice: catalogCapabilities.forced_tool_choice }),
    };
    const aliases = new Set(
      [
        endpoint.name,
        endpoint.displayName,
        endpoint.modelServiceName,
        modelServiceName,
        ...Object.values(endpoint.serviceNames ?? {}),
        // Catalog-documented names, such as databricks-claude-opus-5-6 for a model
        // whose record is keyed by its Unity Gateway service.
        ...(published?.aliases ?? []),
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
      capabilities: {
        ...capabilities,
        ...(encryptedAgentMessages.length > 0
          ? { encryptedAgentMessages: [...encryptedAgentMessages] }
          : {}),
        ...override?.capabilities,
      },
      reasoningEfforts: endpoint.reasoningEfforts ?? [],
      ...(endpoint.defaultReasoningEffort
        ? { defaultReasoningEffort: endpoint.defaultReasoningEffort }
        : {}),
    };
  }

  /** A target that only generates images: no chat protocol or feature is advertised. */
  private imageTarget({ modelId, catalog }: image.ImageGenerationModelCandidate): ModelTarget {
    const target = this.target({
      name: modelId,
      displayName: catalog.name,
      modelSource: "foundation",
      catalog,
    });
    return {
      ...target,
      capabilities: {
        ...target.capabilities,
        responses: false,
        openResponses: false,
        chat: false,
        anthropic: false,
        embeddings: false,
        aiGatewayCodex: false,
        tools: false,
        reasoning: false,
        streaming: false,
        parallelTools: false,
        customTools: false,
        structuredOutput: false,
        webSearch: false,
        applyPatch: false,
      },
      reasoningEfforts: [],
    };
  }

  private async context(): Promise<RegistryContext> {
    if (this.client) return clientContext(this.client, "injected");
    throw new Error("Model registry requires an explicit workspace client");
  }
}

/** One file per identity, so gateways with different profiles do not overwrite each other. */
function snapshotStore(persistKey: string, cacheDir?: string) {
  const identity = createHash("sha256").update(persistKey).digest("hex").slice(0, 16);
  return projectCache(`model-gateway-${identity}`, {
    projectName: PACKAGE_IDENTIFIER,
    ...(cacheDir ? { cacheDir } : {}),
    useClone: false,
  });
}

/** The previous catalogue while it is recent enough to stand in for a failed load. */
function retained(previous?: ProfileCatalogue | null): ProfileCatalogue | undefined {
  return previous && Date.now() - previous.loadedAt < STALE_TTL_MS ? previous : undefined;
}

async function clientContext(
  client: WorkspaceFetchClient,
  catalogKey: string,
): Promise<RegistryContext> {
  const host = await workspace.workspaceHost(client);
  return { client, host, catalogKey };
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
  if (options.requiresImageInput && !target.capabilities.imageInput) return false;
  if (options.requiresStructuredOutput && !target.capabilities.structuredOutput) return false;
  if (options.liveOnly && target.endpoint?.state === "NOT_READY") return false;
  if (options.requiresForcedToolChoice && target.capabilities.forcedToolChoice === false) {
    return false;
  }
  if (options.task !== undefined && target.endpoint?.task !== options.task) return false;
  if (
    options.modelTier !== undefined &&
    !target.endpoint?.catalog?.tiers?.some(({ tier }) => tier === options.modelTier)
  ) {
    return false;
  }
  return true;
}
