/**
 * AppKit ToolProvider plugin for governed Databricks demo generation.
 *
 * @module
 */

import {
  ApiError,
  AuthenticationError,
  CacheManager,
  defineManifest,
  getCurrentActorId,
  toPlugin,
  type IAppRouter,
} from "@databricks/appkit";
import { defineTool, executeFromRegistry, type ToolRegistry } from "@databricks/appkit/beta";
import {
  ToolRegistryPlugin,
  STREAMING_TOOL_META_KEY,
  openEventStream,
  requestUserEmail,
  requestUserId,
  require,
  runAsServicePrincipal,
  type HeaderBearing,
  writeEvent,
  type AgentToolExecutionContext,
  type AgentToolHostOptions,
} from "@dbx-tools/appkit";
import {
  MASTRA_FILE_REFERENCE_PREFIX,
  mastra,
  type MastraFileReferenceProvider,
} from "@dbx-tools/appkit-mastra";
import { webSearch } from "@dbx-tools/appkit-web-search";
import { brandContextJsonSchema, withProcessLock } from "@dbx-tools/core";
import { defaultBrandContext, log, poll, toError } from "@dbx-tools/shared-core";
import {
  BrandHistoryResponseSchema,
  BrandHistoryEntrySchema,
  BrandSummarySchema,
  ReadBrandRequestSchema,
  GENERATOR_BASE_PATH,
  GENERATOR_ROUTES,
  GeneratorClientConfigSchema,
  GeneratorPluginClient,
  BrandGenerationEventSchema,
  BrandGenerationProgressEventSchema,
  BrandGenerationRequestSchema,
  BrandGenerationRunSchema,
  BrandGenerationRunQuerySchema,
  BrandGenerationRunResponseSchema,
  BrandGenerationRunsResponseSchema,
  BrandPackageSchema,
  CancelBrandGenerationRequestSchema,
  CreateBrandRequestSchema,
  DeleteBrandHistoryRequestSchema,
  RepairBrandIconRequestSchema,
  UpdateBrandHistoryRequestSchema,
  type BrandGenerationEvent,
  type BrandGenerationProgressEvent,
  type BrandGenerationRequest,
  type BrandGenerationRun,
  type BrandHistoryEntry,
  type BrandPackage,
  type UpdateBrandHistoryRequest,
  type RepairBrandIconRequest,
} from "@dbx-tools/shared-generator";
import {
  KpiResearchRequestSchema,
  KpiResearchResultSchema,
  CreateGeneratorPresentationRequestSchema,
  GeneratedAssetsSchema,
  GeneratedDashboardSchema,
  GeneratedGenieSpaceSchema,
  GeneratedSchemaSchema,
  GeneratorPlanSchema,
  MaterializeGeneratorDataRequestSchema,
  MaterializedGeneratorDataSchema,
  PlanGeneratorDataRequestSchema,
  ProvisionGeneratorSchemaRequestSchema,
} from "@dbx-tools/shared-generator";
import type { NestedToolCallEvent, ToolStatusProgressEvent } from "@dbx-tools/shared-mastra";
import type { Mastra } from "@mastra/core/mastra";
import { MASTRA_RESOURCE_ID_KEY, RequestContext } from "@mastra/core/request-context";
import { getWorkflowStepOutput } from "@mastra/core/workflows";
import { z } from "zod";
import { repairBrandArtwork } from "./artwork.ts";
import {
  editBrandHistory,
  findSavedBrand,
  mergeBrandHistory,
  updateBrandHistory,
} from "./brand-history.ts";
import {
  resolveGeneratorConfig,
  type GeneratorPluginConfig,
  type ResolvedGeneratorConfig,
} from "./config.ts";
import {
  BRAND_HISTORY_LIMIT,
  BRAND_HISTORY_TTL_SECONDS,
  BRAND_HISTORY_VERSION,
} from "./defaults.ts";
import manifest from "./manifest.json" with { type: "json" };
import { GeneratorOperations } from "./operations.ts";
import type { BrandProgressReporter, BrandResearchClient } from "./research.ts";
import { GENERATE_BRAND_TOOL_DESCRIPTION } from "./schema.ts";
import {
  GENERATOR_STEP_BUDGET_MS,
  createBrandGenerationWorkflow,
  createGeneratorWorkflow,
  brandProgressCacheKey,
  BRAND_WORKFLOW_KEY,
  BRAND_WORKFLOW_STEPS,
  BrandWorkflowResultSchema,
  type BrandGenerationWorkflow,
  type GeneratorWorkflow,
} from "./workflow.ts";

const logger = log.logger("generator");
const WORKFLOW_KEY = "generatorDemoAssets";

interface EmbeddedDataMetadata {
  readonly embeddedData: true;
  readonly mediaType: string;
  readonly characters: number;
  readonly fileRef?: string;
}

/** Owner of brands saved without a forwarded user, which only happens in local development. */
const LOCAL_BRAND_USER = "development";

