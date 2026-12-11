/**
 * Configuration for the web-search plugin: the typed
 * {@link WebSearchPluginConfig} (the plugin's slice of AppKit config), the
 * JSON Schema the manifest publishes for it, and {@link resolveWebSearchConfig}
 * which layers that config over environment defaults into the concrete
 * {@link ResolvedWebSearchConfig} the runtime + tools read.
 *
 * `web_search` runs on the Databricks Model Serving native web-search tool
 * (see `provider.ts` / `search.ts`), so the key knob is which web-search-
 * capable model to use. It resolves independently of the calling agent's chat
 * model: `model` (a name, loose name, or capability class) is fuzzy-matched
 * against the workspace catalogue, and when nothing is pinned the
 * {@link WebSearchPluginConfig.modelFallbacks} order (Gemini, then GPT, then a
 * repo floor) picks the first web-search-capable endpoint that exists.
 *
 * Which endpoint id is used follows the standard precedence - explicit plugin
 * config, then environment, then a default - with two environment sources:
 *
 *   1. `model` in plugin config;
 *   2. `WEB_SEARCH_MODEL`, the dedicated override, so a deployment can point
 *      web search at a different endpoint than the agent's chat model;
 *   3. `DATABRICKS_SERVING_ENDPOINT_NAME`, AppKit's standard name for a
 *      Model Serving binding, honored so the resource declared in the manifest
 *      wires this plugin up like any other. Because that binding is shared
 *      with whatever else the app serves, it is treated as a preference: an
 *      endpoint that cannot run the native web-search tool is skipped in
 *      favor of {@link WebSearchPluginConfig.modelFallbacks} rather than
 *      failing the call. A pin from (1) or (2) is explicit and DOES fail;
 *   4. otherwise the fallback order, resolved against the live catalogue.
 *
 * Which model wins is decided lazily, at call time, against the live
 * catalogue. Resolution here is eager about everything else and fails loudly
 * on a contradiction: an unparseable `WEB_SEARCH_TOOLS`, an unknown
 * {@link UrlPolicyMode}, or a URL policy that disagrees with the allow-list it
 * was given.
 *
 * Env fallbacks: `WEB_SEARCH_MODEL`, `DATABRICKS_SERVING_ENDPOINT_NAME`,
 * `WEB_SEARCH_MODEL_FALLBACKS`, `WEB_SEARCH_TOOLS` (JSON),
 * `WEB_SEARCH_URL_POLICY`, `WEB_SEARCH_ALLOWED_URLS`,
 * `WEB_SEARCH_MAX_CITATIONS`, `WEB_SEARCH_FETCH_MAX_LENGTH`,
 * `WEB_SEARCH_TIMEOUT_MS`, `WEB_SEARCH_SCRAPE_FALLBACK`, `WEB_SEARCH_FUZZY`,
 * `WEB_SEARCH_FUZZY_THRESHOLD`.
 *
 * @module
 */

import {
  ConfigurationError,
  type BasePluginConfig,
  type WorkspaceClient,
} from "@databricks/appkit";
import { configUtils } from "@dbx-tools/core";
import { DEFAULT_FUZZY_THRESHOLD } from "@dbx-tools/model";
import {
  optionFields,
  parseList,
  parseRecord,
  positiveIntSchema,
  positiveNumberSchema,
} from "@dbx-tools/shared-core";
import type { JSONSchema7 } from "json-schema";
import { z } from "zod";
import { parseAllowedUrls, toUrlAllowList, type UrlAllowList } from "./allowlist.ts";

const ApprovalPatternsSchema = z
  .array(z.string().describe("URL glob or hostname pattern."))
  .readonly()
  .describe("URL patterns whose matching calls require approval.");

export const ApprovalGateSchema = z
  .union([z.boolean(), z.string(), ApprovalPatternsSchema])
  .describe("Require approval for every call, no calls, or calls matching URL patterns.");

export type ApprovalGate = z.output<typeof ApprovalGateSchema>;

export const ApprovalPolicySchema = z
  .discriminatedUnion("mode", [
    z.object({ mode: z.literal("none").describe("Run calls without approval.") }),
    z.object({ mode: z.literal("always").describe("Require approval for every call.") }),
    z.object({
      mode: z.literal("urls").describe("Require approval for matching URLs."),
      patterns: ApprovalPatternsSchema,
    }),
  ])
  .describe("Explicit approval policy; URL mode requires its pattern list.");

