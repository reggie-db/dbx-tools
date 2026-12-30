/**
 * Options for building one deck from the command line or a script.
 *
 * @module
 */

import { DatabricksOptionsSchema } from "@dbx-tools/shared-core";
import { z } from "zod";

/** Options for one local deck build. */
export const DeckBuildOptionsSchema = z
  .object({
    profile: DatabricksOptionsSchema.shape.profile,
    brand: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        "Brand to use: a brand-package.json from `dbx brand`, its directory, or a saved brand entry. Omit to research the brand.",
      ),
    file: z
      .array(z.string().trim().min(1))
      .default([])
      .describe("Image, PDF or text file to build from. Repeat for more files."),
    output: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe("Directory for the deck, its images and exports. Omit for a temporary directory."),
    model: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe("Model that builds the deck. Omit for the deck builder's defaults."),
    export: z
      .array(z.enum(["pptx", "pdf"]))
      .default([])
      .describe("Also export the deck as PowerPoint or PDF. Needs Chrome or Chromium."),
    slidesUrl: z
      .string()
      .url()
      .optional()
      .describe("Use a slides server that is already running instead of starting one."),
  })
  .strict()
  .describe("Options for building a deck.");

/** Resolved deck build options. */
export type DeckBuildOptions = z.output<typeof DeckBuildOptionsSchema>;
