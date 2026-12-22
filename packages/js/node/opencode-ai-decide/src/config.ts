/** Configuration for the native OpenCode AI Decide plugin. */

import { DatabricksAuthOptionsSchema } from "@dbx-tools/auth";
import { configUtils } from "@dbx-tools/core";
import {
  AI_DECIDE_ACTIVITY_WINDOW_MS,
  AI_DECIDE_MAX_CHOICES,
  DEFAULT_AI_DECIDE_MAX_CANDIDATES,
} from "@dbx-tools/model";
import { DatabricksOptionsSchema } from "@dbx-tools/shared-core";
import { AiDecideUncertaintyPolicySchema } from "@dbx-tools/shared-model";
import { z } from "zod";

export const AiDecideRoutingModeSchema = z
  .enum(["adaptive", "turn", "session", "step"])
  .default("session")
  .meta({ env: "DATABRICKS_ROUTING_MODE" })
  .describe(
    "How often primary OpenCode requests reconsider their model. Session keeps the routed model until it is unavailable or upgraded.",
  );

export type AiDecideRoutingMode = z.infer<typeof AiDecideRoutingModeSchema>;

export const OpenCodeAiDecideConfigSchema = DatabricksAuthOptionsSchema.pick({
  host: true,
  accessToken: true,
  configFile: true,
})
  .extend({
    profiles: z
      .array(DatabricksOptionsSchema.shape.profile.unwrap())
      .optional()
      .meta({ env: "DATABRICKS_PROFILES" })
      .describe(
        "Databricks CLI profiles used in order for AI Decide; transient failures try the next profile and successful profiles are reused.",
      ),
    routingMode: AiDecideRoutingModeSchema,
    ...AiDecideUncertaintyPolicySchema.shape,
    maxCandidates: z.coerce
      .number()
      .int()
      .positive()
      .max(AI_DECIDE_MAX_CHOICES)
      .default(DEFAULT_AI_DECIDE_MAX_CANDIDATES)
      .meta({ env: "DATABRICKS_ROUTING_MAX_CANDIDATES" })
      .describe("Maximum model menu size before applying AI Decide choice and byte budgets."),
    routingTimeoutMs: z.coerce
      .number()
      .int()
      .positive()
      .default(10_000)
      .meta({ env: "DATABRICKS_ROUTING_TIMEOUT_MS" })
      .describe("Total AI Decide deadline in milliseconds across profiles."),
    failureCooldownMs: z.coerce
      .number()
      .int()
      .positive()
      .default(AI_DECIDE_ACTIVITY_WINDOW_MS)
      .meta({ env: "DATABRICKS_ROUTING_FAILURE_COOLDOWN_MS" })
      .describe("Minimum time in milliseconds to skip an unavailable configured model."),
    maxRetries: z.coerce
      .number()
      .int()
      .nonnegative()
      .default(3)
      .meta({ env: "DATABRICKS_ROUTING_MAX_RETRIES" })
      .describe(
        "Maximum native inference retries per primary step, including immediate failovers.",
      ),
    retryBudgetMs: z.coerce
      .number()
      .int()
      .nonnegative()
      .default(30_000)
      .meta({ env: "DATABRICKS_ROUTING_RETRY_BUDGET_MS" })
      .describe("Maximum elapsed recovery time per step, measured from the first failure."),
    retryWaitMs: z.coerce
      .number()
      .int()
      .nonnegative()
      .default(15_000)
      .meta({ env: "DATABRICKS_ROUTING_RETRY_WAIT_MS" })
      .describe(
        "Longest upstream retry hint in milliseconds to wait out on the same model and profile before failing over; zero disables waiting.",
      ),
  })
  .strict()
  .describe("Native OpenCode AI Decide plugin options.");

export type OpenCodeAiDecideConfig = z.output<typeof OpenCodeAiDecideConfigSchema>;

/** Resolve AI Decide plugin options through their owning schema. */
export function resolveOpenCodeAiDecideConfig(options: unknown): OpenCodeAiDecideConfig {
  const explicit =
    options && typeof options === "object" && !Array.isArray(options)
      ? (options as z.input<typeof OpenCodeAiDecideConfigSchema>)
      : undefined;
  const config = configUtils.resolveOpts(OpenCodeAiDecideConfigSchema, explicit, {
    scope: [],
    prefix: undefined,
  });
  if (!config.profiles?.length) return config;
  const auth = configUtils.resolveOpts(
    OpenCodeAiDecideConfigSchema.pick({ host: true, accessToken: true }),
    explicit,
    { sources: [] },
  );
  return { ...config, host: auth.host, accessToken: auth.accessToken };
}
