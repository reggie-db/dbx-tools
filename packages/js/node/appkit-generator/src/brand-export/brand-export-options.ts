/**
 * Brand export options, shared by `dbx brand` and in-process callers.
 *
 * @module
 */

import { options as sharedOptions } from "@dbx-tools/shared-core";
import { z } from "zod";

import { GeneratorConfigSchema } from "../config.ts";
import { DEFAULT_MAX_SOURCES, DEFAULT_SOURCE_MAX_LENGTH } from "../research.ts";

/** Options for exporting one researched brand package. */
export const BrandExportOptionsSchema = z
  .object({
    profile: sharedOptions.DatabricksOptionsSchema.shape.profile,
    name: z.string().trim().min(1).optional().describe("Known canonical brand name."),
    website: z.string().url().optional().describe("Known official HTTPS website."),
    output: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        "Persistent output directory for brand.yaml, showcase, provenance, and visual references. Omit for a temporary directory.",
      ),
    model: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe("Optional Databricks model preference for brand synthesis."),
    // Unwrapping keeps the generator's bounds while dropping its `GENERATOR_*` variable names.
    maxSources: GeneratorConfigSchema.shape.maxSources
      .unwrap()
      .default(DEFAULT_MAX_SOURCES)
      .describe("Maximum general web sources to read."),
    sourceMaxLength: GeneratorConfigSchema.shape.sourceMaxLength
      .unwrap()
      .min(1_000)
      .default(DEFAULT_SOURCE_MAX_LENGTH)
      .describe("Maximum characters retained from each source page."),
    embedFonts: GeneratorConfigSchema.shape.embedFonts,
    showcase: z
      .boolean()
      .default(true)
      .describe("Responsive HTML brand presentation and website mockups."),
    force: z.boolean().default(false).describe("Replace files in an existing output directory."),
  })
  .strict()
  .describe("Options for exporting a researched brand package.");

/** Resolved brand export options. */
export type BrandExportOptions = z.output<typeof BrandExportOptionsSchema>;
