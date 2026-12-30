/**
 * Browser-safe model-gateway runtime and CLI configuration.
 *
 * Every tunable is a flat top-level field: its name, description, default and
 * environment metadata are the single source for Commander flags, environment
 * names, generated help, JavaScript callers, and services.
 *
 * @module
 */

import { TierSchema } from "@dbx-tools/dbx-model-catalog/browser";
import {
  DatabricksProfileListSchema,
  durationSchema,
  listenAddressSchema,
  nonNegativeIntSchema,
  positiveIntSchema,
} from "@dbx-tools/shared-core";
import {
  AiDecideSelectionOptionsSchema,
  AiDecideUncertaintyPolicySchema,
} from "@dbx-tools/shared-model";
import { z } from "zod";

import { SMART_ROUTER_NAME } from "./smart-router.ts";
import { virtualModelAliases } from "./virtual-models.ts";

const SECOND_MS = 1_000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export const ModelOptionSchema = z
  .string()
  .trim()
  .min(1)
  .optional()
  .describe("Optional fuzzy or exact model name.");

export const ModelTierOptionSchema = TierSchema.optional().describe(
  "Optional catalog-owned model tier used when selecting a default model.",
);

export const ChatModelTierOptionSchema = TierSchema.optional().describe(
  "Optional catalog-owned chat model tier used when selecting a default model.",
);

export const ModelSelectionOptionsSchema = z
  .object({
    model: ModelOptionSchema,
    modelTier: ModelTierOptionSchema,
  })
  .refine((options) => !(options.model && options.modelTier), {
    message: "Model and model tier are mutually exclusive.",
    path: ["modelTier"],
  })
  .describe("Model selection by name or catalog tier.");

export const ChatModelSelectionOptionsSchema = ModelSelectionOptionsSchema.safeExtend({
  modelTier: ChatModelTierOptionSchema,
}).describe("Chat-model selection by name or catalog tier.");

/** Virtual router availability: advertise when available, require, or disable. */
export const RouterModeSchema = z
  .enum(["auto", "true", "false"])
  .describe(
    "Router mode: auto advertises it only when available, true requires it, and false disables it.",
  );

export type RouterMode = z.infer<typeof RouterModeSchema>;

/** How long an AI Decide routing decision is reused. */
export const AiDecideAffinitySchema = z
  .enum(["session", "turn", "request"])
  .describe(
    "AI Decide reuse: session keeps the model until it is unavailable or upgraded, turn re-decides on each new user message, request decides every time.",
  );

/** One validated fallback chain. */
export const FallbackChainSchema = z
  .object({
    name: z
      .string()
      .regex(/^[a-z][a-z0-9._-]*(?:\/[a-z0-9][a-z0-9._-]*)*$/i)
      .describe("Selectable virtual model name, optionally qualified as provider/name."),
    members: z.array(z.string().trim().min(1)).min(2).describe("Ordered model search names."),
  })
  .strict()
  .describe("Named ordered model fallback chain.");

export type FallbackChain = z.infer<typeof FallbackChainSchema>;

/** One `name:model1,model2` declaration parsed into a chain. */
const FallbackChainDeclarationSchema = z
  .string()
  .trim()
  .min(1)
  .transform((declaration) => {
    const colon = declaration.indexOf(":");
    return colon < 0
      ? { name: declaration, members: [] }
      : {
          name: declaration.slice(0, colon).trim(),
          members: declaration
            .slice(colon + 1)
            .split(",")
            .map((member) => member.trim()),
        };
  })
  .pipe(FallbackChainSchema);

/** Ordered chain declarations with unique names and members. */
export const FallbackChainsSchema = z
  .array(FallbackChainDeclarationSchema)
  .superRefine((chains, context) => {
    const seen = new Set<string>();
    for (const chain of chains) {
      const aliases = virtualModelAliases(chain.name).map((alias) => alias.toLowerCase());
      if (aliases.some((alias) => seen.has(alias))) {
        context.addIssue({
          code: "custom",
          message: `Duplicate virtual model name: ${chain.name}`,
        });
      }
      for (const alias of aliases) seen.add(alias);
      if (
        new Set(chain.members.map((member) => member.toLowerCase())).size !== chain.members.length
      ) {
        context.addIssue({
          code: "custom",
          message: `Duplicate member in virtual model ${chain.name}`,
        });
      }
    }
  })
  .describe("Parsed fallback chains.");

