/**
 * Mastra workflow composing reusable generator operations.
 *
 * @module
 */

import { type CallerRequestContext, stampedCaller, withCaller } from "@dbx-tools/appkit";
import {
  BrandContextSchema,
  log,
  ReauthResumeDataSchema,
  type ReauthSuspendPayload,
  ReauthSuspendPayloadSchema,
  toError,
} from "@dbx-tools/shared-core";
import {
  BrandGenerationRequestSchema,
  BrandGenerationEventSchema,
  BrandPackageSourceSchema,
  BrandPackageSchema,
  BrandVisualImageSchema,
  BrandVisualReferenceSchema,
  type BrandGenerationEvent,
  type BrandGenerationRequest,
  type BrandGenerationProgressEvent,
  type BrandPackage,
} from "@dbx-tools/shared-generator";
import {
  KpiResearchResultSchema,
  GeneratedAssetsSchema,
  GeneratedSchemaSchema,
  GeneratorPlanSchema,
  GeneratorRequestSchema,
  MaterializedGeneratorDataSchema,
} from "@dbx-tools/shared-generator";
import type { Mastra } from "@mastra/core/mastra";
import { MASTRA_RESOURCE_ID_KEY } from "@mastra/core/request-context";
import { createStep, createWorkflow } from "@mastra/core/workflows";
import { z } from "zod";
import { BRAND_GENERATION_ATTEMPTS } from "./defaults.ts";
import type { GeneratorOperations } from "./operations.ts";
import type { BrandProgressReporter, BrandResearch } from "./research.ts";

const logger = log.logger("generator/workflow");

/** Registered workflow key shared by the host and generator routes. */
export const BRAND_WORKFLOW_KEY = "generatorBrand";

/** Native step identifiers used when reading persisted checkpoints. */
export const BRAND_WORKFLOW_STEPS = {
  research: "research-brand",
  synthesize: "synthesize-brand",
  history: "save-brand-history",
} as const;

/** Native Mastra cache key for live events between persisted checkpoints. */
export function brandProgressCacheKey(runId: string): string {
  return `${BRAND_WORKFLOW_KEY}:${runId}:events`;
}

const BrandResearchSnapshotSchema = z
  .object({
    answer: z.string().describe("Evidence-backed search summary."),
    model: z.string().describe("Search model identifier."),
    sources: z
      .array(
        BrandPackageSourceSchema.extend({
          content: z.string().optional().describe("Fetched source text."),
        }),
      )
      .describe("Evidence retained for synthesis."),
    officialPageUrl: z.string().url().describe("Canonical brand website."),
    officialPageHtml: z.string().optional().describe("Markup used for asset discovery."),
    assets: BrandContextSchema.shape.assets.optional().describe("Embedded official artwork."),
    officialIcon: BrandVisualImageSchema.extend({
      role: z.literal("icon").optional().describe("Official icon comparison role."),
      data: z.base64().optional().describe("Base64 image bytes preserved across restarts."),
      sourceWidth: z.number().int().positive().optional().describe("Original image width."),
      sourceHeight: z.number().int().positive().optional().describe("Original image height."),
      sourceHasAlpha: z.boolean().optional().describe("Original image alpha-channel presence."),
    })
      .optional()
      .describe("Official-site icon retained for final comparison."),
    visualReferences: z
      .array(
        BrandVisualReferenceSchema.extend({
          images: z
            .array(
              BrandVisualImageSchema.extend({
                role: z
                  .enum(["icon", "reference"])
                  .optional()
                  .describe("Whether the image is an app icon or a broader visual reference."),
                data: z
                  .base64()
                  .optional()
                  .describe("Base64 image bytes preserved across process restarts."),
                sourceWidth: z.number().int().positive().optional().describe("Original width."),
                sourceHeight: z.number().int().positive().optional().describe("Original height."),
                sourceHasAlpha: z.boolean().optional().describe("Original alpha-channel presence."),
              }),
            )
            .describe("Serializable visual evidence."),
        }),
      )
      .describe("Mobile-store evidence."),
  })
  .strict()
  .describe("Durable research checkpoint without runtime objects or credentials.");

const BrandResearchCheckpointSchema = z
  .object({
    request: BrandGenerationRequestSchema.describe("Original brand request."),
    research: BrandResearchSnapshotSchema.describe("Completed research checkpoint."),
    events: z
      .array(BrandGenerationEventSchema)
      .describe("Research events through this checkpoint."),
  })
  .strict()
  .describe("Completed evidence collection for a durable brand run.");

