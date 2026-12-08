/**
 * Browser-safe model-gateway runtime and CLI configuration.
 *
 * Field names and descriptions are the single source for derived Commander
 * flags, environment names, generated help, JavaScript callers, and services.
 *
 * @module
 */

import { listenAddressSchema, DatabricksOptionsSchema } from "@dbx-tools/shared-core";
import { ModelClassSchema } from "@dbx-tools/shared-model";
import { z } from "zod";

const SMART_ROUTER_TIMEOUT_MS_DEFAULT = 10_000;
const SMART_ROUTER_CONTEXT_TOKEN_BUDGET_DEFAULT = 4_096;
const SMART_ROUTER_PROBE_TTL_MS_DEFAULT = 300_000;
const SMART_ROUTER_PROBE_REFRESH_INTERVAL_MS_DEFAULT = 3_600_000;
const SMART_ROUTER_ROUTE_TTL_SECONDS_DEFAULT = 21_600;

const SmartRouterTimeoutMsSchema = z
  .number()
  .int()
  .min(100)
  .max(60_000)
  .describe("Maximum milliseconds allowed for one Databricks Smart Router request.");

const SmartRouterContextTokenBudgetSchema = z
  .number()
  .int()
  .min(256)
  .max(32_768)
  .describe("o200k_base token budget used to build Smart Router task context.");

const SmartRouterProbeTtlMsSchema = z
  .number()
  .int()
  .min(1_000)
  .max(3_600_000)
  .describe("Milliseconds a successful memoized Smart Router capability probe remains valid.");

const SmartRouterProbeRefreshIntervalMsSchema = z
  .number()
  .int()
  .min(60_000)
  .max(86_400_000)
  .describe("Milliseconds between unref'd background refreshes of cached Smart Router probes.");

const SmartRouterRouteTtlSecondsSchema = z
  .number()
  .int()
  .min(60)
  .max(86_400)
  .describe("Seconds a logical turn remains pinned to its Smart Router-selected model.");

export const ModelOptionSchema = z
  .string()
  .trim()
  .min(1)
  .optional()
  .describe("Optional fuzzy or exact model name.");

export const ModelClassOptionSchema = ModelClassSchema.optional().describe(
  "Optional model capability class used when selecting a default model.",
);

export const ChatModelClassOptionSchema = ModelClassSchema.exclude(["embedding"])
  .optional()
  .describe("Optional chat capability class used when selecting a default model.");

export const ModelSelectionOptionsSchema = z
  .object({
    model: ModelOptionSchema,
    modelClass: ModelClassOptionSchema,
  })
  .refine((options) => !(options.model && options.modelClass), {
    message: "Model and model class are mutually exclusive.",
    path: ["modelClass"],
  })
  .describe("Model selection by name or capability class.");

export const ChatModelSelectionOptionsSchema = ModelSelectionOptionsSchema.safeExtend({
  modelClass: ChatModelClassOptionSchema,
}).describe("Chat-model selection by name or capability class.");

export const SmartRouterModeSchema = z
  .enum(["auto", "true", "false"])
  .describe(
    "Smart Router mode: auto advertises it only when available, true requires it, and false disables it.",
  );

const DatabricksProfileNameSchema = DatabricksOptionsSchema.shape.profile.unwrap();

/** One validated virtual-model chain derived from a serialized declaration. */
export const RateLimitFallbackModelSchema = z
  .object({
    name: z
      .string()
      .regex(/^[a-z][a-z0-9._-]*(?:\/[a-z0-9][a-z0-9._-]*)*$/i)
      .describe("Selectable virtual model name, optionally qualified as provider/name."),
    members: z.array(z.string().trim().min(1)).min(2).describe("Ordered model search names."),
  })
  .strict()
  .describe("Named ordered rate-limit model fallback chain.");

export type RateLimitFallbackModel = z.infer<typeof RateLimitFallbackModelSchema>;

