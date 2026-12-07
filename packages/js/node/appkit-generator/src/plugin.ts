/**
 * AppKit ToolProvider plugin for governed Databricks demo generation.
 *
 * @module
 */

import { CacheManager, defineManifest, toPlugin, type IAppRouter } from "@databricks/appkit";
import { defineTool, type ToolRegistry } from "@databricks/appkit/beta";
import {
  ToolRegistryPlugin,
  openEventStream,
  requestUserEmail,
  requestUserId,
  require,
  type HeaderBearing,
  writeEvent,
} from "@dbx-tools/appkit";
import { mastra } from "@dbx-tools/appkit-mastra";
import { webSearch } from "@dbx-tools/appkit-web-search";
import { withProcessLock } from "@dbx-tools/core";
import { log, poll, toError } from "@dbx-tools/shared-core";
import {
  BrandHistoryResponseSchema,
  GENERATOR_BASE_PATH,
  GENERATOR_ROUTES,
  GeneratorClientConfigSchema,
  GeneratorPluginClient,
  BrandGenerationEventSchema,
  BrandGenerationRequestSchema,
  BrandGenerationRunSchema,
  BrandGenerationRunQuerySchema,
  BrandGenerationRunResponseSchema,
  BrandGenerationRunsResponseSchema,
  BrandPackageSchema,
  CancelBrandGenerationRequestSchema,
  DeleteBrandHistoryRequestSchema,
  RepairBrandIconRequestSchema,
  UpdateBrandHistoryRequestSchema,
  type BrandGenerationEvent,
  type BrandGenerationProgressEvent,
  type BrandGenerationRequest,
  type BrandGenerationRun,
  type BrandHistoryEntry,
  type BrandPackage,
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
import type { Mastra } from "@mastra/core/mastra";
import { MASTRA_RESOURCE_ID_KEY, RequestContext } from "@mastra/core/request-context";
import { getWorkflowStepOutput } from "@mastra/core/workflows";
import { repairBrandArtwork } from "./artwork.ts";
import { editBrandHistory, updateBrandHistory } from "./brand-history.ts";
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
import type { BrandResearchClient } from "./research.ts";
import { GENERATE_BRAND_TOOL_DESCRIPTION } from "./schema.ts";
import {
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

/** AppKit plugin exposing reusable generator tools and a hosted Mastra workflow. */
export class GeneratorPlugin extends ToolRegistryPlugin<GeneratorPluginConfig> {
  static manifest = defineManifest<"generator">(manifest);

  private readonly resolved: ResolvedGeneratorConfig = resolveGeneratorConfig(this.config);
  private readonly brandHistoryWrites = new Map<string, Promise<BrandHistoryEntry[]>>();
  private brandWorkflow: BrandGenerationWorkflow | undefined;
  private operations: GeneratorOperations | undefined;
  private workflow: GeneratorWorkflow | undefined;

  /** AppKit mount prefix used by browser clients. */
  private get basePath(): string {
    return GENERATOR_BASE_PATH;
  }

  /** Native tools exposed independently of the composed workflow. */
  protected get toolRegistry(): ToolRegistry {
    const operations = this.requireOperations();
    const mutation = { effect: "write" as const, destructive: true, requiresUserContext: true };
    return {
      generate_brand: defineTool({
        description: GENERATE_BRAND_TOOL_DESCRIPTION,
        schema: BrandGenerationRequestSchema,
        annotations: { effect: "read", requiresUserContext: true },
        autoInheritable: false,
        execute: (input, signal) =>
          operations.generateBrand(BrandGenerationRequestSchema.parse(input), signal),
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
  }

  /** Capture sibling capabilities and register the workflow before Mastra boots. */
  override async setup(): Promise<void> {
    const researchClient = this.researchClient();
    this.operations = new GeneratorOperations({
      config: this.resolved,
      researchClient,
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
        const userKey = this.brandHistoryUser(req);
        const snapshot = await this.readBrandRun(userKey, parsed.data.id);
        if (!snapshot) {
          res.status(404).json({ error: "Brand generation was not found." });
          return;
        }
        if (snapshot.status === "running") {
          const run = await this.requireBrandWorkflow().createRun({
            runId: snapshot.id,
            resourceId: userKey,
          });
          await run.cancel();
        }
        res.json(BrandGenerationRunSchema.parse(await this.readBrandRun(userKey, snapshot.id)));
      },
    });
    this.route(router, {
      name: "brandHistory",
      method: "get",
      path: GENERATOR_ROUTES.brandHistory,
      handler: async (req, res) => {
        res.json(
          BrandHistoryResponseSchema.parse({
            brands: await this.readBrandHistory(this.brandHistoryUser(req)),
          }),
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
        const brands = await this.writeBrandHistory(this.brandHistoryUser(req), (current) => {
          const updated = editBrandHistory(current, parsed.data);
          return updated ?? current;
        });
        const entry = brands.find(({ id }) => id === parsed.data.id);
        if (!entry) {
          res.status(404).json({ error: "Saved brand not found." });
          return;
        }
        res.json(entry);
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
        const userKey = this.brandHistoryUser(req);
        const entry = (await this.readBrandHistory(userKey)).find(
          ({ id }) => id === parsed.data.id,
        );
        if (!entry) {
          res.status(404).json({ error: "Saved brand not found." });
          return;
        }
        const assets = await repairBrandArtwork(entry.package, {
          fetchImage: this.researchClient().fetchImage,
          mode: parsed.data.mode,
        });
        const brands = await this.writeBrandHistory(userKey, (current) => {
          const latest = current.find(({ id }) => id === parsed.data.id);
          return latest
            ? editBrandHistory(current, {
                id: latest.id,
                brand: { ...latest.package.brand, assets },
              })!
            : current;
        });
        const repaired = brands.find(({ id }) => id === parsed.data.id);
        if (!repaired) {
          res.status(404).json({ error: "Saved brand not found." });
          return;
        }
        res.json(repaired);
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
        const userKey = this.brandHistoryUser(req);
        const runs = await this.runningBrandRuns(userKey);
        if (runs.some((run) => run.request.historyId === parsed.data.id)) {
          res.status(409).json({ error: "Cancel this brand's update before deleting it." });
          return;
        }
        const brands = await this.writeBrandHistory(userKey, (current) =>
          current.filter(({ id }) => id !== parsed.data.id),
        );
        res.json(BrandHistoryResponseSchema.parse({ brands }));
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
          let cursor = 0;
          for await (const snapshot of poll(() => this.readBrandRun(userKey, initial.id), {
            intervalMs: 250,
            signal,
            predicate: (snapshot) => snapshot?.status === "running",
          })) {
            if (!snapshot) throw new Error("The persisted brand workflow could not be read.");
            for (const event of snapshot.events.slice(cursor)) send(event);
            cursor = snapshot.events.length;
          }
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
    return requestUserId(request) ?? requestUserEmail(request) ?? "development";
  }

  private brandHistoryKey(userKey: string): string {
    return CacheManager.getInstanceSync().generateKey(
      ["appkit-generator", "brand-history", BRAND_HISTORY_VERSION],
      userKey,
    );
  }

  private async readBrandHistory(userKey: string): Promise<BrandHistoryEntry[]> {
    const cache = CacheManager.getInstanceSync();
    const key = this.brandHistoryKey(userKey);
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
        const brands = update(await this.readBrandHistory(userKey));
        await cache.set(
          this.brandHistoryKey(userKey),
          BrandHistoryResponseSchema.parse({ brands }),
          { ttl: BRAND_HISTORY_TTL_SECONDS },
        );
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
  private researchClient(): BrandResearchClient {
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
  private requireOperations(): GeneratorOperations {
    if (!this.operations) throw new Error("Generator plugin setup has not completed");
    return this.operations;
  }
}

/** Register AppKit generator tools and workflow integration. */
export const generator = toPlugin(GeneratorPlugin);