/** Completed package and event history persisted by native Mastra execution. */
export const BrandWorkflowResultSchema = z
  .object({
    request: BrandGenerationRequestSchema.describe("Original brand request."),
    package: BrandPackageSchema.describe("Completed branding package."),
    events: z.array(BrandGenerationEventSchema).describe("Research and synthesis activity."),
  })
  .strict()
  .describe("Durable brand generation result.");

async function brandProgress(
  mastra: Mastra,
  runId: string,
  previous: BrandGenerationEvent[] = [],
): Promise<{ events: BrandGenerationEvent[]; onProgress: BrandProgressReporter }> {
  const events = [...previous];
  const cache = mastra.getServerCache();
  const key = brandProgressCacheKey(runId);
  await cache.set(key, [...events], 60 * 60 * 1_000).catch((cause: unknown) => {
    logger.warn("progress-cache-unavailable", { runId, error: toError(cause) });
  });
  return {
    events,
    onProgress: async (event) => {
      const validated = BrandGenerationEventSchema.parse(event);
      events.push(validated);
      await cache.listPush(key, validated).catch((cause: unknown) => {
        logger.warn("progress-cache-write-failed", { runId, error: toError(cause) });
      });
    },
  };
}

/** Native Mastra execution for browser-independent brand research. */
export type BrandWorkflowOperations = Pick<
  GeneratorOperations,
  "researchBrand" | "synthesizeBrand"
>;

/** Native Mastra execution for browser-independent brand research. */
export function createBrandGenerationWorkflow(
  operations: BrandWorkflowOperations,
  rememberBrand: (
    userKey: string,
    request: BrandGenerationRequest,
    generated: BrandPackage,
    events: BrandGenerationProgressEvent[],
  ) => Promise<void>,
) {
  return createWorkflow({
    id: "generator-brand",
    inputSchema: BrandGenerationRequestSchema,
    outputSchema: BrandWorkflowResultSchema,
  })
    .then(
      createStep({
        id: BRAND_WORKFLOW_STEPS.research,
        inputSchema: BrandGenerationRequestSchema,
        outputSchema: BrandResearchCheckpointSchema,
        execute: async ({ inputData, abortSignal, mastra, runId }) => {
          const progress = await brandProgress(mastra, runId);
          const research = await operations.researchBrand(
            inputData,
            abortSignal,
            progress.onProgress,
          );
          const { officialIcon: rawOfficialIcon, ...researchSnapshot } = research;
          const officialIcon = rawOfficialIcon
            ? (({ data, role: _role, ...image }) => ({
                ...image,
                role: "icon" as const,
                ...(data ? { data: Buffer.from(data).toString("base64") } : {}),
              }))(rawOfficialIcon)
            : undefined;
          return {
            request: inputData,
            research: {
              ...researchSnapshot,
              ...(officialIcon ? { officialIcon } : {}),
              visualReferences: research.visualReferences.map((reference) => ({
                ...reference,
                images: reference.images.map(({ data, ...image }) => ({
                  ...image,
                  ...(data ? { data: Buffer.from(data).toString("base64") } : {}),
                })),
              })),
            },
            events: progress.events,
          };
        },
      }),
    )
    .then(
      createStep({
        id: BRAND_WORKFLOW_STEPS.synthesize,
        inputSchema: BrandResearchCheckpointSchema,
        outputSchema: BrandWorkflowResultSchema,
        retries: BRAND_GENERATION_ATTEMPTS - 1,
        execute: async ({ inputData, abortSignal, mastra, runId, retryCount }) => {
          const progress = await brandProgress(mastra, runId, inputData.events);
          if (retryCount > 0) {
            await progress.onProgress({
              type: "progress",
              stage: "synthesize",
              status: "warning",
              message: "Retrying brand synthesis using the completed research.",
            });
          }
          const { officialIcon: serializedOfficialIcon, ...researchSnapshot } = inputData.research;
          const officialIcon = serializedOfficialIcon
            ? (({
                data,
                dataUrl: _dataUrl,
                localPath: _localPath,
                ...image
              }): BrandResearch["officialIcon"] => ({
                ...image,
                ...(data ? { data: new Uint8Array(Buffer.from(data, "base64")) } : {}),
              }))(serializedOfficialIcon)
            : undefined;
          const research: BrandResearch = {
            ...researchSnapshot,
            ...(officialIcon ? { officialIcon } : {}),
            visualReferences: inputData.research.visualReferences.map((reference) => ({
              ...reference,
              images: reference.images.map(({ data, ...image }) => ({
                ...image,
                ...(data ? { data: new Uint8Array(Buffer.from(data, "base64")) } : {}),
              })),
            })),
          };
          const generated = await operations.synthesizeBrand(
            inputData.request,
            research,
            abortSignal,
            progress.onProgress,
          );
          return { request: inputData.request, package: generated, events: progress.events };
        },
      }),
    )
    .then(
      createStep({
        id: BRAND_WORKFLOW_STEPS.history,
        inputSchema: BrandWorkflowResultSchema,
        outputSchema: BrandWorkflowResultSchema,
        execute: async ({ inputData, resourceId, requestContext, mastra, runId }) => {
          const userKey = resourceId ?? requestContext.get(MASTRA_RESOURCE_ID_KEY);
          if (typeof userKey !== "string" || !userKey) {
            throw new Error("A brand workflow requires a user resource identifier.");
          }
          const progress = await brandProgress(mastra, runId, inputData.events);
          await rememberBrand(
            userKey,
            inputData.request,
            inputData.package,
            inputData.events.filter(
              (event): event is BrandGenerationProgressEvent => event.type === "progress",
            ),
          ).catch(async (cause: unknown) => {
            logger.warn("brand-history-write-failed", { runId, error: toError(cause) });
            await progress.onProgress({
              type: "progress",
              stage: "synthesize",
              status: "warning",
              message: "Brand package is ready, but saving to history failed.",
            });
          });
          return { ...inputData, events: progress.events };
        },
      }),
    )
    .commit();
}

