/** Options for installing, configuring, and launching OpenCode. */

import { DatabricksOptionsSchema } from "@dbx-tools/shared-core";
import { z } from "zod";

export const OpenCodeOptionsSchema = DatabricksOptionsSchema.pick({ configFile: true })
  .extend({
    configFile: DatabricksOptionsSchema.shape.configFile.meta({
      ...DatabricksOptionsSchema.shape.configFile.meta(),
      flag: true,
    }),
    profile: z
      .array(DatabricksOptionsSchema.shape.profile.unwrap())
      .optional()
      .meta({ ...DatabricksOptionsSchema.shape.profile.meta(), flag: true })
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
