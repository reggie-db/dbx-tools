/**
 * Options owned by the lazy `dbx code` launcher.
 *
 * @module
 */

import { DatabricksOptionsSchema } from "@dbx-tools/shared-core";
import { ModelGatewayProfilesSchema } from "@dbx-tools/shared-model-gateway";
import { z } from "zod";

/** Wrapper options consumed before the remaining arguments are forwarded to OpenCode. */
export const CodeCliOptionsSchema = DatabricksOptionsSchema.pick({
  profile: true,
  configFile: true,
})
  .extend({
    profile: ModelGatewayProfilesSchema.describe(
      "Databricks CLI profiles in order: the first authenticates and each later profile serves the same model after HTTP 429.",
    ),
    configFile: DatabricksOptionsSchema.shape.configFile.meta({
      ...(DatabricksOptionsSchema.shape.configFile.meta() ?? {}),
      flag: true,
    }),
    standalone: z
      .boolean()
      .default(true)
      .describe("Run with OpenCode's private server instead of its background service.")
      .meta({ env: "CODE_STANDALONE", short: false }),
  })
  .strict()
  .describe("Lazy dbx code launcher options.");

export type CodeCliOptions = z.input<typeof CodeCliOptionsSchema>;

export type ResolvedCodeCliOptions = z.output<typeof CodeCliOptionsSchema>;
