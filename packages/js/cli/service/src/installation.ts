/**
 * Installation inputs retained separately from compiled service commands.
 *
 * @module
 */

import { z } from "zod";
import {
  CliServiceDefinitionSchema,
  CliServiceWaitForAuthSchema,
  WAIT_FOR_AUTH_DEFAULT,
} from "./definition.ts";

/**
 * Bun overrides shared by service installation and the workspace.
 *
 * Service runtimes install into the user's home outside the workspace, so every pin the
 * workspace needs to resolve against the corporate registry must be listed here.
 */
export const CLI_SERVICE_RUNTIME_OVERRIDES: Readonly<Record<string, string>> = {
  // accepts 1.3.9 requires negotiator ~0.6.5 before the corporate proxy exposes it.
  // Remove after 2026-12-15 once negotiator clears the seven-day window;
  // also remove this entry from the shared runtime package.json when retiring it.
  "accepts@^1": "1.3.8",
  // The transitive 3.1057.0 release is unavailable from the corporate registry.
  "@aws-sdk/client-cognito-identity": "3.1090.0",
  "@opentelemetry/api": "1.9.1",
  "@opentelemetry/semantic-conventions": "1.43.0",
  "@ai-sdk/provider": "4.0.39",
};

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
    waitForAuth: CliServiceWaitForAuthSchema.default(WAIT_FOR_AUTH_DEFAULT).meta({
      env: [],
      short: false,
    }),
  })
  .strict()
  .describe("Options for installing a current-user CLI service.");

/** Options controlling service installation. */
export type CliServiceInstallOptions = z.input<typeof CliServiceInstallOptionsSchema>;

/** Make a defaulted field optional while keeping its description and metadata. */
function withoutDefault<T extends z.ZodType>(field: z.ZodDefault<T>) {
  return field
    .removeDefault()
    .optional()
    .meta({ ...field.meta(), description: field.description });
}

/** Explicit installation overrides; omitted fields retain their saved values. */
export const CliServiceReinstallOptionsSchema = CliServiceInstallOptionsSchema.omit({
  waitForAuth: true,
})
  .extend({
    start: withoutDefault(CliServiceInstallOptionsSchema.shape.start),
    offline: withoutDefault(CliServiceInstallOptionsSchema.shape.offline),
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
