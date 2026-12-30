/**
 * Browser-safe contracts and client for AppKit brand generation.
 *
 * @module
 */

import { BrandContextSchema, poll } from "@dbx-tools/shared-core";
import { EventSourceParserStream } from "eventsource-parser/stream";
import { z } from "zod";

const nonBlankString = z.string().trim().min(1);

/** Registered AppKit generator plugin name. */
export const GENERATOR_PLUGIN_NAME = "generator";

/** Default route prefix published by the generator plugin. */
export const GENERATOR_BASE_PATH = `/api/${GENERATOR_PLUGIN_NAME}`;

/** Mount-relative route segments owned by the generator plugin. */
export const GENERATOR_ROUTES = {
  generateBrand: "/brand/generate",
  brandHistory: "/brand/history",
  repairBrandIcon: "/brand/icon/repair",
  brandRun: "/brand/run",
  brandRuns: "/brand/runs",
  cancelBrandRun: "/brand/run/cancel",
} as const;

/** Input accepted by brand generation. */
export const BrandGenerationRequestSchema = z
  .object({
    historyId: nonBlankString
      .optional()
      .describe("Id from list_brands of a saved brand to replace. Omit it to create a new brand."),
    name: nonBlankString
      .max(200)
      .optional()
      .describe("Known brand, organization, or product name."),
    prompt: nonBlankString
      .max(2_000)
      .optional()
      .describe("Open-ended brand brief used for research and generation."),
    website: z
      .string()
      .url()
      .refine((value) => new URL(value).protocol === "https:", "Expected an HTTPS website URL.")
      .optional()
      .describe("Known official website used to disambiguate the brand."),
  })
  .strict()
  .refine((value) => value.name !== undefined || value.prompt !== undefined, {
    message: "Brand generation requires a name or prompt.",
  })
  .describe("Request to research one brand and generate its portable branding package.");

/** Input for creating a brand only when none with this name is saved. */
export const CreateBrandRequestSchema = z
  .strictObject({
    name: BrandGenerationRequestSchema.shape.name
      .unwrap()
      .describe("Brand, organization or product name."),
    prompt: BrandGenerationRequestSchema.shape.prompt,
    website: BrandGenerationRequestSchema.shape.website,
  })
  .describe("Request to reuse a saved brand by name, or to create it.");
export type CreateBrandRequest = z.infer<typeof CreateBrandRequestSchema>;

/** Validated brand-generation request. */
export type BrandGenerationRequest = z.infer<typeof BrandGenerationRequestSchema>;

/** A cited source and whether its page content was available to synthesis. */
export const BrandPackageSourceSchema = z
  .object({
    url: z.string().url().describe("Source URL used during brand research."),
    title: nonBlankString.optional().describe("Source page title, when available."),
    snippet: nonBlankString.optional().describe("Search-result excerpt, when available."),
    fetched: z
      .boolean()
      .describe("True when web_fetch returned page content used during synthesis."),
  })
  .strict()
  .describe("Web source used to research the generated brand.");

/** Source provenance included in a generated branding package. */
export type BrandPackageSource = z.infer<typeof BrandPackageSourceSchema>;

/** One fetched image used as visual brand research. */
export const BrandVisualImageSchema = z
  .object({
    url: z.string().url().describe("Original image URL."),
    alt: nonBlankString.optional().describe("What the image shows, from its page."),
    width: z.number().int().positive().optional().describe("Embedded image width in pixels."),
    height: z.number().int().positive().optional().describe("Embedded image height in pixels."),
    contentType: z.string().optional().describe("Fetched image media type."),
    dataUrl: z
      .string()
      .regex(/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/)
      .optional()
      .describe("Downloaded and resized image embedded as a base64 data URL."),
    localPath: z
      .string()
      .optional()
      .describe("Package-relative exported image path, when written by a CLI."),
  })
  .strict()
  .describe("Image reference used for brand inspiration and imagery.");

/** Image used as visual brand research. */
export type BrandVisualImage = z.infer<typeof BrandVisualImageSchema>;