/** Durable brand workflow registered on the application's Mastra instance. */
export type BrandGenerationWorkflow = ReturnType<typeof createBrandGenerationWorkflow>;

/** Operation surface consumed by the workflow and implemented by GeneratorOperations. */
export type GeneratorWorkflowOperations = Pick<
  GeneratorOperations,
  | "generateBrand"
  | "researchKpis"
  | "planData"
  | "provisionSchema"
  | "materializeData"
  | "createDashboard"
  | "createGenie"
>;

/** Construction options for workflow hosts and isolated tests. */
export interface GeneratorWorkflowOptions {
  /** Suspend before mutations. Defaults to true. */
  approval?: boolean;
}

const ResearchOutputSchema = z
  .object({
    request: GeneratorRequestSchema,
    brand: BrandPackageSchema,
    kpiResearch: KpiResearchResultSchema,
  })
  .strict();

const PlanOutputSchema = ResearchOutputSchema.extend({
  plan: GeneratorPlanSchema,
}).strict();

const ProvisionOutputSchema = PlanOutputSchema.extend({
  location: GeneratedSchemaSchema,
}).strict();

const MaterializeOutputSchema = ProvisionOutputSchema.extend({
  materialized: MaterializedGeneratorDataSchema,
}).strict();

/** Longest one generator step is expected to use the user's credential. */
export const GENERATOR_STEP_BUDGET_MS = 5 * 60_000;

/** Native step fields used to pause a step for a fresh user credential. */
interface CallerStepContext {
  requestContext: CallerRequestContext;
  resumeData?: unknown;
  suspend(payload: ReauthSuspendPayload): unknown;
}

/**
 * Run a step as the user stamped on the workflow's request context, pausing it
 * when the credential cannot cover the step. Without a stamp, operations use
 * AppKit's own user scope and reject the service principal themselves.
 */
function asStepCaller<T>(
  step: string,
  { requestContext, resumeData, suspend }: CallerStepContext,
  fn: () => Promise<T>,
): Promise<T> {
  if (!stampedCaller(requestContext)) return fn();
  // Mastra ignores the return value of a step that suspended.
  return withCaller(
    { requestContext, agent: { resumeData, suspend: async (payload) => suspend(payload) } },
    { tool: step, policy: "obo-required", budgetMs: GENERATOR_STEP_BUDGET_MS },
    fn,
  ) as Promise<T>;
}