export type ApprovalPolicy = z.output<typeof ApprovalPolicySchema>;

const ApprovalSchema = z
  .union([ApprovalGateSchema, ApprovalPolicySchema])
  .describe("Approval gate shorthand or an explicit mode policy.");

export const UrlPolicyModeSchema = z
  .enum(["unrestricted", "allowlist"])
  .describe("Permit public URLs generally or only configured URL patterns.");

export type UrlPolicyMode = z.infer<typeof UrlPolicyModeSchema>;

/** Dedicated override for the web-search endpoint id. */
export const MODEL_ENV = "WEB_SEARCH_MODEL";

/** AppKit's standard environment name for a Model Serving endpoint binding. */
export const SERVING_ENDPOINT_ENV = "DATABRICKS_SERVING_ENDPOINT_NAME";

/** Where the pinned web-search endpoint id came from, or `"none"` when unpinned. */
export type ModelSource = "config" | typeof MODEL_ENV | typeof SERVING_ENDPOINT_ENV | "none";

/**
 * Default web-search family preference, tried in order when no model is
 * pinned. Each query selects the highest-ranked deployed model in that family
 * after model-owned web-search capability filtering.
 */
export const DEFAULT_MODEL_FALLBACKS: readonly string[] = ["gemini", "gpt"];

/** Default cap on the number of citations returned from a single search. */
export const DEFAULT_MAX_CITATIONS = 10;

/** Default cap on characters returned from a single `web_fetch`. */
export const DEFAULT_FETCH_MAX_LENGTH = 50_000;

/** Default per-request network timeout (ms) for search + fetch. */
export const DEFAULT_TIMEOUT_MS = 60_000;

const NO_ENV = { env: [] as string[] };

export const WebSearchPluginOptionsSchema = z
  .object({
    model: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        "Web-search endpoint or family. Env: WEB_SEARCH_MODEL, then DATABRICKS_SERVING_ENDPOINT_NAME.",
      )
      .meta({ env: [MODEL_ENV, SERVING_ENDPOINT_ENV] }),
    modelFallbacks: z
      .union([z.string(), z.array(z.string())])
      .optional()
      .describe(
        "Ordered model candidates, as a list or comma/space-separated string. Env: WEB_SEARCH_MODEL_FALLBACKS; default Gemini then GPT.",
      )
      .meta({ env: "WEB_SEARCH_MODEL_FALLBACKS" }),
    webSearchTools: z
      .record(z.string(), z.unknown())
      .optional()
      .describe(
        "Provider request-fragment overrides, merged over WEB_SEARCH_TOOLS (JSON) per family.",
      )
      .meta(NO_ENV),
    modelFuzzyMatch: z
      .boolean()
      .default(true)
      .describe("Fuzzy-match model names. Env: WEB_SEARCH_FUZZY.")
      .meta({ env: "WEB_SEARCH_FUZZY" }),
    modelFuzzyThreshold: positiveNumberSchema
      .max(1)
      .default(DEFAULT_FUZZY_THRESHOLD)
      .describe("Positive Fuse.js threshold up to 1. Env: WEB_SEARCH_FUZZY_THRESHOLD.")
      .meta({ env: "WEB_SEARCH_FUZZY_THRESHOLD" }),
    maxCitations: positiveIntSchema
      .default(DEFAULT_MAX_CITATIONS)
      .describe("Positive citation cap. Env: WEB_SEARCH_MAX_CITATIONS.")
      .meta({ env: "WEB_SEARCH_MAX_CITATIONS" }),
    fetchMaxLength: positiveIntSchema
      .default(DEFAULT_FETCH_MAX_LENGTH)
      .describe("Positive web-fetch character cap. Env: WEB_SEARCH_FETCH_MAX_LENGTH.")
      .meta({ env: "WEB_SEARCH_FETCH_MAX_LENGTH" }),
    timeoutMs: positiveIntSchema
      .default(DEFAULT_TIMEOUT_MS)
      .describe("Positive network timeout in milliseconds. Env: WEB_SEARCH_TIMEOUT_MS.")
      .meta({ env: "WEB_SEARCH_TIMEOUT_MS" }),
    scrapeFallback: z
      .boolean()
      .default(true)
      .describe(
        "Scrape DuckDuckGo if no native web-search model exists. Env: WEB_SEARCH_SCRAPE_FALLBACK.",
      )
      .meta({ env: "WEB_SEARCH_SCRAPE_FALLBACK" }),
    urlPolicy: UrlPolicyModeSchema.optional()
      .describe(
        "URL policy. Env: WEB_SEARCH_URL_POLICY; default allowlist when patterns are configured, otherwise unrestricted.",
      )
      .meta({ env: "WEB_SEARCH_URL_POLICY" }),
    allowedUrls: z
      .union([z.string(), z.array(z.string())])
      .optional()
      .describe(
        "URL globs or hosts, as a list or comma/space-separated string. Env: WEB_SEARCH_ALLOWED_URLS; empty means unrestricted.",
      )
      .meta({ env: "WEB_SEARCH_ALLOWED_URLS" }),
    approval: ApprovalSchema.optional()
      .describe("Approval policy shared by both tools unless overridden per tool. Default none.")
      .meta(NO_ENV),
  })
  .strip()
  .describe("Serialized web-search plugin options; unrelated AppKit configuration is ignored.");

