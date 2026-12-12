/**
 * OpenCode plugin configuration.
 *
 * @module
 */

import { DatabricksAuthOptionsSchema } from "@dbx-tools/auth";
import { configUtils } from "@dbx-tools/core";
import { DatabricksOptionsSchema } from "@dbx-tools/shared-core";
import { z } from "zod";

/** Routing frequency supported by the native OpenCode resolver. */
export const CodeRoutingModeSchema = z
  .enum(["adaptive", "turn", "session", "step"])
  .default("adaptive")
  .meta({ env: "DATABRICKS_ROUTING_MODE" })
  .describe("How often primary OpenCode requests reconsider their model.");

export type CodeRoutingMode = z.infer<typeof CodeRoutingModeSchema>;

const CodeAuthOptionsSchema = DatabricksAuthOptionsSchema.pick({
  profile: true,
  host: true,
  accessToken: true,
  configFile: true,
})
  .strip()
  .describe("Authentication options passed directly to @dbx-tools/auth.");

const CodeRuntimeConfigSchema = z
  .object({
    responsesBaseUrl: z
      .string()
      .trim()
      .optional()
      .meta({ env: "DATABRICKS_RESPONSES_BASE_URL" })
      .describe("Same-workspace Databricks Unified Responses base URL."),
    fallbackProfiles: z
      .array(DatabricksOptionsSchema.shape.profile.unwrap())
      .optional()
      .meta({ env: "DATABRICKS_FALLBACK_PROFILES" })
      .describe(
        "Ordered Databricks profiles that serve the same model after the primary profile is rate limited.",
      ),
    routingMode: CodeRoutingModeSchema,
    routingTimeoutMs: z.coerce
      .number()
      .int()
      .positive()
      .default(10_000)
      .meta({ env: "DATABRICKS_ROUTING_TIMEOUT_MS" })
      .describe("AI Decide timeout in milliseconds."),
    allowedModels: z
      .array(z.string().trim().min(1))
      .optional()
      .meta({ env: "DATABRICKS_ALLOWED_MODELS" })
      .describe("Optional explicit real-model allowlist."),
    auxiliaryModel: z
      .string()
      .trim()
      .min(1)
      .optional()
      .meta({ env: "DATABRICKS_AUXILIARY_MODEL" })
      .describe("Optional real model used for title and generate requests."),
  })
  .strict()
  .describe("Routing settings resolved by the OpenCode plugin.");

/** Serializable OpenCode plugin options. */
export const CodeConfigSchema = CodeAuthOptionsSchema.extend(CodeRuntimeConfigSchema.shape)
  .strict()
  .describe("Databricks OpenCode plugin configuration.");

export type CodeConfig = z.output<typeof CodeConfigSchema>;

/** Resolve plugin options while leaving credential-source selection to auth. */
export function resolveCodeConfig(options: unknown): CodeConfig {
  const explicit =
    options && typeof options === "object" && !Array.isArray(options)
      ? (options as z.input<typeof CodeConfigSchema>)
      : undefined;
  return CodeConfigSchema.parse({
    ...CodeAuthOptionsSchema.parse(explicit),
    ...configUtils.resolveOpts(CodeRuntimeConfigSchema, explicit, {
      scope: [],
      prefix: undefined,
    }),
  });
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
