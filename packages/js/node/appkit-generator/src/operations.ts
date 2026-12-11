/**
 * Reusable generator operations shared by tools and workflow steps.
 *
 * @module
 */

import { ConfigurationError, type WorkspaceClient } from "@databricks/appkit";
import type {
  BrandGenerationRequest,
  BrandPackage,
  KpiResearchRequest,
  KpiResearchResult,
  CreateGeneratorPresentationRequest,
  GeneratedDashboard,
  GeneratedGenieSpace,
  GeneratedSchema,
  GeneratorPlan,
  MaterializeGeneratorDataRequest,
  MaterializedGeneratorData,
  PlanGeneratorDataRequest,
  ProvisionGeneratorSchemaRequest,
} from "@dbx-tools/shared-generator";
import type { ResolvedGeneratorConfig } from "./config.ts";
import { createGeneratorDashboard } from "./dashboard.ts";
import { materializeGeneratorData } from "./data.ts";
import { generateBrandPackage, synthesizeBrandPackage } from "./generate.ts";
import { createGeneratorGenieSpace } from "./genie.ts";
import { researchKpis } from "./kpi.ts";
import { provisionGeneratorSchema } from "./namespace.ts";
import { planGeneratorData } from "./plan.ts";
import {
  researchBrand,
  type BrandProgressReporter,
  type BrandResearch,
  type BrandResearchClient,
} from "./research.ts";
import { normalizeBrandGenerationRequest } from "./schema.ts";

/** Runtime dependencies captured by one generator plugin instance. */
export interface GeneratorOperationsOptions {
  /** Resolved generator configuration. */
  config: ResolvedGeneratorConfig;
  /** Registered web-search plugin operations. */
  researchClient: BrandResearchClient;
  /** Explicit operator-owned client for every structured or image model call. */
  modelWorkspaceClient?: WorkspaceClient;
}

/** One behavior owner for every generator tool and workflow step. */
export class GeneratorOperations {
  private readonly config: ResolvedGeneratorConfig;
  private readonly researchClient: BrandResearchClient;
  private readonly modelWorkspaceClient: WorkspaceClient | undefined;

  /** Create operations over one isolated plugin runtime. */
  constructor(options: GeneratorOperationsOptions) {
    this.config = options.config;
    this.researchClient = options.researchClient;
    this.modelWorkspaceClient = options.modelWorkspaceClient;
  }

  /** Generate portable brand assets without KPI research or Databricks writes. */
  generateBrand(
    request: BrandGenerationRequest,
    signal?: AbortSignal,
    onProgress?: BrandProgressReporter,
  ): Promise<BrandPackage> {
    const timeout = AbortSignal.timeout(this.config.timeoutMs);
    return generateBrandPackage(
      request,
      {
        client: this.researchClient,
        ...(this.config.model ? { model: this.config.model } : {}),
        ...(this.modelWorkspaceClient ? { workspaceClient: this.modelWorkspaceClient } : {}),
        maxSources: this.config.maxSources,
        sourceMaxLength: this.config.sourceMaxLength,
        embedFonts: this.config.embedFonts,
        ...(onProgress ? { onProgress } : {}),
      },
      signal ? AbortSignal.any([signal, timeout]) : timeout,
    );
  }

  /** Gather evidence independently so Mastra can checkpoint it before synthesis. */
  researchBrand(
    request: BrandGenerationRequest,
    signal?: AbortSignal,
    onProgress?: BrandProgressReporter,
  ): Promise<BrandResearch> {
    return researchBrand(
      normalizeBrandGenerationRequest(request),
      this.researchClient,
      {
        maxSources: this.config.maxSources,
        sourceMaxLength: this.config.sourceMaxLength,
        ...(onProgress ? { onProgress } : {}),
      },
      AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(this.config.timeoutMs)]),
    );
  }

  /** Synthesize a brand without repeating completed evidence collection. */
  synthesizeBrand(
    request: BrandGenerationRequest,
    research: BrandResearch,
    signal?: AbortSignal,
    onProgress?: BrandProgressReporter,
  ): Promise<BrandPackage> {
    return synthesizeBrandPackage(
      normalizeBrandGenerationRequest(request),
      research,
      {
        client: this.researchClient,
        embedFonts: this.config.embedFonts,
        ...(this.config.model ? { model: this.config.model } : {}),
        ...(this.modelWorkspaceClient ? { workspaceClient: this.modelWorkspaceClient } : {}),
        ...(onProgress ? { onProgress } : {}),
      },
      AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(this.config.timeoutMs)]),
    );
  }

  /** Research KPIs independently of any mutation workflow. */
  researchKpis(request: KpiResearchRequest, signal?: AbortSignal): Promise<KpiResearchResult> {
    return researchKpis(
      request,
      {
        client: this.researchClient,
        maxSources: this.config.maxSources,
        sourceMaxLength: this.config.sourceMaxLength,
        ...(this.config.model ? { model: this.config.model } : {}),
        ...(this.modelWorkspaceClient ? { workspaceClient: this.modelWorkspaceClient } : {}),
      },
      signal,
    );
  }

  /** Build a typed deterministic data plan. */
  planData(request: PlanGeneratorDataRequest, signal?: AbortSignal): Promise<GeneratorPlan> {
    return planGeneratorData(
      {
        ...request,
        ...(this.config.model ? { model: this.config.model } : {}),
        ...(this.modelWorkspaceClient ? { workspaceClient: this.modelWorkspaceClient } : {}),
      },
      signal,
    );
  }

  /** Provision the active OBO user's deterministic schema. */
  provisionSchema(
    request: ProvisionGeneratorSchemaRequest,
    signal?: AbortSignal,
  ): Promise<GeneratedSchema> {
    return provisionGeneratorSchema(
      {
        catalog: this.requiredCatalog(),
        request: request.request,
      },
      signal,
    );
  }

  /** Materialize generated data and validate its KPI aggregates. */
  materializeData(
    request: MaterializeGeneratorDataRequest,
    signal?: AbortSignal,
  ): Promise<MaterializedGeneratorData> {
    return materializeGeneratorData(
      request.location,
      request.plan,
      this.requiredWarehouseId(),
      signal,
    );
  }

  /** Create and publish a dashboard with automatic companion Genie. */
  createDashboard(
    request: CreateGeneratorPresentationRequest,
    signal?: AbortSignal,
  ): Promise<GeneratedDashboard> {
    return createGeneratorDashboard(
      {
        location: request.location,
        plan: request.plan,
        brand: request.brand.brand,
        company: request.request.company,
        purpose: request.request.purpose,
        warehouseId: this.requiredWarehouseId(),
      },
      signal,
    );
  }

  /** Create a standalone Genie space for no-dashboard runs. */
  createGenie(
    request: CreateGeneratorPresentationRequest,
    signal?: AbortSignal,
  ): Promise<GeneratedGenieSpace> {
    return createGeneratorGenieSpace(
      {
        location: request.location,
        plan: request.plan,
        company: request.request.company,
        purpose: request.request.purpose,
        warehouseId: this.requiredWarehouseId(),
      },
      signal,
    );
  }

  /** Configured catalog or a deployment-time configuration error. */
  private requiredCatalog(): string {
    if (!this.config.catalog) {
      throw new ConfigurationError("GENERATOR_CATALOG is required for generator mutations");
    }
    return this.config.catalog;
  }

  /** Configured SQL warehouse or a deployment-time configuration error. */
  private requiredWarehouseId(): string {
    if (!this.config.warehouseId) {
      throw new ConfigurationError("DATABRICKS_WAREHOUSE_ID is required for generator mutations");
    }
    return this.config.warehouseId;
  }
}
