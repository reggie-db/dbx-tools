/**
 * Model-assisted brand icon generation from collected visual evidence.
 *
 * @module
 */

import type { WorkspaceClient } from "@databricks/appkit";
import { buildImageModels } from "@dbx-tools/appkit-mastra";
import { log, toError } from "@dbx-tools/shared-core";
import { generateImage } from "ai";
import type { DiscoveredBrandAssets } from "./assets.ts";
import { normalizeGeneratedBrandIcon } from "./images.ts";
import type { BrandProgressReporter, BrandResearch } from "./research.ts";
import type { GeneratedBrandProfile } from "./schema.ts";

const logger = log.logger("generator/artwork");

/** Inputs passed to a replaceable brand-artwork generator. */
export interface BrandArtworkInput {
  /** Generated identity and color system. */
  profile: GeneratedBrandProfile;
  /** Official and app-store visual evidence. */
  research: BrandResearch;
  /** Explicit workspace client for standalone callers. */
  workspaceClient?: WorkspaceClient;
  /** Receives observable generation progress. */
  onProgress?: BrandProgressReporter;
}

/** Replaceable image-generation boundary used by tests and custom runtimes. */
export type BrandArtworkGenerator = (
  input: BrandArtworkInput,
  signal?: AbortSignal,
) => Promise<DiscoveredBrandAssets | undefined>;

interface BrandIconCandidate {
  readonly data: Uint8Array;
  readonly contentType: string;
}

/** Extract one faithful square brand mark through the runtime-selected Databricks image model. */
export const generateBrandArtwork: BrandArtworkGenerator = async (input, signal) => {
  signal?.throwIfAborted();
  const candidates = collectBrandIconCandidates(input.research);
  let models;
  try {
    models = await buildImageModels(
      { modelOverride: false },
      undefined,
      input.workspaceClient ? { workspaceClient: input.workspaceClient } : {},
    );
  } catch (cause) {
    logger.warn("image-model-discovery-failed", { error: toError(cause) });
    await input.onProgress?.({
      type: "progress",
      stage: "assets",
      status: "warning",
      message: "No image-generation model was available; using collected artwork",
    });
    return undefined;
  }
  if (models.length === 0) {
    await input.onProgress?.({
      type: "progress",
      stage: "assets",
      status: "warning",
      message: "No image-generation model was available; using collected artwork",
    });
    return undefined;
  }

  const prompt = brandArtworkPrompt(input.profile, candidates.length > 0);
  for (const model of models) {
    signal?.throwIfAborted();
    await input.onProgress?.({
      type: "progress",
      stage: "assets",
      status: "running",
      message: `Extracting a clean square brand mark with ${model.modelId}`,
    });
    try {
      const generated = await generateImage({
        model,
        prompt:
          candidates.length > 0
            ? { images: candidates.map(({ data }) => data), text: prompt }
            : prompt,
        aspectRatio: "1:1",
        maxRetries: 0,
        abortSignal: signal,
      });
      const image = generated.images[0];
      if (!image) continue;
      const [icon, favicon] = await Promise.all([
        normalizeGeneratedBrandIcon(image.uint8Array, "icon", signal),
        normalizeGeneratedBrandIcon(image.uint8Array, "favicon", signal),
      ]);
      const iconUrl = imageDataUrl(icon);
      await input.onProgress?.({
        type: "progress",
        stage: "assets",
        status: "complete",
        message: `Created square icon artwork with ${model.modelId}`,
      });
      return {
        logo: input.research.assets?.logo ?? { light: iconUrl },
        icon: { light: iconUrl },
        favicon: imageDataUrl(favicon),
      };
    } catch (cause) {
      if (signal?.aborted) throw cause;
      logger.warn("image-generation-failed", {
        modelId: model.modelId,
        error: toError(cause),
      });
    }
  }

  await input.onProgress?.({
    type: "progress",
    stage: "assets",
    status: "warning",
    message: "Image generation was unavailable; using collected artwork",
  });
  return undefined;
};

/** Collect official icon, favicon, logo, and app-store icon candidates in priority order. */
export function collectBrandIconCandidates(research: BrandResearch): BrandIconCandidate[] {
  const candidates: BrandIconCandidate[] = [];
  for (const value of [
    research.assets?.icon.light,
    research.assets?.favicon,
    research.assets?.logo.light,
  ]) {
    const candidate = value ? decodeImageDataUrl(value) : undefined;
    if (candidate) candidates.push(candidate);
  }
  for (const image of research.visualReferences.flatMap(({ images }) => images)) {
    if (image.role === "icon" && image.data && image.contentType) {
      candidates.push({ data: image.data, contentType: image.contentType });
    }
  }
  const seen = new Set<string>();
  return candidates
    .filter(({ data }) => {
      const key = Buffer.from(data).toString("base64");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 6);
}

function brandArtworkPrompt(profile: GeneratedBrandProfile, hasReferences: boolean): string {
  const referenceInstruction = hasReferences
    ? "This is an asset-extraction and cleanup task, not an icon-design task. Use the supplied official-site and app-store images to isolate the smallest authentic brand symbol. Preserve its real colors, proportions, and negative space. Prefer an official icon or favicon over a wordmark, then app-store icons."
    : `No reusable icon was found. Create only a restrained monogram mark from the short name ${JSON.stringify(profile.shortName)} using ${profile.colors.primary}; do not invent a trademarked symbol or place the monogram inside a container.`;
  return [
    `Produce one faithful raw brand-mark asset for ${profile.name}.`,
    referenceInstruction,
    "Return only the isolated symbol as a single square PNG, centered inside the middle 70 percent of an otherwise transparent canvas.",
    "Never depict an app icon, card, screenshot, rounded-square tile, badge, background rectangle, frame, container, shadow, or mockup around the symbol.",
    "Do not crop, zoom into, or let any pixel of the mark touch the canvas edges. Transparent pixels must extend from the mark to all four canvas edges.",
    "Do not include words, taglines, mock devices, decorative elements, or unrelated symbols.",
    "Keep the mark crisp and recognizable at 64 pixels.",
  ].join(" ");
}

function decodeImageDataUrl(value: string): BrandIconCandidate | undefined {
  const match = value.match(/^data:([^;,]+);base64,(.+)$/s);
  return match?.[1] && match[2]
    ? { contentType: match[1], data: new Uint8Array(Buffer.from(match[2], "base64")) }
    : undefined;
}

function imageDataUrl(image: { data: Uint8Array; contentType: string }): string {
  return `data:${image.contentType};base64,${Buffer.from(image.data).toString("base64")}`;
}