/** App-store page or official website and its images. */
export const BrandVisualReferenceSchema = z
  .object({
    platform: z
      .enum(["ios", "android", "web"])
      .describe("Mobile application platform, or web for photos from the official website."),
    appName: nonBlankString.describe(
      "Application name read from the store page, or the website host.",
    ),
    pageUrl: z.string().url().describe("Official application-store page or website page."),
    images: z
      .array(BrandVisualImageSchema)
      .describe("Fetched app icon, screenshots or website photos."),
  })
  .strict()
  .describe("Application or website visuals consulted during brand research.");

/** Visual brand research reference. */
export type BrandVisualReference = z.infer<typeof BrandVisualReferenceSchema>;

/** Portable generated brand context with research provenance. */
export const BrandPackageSchema = z
  .object({
    brand: BrandContextSchema.describe(
      "Portable brand context ready for @dbx-tools UI and email consumers.",
    ),
    sources: z
      .array(BrandPackageSourceSchema)
      .describe("Deduplicated web sources used to generate this package."),
    visualReferences: z
      .array(BrandVisualReferenceSchema)
      .default([])
      .describe("Application screenshots and official website photos."),
  })
  .strict()
  .describe("Generated branding package and its web research provenance.");

/** Generated branding package. */
export type BrandPackage = z.infer<typeof BrandPackageSchema>;

/** One persisted generated brand available to the browser picker. */
export const BrandHistoryEntrySchema = z
  .object({
    id: nonBlankString.describe("Stable request-derived brand history identifier."),
    request: BrandGenerationRequestSchema.describe("Free-form request that generated the brand."),
    generatedAt: z.iso.datetime().describe("Time the generated brand was stored."),
    package: BrandPackageSchema.describe("Cached generated branding package."),
    events: z
      .array(z.lazy(() => BrandGenerationProgressEventSchema))
      .optional()
      .describe("Recorded research and synthesis events, when retained by this build."),
  })
  .strict()
  .describe("Persisted generated brand available to one user.");

/** Persisted generated brand available to one user. */
export type BrandHistoryEntry = z.infer<typeof BrandHistoryEntrySchema>;

/** Identifier used to read one saved brand without requesting a mutation. */
export const ReadBrandRequestSchema = BrandHistoryEntrySchema.pick({ id: true }).describe(
  "Read one brand from the current user's saved history.",
);
export type ReadBrandRequest = z.infer<typeof ReadBrandRequestSchema>;

/** Compact saved-brand discovery without embedded artwork or font bytes. */
export const BrandSummarySchema = BrandHistoryEntrySchema.pick({
  id: true,
  request: true,
  generatedAt: true,
})
  .extend({ name: BrandContextSchema.shape.name.describe("Saved brand display name.") })
  .describe("Saved brand metadata for agent discovery.");
export type BrandSummary = z.infer<typeof BrandSummarySchema>;

/** Changes to the editable brand of an existing saved package. */
export const UpdateBrandHistoryRequestSchema = z
  .object({
    id: nonBlankString.describe("Identifier of the current user's saved brand to update."),
    brand: BrandContextSchema.describe("Edited brand context; research provenance is retained."),
  })
  .strict()
  .describe("Update one saved brand without creating another history entry.");

/** Changes to one current-user saved brand. */
export type UpdateBrandHistoryRequest = z.infer<typeof UpdateBrandHistoryRequestSchema>;

/** Identifier of one current-user saved brand to remove. */
export const DeleteBrandHistoryRequestSchema = z
  .object({
    id: nonBlankString.describe("Identifier of the current user's saved brand to delete."),
  })
  .strict()
  .describe("Remove one saved brand without changing other saved brands.");

/** Identifier of one current-user saved brand to remove. */
export type DeleteBrandHistoryRequest = z.infer<typeof DeleteBrandHistoryRequestSchema>;

/** Identifier of a saved brand whose icon needs cleaning or replacement. */
export const RepairBrandIconRequestSchema = z
  .object({
    id: nonBlankString.describe("Identifier of the current user's saved brand."),
    mode: z
      .enum(["repair", "generate"])
      .default("repair")
      .describe(
        "Clean saved artwork or explicitly generate a new icon with an available image model.",
      ),
  })
  .strict()
  .describe("Repair saved brand icon artwork, generating a replacement when it cannot be reused.");

