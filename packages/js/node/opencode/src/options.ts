/** Options for installing, configuring, and launching OpenCode. */

import { DatabricksOptionsSchema } from "@dbx-tools/shared-core";
import { z } from "zod";

export const OpenCodeOptionsSchema = DatabricksOptionsSchema.pick({ configFile: true })
  .extend({
    profile: z
      .array(DatabricksOptionsSchema.shape.profile.unwrap())
      .optional()
      .meta({ env: "DATABRICKS_CONFIG_PROFILE" })
      .describe("Databricks CLI profiles exposed as profile-scoped Databricks models."),
    standalone: z
      .boolean()
      .default(true)
      .meta({ env: "CODE_STANDALONE", short: false })
      .describe("Run with OpenCode's private server instead of its background service."),
  })
  .strict()
  .describe("Managed OpenCode launcher options.");

export type OpenCodeOptions = z.input<typeof OpenCodeOptionsSchema>;
export type ResolvedOpenCodeOptions = z.output<typeof OpenCodeOptionsSchema>;
