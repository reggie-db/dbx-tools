/**
 * Standalone researched brand generation that writes a package to disk.
 *
 * @module
 */

import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createWorkspaceClient } from "@dbx-tools/appkit";
import type { BrandGenerationProgressEvent } from "@dbx-tools/shared-generator";

import { generateBrandPackage } from "../generate.ts";
import { createLocalResearchClient } from "../local.ts";
import type { BrandResearch } from "../research.ts";
import type { BrandExportOptions } from "./brand-export-options.ts";
import { writeBrandPackage, type WrittenBrandPackage } from "./brand-package-writer.ts";

/** Optional observers for one brand export run. */
export interface BrandExportCallbacks {
  readonly onProgress?: (event: BrandGenerationProgressEvent) => void | Promise<void>;
}

/**
 * Research a freeform brand brief, synthesize a portable context, and export
 * the package to disk.
 */
export async function exportBrandFromPrompt(
  prompt: string,
  options: BrandExportOptions,
  callbacks: BrandExportCallbacks = {},
): Promise<WrittenBrandPackage> {
  const workspaceClient = await createWorkspaceClient({
    ...(options.profile ? { profile: options.profile } : {}),
  });
  const client = await createLocalResearchClient(workspaceClient, {
    ...(options.model ? { model: options.model } : {}),
  });
  let research: BrandResearch | undefined;
  const brandPackage = await generateBrandPackage(
    {
      prompt,
      ...(options.name ? { name: options.name } : {}),
      ...(options.website ? { website: options.website } : {}),
    },
    {
      client,
      workspaceClient,
      ...(options.model ? { model: options.model } : {}),
      maxSources: options.maxSources,
      sourceMaxLength: options.sourceMaxLength,
      embedFonts: options.embedFonts,
      ...(callbacks.onProgress ? { onProgress: callbacks.onProgress } : {}),
      onResearch(value) {
        research = value;
      },
    },
  );
  if (!research) throw new Error("Brand generation completed without research provenance");
  const outputDirectory =
    options.output ?? (await mkdtemp(path.join(tmpdir(), "dbx-tools-brand-")));
  return writeBrandPackage({
    outputDirectory,
    prompt,
    brandPackage,
    research,
    showcase: options.showcase,
    force: options.force,
  });
}