/** Tools that read or update app-owned storage without the user's Databricks credential. */
const STORAGE_TOOLS: ReadonlySet<string> = new Set([
  "list_brands",
  "get_brand",
  "get_default_brand",
  "get_brand_schema",
  "update_brand",
  "delete_brand",
  "get_brand_generation",
  "list_brand_generations",
  "cancel_brand_generation",
]);

const BRAND_FILE_REF_PREFIX = `${MASTRA_FILE_REFERENCE_PREFIX}brand/`;

/** Where a saved brand keeps the font files it draws with. */
const BRAND_FONT_PATH = /^package\/brand\/typography\/(?:webFont|faces\/\d+)\/url$/;

/** Whether a saved value is an image or a brand font, the only content a `fileRef` may name. */
function isBrandFile(value: unknown, path: readonly string[]): value is string {
  return (
    typeof value === "string" &&
    (value.startsWith("data:image/") || BRAND_FONT_PATH.test(path.join("/")))
  );
}

/** Saved-brand owner for the active caller, with the page's local owner for anonymous development. */
function brandOwner(applicationUserId: string | null | undefined): string | undefined {
  const local = applicationUserId === null && process.env.NODE_ENV === "development";
  return getCurrentActorId() ?? (local ? LOCAL_BRAND_USER : (applicationUserId ?? undefined));
}

/** Replace embedded binary data URLs while retaining portable brand semantics and provenance. */
function compactEmbeddedData(
  value: unknown,
  brandId?: string,
  path: readonly string[] = [],
): unknown {
  // The reference is this value's path in the saved entry; only its owner can resolve it.
  const reference =
    brandId && isBrandFile(value, path)
      ? { fileRef: `${BRAND_FILE_REF_PREFIX}${[brandId, ...path].join("/")}` }
      : undefined;
  if (typeof value === "string" && value.startsWith("data:")) {
    const mediaType = /^data:([^;,]+)/u.exec(value)?.[1] ?? "application/octet-stream";
    return {
      embeddedData: true,
      mediaType,
      characters: value.length,
      ...reference,
    } satisfies EmbeddedDataMetadata;
  }
  if (reference) return { url: value, ...reference };
  if (Array.isArray(value)) {
    return value.map((entry, index) =>
      compactEmbeddedData(entry, brandId, [...path, String(index)]),
    );
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [
        key,
        compactEmbeddedData(entry, brandId, [...path, key]),
      ]),
    );
  }
  return value;
}

/** Keep the complete result for clients and persistence while sending a compact form to the model. */
function compactBrandModelOutput(output: unknown) {
  const brandId =
    output && typeof output === "object" && "id" in output && typeof output.id === "string"
      ? output.id
      : undefined;
  return {
    type: "content" as const,
    value: [
      {
        type: "text" as const,
        text: JSON.stringify(compactEmbeddedData(output, brandId)),
      },
    ],
  };
}