/** Cooldown fields shared by the flat defaults and the programmatic overrides. */
const RateLimitCooldownShape = {
  defaultMs: durationSchema({ max: HOUR_MS }).describe(
    "Cooldown for an unclassified HTTP 429 without an upstream retry hint.",
  ),
  workspaceTokenMs: durationSchema({ max: HOUR_MS }).describe(
    "Cooldown for a recognized Databricks workspace token-window limit without a hint.",
  ),
  minimumMs: durationSchema({ max: HOUR_MS }).describe(
    "Minimum accepted cooldown after resolving local policy and upstream hints.",
  ),
  maximumMs: durationSchema({ max: HOUR_MS }).describe(
    "Maximum accepted cooldown after resolving local policy and upstream hints.",
  ),
  upstreamHints: z
    .enum(["prefer", "ignore"])
    .describe("Prefer Retry-After and retry_after hints, or ignore them in favor of local policy."),
};

/** A partial cooldown policy that can be applied at one fallback scope. */
export const RateLimitCooldownPolicySchema = z
  .object(RateLimitCooldownShape)
  .partial()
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

/** Programmatic cooldown overrides keyed by genuinely dynamic profile and model names. */
export const RateLimitOverridesSchema = z
  .object({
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
  .describe("Programmatic rate-limit cooldown overrides; not exposed as CLI flags.");

export type RateLimitOverrides = z.output<typeof RateLimitOverridesSchema>;

export const ModelGatewayProfilesSchema = DatabricksProfileListSchema.describe(
  "Ordered Databricks profiles used for model discovery, routing and failover.",
);

const { timeoutMs: aiDecideTimeoutMs, maxCandidates: aiDecideMaxCandidates } =
  AiDecideSelectionOptionsSchema.shape;
const { probabilityMargin, confidenceThreshold } = AiDecideUncertaintyPolicySchema.shape;

const ModelGatewayRuntimeOptionsShape = {
  smartRouter: RouterModeSchema.default("auto").describe(
    "Smart Router mode: auto advertises smart-router only when available, true requires it, and false disables it.",
  ),
  smartRouterName: z
    .string()
    .trim()
    .min(1)
    .default(SMART_ROUTER_NAME)
    .describe("Databricks router name sent as route_selector.router_name."),
  smartRouterPolicyVersion: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe("Routing policy version sent in route_selector.config.smart_router when set."),
  smartRouterTimeoutMs: durationSchema({ min: SECOND_MS, max: 2 * MINUTE_MS })
    .default(10 * SECOND_MS)
    .describe("Total milliseconds for one Smart Router selection, retries included."),
  smartRouterRetries: nonNegativeIntSchema
    .max(5)
    .default(2)
    .describe("Retries after an HTTP 429 or 503 from Smart Router."),
  smartRouterRetryAfterMaxMs: durationSchema({ min: 0, max: 5 * MINUTE_MS })
    .default(MINUTE_MS)
    .describe("Longest Smart Router Retry-After honored before a retry."),
  smartRouterMinAttemptMs: durationSchema({ min: 0, max: MINUTE_MS })
    .default(5 * SECOND_MS)
    .describe("Time a Smart Router retry must leave before the deadline, or it is skipped."),
  smartRouterMaxRouteOptions: positiveIntSchema
    .max(50)
    .default(50)
    .describe(
      "Most route options offered to Smart Router, which accepts at most 50 model services; Claude families keep their newest model first.",
    ),
  smartRouterInstructionMaxChars: positiveIntSchema
    .min(256)
    .max(65_536)
    .default(8_192)
    .describe("Characters and UTF-8 bytes kept from the end of the latest user instruction."),
  smartRouterContextTokenBudget: positiveIntSchema
    .min(256)
    .max(32_768)
    .default(4_096)
    .describe("o200k_base token budget for the Smart Router task prompt."),
  smartRouterAcceptEffort: z
    .boolean()
    .default(false)
    .describe("Apply the router's high or max reasoning effort when the request sets none."),
  smartRouterFailOpen: z
    .boolean()
    .default(true)
    .describe("Use the default model when Smart Router fails instead of failing the request."),
  smartRouterPinTtlMs: durationSchema({ min: MINUTE_MS, max: 7 * DAY_MS })
    .default(2 * HOUR_MS)
    .describe("Idle milliseconds a subagent task keeps its Smart Router model."),
  aiDecide: RouterModeSchema.default("auto").describe(
    "AI Decide mode: auto advertises ai-decide-* only when available, true requires it, and false disables it.",
  ),
  aiDecideAffinity: AiDecideAffinitySchema.default("session"),
  aiDecideTimeoutMs,
  aiDecideMaxCandidates,
  aiDecideMaxDecisions: positiveIntSchema
    .max(5)
    .default(2)
    .describe(
      "AI Decide decisions per request, including one fresh decision after alternatives fail.",
    ),
  aiDecideFailOpen: z
    .boolean()
    .default(true)
    .describe("Use the tier's default model when AI Decide fails instead of failing the request."),
  aiDecideProbabilityMargin: probabilityMargin,
  aiDecideConfidenceThreshold: confidenceThreshold,
  aiDecideSessionTtlMs: durationSchema({ min: MINUTE_MS, max: 30 * DAY_MS })
    .default(2 * HOUR_MS)
    .describe("Idle milliseconds an AI Decide session keeps its model and upgrade floor."),
  aiDecideSessionMaxEntries: positiveIntSchema
    .max(1_000_000)
    .optional()
    .describe("Most AI Decide sessions kept in memory; least recently used go first."),
  aiDecideDecisionTtlMs: durationSchema({ min: MINUTE_MS, max: 30 * DAY_MS })
    .default(DAY_MS)
    .describe("Milliseconds an AI Decide decision record, with its presented context, is kept."),
  aiDecideDecisionMaxEntries: positiveIntSchema
    .max(1_000_000)
    .optional()
    .describe("Most AI Decide decision records kept in memory; least recently used go first."),
  aiDecideDecisionsPerSession: positiveIntSchema
    .max(1_000)
    .default(50)
    .describe("Most recent AI Decide decisions kept for one session."),
  routerProbeTtlMs: durationSchema({ min: SECOND_MS, max: HOUR_MS })
    .default(5 * MINUTE_MS)
    .describe("Milliseconds a successful router availability probe stays valid."),
  routerProbeRefreshMs: durationSchema({ min: MINUTE_MS, max: DAY_MS })
    .default(HOUR_MS)
    .describe("Milliseconds between background refreshes of cached router probes."),
  routerProbeNegativeTtlMs: durationSchema({ min: SECOND_MS, max: 10 * MINUTE_MS })
    .default(30 * SECOND_MS)
    .describe("Milliseconds a failed router availability probe stays cached."),
  retryMax: nonNegativeIntSchema
    .max(10)
    .default(3)
    .describe("Retries per request after the first attempt, failovers included."),
  retryBudgetMs: durationSchema({ min: 0, max: 5 * MINUTE_MS })
    .default(30 * SECOND_MS)
    .describe("Total recovery milliseconds per request, measured from the first failure."),
  retrySameModelWaitMs: durationSchema({ min: 0, max: 2 * MINUTE_MS })
    .default(15 * SECOND_MS)
    .describe("Longest upstream retry hint waited out on the same model before failing over."),
  retrySameModelWaits: nonNegativeIntSchema
    .max(5)
    .default(2)
    .describe("Same-model waits per request; they keep the prompt cache."),
  retryPoolWaits: nonNegativeIntSchema
    .max(3)
    .default(1)
    .describe("Waits per request when every candidate is cooling down."),
  retryBackoffMs: durationSchema({ min: 0, max: MINUTE_MS })
    .default(SECOND_MS)
    .describe("First local backoff when a retryable failure has no upstream hint; it doubles."),
  retryBackoffMaxMs: durationSchema({ min: 0, max: 5 * MINUTE_MS })
    .default(5 * SECOND_MS)
    .describe("Longest local backoff when a retryable failure has no upstream hint."),
  failureCooldownMs: durationSchema({ min: SECOND_MS, max: HOUR_MS })
    .default(MINUTE_MS)
    .describe("Milliseconds a model that failed with a non-429 availability error is skipped."),
  profileFailureCooldownMs: durationSchema({ min: SECOND_MS, max: 10 * MINUTE_MS })
    .default(30 * SECOND_MS)
    .describe("Milliseconds a profile whose credential or connection failed is skipped."),
  failoverProfiles: z
    .boolean()
    .default(true)
    .describe("Try later configured profiles for the same model after a failure."),
  failoverModels: z
    .boolean()
    .default(true)
    .describe(
      "Try later candidates (chain members or AI Decide alternatives) after a model fails.",
    ),
  skipCooling: z
    .boolean()
    .default(true)
    .describe("Skip cooling targets instead of waiting before trying the next candidate."),
  rateLimitCooldownMs: RateLimitCooldownShape.defaultMs.default(15 * SECOND_MS),
  rateLimitWorkspaceTokenCooldownMs: RateLimitCooldownShape.workspaceTokenMs.default(MINUTE_MS),
  rateLimitMinCooldownMs: RateLimitCooldownShape.minimumMs.default(0),
  rateLimitMaxCooldownMs: RateLimitCooldownShape.maximumMs.default(HOUR_MS),
  rateLimitUpstreamHints: RateLimitCooldownShape.upstreamHints.default("prefer"),
  preferSystemModels: z
    .boolean()
    .default(false)
    .describe("Prefer system.ai services over serving endpoints for non-exact model selection."),
  listen: listenAddressSchema({ host: "0.0.0.0", port: 4000 }).describe(
    "Model-gateway listener address.",
  ),
  allowLoopback: z
    .boolean()
    .default(false)
    .describe("Allow unauthenticated requests from a direct loopback connection.")
    .meta({ env: "MODEL_GATEWAY_ALLOW_LOOPBACK" }),
  profile: ModelGatewayProfilesSchema,
  fallbackChain: z
    .array(z.string().trim().min(1))
    .superRefine((declarations, context) => {
      const parsed = FallbackChainsSchema.safeParse(declarations);
      for (const issue of parsed.error?.issues ?? []) {
        context.addIssue({ code: "custom", message: issue.message, path: issue.path });
      }
    })
    .optional()
    .describe(
      "Repeat as name:model1,model2 to expose ordered fallback chains; names accept provider/name and preserve explicit providers in discovery.",
    )
    .meta({ env: "MODEL_GATEWAY_FALLBACK_CHAIN", short: false }),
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
    .describe("Bearer token required by every gateway route.")
    .meta({
      env: "MODEL_GATEWAY_BEARER_TOKEN",
      flag: false,
      helpDefault: false,
    }),
};

export const ModelGatewayOptionsSchema = ModelSelectionOptionsSchema.safeExtend({
  ...ModelGatewayRuntimeOptionsShape,
  rateLimitOverrides: RateLimitOverridesSchema,
})
  .strict()
  .describe("Model-gateway server configuration.");

export const ModelGatewayCliOptionsSchema = ModelSelectionOptionsSchema.safeExtend({
  ...ModelGatewayRuntimeOptionsShape,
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
    .describe(
      "File containing the model-gateway bearer token; created when missing or empty. Uses ~/.dbx-tools/model-gateway/token when no token source is set.",
    )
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
  .describe("Model-gateway command-line configuration.");

export type ModelGatewayOptions = z.input<typeof ModelGatewayOptionsSchema>;

export type ResolvedModelGatewayOptions = z.output<typeof ModelGatewayOptionsSchema>;

export type ModelGatewayCliOptions = z.output<typeof ModelGatewayCliOptionsSchema>;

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

/** Resolve flat defaults, then profile, model, and exact-target overrides, in precedence order. */
export function resolveRateLimitCooldownPolicy(
  options: Pick<
    ResolvedModelGatewayOptions,
    | "rateLimitCooldownMs"
    | "rateLimitWorkspaceTokenCooldownMs"
    | "rateLimitMinCooldownMs"
    | "rateLimitMaxCooldownMs"
    | "rateLimitUpstreamHints"
    | "rateLimitOverrides"
  >,
  resolvedModel: string,
  memberQuery: string = resolvedModel,
  profile?: string,
): Required<RateLimitCooldownPolicy> {
  const profileName = profile ?? "default";
  const { profiles, models, targets } = options.rateLimitOverrides;
  const target = [...targets]
    .reverse()
    .find(
      (candidate) =>
        candidate.profile === profileName &&
        (candidate.model === resolvedModel || candidate.model === memberQuery),
    );
  const resolved = {
    defaultMs: options.rateLimitCooldownMs,
    workspaceTokenMs: options.rateLimitWorkspaceTokenCooldownMs,
    minimumMs: options.rateLimitMinCooldownMs,
    maximumMs: options.rateLimitMaxCooldownMs,
    upstreamHints: options.rateLimitUpstreamHints,
    ...profiles[profileName],
    ...(models[resolvedModel] ?? models[memberQuery]),
    ...target?.cooldown,
  };
  if (resolved.minimumMs > resolved.maximumMs) {
    throw new RangeError(
      `Resolved cooldown minimumMs exceeds maximumMs for ${resolvedModel} on ${profileName}`,
    );
  }
  return resolved;
}