/** Saved brand icon repair request. */
export type RepairBrandIconRequest = z.infer<typeof RepairBrandIconRequestSchema>;

/** Browser response containing the current user's generated brands. */
export const BrandHistoryResponseSchema = z
  .object({
    brands: z.array(BrandHistoryEntrySchema).describe("Generated brands, newest first."),
  })
  .strict()
  .describe("Current user's persisted generated-brand history.");

/** Current user's persisted generated-brand history. */
export type BrandHistoryResponse = z.infer<typeof BrandHistoryResponseSchema>;

/** Observable stages in one brand-generation workflow. */
export const BrandGenerationStageSchema = z.enum([
  "search",
  "fetch",
  "visuals",
  "assets",
  "synthesize",
]);

/** Observable brand-generation stage. */
export type BrandGenerationStage = z.infer<typeof BrandGenerationStageSchema>;

/** Progress emitted while the backend researches and synthesizes a brand. */
export const BrandGenerationProgressEventSchema = z
  .object({
    type: z.literal("progress"),
    stage: BrandGenerationStageSchema.describe("Current workflow stage."),
    status: z
      .enum(["running", "complete", "warning", "error"])
      .describe("Stage activity, completion, recoverable warning, or fatal failure."),
    message: nonBlankString.describe("Short user-facing progress message."),
    detail: nonBlankString.optional().describe("Search query or additional activity detail."),
    url: z.url().optional().describe("Source or asset being researched."),
    current: z.number().int().nonnegative().optional().describe("Completed items in this stage."),
    total: z.number().int().positive().optional().describe("Total items in this stage."),
  })
  .strict()
  .describe("Progress update from a running brand generation.");

/** Progress event emitted during brand generation. */
export type BrandGenerationProgressEvent = z.infer<typeof BrandGenerationProgressEventSchema>;

/** Final successful brand-generation event. */
export const BrandGenerationResultEventSchema = z
  .object({
    type: z.literal("result"),
    package: BrandPackageSchema.describe("Completed portable branding package."),
  })
  .strict()
  .describe("Successful completion of brand generation.");

/** Final successful brand-generation event. */
export type BrandGenerationResultEvent = z.infer<typeof BrandGenerationResultEventSchema>;

/** Final error event from a started brand-generation stream. */
export const BrandGenerationErrorEventSchema = z
  .object({
    type: z.literal("error"),
    message: nonBlankString.describe("Actionable generation failure message."),
  })
  .strict()
  .describe("Failure emitted after a brand-generation stream started.");

/** Final error event from a started brand-generation stream. */
export type BrandGenerationErrorEvent = z.infer<typeof BrandGenerationErrorEventSchema>;

/** Every server-sent event emitted by brand generation. */
export const BrandGenerationEventSchema = z.discriminatedUnion("type", [
  BrandGenerationProgressEventSchema,
  BrandGenerationResultEventSchema,
  BrandGenerationErrorEventSchema,
]);

/** Server-sent event emitted by brand generation. */
export type BrandGenerationEvent = z.infer<typeof BrandGenerationEventSchema>;

/** Server-owned brand generation that can be observed after a disconnect. */
export const BrandGenerationRunSchema = z
  .object({
    id: z.uuid().describe("Server-assigned generation run identifier."),
    request: BrandGenerationRequestSchema.describe("Submitted brand research request."),
    status: z.enum(["running", "complete", "error", "cancelled"]).describe("Run state."),
    events: z.array(BrandGenerationEventSchema).describe("Ordered research and terminal events."),
  })
  .strict()
  .describe("One current-user server-owned brand generation.");

/** Snapshot of a server-owned brand generation. */
export type BrandGenerationRun = z.infer<typeof BrandGenerationRunSchema>;

/** Optional identifier selecting one current-user brand-generation run. */
export const BrandGenerationRunQuerySchema = z
  .object({
    id: z.uuid().optional().describe("Specific generation run to read instead of the latest run."),
  })
  .strict()
  .describe("Query selecting one retained brand-generation run.");