/** AppKit plugin exposing reusable generator tools and a hosted Mastra workflow. */
export class GeneratorPlugin
  extends ToolRegistryPlugin<GeneratorPluginConfig>
  implements MastraFileReferenceProvider
{
  static manifest = defineManifest<"generator">(manifest);

  protected readonly resolved: ResolvedGeneratorConfig = resolveGeneratorConfig(this.config);
  private readonly brandHistoryWrites = new Map<string, Promise<BrandHistoryEntry[]>>();
  private brandWorkflow: BrandGenerationWorkflow | undefined;
  protected operations: GeneratorOperations | undefined;
  private workflow: GeneratorWorkflow | undefined;

  /** AppKit mount prefix used by browser clients. */
  private get basePath(): string {
    return GENERATOR_BASE_PATH;
  }

  /** Native tools exposed independently of the composed workflow. */
  protected get toolRegistry(): ToolRegistry {
    return this.createToolRegistry();
  }

  private createToolRegistry(context?: AgentToolExecutionContext): ToolRegistry {
    const operations = this.requireOperations();
    const mutation = { effect: "write" as const, destructive: true, requiresUserContext: true };
    const read = { effect: "read" as const, requiresUserContext: true };
    const userKey = (): string => {
      const identity = brandOwner(context?.applicationUserId) ?? context?.resourceId;
      if (!identity) throw new Error("Brand tools require an authorized caller identity.");
      return identity;
    };
    const registry: ToolRegistry = {
      generate_brand: Object.assign(
        defineTool({
          description: GENERATE_BRAND_TOOL_DESCRIPTION,
          schema: BrandGenerationRequestSchema,
          annotations: { effect: "write", requiresUserContext: true },
          autoInheritable: false,
          execute: async (input, signal) => {
            signal?.throwIfAborted();
            return this.generateSavedBrand(userKey(), input, context, signal);
          },
        }),
        {
          mcp: { _meta: { [STREAMING_TOOL_META_KEY]: true } },
          toModelOutput: compactBrandModelOutput,
        },
      ),
      create_brand: Object.assign(
        defineTool({
          description:
            "Return the saved brand with this name, or research and save one when there is none. " +
            "It never changes a saved brand.",
          schema: CreateBrandRequestSchema,
          annotations: { effect: "write", requiresUserContext: true },
          autoInheritable: false,
          execute: async (input, signal) => {
            signal?.throwIfAborted();
            const identity = userKey();
            const saved = findSavedBrand(await this.readBrandHistory(identity), input.name);
            return saved ?? this.generateSavedBrand(identity, input, context, signal);
          },
        }),
        {
          mcp: { _meta: { [STREAMING_TOOL_META_KEY]: true } },
          toModelOutput: compactBrandModelOutput,
        },
      ),
      start_brand_generation: defineTool({
        description:
          "Start durable brand generation in the background. Read its ordered events with get_brand_generation; use generate_brand to wait while streaming progress.",
        schema: BrandGenerationRequestSchema,
        annotations: { effect: "write", requiresUserContext: true },
        autoInheritable: false,
        execute: async (input, signal) => {
          signal?.throwIfAborted();
          const identity = userKey();
          return this.startBrandRun(identity, await this.knownBrand(identity, input));
        },
      }),
      list_brands: defineTool({
        description:
          "List the current user's saved brand identifiers, names, requests, and save times. Use get_brand to read a complete portable package.",
        schema: z.strictObject({}),
        annotations: read,
        autoInheritable: false,
        execute: async () =>
          BrandSummarySchema.array().parse(
            (await this.readBrandHistory(userKey())).map((entry) => ({
              id: entry.id,
              name: entry.package.brand.name,
              request: entry.request,
              generatedAt: entry.generatedAt,
            })),
          ),
      }),
      get_brand: Object.assign(
        defineTool({
          description:
            "Read a saved brand's complete portable context, artwork, typography, research sources, and generation events. " +
            "Pass an image's `fileRef` to a tool that takes a file, such as adding a slide asset, to use its bytes. " +
            "Font files under `typography` have one too.",
          schema: ReadBrandRequestSchema,
          annotations: read,
          autoInheritable: false,
          execute: async ({ id }) => {
            const entry = (await this.readBrandHistory(userKey())).find((saved) => saved.id === id);
            if (!entry) throw new Error("Saved brand not found.");
            return BrandHistoryEntrySchema.parse(entry);
          },
        }),
        { toModelOutput: compactBrandModelOutput },
      ),
      get_default_brand: Object.assign(
        defineTool({
          description: "Read the default dbx tools portable brand context.",
          schema: z.strictObject({}),
          annotations: read,
          autoInheritable: false,
          execute: () => {
            userKey();
            return defaultBrandContext;
          },
        }),
        { toModelOutput: compactBrandModelOutput },
      ),
      get_brand_schema: defineTool({
        description:
          "Read the canonical portable brand JSON Schema before editing or generating brand data.",
        schema: z.strictObject({}),
        annotations: read,
        autoInheritable: false,
        execute: () => {
          userKey();
          return brandContextJsonSchema();
        },
      }),
      update_brand: Object.assign(
        defineTool({
          description:
            "Update a saved portable brand while retaining its original research provenance.",
          schema: UpdateBrandHistoryRequestSchema,
          annotations: mutation,
          autoInheritable: false,
          execute: (input) => this.updateSavedBrand(userKey(), input),
        }),
        { toModelOutput: compactBrandModelOutput },
      ),
      repair_brand_icon: Object.assign(
        defineTool({
          description: "Repair saved brand artwork or explicitly generate a replacement icon.",
          schema: RepairBrandIconRequestSchema,
          annotations: mutation,
          autoInheritable: false,
          execute: (input, signal) =>
            this.repairSavedBrand(
              userKey(),
              input,
              signal,
              this.reportBrandProgress(context, input.id),
            ),
        }),
        {
          mcp: { _meta: { [STREAMING_TOOL_META_KEY]: true } },
          toModelOutput: compactBrandModelOutput,
        },
      ),
      delete_brand: defineTool({
        description: "Delete one saved brand. Cancel its active generation before deleting it.",
        schema: DeleteBrandHistoryRequestSchema,
        annotations: mutation,
        autoInheritable: false,
        execute: ({ id }) => this.deleteSavedBrand(userKey(), id),
      }),
      get_brand_generation: defineTool({
        description:
          "Read a brand generation's current state and ordered streaming events, or the latest run when no ID is supplied.",
        schema: BrandGenerationRunQuerySchema,
        annotations: read,
        autoInheritable: false,
        execute: async ({ id }) =>
          BrandGenerationRunResponseSchema.parse({
            run: id ? await this.readBrandRun(userKey(), id) : await this.latestBrandRun(userKey()),
          }),
      }),
      list_brand_generations: defineTool({
        description: "List the current user's active brand generation runs and their events.",
        schema: z.strictObject({}),
        annotations: read,
        autoInheritable: false,
        execute: async () =>
          BrandGenerationRunsResponseSchema.parse({
            runs: await this.runningBrandRuns(userKey()),
          }),
      }),
      cancel_brand_generation: defineTool({
        description: "Cancel one known brand generation belonging to the current user.",
        schema: CancelBrandGenerationRequestSchema,
        annotations: mutation,
        autoInheritable: false,
        execute: ({ id }) => this.cancelSavedBrandRun(userKey(), id),
      }),
      research_kpis: defineTool({
        description: "Research evidence-backed KPIs for company demo questions.",
        schema: KpiResearchRequestSchema,
        annotations: { effect: "read", requiresUserContext: true },
        autoInheritable: false,
        execute: (input, signal) =>
          operations.researchKpis(KpiResearchRequestSchema.parse(input), signal),
      }),
      plan_demo_data: defineTool({
        description: "Build a typed deterministic data plan from brand and KPI research.",
        schema: PlanGeneratorDataRequestSchema,
        annotations: { effect: "read", requiresUserContext: true },
        autoInheritable: false,
        execute: (input, signal) =>
          operations.planData(PlanGeneratorDataRequestSchema.parse(input), signal),
      }),
      provision_schema: defineTool({
        description: "Provision and grant the active user's deterministic Unity Catalog schema.",
        schema: ProvisionGeneratorSchemaRequestSchema,
        annotations: mutation,
        autoInheritable: false,
        execute: (input, signal) =>
          operations.provisionSchema(ProvisionGeneratorSchemaRequestSchema.parse(input), signal),
      }),
      materialize_data: defineTool({
        description: "Create generated Delta data and validate every planned KPI.",
        schema: MaterializeGeneratorDataRequestSchema,
        annotations: mutation,
        autoInheritable: false,
        execute: (input, signal) =>
          operations.materializeData(MaterializeGeneratorDataRequestSchema.parse(input), signal),
      }),
      create_dashboard: defineTool({
        description: "Create and publish an AI/BI dashboard with automatic companion Genie.",
        schema: CreateGeneratorPresentationRequestSchema,
        annotations: mutation,
        autoInheritable: false,
        execute: (input, signal) =>
          operations.createDashboard(CreateGeneratorPresentationRequestSchema.parse(input), signal),
      }),
      create_genie_space: defineTool({
        description: "Create a standalone Genie space when no dashboard is requested.",
        schema: CreateGeneratorPresentationRequestSchema,
        annotations: mutation,
        autoInheritable: false,
        execute: (input, signal) =>
          operations.createGenie(CreateGeneratorPresentationRequestSchema.parse(input), signal),
      }),
    };
    for (const [name, entry] of Object.entries(registry)) {
      Object.assign(entry, {
        caller: STORAGE_TOOLS.has(name)
          ? { budgetMs: false }
          : { budgetMs: GENERATOR_STEP_BUDGET_MS },
      } satisfies AgentToolHostOptions);
    }
    return registry;
  }

  override executeAgentTool(
    name: string,
    args: unknown,
    signal?: AbortSignal,
    context?: AgentToolExecutionContext,
  ): Promise<unknown> {
    return executeFromRegistry(this.createToolRegistry(context), name, args, signal);
  }

  /** Generate one brand, report its stages and save it for the caller. */
  protected async generateSavedBrand(
    userKey: string,
    request: BrandGenerationRequest,
    context?: AgentToolExecutionContext,
    signal?: AbortSignal,
  ): Promise<BrandPackage> {
    const initial = await this.startBrandRun(userKey, await this.knownBrand(userKey, request));
    const report = this.reportBrandProgress(context, initial.id);
    for await (const event of this.brandRunEvents(userKey, initial.id, signal)) {
      if (event.type === "progress") {
        await report(event);
      } else if (event.type === "result") {
        return event.package;
      } else {
        throw new Error(event.message);
      }
    }
    throw new Error("Brand generation was cancelled before completing.");
  }

  protected reportBrandProgress(
    context?: AgentToolExecutionContext,
    groupId?: string,
  ): BrandProgressReporter {
    // Each stage is a call of its own, and its messages are that call's progress.
    const open = new Map<string, NestedToolCallEvent["status"]>();
    return async (input) => {
      const event = BrandGenerationProgressEventSchema.parse(input);
      const callId = `${groupId ?? "brand"}:${event.stage}`;
      const status =
        event.status === "complete"
          ? "done"
          : event.status === "warning"
            ? (open.get(callId) ?? "running")
            : event.status;
      if (open.get(callId) !== status) {
        open.set(callId, status);
        await context?.writeProgress?.({
          type: "tool_call",
          id: callId,
          toolName: event.stage,
          status,
        } satisfies NestedToolCallEvent);
      }
      await context?.writeProgress?.(
        {
          type: "tool_status",
          status: event.status,
          message: event.message,
          ...(groupId ? { groupId } : {}),
          ...(event.detail ? { detail: event.detail } : {}),
          ...(event.url ? { url: event.url } : {}),
          data: event,
        } satisfies ToolStatusProgressEvent,
        { callId },
      );
    };
  }

  /** Capture sibling capabilities and register the workflow before Mastra boots. */
  override async setup(): Promise<void> {
    const researchClient = this.researchClient();
    this.operations = new GeneratorOperations({
      config: this.resolved,
      researchClient,
      ...(this.config.modelWorkspaceClient
        ? { modelWorkspaceClient: this.config.modelWorkspaceClient }
        : {}),
    });
    this.workflow = createGeneratorWorkflow(this.operations);
    this.brandWorkflow = createBrandGenerationWorkflow(
      this.operations,
      this.rememberBrand.bind(this),
    );
    const host = require(this.context, mastra, this).exports();
    host.registerWorkflow(WORKFLOW_KEY, this.workflow);
    host.registerWorkflow(BRAND_WORKFLOW_KEY, this.brandWorkflow);
    logger.info("ready", {
      model: this.resolved.model ?? "automatic",
      catalog: this.resolved.catalog ?? "brand-only",
      warehouse: this.resolved.warehouseId ?? "brand-only",
      workflow: WORKFLOW_KEY,
      embedFonts: this.resolved.embedFonts,
      fontFetch: Boolean(researchClient.fetchFont),
    });
  }

  override clientConfig() {
    return GeneratorClientConfigSchema.parse({ basePath: this.basePath });
  }

  /** Stream standalone brand generation to the existing Brand page. */
  override injectRoutes(router: IAppRouter): void {
    this.route(router, {
      name: "brandRun",
      method: "get",
      path: GENERATOR_ROUTES.brandRun,
      handler: async (req, res) => {
        const parsed = BrandGenerationRunQuerySchema.safeParse(req.query);
        if (!parsed.success) {
          res.status(400).json({ error: "Enter a valid generation run identifier." });
          return;
        }
        const userKey = this.brandHistoryUser(req);
        res.setHeader("Cache-Control", "no-store");
        res.json(
          BrandGenerationRunResponseSchema.parse({
            run: parsed.data.id
              ? await this.readBrandRun(userKey, parsed.data.id)
              : await this.latestBrandRun(userKey),
          }),
        );
      },
    });
    this.route(router, {
      name: "brandRuns",
      method: "get",
      path: GENERATOR_ROUTES.brandRuns,
      handler: async (req, res) => {
        res.setHeader("Cache-Control", "no-store");
        res.json(
          BrandGenerationRunsResponseSchema.parse({
            runs: await this.runningBrandRuns(this.brandHistoryUser(req)),
          }),
        );
      },
    });
    this.route(router, {
      name: "startBrandRun",
      method: "post",
      path: GENERATOR_ROUTES.brandRun,
      handler: async (req, res) => {
        const parsed = BrandGenerationRequestSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: "Enter brand information to research." });
          return;
        }
        const run = await this.startBrandRun(this.brandHistoryUser(req), parsed.data);
        res.status(202).json(run);
      },
    });
    this.route(router, {
      name: "cancelBrandRun",
      method: "post",
      path: GENERATOR_ROUTES.cancelBrandRun,
      handler: async (req, res) => {
        const parsed = CancelBrandGenerationRequestSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: "A generation run identifier is required." });
          return;
        }
        res.json(await this.cancelSavedBrandRun(this.brandHistoryUser(req), parsed.data.id));
      },
    });
    this.route(router, {
      name: "brandHistory",
      method: "get",
      path: GENERATOR_ROUTES.brandHistory,
      handler: async (req, res) => {
        const userKey = this.brandHistoryUser(req);
        // Reading in the caller's scope also recovers brands chat saved there.
        const reader = req.header("x-forwarded-access-token") ? this._asUserScoped(req) : this;
        res.json(
          BrandHistoryResponseSchema.parse({ brands: await reader.readBrandHistory(userKey) }),
        );
      },
    });
    this.route(router, {
      name: "updateBrandHistory",
      method: "put",
      path: GENERATOR_ROUTES.brandHistory,
      handler: async (req, res) => {
        const parsed = UpdateBrandHistoryRequestSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: "Enter valid saved brand changes." });
          return;
        }
        res.json(await this.updateSavedBrand(this.brandHistoryUser(req), parsed.data));
      },
    });
    this.route(router, {
      name: "repairBrandIcon",
      method: "post",
      path: GENERATOR_ROUTES.repairBrandIcon,
      handler: async (req, res) => {
        const parsed = RepairBrandIconRequestSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: "A saved brand identifier is required." });
          return;
        }
        res.json(await this.repairSavedBrand(this.brandHistoryUser(req), parsed.data));
      },
    });
    this.route(router, {
      name: "deleteBrandHistory",
      method: "delete",
      path: GENERATOR_ROUTES.brandHistory,
      handler: async (req, res) => {
        const parsed = DeleteBrandHistoryRequestSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: "A saved brand identifier is required." });
          return;
        }
        res.json(await this.deleteSavedBrand(this.brandHistoryUser(req), parsed.data.id));
      },
    });
    this.route(router, {
      name: "generateBrand",
      method: "post",
      path: GENERATOR_ROUTES.generateBrand,
      handler: async (req, res) => {
        const parsed = BrandGenerationRequestSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: "Enter brand information to research." });
          return;
        }
        const userKey = this.brandHistoryUser(req);
        const initial = await this.startBrandRun(userKey, parsed.data);
        const signal = openEventStream(res);
        const send = (event: BrandGenerationEvent) => {
          if (signal.aborted) return;
          const validated = BrandGenerationEventSchema.parse(event);
          writeEvent(res, { event: validated.type, data: validated });
        };
        try {
          for await (const event of this.brandRunEvents(userKey, initial.id, signal)) send(event);
        } catch (cause) {
          if (signal.aborted) return;
          logger.warn("brand-route-failed", { error: toError(cause) });
          send({
            type: "error",
            message:
              "Brand generation failed. Retry the request; if it fails again, check the server logs.",
          });
        } finally {
          if (!signal.aborted) res.end();
        }
      },
    });
  }

  private async *brandRunEvents(
    userKey: string,
    runId: string,
    signal?: AbortSignal,
  ): AsyncGenerator<BrandGenerationEvent> {
    let cursor = 0;
    for await (const snapshot of poll(() => this.readBrandRun(userKey, runId), {
      intervalMs: 250,
      signal,
      predicate: (snapshot) => snapshot?.status === "running",
    })) {
      if (!snapshot) throw new Error("The persisted brand workflow could not be read.");
      for (const event of snapshot.events.slice(cursor)) {
        yield BrandGenerationEventSchema.parse(event);
      }
      cursor = snapshot.events.length;
    }
    signal?.throwIfAborted();
  }

  private async updateSavedBrand(userKey: string, input: UpdateBrandHistoryRequest) {
    const brands = await this.writeBrandHistory(userKey, (current) => {
      const updated = editBrandHistory(current, input);
      return updated ?? current;
    });
    const entry = brands.find(({ id }) => id === input.id);
    if (!entry) throw new ApiError("Saved brand not found.", "NOT_FOUND", 404);
    return BrandHistoryEntrySchema.parse(entry);
  }

  private async repairSavedBrand(
    userKey: string,
    input: RepairBrandIconRequest,
    signal?: AbortSignal,
    onProgress?: BrandProgressReporter,
  ) {
    const entry = (await this.readBrandHistory(userKey)).find(({ id }) => id === input.id);
    if (!entry) throw new ApiError("Saved brand not found.", "NOT_FOUND", 404);
    const assets = await repairBrandArtwork(
      entry.package,
      {
        mode: input.mode,
        fetchImage: this.researchClient().fetchImage,
        ...(this.config.modelWorkspaceClient
          ? { workspaceClient: this.config.modelWorkspaceClient }
          : {}),
        ...(onProgress ? { onProgress } : {}),
      },
      signal,
    );
    const brands = await this.writeBrandHistory(userKey, (current) => {
      const latest = current.find(({ id }) => id === input.id);
      return latest
        ? (editBrandHistory(current, {
            id: input.id,
            brand: { ...latest.package.brand, assets },
          }) ?? current)
        : current;
    });
    const repaired = brands.find(({ id }) => id === input.id);
    if (!repaired) throw new ApiError("Saved brand not found.", "NOT_FOUND", 404);
    return BrandHistoryEntrySchema.parse(repaired);
  }

  private async deleteSavedBrand(userKey: string, id: string) {
    const runs = await this.runningBrandRuns(userKey);
    if (runs.some((run) => run.request.historyId === id)) {
      throw new ApiError("Cancel this brand's update before deleting it.", "CONFLICT", 409);
    }
    const brands = await this.writeBrandHistory(userKey, (current) =>
      current.filter((entry) => entry.id !== id),
    );
    return BrandHistoryResponseSchema.parse({ brands });
  }

  private async cancelSavedBrandRun(userKey: string, id: string) {
    const snapshot = await this.readBrandRun(userKey, id);
    if (!snapshot) throw new ApiError("Brand generation was not found.", "NOT_FOUND", 404);
    if (snapshot.status === "running") {
      const run = await this.requireBrandWorkflow().createRun({
        runId: snapshot.id,
        resourceId: userKey,
      });
      await run.cancel();
    }
    return BrandGenerationRunSchema.parse(await this.readBrandRun(userKey, snapshot.id));
  }

  /**
   * Drop a `historyId` that names no saved brand. Models fill it with a guess such as "nvidia"
   * when creating a brand, where there is nothing to replace.
   */
  private async knownBrand(
    userKey: string,
    request: BrandGenerationRequest,
  ): Promise<BrandGenerationRequest> {
    const { historyId, ...rest } = request;
    if (!historyId) return request;
    const saved = await this.readBrandHistory(userKey);
    return saved.some(({ id }) => id === historyId) ? request : rest;
  }

  private async startBrandRun(
    userKey: string,
    request: BrandGenerationRequest,
  ): Promise<BrandGenerationRun> {
    return withProcessLock([BRAND_WORKFLOW_KEY, userKey], async () => {
      if (
        request.historyId &&
        !(await this.readBrandHistory(userKey)).some(({ id }) => id === request.historyId)
      ) {
        throw new Error("Saved brand not found.");
      }
      const run = await this.requireBrandWorkflow().createRun({ resourceId: userKey });
      await run.startAsync({
        inputData: request,
        requestContext: new RequestContext([[MASTRA_RESOURCE_ID_KEY, userKey]]),
      });
      return BrandGenerationRunSchema.parse(await this.readBrandRun(userKey, run.runId));
    });
  }

  private requireMastra(): Mastra {
    const host = require(this.context, mastra, this).exports().getMastra();
    if (!host?.getStorage()) {
      throw new Error(
        "Brand generation requires Mastra workflow storage. Enable Mastra storage before starting a run.",
      );
    }
    return host;
  }

  private requireBrandWorkflow(): BrandGenerationWorkflow {
    this.requireMastra();
    if (!this.brandWorkflow) throw new Error("Brand workflow setup has not completed.");
    return this.brandWorkflow;
  }

  private async latestBrandRun(userKey: string): Promise<BrandGenerationRun | null> {
    const { runs } = await this.requireBrandWorkflow().listWorkflowRuns({
      resourceId: userKey,
      perPage: 1,
      page: 0,
    });
    const latest = runs[0];
    return latest?.resourceId === userKey ? this.readBrandRun(userKey, latest.runId) : null;
  }

  private async runningBrandRuns(userKey: string): Promise<BrandGenerationRun[]> {
    const { runs } = await this.requireBrandWorkflow().listWorkflowRuns({
      resourceId: userKey,
      status: "running",
      perPage: false,
    });
    const snapshots = await Promise.all(
      runs
        .filter((run) => run.resourceId === userKey)
        .map((run) => this.readBrandRun(userKey, run.runId)),
    );
    return snapshots.filter(
      (run): run is BrandGenerationRun => run !== null && run.status === "running",
    );
  }

  private async readBrandRun(userKey: string, runId: string): Promise<BrandGenerationRun | null> {
    const state = await this.requireBrandWorkflow().getWorkflowRunById(runId, {
      withNestedWorkflows: false,
    });
    if (!state || state.resourceId !== userKey) return null;
    const checkpoint = [
      BRAND_WORKFLOW_STEPS.history,
      BRAND_WORKFLOW_STEPS.synthesize,
      BRAND_WORKFLOW_STEPS.research,
    ]
      .map((step) => getWorkflowStepOutput(state, step))
      .find(
        (output: unknown) => typeof output === "object" && output !== null && "events" in output,
      );
    const savedEvents =
      checkpoint && typeof checkpoint === "object" && "events" in checkpoint
        ? BrandGenerationRunSchema.shape.events.parse(checkpoint.events)
        : [];
    const live = BrandGenerationRunSchema.shape.events.safeParse(
      await this.requireMastra()
        .getServerCache()
        .get(brandProgressCacheKey(runId))
        .catch(() => undefined),
    );
    const events = live.success && live.data.length >= savedEvents.length ? live.data : savedEvents;
    let status: BrandGenerationRun["status"] = "running";
    if (state.status === "success") {
      const completed = BrandWorkflowResultSchema.parse(state.result);
      status = "complete";
      events.splice(0, events.length, ...completed.events, {
        type: "result",
        package: BrandPackageSchema.parse(completed.package),
      });
    } else if (state.status === "canceled") {
      status = "cancelled";
    } else if (["failed", "tripwire", "bailed", "skipped"].includes(state.status)) {
      status = "error";
      events.push({
        type: "error",
        message: "Brand generation could not finish. Try again, or add the official website.",
      });
    }
    return BrandGenerationRunSchema.parse({ id: runId, request: state.payload, status, events });
  }

  /**
   * Resolve a saved brand `fileRef` to a `data:` URL for the same caller. A font the brand
   * only links to is downloaded here, because its site may not serve it to other pages.
   */
  async resolveFileReference(
    reference: string,
    applicationUserId: string | null,
  ): Promise<string | undefined> {
    const owner = brandOwner(applicationUserId);
    if (!owner || !reference.startsWith(BRAND_FILE_REF_PREFIX)) return undefined;
    const [brandId, ...path] = reference.slice(BRAND_FILE_REF_PREFIX.length).split("/");
    const entry = (await this.readBrandHistory(owner)).find(({ id }) => id === brandId);
    // Own properties only, so a model-supplied path cannot reach a prototype.
    const value = path.reduce<unknown>(
      (current, key) =>
        current && typeof current === "object" && Object.hasOwn(current, key)
          ? (current as Record<string, unknown>)[key]
          : undefined,
      entry,
    );
    if (!isBrandFile(value, path)) return undefined;
    if (value.startsWith("data:")) return value;
    const font = await this.researchClient().fetchFont?.({ url: value });
    return font && `data:font/file;base64,${Buffer.from(font.data).toString("base64")}`;
  }

  /** Programmatic operations and workflow for trusted application code. */
  override exports() {
    return {
      generateBrand: this.requireOperations().generateBrand.bind(this.requireOperations()),
      researchKpis: this.requireOperations().researchKpis.bind(this.requireOperations()),
      planData: this.requireOperations().planData.bind(this.requireOperations()),
      provisionSchema: this.requireOperations().provisionSchema.bind(this.requireOperations()),
      materializeData: this.requireOperations().materializeData.bind(this.requireOperations()),
      createDashboard: this.requireOperations().createDashboard.bind(this.requireOperations()),
      createGenie: this.requireOperations().createGenie.bind(this.requireOperations()),
      workflow: this.workflow,
      schemas: {
        kpiResearch: KpiResearchResultSchema,
        plan: GeneratorPlanSchema,
        location: GeneratedSchemaSchema,
        materialized: MaterializedGeneratorDataSchema,
        dashboard: GeneratedDashboardSchema,
        genie: GeneratedGenieSpaceSchema,
        assets: GeneratedAssetsSchema,
      },
      client: GeneratorPluginClient,
    };
  }

  private brandHistoryUser(request: HeaderBearing): string {
    const owner = brandOwner(requestUserId(request) ?? requestUserEmail(request) ?? null);
    if (!owner) throw new AuthenticationError("Saved brands require a signed-in user.");
    return owner;
  }

  /**
   * AppKit prefixes cache keys with the active caller. Chat tools run in the
   * user's scope and page routes do not, so both build the key in the app's scope.
   */
  private appBrandHistoryKey(userKey: string): string {
    return runAsServicePrincipal(() => this.brandHistoryKey(userKey));
  }

  private brandHistoryKey(userKey: string): string {
    return CacheManager.getInstanceSync().generateKey(
      ["appkit-generator", "brand-history", BRAND_HISTORY_VERSION],
      userKey,
    );
  }

  protected async readBrandHistory(userKey: string): Promise<BrandHistoryEntry[]> {
    // Chat tools once saved under the caller's own cache key, out of the page's reach.
    if (getCurrentActorId()) {
      const callerKey = this.brandHistoryKey(userKey);
      const stranded = await this.loadBrandHistory(callerKey);
      if (stranded.length) {
        const brands = await this.writeBrandHistory(userKey, (current) =>
          mergeBrandHistory(current, stranded, BRAND_HISTORY_LIMIT),
        );
        await CacheManager.getInstanceSync().delete(callerKey);
        return brands;
      }
    }
    return this.loadBrandHistory(this.appBrandHistoryKey(userKey));
  }

  private async loadBrandHistory(key: string): Promise<BrandHistoryEntry[]> {
    const cache = CacheManager.getInstanceSync();
    const value = await cache.get<unknown>(key);
    const cached = BrandHistoryResponseSchema.safeParse(value);
    if (cached.success) return cached.data.brands;
    if (value !== null) await cache.delete(key);
    return [];
  }

  private async rememberBrand(
    userKey: string,
    request: BrandGenerationRequest,
    brandPackage: BrandPackage,
    events: BrandGenerationProgressEvent[],
  ): Promise<void> {
    await this.writeBrandHistory(userKey, (current) =>
      updateBrandHistory(current, request, brandPackage, BRAND_HISTORY_LIMIT, undefined, events),
    );
  }

  private async writeBrandHistory(
    userKey: string,
    update: (current: BrandHistoryEntry[]) => BrandHistoryEntry[],
  ): Promise<BrandHistoryEntry[]> {
    const previous = this.brandHistoryWrites.get(userKey) ?? Promise.resolve([]);
    const write = previous
      .catch(() => undefined)
      .then(async () => {
        const cache = CacheManager.getInstanceSync();
        const key = this.appBrandHistoryKey(userKey);
        const brands = update(await this.loadBrandHistory(key));
        await cache.set(key, BrandHistoryResponseSchema.parse({ brands }), {
          ttl: BRAND_HISTORY_TTL_SECONDS,
        });
        return brands;
      });
    this.brandHistoryWrites.set(userKey, write);
    try {
      return await write;
    } finally {
      if (this.brandHistoryWrites.get(userKey) === write) this.brandHistoryWrites.delete(userKey);
    }
  }

  /** Resolve the sibling web-search plugin without recreating its policy. */
  protected researchClient(): BrandResearchClient {
    const sibling = require(this.context, webSearch, this).exports();
    return {
      search: sibling.search,
      fetch: sibling.fetch,
      fetchAssetPage: sibling.fetchAssetPage,
      fetchImage: sibling.fetchImage,
      fetchFont: sibling.fetchFont,
    };
  }

  /** Initialized operations or a clear lifecycle error. */
  protected requireOperations(): GeneratorOperations {
    if (!this.operations) throw new Error("Generator plugin setup has not completed");
    return this.operations;
  }
}

/** Register AppKit generator tools and workflow integration. */
export const generator = toPlugin(GeneratorPlugin);
