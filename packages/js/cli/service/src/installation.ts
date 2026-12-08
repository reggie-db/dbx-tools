/**
 * Installation inputs retained separately from compiled service commands.
 *
 * @module
 */

import { z } from "zod";
import { CliServiceDefinitionSchema, CliServiceWaitForAuthSchema } from "./definition.ts";

/** Options accepted when installing a current-user CLI service. */
export const CliServiceInstallOptionsSchema = z
  .object({
    start: z
      .boolean()
      .default(true)
      .describe("Start the service after installation.")
      .meta({ env: [], short: false }),
    pythonProject: z
      .string()
      .min(1)
      .optional()
      .describe("Local Python project installed instead of the registry package.")
      .meta({ env: [], short: false }),
    offline: z
      .boolean()
      .default(false)
      .describe("Install Python packages from the uv cache without network access.")
      .meta({ env: [], short: false }),
    waitForAuth: CliServiceWaitForAuthSchema.default("auto").meta({ env: [], short: false }),
  })
  .strict()
  .describe("Options for installing a current-user CLI service.");

/** Options controlling service installation. */
export type CliServiceInstallOptions = z.input<typeof CliServiceInstallOptionsSchema>;

/** Explicit installation overrides; omitted fields retain their saved values. */
export const CliServiceReinstallOptionsSchema = CliServiceInstallOptionsSchema.omit({
  waitForAuth: true,
})
  .extend({
    start: CliServiceInstallOptionsSchema.shape.start
      .removeDefault()
      .optional()
      .describe(CliServiceInstallOptionsSchema.shape.start.description!)
      .meta(CliServiceInstallOptionsSchema.shape.start.meta() ?? {}),
    offline: CliServiceInstallOptionsSchema.shape.offline
      .removeDefault()
      .optional()
      .describe(CliServiceInstallOptionsSchema.shape.offline.description!)
      .meta(CliServiceInstallOptionsSchema.shape.offline.meta() ?? {}),
  })
  .describe("Explicit installer overrides; runtime and authentication settings remain unchanged.");

/** Explicit overrides accepted when reinstalling a service. */
export type CliServiceReinstallOptions = z.infer<typeof CliServiceReinstallOptionsSchema>;

/** Versioned rebuild inputs saved with an installed service definition. */
export const CliServiceInstallationSchema = z
  .object({
    schemaVersion: z.literal(1).describe("Installation receipt format version."),
    definition: CliServiceDefinitionSchema.describe(
      "Original service definition before compilation and generated runtime environment changes.",
    ),
    options: CliServiceInstallOptionsSchema.describe("Resolved options used for installation."),
    packageDirectory: z.string().min(1).describe("Owning package directory at installation time."),
  })
  .strict()
  .readonly()
  .describe("Rebuild recipe for a service installed by cli-service.");

/** Saved rebuild inputs for a service installation. */
export type CliServiceInstallation = z.infer<typeof CliServiceInstallationSchema>;