/** Build one typed workflow over an isolated generator operation owner. */
export function createGeneratorWorkflow(
  operations: GeneratorWorkflowOperations,
  options: GeneratorWorkflowOptions = {},
) {
  const research = createStep({
    id: "research-brand-and-kpis",
    inputSchema: GeneratorRequestSchema,
    outputSchema: ResearchOutputSchema,
    execute: async ({ inputData, abortSignal, writer }) => {
      await writer?.write({ type: "generator-progress", stage: "research", status: "started" });
      const brandRequest: BrandGenerationRequest = {
        name: inputData.company,
        ...(inputData.website ? { website: inputData.website } : {}),
      };
      const [brand, kpiResearch] = await Promise.all([
        operations.generateBrand(brandRequest, abortSignal),
        operations.researchKpis(
          {
            company: inputData.company,
            purpose: inputData.purpose,
            queries: inputData.queries,
          },
          abortSignal,
        ),
      ]);
      return { request: inputData, brand, kpiResearch };
    },
  });

  const plan = createStep({
    id: "plan-demo-data",
    inputSchema: ResearchOutputSchema,
    outputSchema: PlanOutputSchema,
    execute: async ({ inputData, abortSignal, writer }) => {
      await writer?.write({ type: "generator-progress", stage: "plan", status: "started" });
      const generatedPlan = await operations.planData(inputData, abortSignal);
      return { ...inputData, plan: generatedPlan };
    },
  });

  const approval = createStep({
    id: "approve-mutation-plan",
    inputSchema: PlanOutputSchema,
    outputSchema: PlanOutputSchema,
    resumeSchema: z.object({
      approved: z.boolean().describe("Whether the generated mutation plan is approved."),
    }),
    suspendSchema: z.object({
      reason: z.string().describe("Why approval is required."),
      plan: GeneratorPlanSchema,
    }),
    execute: async ({ inputData, resumeData, suspend }) => {
      if (options.approval === false) return inputData;
      if (resumeData === undefined) {
        return suspend({
          reason: "Approve schema, data, and presentation creation.",
          plan: inputData.plan,
        });
      }
      if (!resumeData.approved) {
        throw new Error("Generator mutation plan was rejected");
      }
      return inputData;
    },
  });

  const provision = createStep({
    id: "provision-schema",
    inputSchema: PlanOutputSchema,
    outputSchema: ProvisionOutputSchema,
    suspendSchema: ReauthSuspendPayloadSchema,
    resumeSchema: ReauthResumeDataSchema,
    execute: async ({ inputData, abortSignal, writer, ...step }) =>
      asStepCaller("provision-schema", step, async () => {
        await writer?.write({ type: "generator-progress", stage: "schema", status: "started" });
        const location = await operations.provisionSchema(
          {
            request: {
              company: inputData.request.company,
              purpose: inputData.request.purpose,
            },
          },
          abortSignal,
        );
        return { ...inputData, location };
      }),
  });

  const materialize = createStep({
    id: "materialize-and-validate-data",
    inputSchema: ProvisionOutputSchema,
    outputSchema: MaterializeOutputSchema,
    suspendSchema: ReauthSuspendPayloadSchema,
    resumeSchema: ReauthResumeDataSchema,
    execute: async ({ inputData, abortSignal, writer, ...step }) =>
      asStepCaller("materialize-and-validate-data", step, async () => {
        await writer?.write({ type: "generator-progress", stage: "data", status: "started" });
        const materialized = await operations.materializeData(
          {
            location: inputData.location,
            plan: inputData.plan,
          },
          abortSignal,
        );
        return { ...inputData, materialized };
      }),
  });

  const presentation = createStep({
    id: "create-presentation",
    inputSchema: MaterializeOutputSchema,
    outputSchema: GeneratedAssetsSchema,
    suspendSchema: ReauthSuspendPayloadSchema,
    resumeSchema: ReauthResumeDataSchema,
    execute: async ({ inputData, abortSignal, writer, ...step }) =>
      asStepCaller("create-presentation", step, async () => {
        await writer?.write({
          type: "generator-progress",
          stage: "presentation",
          status: "started",
        });
        const presentationInput = {
          request: {
            company: inputData.request.company,
            purpose: inputData.request.purpose,
          },
          location: inputData.location,
          plan: inputData.plan,
          brand: inputData.brand,
        };
        if (inputData.request.presentation === "dashboard") {
          const dashboard = await operations.createDashboard(presentationInput, abortSignal);
          return GeneratedAssetsSchema.parse({
            request: inputData.request,
            schema: inputData.location,
            tables: inputData.materialized.tables,
            brand: inputData.brand,
            kpiResearch: inputData.kpiResearch,
            plan: inputData.plan,
            dashboard,
          });
        }
        const genie = await operations.createGenie(presentationInput, abortSignal);
        return GeneratedAssetsSchema.parse({
          request: inputData.request,
          schema: inputData.location,
          tables: inputData.materialized.tables,
          brand: inputData.brand,
          kpiResearch: inputData.kpiResearch,
          plan: inputData.plan,
          genie,
        });
      }),
  });

  return createWorkflow({
    id: "generator-demo-assets",
    inputSchema: GeneratorRequestSchema,
    outputSchema: GeneratedAssetsSchema,
    options: { autoRestartActiveRuns: false },
  })
    .then(research)
    .then(plan)
    .then(approval)
    .then(provision)
    .then(materialize)
    .then(presentation)
    .commit();
}

/** Generator workflow type. */
export type GeneratorWorkflow = ReturnType<typeof createGeneratorWorkflow>;
