/** Configuration for the native Databricks OpenCode provider plugin. */

import { DatabricksAuthOptionsSchema } from "@dbx-tools/auth";
import { configUtils } from "@dbx-tools/core";
import { DatabricksOptionsSchema } from "@dbx-tools/shared-core";
import { z } from "zod";

const ProfileSchema = DatabricksOptionsSchema.shape.profile.unwrap();

/** Serializable provider plugin options. */
export const DatabricksProviderConfigSchema = DatabricksAuthOptionsSchema.pick({
  host: true,
  accessToken: true,
  configFile: true,
})
  .extend({
    profiles: z
      .array(ProfileSchema)
      .optional()
      .meta({ env: "DATABRICKS_PROFILES" })
      .describe("Databricks CLI profiles exposed as profile-scoped Databricks models."),
    nativeProfile: ProfileSchema.optional().describe(
      "Explicit profile from profiles used to authenticate retained system.ai native model IDs through Unified Responses. Without this opt-in, native models keep their configured transport and credentials.",
    ),
    includeSelectors: z
      .boolean()
      .default(false)
      .describe(
        "Hold Databricks models until the AI Decide plugin is ready, then expose selector models ahead of concrete models. Enable this only when the AI Decide plugin is installed alongside the provider.",
      ),
    responsesBaseUrl: z
      .string()
      .trim()
      .optional()
      .meta({ env: "DATABRICKS_RESPONSES_BASE_URL" })
      .describe("Same-workspace Unified Responses base URL override."),
    allowedModels: z
      .array(z.string().trim().min(1))
      .optional()
      .meta({ env: "DATABRICKS_ALLOWED_MODELS" })
      .describe("Optional explicit real-model allowlist."),
  })
  .strict()
  .describe("Native Databricks OpenCode provider options.");

export type DatabricksProviderConfig = z.output<typeof DatabricksProviderConfigSchema>;

/** Resolve plugin options while leaving credential-source selection to auth. */
export function resolveDatabricksProviderConfig(options: unknown): DatabricksProviderConfig {
  const explicit =
    options && typeof options === "object" && !Array.isArray(options)
      ? (options as z.input<typeof DatabricksProviderConfigSchema>)
      : undefined;
  const config = configUtils.resolveOpts(DatabricksProviderConfigSchema, explicit, {
    scope: [],
    prefix: undefined,
  });
  if (config.nativeProfile && !config.profiles?.includes(config.nativeProfile)) {
    throw new Error("nativeProfile must name one of the configured profiles.");
  }
  if (!config.profiles?.length) return config;
  // A selected profile supplies its own host and credentials. Ambient values
  // must not become explicit overrides of a different profile.
  const auth = configUtils.resolveOpts(
    DatabricksProviderConfigSchema.pick({ host: true, accessToken: true }),
    explicit,
    { sources: [] },
  );
  return { ...config, host: auth.host, accessToken: auth.accessToken };
}

/** Convert a profile name to its public provider suffix. */
export function profileSlug(profile: string): string {
  const slug = profile
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!slug) {
    throw new Error(`Databricks profile ${JSON.stringify(profile)} has no provider-safe name.`);
  }
  return slug;
}

/** Assign one model-ID prefix per profile, rejecting ambiguous normalized names. */
export function profileModelPrefixes(profiles: readonly string[]): ReadonlyMap<string, string> {
  if (profiles.length <= 1) return new Map([[profiles[0] ?? "", ""]]);
  const result = new Map<string, string>();
  const owners = new Map<string, string>();
  for (const profile of profiles) {
    const prefix = profileSlug(profile);
    const owner = owners.get(prefix);
    if (owner) {
      throw new Error(
        `Databricks profiles ${JSON.stringify(owner)} and ${JSON.stringify(profile)} both normalize to ${prefix}.`,
      );
    }
    owners.set(prefix, profile);
    result.set(profile, prefix);
  }
  return result;
}

/** Validate a configurable API URL against the authenticated workspace. */
export function workspaceApiUrl(value: string, host: string): string {
  const workspace = new URL(host);
  const url = new URL(value, workspace);
  if (
    url.protocol !== "https:" ||
    url.origin !== workspace.origin ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error("Databricks API URLs must use HTTPS on the authenticated workspace origin.");
  }
  return url.toString().replace(/\/$/, "");
}