/** Validated query selecting a retained brand-generation run. */
export type BrandGenerationRunQuery = z.infer<typeof BrandGenerationRunQuerySchema>;

/** Response when there is no retained generation for this user. */
export const BrandGenerationRunResponseSchema = z
  .object({
    run: BrandGenerationRunSchema.nullable().describe(
      "Requested or latest run, or null if absent.",
    ),
  })
  .strict()
  .describe("Brand generation visible to the requesting user.");

/** Response containing the current user's latest background run. */
export type BrandGenerationRunResponse = z.infer<typeof BrandGenerationRunResponseSchema>;

/** Response containing every current-user run that is still active. */
export const BrandGenerationRunsResponseSchema = z
  .object({
    runs: z.array(BrandGenerationRunSchema).describe("Current user's active generation runs."),
  })
  .strict()
  .describe("Active brand generations visible to the requesting user.");

/** Current user's active background runs. */
export type BrandGenerationRunsResponse = z.infer<typeof BrandGenerationRunsResponseSchema>;

/** Explicit cancellation targets one known run, never a newer run. */
export const CancelBrandGenerationRequestSchema = z
  .object({ id: z.uuid().describe("Identifier of the run to cancel.") })
  .strict()
  .describe("Explicit request to stop background brand generation.");

/** Validated explicit cancellation request. */
export type CancelBrandGenerationRequest = z.infer<typeof CancelBrandGenerationRequestSchema>;

/** Browser-safe route configuration published by the AppKit generator plugin. */
export const GeneratorClientConfigSchema = z
  .object({
    basePath: nonBlankString.describe("Mounted API route prefix for the generator plugin."),
  })
  .strict()
  .describe("Browser configuration published by the AppKit generator plugin.");

/** Browser-safe generator plugin route configuration. */
export type GeneratorClientConfig = z.infer<typeof GeneratorClientConfigSchema>;

/** Options for one browser brand-generation stream. */
export interface BrandGenerationStreamOptions {
  /** Stops observing; background runs require explicit cancellation. */
  signal?: AbortSignal;
  /** Fetch implementation. Defaults to the browser global. */
  fetch?: (
    ...arguments_: Parameters<typeof globalThis.fetch>
  ) => ReturnType<typeof globalThis.fetch>;
  /** Reads one known run instead of the current user's latest run. */
  runId?: string;
  /** Reports a recoverable loss of the background run's observation connection. */
  onConnectionChange?: (connected: boolean) => void;
}

/** Build the brand endpoint from the generator plugin's published base path. */
export function brandGenerateUrl(basePath: string = GENERATOR_BASE_PATH): string {
  return `${basePath.replace(/\/+$/, "")}${GENERATOR_ROUTES.generateBrand}`;
}

/** Build the generated-brand history endpoint from the published base path. */
export function brandHistoryUrl(basePath: string = GENERATOR_BASE_PATH): string {
  return `${basePath.replace(/\/+$/, "")}${GENERATOR_ROUTES.brandHistory}`;
}

/** Build the saved-brand icon repair endpoint from the published base path. */
export function brandIconRepairUrl(basePath: string = GENERATOR_BASE_PATH): string {
  return `${basePath.replace(/\/+$/, "")}${GENERATOR_ROUTES.repairBrandIcon}`;
}

/** Build the background run endpoint from the published plugin configuration. */
export function brandRunUrl(basePath: string = GENERATOR_BASE_PATH, runId?: string): string {
  const path = `${basePath.replace(/\/+$/, "")}${GENERATOR_ROUTES.brandRun}`;
  return runId ? `${path}?id=${encodeURIComponent(z.uuid().parse(runId))}` : path;
}

/** Build the active background-runs endpoint from the published plugin configuration. */
export function brandRunsUrl(basePath: string = GENERATOR_BASE_PATH): string {
  return `${basePath.replace(/\/+$/, "")}${GENERATOR_ROUTES.brandRuns}`;
}