export type WebSearchPluginOptions = z.input<typeof WebSearchPluginOptionsSchema>;

type ParsedWebSearchOptions = z.output<typeof WebSearchPluginOptionsSchema>;

/** AppKit base settings plus schema-owned web-search options. */
export type WebSearchPluginConfig = BasePluginConfig &
  WebSearchPluginOptions & {
    /** Explicit operator-owned client for model catalogue and web-search inference. */
    modelWorkspaceClient?: WorkspaceClient;
  };

/** Concrete, validated config the runtime + tools read. */
export type ResolvedWebSearchConfig = Readonly<
  Pick<ParsedWebSearchOptions, "model" | "maxCitations" | "fetchMaxLength" | "timeoutMs"> &
    Required<Pick<ParsedWebSearchOptions, "webSearchTools" | "scrapeFallback" | "urlPolicy">> & {
      /** Where `model` came from, which decides whether an unsupported pin is fatal. */
      modelSource: ModelSource;
      /** Ordered fallback model candidates. */
      modelFallbacks: readonly string[];
      /** Whether to fuzzy-match loose model names. */
      fuzzy: ParsedWebSearchOptions["modelFuzzyMatch"];
      /** Fuse.js fuzzy threshold. */
      fuzzyThreshold: ParsedWebSearchOptions["modelFuzzyThreshold"];
      /** Compiled allow-list (permit-all under the `unrestricted` policy). */
      allowList: UrlAllowList;
      /** Default per-tool approval policy. */
      approval: ApprovalPolicy;
    }
>;

/** JSON Schema published on the manifest's `config.schema`. */
export const WEB_SEARCH_CONFIG_SCHEMA = z.toJSONSchema(WebSearchPluginOptionsSchema, {
  target: "draft-7",
  io: "input",
}) as JSONSchema7;

/**
 * Parse the `WEB_SEARCH_TOOLS` env var (JSON object), else `{}`. A value that
 * is set but not a JSON object is a deployment mistake that would otherwise
 * silently leave the built-in tool specs in place, so it throws.
 */
function parseToolsEnv(): Record<string, unknown> {
  const raw = configUtils.text("WEB_SEARCH_TOOLS", configUtils.ENV_ONLY);
  if (raw === undefined) return {};
  const parsed = parseRecord(raw);
  if (!parsed) {
    throw new ConfigurationError(
      "WEB_SEARCH_TOOLS must be a JSON object mapping a provider family to its request fragment",
      { context: { envVar: "WEB_SEARCH_TOOLS" } },
    );
  }
  return parsed;
}

const MODEL_FIELD = optionFields(WebSearchPluginOptionsSchema).find(
  (field) => field.key === "model",
)!;

/** Record which source supplied the pinned endpoint id. */
function modelSource(input: WebSearchPluginConfig): ModelSource {
  const pin = configUtils.resolveOptField(MODEL_FIELD, input.model, configUtils.ENV_ONLY);
  if (pin === undefined) return "none";
  return pin.source === "explicit" ? "config" : (pin.key as ModelSource);
}

/**
 * Resolve the named {@link UrlPolicyMode}, failing on a stated mode that
 * contradicts the allow-list entries it was given.
 */
