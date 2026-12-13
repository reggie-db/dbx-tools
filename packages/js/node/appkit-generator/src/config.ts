/**
 * AppKit generator-plugin configuration and environment resolution.
 *
 * @module
 */

import type { BasePluginConfig, WorkspaceClient } from "@databricks/appkit";
import { configUtils } from "@dbx-tools/core";
import { optionalTrimmedText, positiveIntSchema } from "@dbx-tools/shared-core";
import { z } from "zod";
import manifest from "./manifest.json" with { type: "json" };
import {
  DEFAULT_MAX_SOURCES,
  DEFAULT_SOURCE_MAX_LENGTH,
  MAX_SOURCES,
  MAX_SOURCE_MAX_LENGTH,
} from "./research.ts";

/** Default ceiling for one complete generator operation. */
export const DEFAULT_GENERATOR_TIMEOUT_MS = 240_000;

export const GeneratorConfigSchema = z
  .object({
    model: optionalTrimmedText(
      "Model endpoint or loose model name for structured generation.",
    ).meta({ env: "GENERATOR_MODEL" }),
    maxSources: positiveIntSchema
      .max(MAX_SOURCES)
      .default(DEFAULT_MAX_SOURCES)
      .describe("Maximum cited pages fetched per research operation.")
      .meta({ env: "GENERATOR_MAX_SOURCES" }),
    sourceMaxLength: positiveIntSchema
      .max(MAX_SOURCE_MAX_LENGTH)
      .default(DEFAULT_SOURCE_MAX_LENGTH)
      .describe("Maximum readable characters retained per source.")
      .meta({ env: "GENERATOR_SOURCE_MAX_LENGTH" }),
    embedFonts: z
      .boolean()
      .default(false)
      .describe(
        "Embed verified font faces whose license records permit embedding; other faces stay remote.",
      )
      .meta({ env: "GENERATOR_EMBED_FONTS" }),
    timeoutMs: positiveIntSchema
      .default(DEFAULT_GENERATOR_TIMEOUT_MS)
      .describe("Overall generation timeout in milliseconds.")
      .meta({ env: "GENERATOR_TIMEOUT_MS" }),
    catalog: optionalTrimmedText("Unity Catalog containing generated schemas.").meta({
      env: "GENERATOR_CATALOG",
    }),
    warehouseId: optionalTrimmedText("SQL warehouse ID.").meta({
      env: "DATABRICKS_WAREHOUSE_ID",
    }),
  })
  .describe("Generator plugin configuration.");

/** AppKit configuration accepted by the generator plugin. */
export type GeneratorPluginConfig = BasePluginConfig &
  z.input<typeof GeneratorConfigSchema> & {
    /** Explicit operator-owned client for every generator model call. */
    modelWorkspaceClient?: WorkspaceClient;
  };

/** Fully resolved generator configuration. */
export type ResolvedGeneratorConfig = z.output<typeof GeneratorConfigSchema>;

/**
 * JSON Schema published by the generator plugin manifest. AppKit validates
 * manifests against a JSON Schema subset, so the manifest keeps a subset that
 * tests hold in parity with {@link GeneratorConfigSchema}.
 */
export const GENERATOR_CONFIG_SCHEMA = manifest.config.schema;

/** Resolve explicit plugin values over environment values and defaults. */
export function resolveGeneratorConfig(
  config: GeneratorPluginConfig = {},
): ResolvedGeneratorConfig {
  return configUtils.resolveOpts(GeneratorConfigSchema, config, configUtils.ENV_ONLY);
}