/** Build the explicit cancellation endpoint from the published configuration. */
export function brandRunCancelUrl(basePath: string = GENERATOR_BASE_PATH): string {
  return `${basePath.replace(/\/+$/, "")}${GENERATOR_ROUTES.cancelBrandRun}`;
}

/** Read a failed HTTP response without trusting its payload shape. */
async function responseError(response: Response): Promise<string> {
  const value: unknown = await response
    .clone()
    .json()
    .catch(() => undefined);
  if (typeof value === "object" && value !== null && "error" in value) {
    const message = value.error;
    if (typeof message === "string" && message.trim()) return message.trim();
  }
  const text = await response.text().catch(() => "");
  return text.trim() || `Brand generation failed (${response.status}).`;
}

/** Browser client for the generator plugin's streamed routes. */
export class GeneratorPluginClient {
  private readonly config: GeneratorClientConfig;

  /** Create a client from the plugin's published `clientConfig()` payload. */
  constructor(config: GeneratorClientConfig) {
    this.config = GeneratorClientConfigSchema.parse(config);
  }

  /** Start one server-owned generation run. */
  async startBrandRun(
    input: BrandGenerationRequest,
    options: BrandGenerationStreamOptions = {},
  ): Promise<BrandGenerationRun> {
    const fetcher = options.fetch ?? globalThis.fetch.bind(globalThis);
    const response = await fetcher(brandRunUrl(this.config.basePath), {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(BrandGenerationRequestSchema.parse(input)),
      ...(options.signal ? { signal: options.signal } : {}),
    });
    if (!response.ok) throw new Error(await responseError(response));
    return BrandGenerationRunSchema.parse(await response.json());
  }

  /** Reattach to the latest run after navigation or refresh. */
  async brandRun(options: BrandGenerationStreamOptions = {}): Promise<BrandGenerationRun | null> {
    const fetcher = options.fetch ?? globalThis.fetch.bind(globalThis);
    const response = await fetcher(brandRunUrl(this.config.basePath, options.runId), {
      headers: { Accept: "application/json" },
      cache: "no-store",
      ...(options.signal ? { signal: options.signal } : {}),
    });
    if (!response.ok) throw new Error(await responseError(response));
    return BrandGenerationRunResponseSchema.parse(await response.json()).run;
  }

  /** Reattach to every active run after navigation or refresh. */
  async brandRuns(options: BrandGenerationStreamOptions = {}): Promise<BrandGenerationRun[]> {
    const fetcher = options.fetch ?? globalThis.fetch.bind(globalThis);
    const response = await fetcher(brandRunsUrl(this.config.basePath), {
      headers: { Accept: "application/json" },
      cache: "no-store",
      ...(options.signal ? { signal: options.signal } : {}),
    });
    if (!response.ok) throw new Error(await responseError(response));
    return BrandGenerationRunsResponseSchema.parse(await response.json()).runs;
  }

  /** Observe snapshots without coupling the server's lifetime to the browser. */
  async *watchBrandRun(
    initial: BrandGenerationRun,
    options: BrandGenerationStreamOptions = {},
  ): AsyncGenerator<BrandGenerationRun> {
    yield initial;
    if (initial.status !== "running") return;
    for await (const run of poll<BrandGenerationRun | null>(
      async ({ signal, previous }) => {
        try {
          const current = await this.brandRun({ ...options, runId: initial.id, signal });
          options.onConnectionChange?.(true);
          return current;
        } catch {
          signal.throwIfAborted();
          options.onConnectionChange?.(false);
          return previous ?? initial;
        }
      },
      {
        intervalMs: 1_000,
        signal: options.signal,
        predicate: (run) => run?.id === initial.id && run.status === "running",
      },
    )) {
      if (!run || run.id !== initial.id) {
        throw new Error("Brand generation is no longer available.");
      }
      yield run;
    }
  }