function resolveUrlPolicy(
  raw: UrlPolicyMode | undefined,
  patterns: readonly string[],
): UrlPolicyMode {
  if (raw === undefined) return patterns.length > 0 ? "allowlist" : "unrestricted";
  if (raw === "allowlist" && patterns.length === 0) {
    throw new ConfigurationError(
      'urlPolicy "allowlist" needs at least one entry in allowedUrls (env: WEB_SEARCH_ALLOWED_URLS)',
      { context: { field: "allowedUrls", envVar: "WEB_SEARCH_ALLOWED_URLS" } },
    );
  }
  if (raw === "unrestricted" && patterns.length > 0) {
    throw new ConfigurationError(
      'urlPolicy "unrestricted" cannot be combined with allowedUrls entries; drop the entries or set urlPolicy to "allowlist"',
      { context: { field: "allowedUrls", envVar: "WEB_SEARCH_ALLOWED_URLS" } },
    );
  }
  return raw;
}

/**
 * Normalize any accepted approval spelling into an {@link ApprovalPolicy}.
 * A pattern gate with no usable patterns collapses to `"none"` rather than
 * gating everything, so a blank env var can never wedge the tools behind an
 * approval nobody configured.
 */
export function toApprovalPolicy(gate: ApprovalGate | ApprovalPolicy | undefined): ApprovalPolicy {
  const parsed = ApprovalSchema.optional().parse(gate);
  if (parsed === undefined || parsed === false) return { mode: "none" };
  if (parsed === true) return { mode: "always" };
  if (typeof parsed === "object" && !Array.isArray(parsed) && "mode" in parsed) {
    if (parsed.mode !== "urls") return { mode: parsed.mode };
    const patterns = parseAllowedUrls([...parsed.patterns]);
    return patterns.length ? { mode: "urls", patterns } : { mode: "none" };
  }
  const patterns = parseAllowedUrls(typeof parsed === "string" ? parsed : [...parsed]);
  return patterns.length ? { mode: "urls", patterns } : { mode: "none" };
}

/**
 * Resolve plugin config over environment defaults into the concrete
 * {@link ResolvedWebSearchConfig}. Which model is used stays lazy - it is
 * picked at call time against the live catalogue - but everything else is
 * settled here. An invalid configured value, including an unknown URL
 * policy, throws an error naming the field and its source; an unparseable
 * `WEB_SEARCH_TOOLS` or a policy that disagrees with its allow-list throws a
 * {@link ConfigurationError} naming the field and the environment variable.
 */
export function resolveWebSearchConfig(input: WebSearchPluginConfig = {}): ResolvedWebSearchConfig {
  const config = configUtils.resolveOpts(WebSearchPluginOptionsSchema, input, configUtils.ENV_ONLY);
  const patterns = parseAllowedUrls(config.allowedUrls);
  const urlPolicy = resolveUrlPolicy(config.urlPolicy, patterns);
  const fallbacks = parseList(config.modelFallbacks);
  return {
    ...(config.model ? { model: config.model } : {}),
    modelSource: modelSource(input),
    modelFallbacks: fallbacks.length > 0 ? fallbacks : DEFAULT_MODEL_FALLBACKS,
    webSearchTools: { ...parseToolsEnv(), ...(config.webSearchTools ?? {}) },
    fuzzy: config.modelFuzzyMatch,
    fuzzyThreshold: config.modelFuzzyThreshold,
    maxCitations: config.maxCitations,
    fetchMaxLength: config.fetchMaxLength,
    timeoutMs: config.timeoutMs,
    scrapeFallback: config.scrapeFallback,
    urlPolicy,
    allowList: toUrlAllowList(urlPolicy === "allowlist" ? patterns : []),
    approval: toApprovalPolicy(config.approval),
  };
}

/**
 * Resolve an approval gate against a set of candidate URLs into a concrete
 * boolean: `"none"` / `"always"` pass straight through; a `"urls"` policy
 * gates when ANY candidate matches. Empty candidates with a pattern gate
 * never match (nothing to approve). Reuses the allow-list matcher so approval
 * globs read exactly like allow-list globs.
 */
export function approvalMatches(
  gate: ApprovalGate | ApprovalPolicy,
  urls: readonly string[],
): boolean {
  const policy = toApprovalPolicy(gate);
  if (policy.mode === "none") return false;
  if (policy.mode === "always") return true;
  const list = toUrlAllowList(policy.patterns);
  return urls.some((url) => list.allows(url));
}