/** Accepted chain names; explicit non-Databricks providers retain their namespace. */
export function rateLimitFallbackModelAliases(name: RateLimitFallbackModel["name"]): string[] {
  const unqualified = name.replace(/^(?:dbx|databricks)\//i, "");
  return unqualified.includes("/")
    ? [name]
    : [...new Set([name, unqualified, `dbx/${unqualified}`, `databricks/${unqualified}`])];
}

const CooldownMillisecondsSchema = z
  .number()
  .int()
  .nonnegative()
  .max(3_600_000)
  .describe("Cooldown duration in milliseconds, capped at one hour.");

/** A partial cooldown policy that can be applied at one fallback scope. */
export const RateLimitCooldownPolicySchema = z
  .object({
    defaultMs: CooldownMillisecondsSchema.optional().describe(
      "Cooldown for an unclassified HTTP 429 without an upstream retry hint.",
    ),
    workspaceTokenMs: CooldownMillisecondsSchema.optional().describe(
      "Cooldown for a recognized Databricks workspace token-window limit without a hint.",
    ),
    minimumMs: CooldownMillisecondsSchema.optional().describe(
      "Minimum accepted cooldown after resolving local policy and upstream hints.",
    ),
    maximumMs: CooldownMillisecondsSchema.optional().describe(
      "Maximum accepted cooldown after resolving local policy and upstream hints.",
    ),
    upstreamHints: z
      .enum(["prefer", "ignore"])
      .optional()
      .describe(
        "Prefer Retry-After and retry_after hints, or ignore them in favor of local policy.",
      ),
  })
  .strict()
  .refine(
    (policy) =>
      policy.minimumMs === undefined ||
      policy.maximumMs === undefined ||
      policy.minimumMs <= policy.maximumMs,
    { message: "minimumMs must be less than or equal to maximumMs." },
  )
  .describe("Partial rate-limit cooldown policy.");

export type RateLimitCooldownPolicy = z.infer<typeof RateLimitCooldownPolicySchema>;

const RateLimitDefaultCooldownPolicySchema = RateLimitCooldownPolicySchema.safeExtend({
  defaultMs: CooldownMillisecondsSchema.default(15_000),
  workspaceTokenMs: CooldownMillisecondsSchema.default(60_000),
  minimumMs: CooldownMillisecondsSchema.default(0),
  maximumMs: CooldownMillisecondsSchema.default(3_600_000),
  upstreamHints: z.enum(["prefer", "ignore"]).default("prefer"),
});

/** One model/profile-specific cooldown override. */
export const RateLimitTargetPolicySchema = z
  .object({
    model: z.string().trim().min(1).describe("Resolved model id or configured member query."),
    profile: z
      .string()
      .trim()
      .min(1)
      .describe("Configured profile name; use default for an unnamed profile."),
    cooldown: RateLimitCooldownPolicySchema.describe("Cooldown fields for this exact target."),
  })
  .strict()
  .describe("Exact model and profile cooldown override.");

/** Programmatic rules for rate-limit chain traversal and cooldown resolution. */
export const RateLimitFallbackRulesSchema = z
  .object({
    flow: z
      .object({
        fallbackProfiles: z
          .boolean()
          .default(true)
          .describe("Try later configured profiles for the same model after HTTP 429."),
        fallbackModels: z
          .boolean()
          .default(true)
          .describe("Try later chain members after the eligible profiles are rate limited."),
        skipCooling: z
          .boolean()
          .default(true)
          .describe("Skip cooling targets instead of waiting before continuing the chain."),
      })
      .strict()
      .prefault({})
      .describe("Safe HTTP 429-only fallback traversal controls."),
    cooldown: RateLimitDefaultCooldownPolicySchema.prefault({}).describe(
      "Default cooldown policy.",
    ),
    profiles: z
      .record(z.string().trim().min(1), RateLimitCooldownPolicySchema)
      .default({})
      .describe("Cooldown overrides keyed by configured profile name."),
    models: z
      .record(z.string().trim().min(1), RateLimitCooldownPolicySchema)
      .default({})
      .describe("Cooldown overrides keyed by resolved model id or configured member query."),
    targets: z
      .array(RateLimitTargetPolicySchema)
      .default([])
      .describe("Exact model and profile overrides; the last matching entry wins."),
  })
  .strict()
  .prefault({})
  .describe("Programmatic rate-limit fallback policy; not exposed as CLI flags.");

export type RateLimitFallbackRules = z.output<typeof RateLimitFallbackRulesSchema>;

/** Parse and validate repeated CLI/runtime chain declarations. */
export function parseRateLimitFallbackModels(
  declarations: readonly string[] = [],
): RateLimitFallbackModel[] {
  const seen = new Set<string>();
  return declarations.map((declaration) => {
    const colon = declaration.indexOf(":");
    const name = declaration.slice(0, colon).trim();
    const members = declaration
      .slice(colon + 1)
      .split(",")
      .map((member) => member.trim());
    const chain = RateLimitFallbackModelSchema.parse({ name, members });
    const aliases = rateLimitFallbackModelAliases(chain.name).map((alias) => alias.toLowerCase());
    if (aliases.some((alias) => seen.has(alias))) {
      throw new Error(`Duplicate virtual model name: ${chain.name}`);
    }
    if (new Set(members.map((member) => member.toLowerCase())).size !== members.length) {
      throw new Error(`Duplicate member in virtual model ${chain.name}`);
    }
    for (const alias of aliases) seen.add(alias);
    return chain;
  });
}

const RateLimitFallbackModelsSchema = z
  .array(z.string().trim().min(1))
  .superRefine((declarations, context) => {
    try {
      parseRateLimitFallbackModels(declarations);
    } catch (error) {
      context.addIssue({ code: "custom", message: String(error) });
    }
  })
  .optional()
  .describe(
    "Repeat as name:model1,model2 to expose ordered rate-limit fallback chains; names accept provider/name and preserve explicit providers in discovery.",
  )
  .meta({ env: "MODEL_GATEWAY_RATE_LIMIT_FALLBACK_MODEL", short: false });

export const ModelGatewayProfilesSchema = z
  .union([DatabricksProfileNameSchema, z.array(DatabricksProfileNameSchema).min(1)])
  .transform((value) => (Array.isArray(value) ? value : [value]))
  .optional()
  .describe("Ordered Databricks profiles used for model discovery and rate-limit fallback.");

const ModelGatewayCliProfilesSchema = z
  .preprocess(
    (value) => (typeof value === "string" ? [value] : value),
    z.array(DatabricksProfileNameSchema).min(1).optional(),
  )
  .meta(DatabricksOptionsSchema.shape.profile.meta() ?? {})
  .describe("Ordered Databricks profiles used for model discovery and rate-limit fallback.");

const ModelGatewayRuntimeOptionsShape = {
  smartRouter: SmartRouterModeSchema.default("auto"),
  smartRouterTimeoutMs: SmartRouterTimeoutMsSchema.default(SMART_ROUTER_TIMEOUT_MS_DEFAULT),
  smartRouterContextTokenBudget: SmartRouterContextTokenBudgetSchema.default(
    SMART_ROUTER_CONTEXT_TOKEN_BUDGET_DEFAULT,
  ),
  smartRouterProbeTtlMs: SmartRouterProbeTtlMsSchema.default(SMART_ROUTER_PROBE_TTL_MS_DEFAULT),
  smartRouterProbeRefreshIntervalMs: SmartRouterProbeRefreshIntervalMsSchema.default(
    SMART_ROUTER_PROBE_REFRESH_INTERVAL_MS_DEFAULT,
  ),
  smartRouterRouteTtlSeconds: SmartRouterRouteTtlSecondsSchema.default(
    SMART_ROUTER_ROUTE_TTL_SECONDS_DEFAULT,
  ),
  preferSystemModels: z
    .boolean()
    .default(false)
    .describe("Prefer system.ai services over serving endpoints for non-exact model selection."),
  listen: listenAddressSchema({ host: "0.0.0.0", port: 4000 }).describe(
    "Model-gateway listener address.",
  ),
  allowLoopback: z
    .boolean()
    .default(true)
    .describe("Allow unauthenticated requests from a direct loopback connection.")
    .meta({ env: "MODEL_GATEWAY_ALLOW_LOOPBACK" }),
  profile: ModelGatewayProfilesSchema,
  rateLimitFallbackModel: RateLimitFallbackModelsSchema,
  events: z
    .boolean()
    .default(false)
    .describe("Enable the authenticated, memory-only gateway event feed.")
    .meta({ env: "MODEL_GATEWAY_EVENTS", short: false }),
  bodyLimit: z.string().trim().min(1).default("100mb").describe("Maximum JSON request body size."),
  bearerToken: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe("Optional bearer token required by every gateway route.")
    .meta({
      env: "MODEL_GATEWAY_BEARER_TOKEN",
      flag: false,
      helpDefault: false,
    }),
};

export const ModelGatewayOptionsSchema = ModelSelectionOptionsSchema.safeExtend({
  ...ModelGatewayRuntimeOptionsShape,
  rateLimitFallbackRules: RateLimitFallbackRulesSchema,
})
  .refine((options) => options.allowLoopback || options.bearerToken !== undefined, {
    message: "A bearer token is required when loopback access is disabled.",
    path: ["bearerToken"],
  })
  .strict()
  .describe("Model-gateway server configuration.");

export const ModelGatewayCliOptionsSchema = ModelSelectionOptionsSchema.safeExtend({
  ...ModelGatewayRuntimeOptionsShape,
  profile: ModelGatewayCliProfilesSchema,
  smartRouterTimeoutMs: z.coerce
    .number()
    .pipe(SmartRouterTimeoutMsSchema)
    .default(SMART_ROUTER_TIMEOUT_MS_DEFAULT),
  smartRouterContextTokenBudget: z.coerce
    .number()
    .pipe(SmartRouterContextTokenBudgetSchema)
    .default(SMART_ROUTER_CONTEXT_TOKEN_BUDGET_DEFAULT),
  smartRouterProbeTtlMs: z.coerce
    .number()
    .pipe(SmartRouterProbeTtlMsSchema)
    .default(SMART_ROUTER_PROBE_TTL_MS_DEFAULT),
  smartRouterProbeRefreshIntervalMs: z.coerce
    .number()
    .pipe(SmartRouterProbeRefreshIntervalMsSchema)
    .default(SMART_ROUTER_PROBE_REFRESH_INTERVAL_MS_DEFAULT),
  smartRouterRouteTtlSeconds: z.coerce
    .number()
    .pipe(SmartRouterRouteTtlSecondsSchema)
    .default(SMART_ROUTER_ROUTE_TTL_SECONDS_DEFAULT),
  runtimeInfo: z.boolean().default(false).describe("Print runtime implementation metadata."),
  selectModelFrom: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe("Select a Smart Router model from a JSON or text file; use - for standard input."),
  bearerTokenFile: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe("File containing the model-gateway bearer token; created when missing or empty.")
    .meta({ env: "MODEL_GATEWAY_BEARER_TOKEN_FILE", helpDefault: false }),
})
  .refine((options) => options.listen.port > 0, {
    message: "Port must be an integer from 1 through 65535.",
    path: ["listen"],
  })
  .refine((options) => !(options.bearerToken && options.bearerTokenFile), {
    message: "Bearer token and bearer token file are mutually exclusive.",
    path: ["bearerTokenFile"],
  })
  .refine(
    (options) =>
      options.allowLoopback ||
      options.bearerToken !== undefined ||
      options.bearerTokenFile !== undefined,
    {
      message: "A bearer token or bearer token file is required when loopback access is disabled.",
      path: ["bearerTokenFile"],
    },
  )
  .describe("Model-gateway command-line configuration.");

export type ModelGatewayOptions = z.input<typeof ModelGatewayOptionsSchema>;

export type ResolvedModelGatewayOptions = z.output<typeof ModelGatewayOptionsSchema>;

export type ModelGatewayCliOptions = z.output<typeof ModelGatewayCliOptionsSchema>;

export type SmartRouterMode = z.infer<typeof SmartRouterModeSchema>;

/** Defaults parsed from the owning runtime schema. */
export const MODEL_GATEWAY_DEFAULTS = Object.freeze(ModelGatewayOptionsSchema.parse({}));

/** Validate and default model-gateway server options. */
export function resolveModelGatewayOptions(
  options: ModelGatewayOptions = {},
): ResolvedModelGatewayOptions {
  return ModelGatewayOptionsSchema.parse(options);
}

/** Validate and default model-gateway command-line options. */
export function resolveModelGatewayCliOptions(options: unknown): ModelGatewayCliOptions {
  return ModelGatewayCliOptionsSchema.parse(options);
}