  /** Cancel server work explicitly; closing an observation never calls this. */
  async cancelBrandRun(
    id: string,
    options: BrandGenerationStreamOptions = {},
  ): Promise<BrandGenerationRun> {
    const fetcher = options.fetch ?? globalThis.fetch.bind(globalThis);
    const response = await fetcher(brandRunCancelUrl(this.config.basePath), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(CancelBrandGenerationRequestSchema.parse({ id })),
      ...(options.signal ? { signal: options.signal } : {}),
    });
    if (!response.ok) throw new Error(await responseError(response));
    return BrandGenerationRunSchema.parse(await response.json());
  }

  /** Generate a brand while yielding validated progress and terminal events. */
  async *generate(
    input: BrandGenerationRequest,
    options: BrandGenerationStreamOptions = {},
  ): AsyncGenerator<BrandGenerationEvent> {
    const request = BrandGenerationRequestSchema.parse(input);
    const fetcher = options.fetch ?? globalThis.fetch.bind(globalThis);
    const response = await fetcher(brandGenerateUrl(this.config.basePath), {
      method: "POST",
      headers: {
        Accept: "text/event-stream",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(request),
      ...(options.signal ? { signal: options.signal } : {}),
    });
    if (!response.ok) throw new Error(await responseError(response));
    if (!response.body) throw new Error("Brand generation returned no event stream.");

    const reader = response.body
      .pipeThrough(new TextDecoderStream())
      .pipeThrough(new EventSourceParserStream())
      .getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value.data) yield BrandGenerationEventSchema.parse(JSON.parse(value.data));
      }
    } finally {
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
  }

  /** List the current user's persisted generated brands, newest first. */
  async brandHistory(options: BrandGenerationStreamOptions = {}): Promise<BrandHistoryEntry[]> {
    const fetcher = options.fetch ?? globalThis.fetch.bind(globalThis);
    const response = await fetcher(brandHistoryUrl(this.config.basePath), {
      method: "GET",
      headers: { Accept: "application/json" },
      ...(options.signal ? { signal: options.signal } : {}),
    });
    if (!response.ok) throw new Error(await responseError(response));
    return BrandHistoryResponseSchema.parse(await response.json()).brands;
  }

  /** Persist manual brand edits while retaining the saved package's research provenance. */
  async updateBrandHistory(
    input: UpdateBrandHistoryRequest,
    options: BrandGenerationStreamOptions = {},
  ): Promise<BrandHistoryEntry> {
    const body = UpdateBrandHistoryRequestSchema.parse(input);
    const fetcher = options.fetch ?? globalThis.fetch.bind(globalThis);
    const response = await fetcher(brandHistoryUrl(this.config.basePath), {
      method: "PUT",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(body),
      ...(options.signal ? { signal: options.signal } : {}),
    });
    if (!response.ok) throw new Error(await responseError(response));
    return BrandHistoryEntrySchema.parse(await response.json());
  }

  /** Clean an existing icon, or ask an image model for a replacement if it is unusable. */
  async repairBrandIcon(
    input: z.input<typeof RepairBrandIconRequestSchema>,
    options: BrandGenerationStreamOptions = {},
  ): Promise<BrandHistoryEntry> {
    const fetcher = options.fetch ?? globalThis.fetch.bind(globalThis);
    const response = await fetcher(brandIconRepairUrl(this.config.basePath), {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(RepairBrandIconRequestSchema.parse(input)),
      ...(options.signal ? { signal: options.signal } : {}),
    });
    if (!response.ok) throw new Error(await responseError(response));
    return BrandHistoryEntrySchema.parse(await response.json());
  }

  /** Delete one saved brand and return the current user's remaining brands. */
  async deleteBrandHistory(
    input: DeleteBrandHistoryRequest,
    options: BrandGenerationStreamOptions = {},
  ): Promise<BrandHistoryEntry[]> {
    const body = DeleteBrandHistoryRequestSchema.parse(input);
    const fetcher = options.fetch ?? globalThis.fetch.bind(globalThis);
    const response = await fetcher(brandHistoryUrl(this.config.basePath), {
      method: "DELETE",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(body),
      ...(options.signal ? { signal: options.signal } : {}),
    });
    if (!response.ok) throw new Error(await responseError(response));
    return BrandHistoryResponseSchema.parse(await response.json()).brands;
  }
}
