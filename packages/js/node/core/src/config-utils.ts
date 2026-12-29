/**
 * Layered configuration lookup: environment, `.env`, bundle, and `app.yaml`.
 *
 * Every package resolves settings the same way: take the caller's value, else
 * an environment variable, else a default. Local development adds two fallback
 * locations: `.env` files, one App's `resources.apps.<app>.config.env` in
 * `databricks.yml`, and literal env values in `app.yaml` / `app.yml`.
 *
 * {@link values} is LAZY (an `object.Sequence`), so `databricks bundle validate`
 * is only spawned when the environment and `.env` both missed; app YAML is only
 * read after the bundle source also missed.
 * Databricks Secrets are opt-in through `secretScope` or the `"secret"` source.
 * Like other sources, they run in the position selected by the caller.
 *
 * Inside a deployed Databricks App all three file sources are skipped by default
 * ({@link environmentUtils.isDatabricksAppEnv}): the platform has already turned
 * them into real
 * environment variables, there is no bundle to validate, and the `databricks`
 * CLI is not on the image. Boolean environment overrides can force either file
 * source on or off when a tool needs different behavior.
 *
 * Only the single bundle app's `config.env` and literal app YAML `env[].value`
 * entries are consulted. Root bundle `variables` are not: they are authoring
 * inputs for the bundle itself (interpolated into targets, resources, and paths),
 * so treating one as a process setting resolves names the deployed app never sees.
 *
 * This module is the repository-wide owner for layered configuration sources.
 * Reuse it instead of adding local `.env` readers, bundle validation, App YAML
 * parsing, or per-field fallback chains. Field descriptors, environment-name
 * derivation, and text coercion belong to `@dbx-tools/shared-core` options so
 * browser-safe `parseOpts` and {@link resolveOpts} share one policy.
 *
 * Node-only (`child_process`, `fs`, `process`).
 *
 * @module
 */

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { parseEnv } from "node:util";
import type { AuthClient } from "@dbx-tools/auth";
import {
  coerceOptionValue,
  environmentKeys,
  isOptionValuePresent,
  log,
  isDatabricksAppEnv,
  type OptionField,
  optionFields,
  parseRecord,
  isRecord,
  sequence,
  type Sequence,
  toBoolean,
  tokenize,
  trimToEmpty,
  trimToNull,
  parseList,
  memoize,
} from "@dbx-tools/shared-core";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import { cachedRecord, relativePathWithin, statSync } from "./file.ts";
import {
  name as projectName,
  resolveWorkingDirectory,
  root as resolveProjectRoot,
} from "./project-utils.ts";

const logger = log.logger("config");
const configFileCache = new Map<string, string | undefined>();
const AUTH_PACKAGE = "@dbx-tools/auth";
const loadSecretAuth = memoize(async (): Promise<typeof import("@dbx-tools/auth") | undefined> => {
  try {
    // Keep the optional peer external to Vite; load only after core initializes.
    return (await import(/* @vite-ignore */ AUTH_PACKAGE)) as typeof import("@dbx-tools/auth");
  } catch {
    logger.warn(
      `Databricks secret lookup is unavailable; install the optional ${AUTH_PACKAGE} peer`,
    );
    return undefined;
  }
});

type ConfigKey = string | readonly string[];

/** Scalar or list value accepted by an in-memory configuration map. */
export type ConfigMapValue = string | readonly string[] | null | undefined;
/** Immutable string-keyed configuration values used by the `config` source. */
export type ConfigData = Readonly<Record<string, ConfigMapValue>>;

/** Where a value may come from, consulted in the order given. */
export type ConfigSource = "config" | "env" | "dotenv" | "bundle" | "app" | "secret";

/** Source order, namespaces, parsed files, and working directory for value resolution. */
export interface ConfigOptions {
  /**
   * Outermost namespaces tried before each key. Defaults to `DBX_TOOLS`.
   */
  scope?: string | readonly string[];
  /** Capability namespaces inserted after the scope and before each key. */
  prefix?: string | readonly string[];
  /** Constant config maps read by the `config` source. */
  data?: ConfigData | readonly ConfigData[];
  /** Parsed bundle data used instead of loading `databricks.yml`. */
  bundleData?: ConfigFile | Record<string, unknown>;
  /** Auth-resolved Databricks profile passed explicitly to bundle validation. */
  bundleProfile?: string;
  /** Parsed app YAML data used instead of loading `app.yaml`. */
  appData?: ConfigFile | Record<string, unknown>;
  /** Sources in precedence order. Default: `config`, `env`, `dotenv`, `bundle`, `app`, followed by `secret` only when `secretScope` is supplied. Explicit sources are not extended with secrets. */
  sources?: ConfigSource | readonly ConfigSource[];
  /** Databricks secret scope, overriding CONFIG_SECRET_SCOPE and the project-derived scope. Appends secrets to default sources when `sources` is omitted. */
  secretScope?: string;
  /** Directory to resolve `.env` and the bundle from. Default: `process.cwd()`. */
  cwd?: string;
}

/** One resolved value, tagged with the key and source it came from. */
interface ConfigValue {
  key: string;
  source: ConfigSource;
  value: string;
}

/** A config file found on disk, with its parsed contents. */
export interface ConfigFile {
  path: string;
  data: Record<string, unknown>;
}

const DEFAULT_SCOPE = "DBX_TOOLS";
const DEFAULT_SOURCES: readonly ConfigSource[] = ["config", "env", "dotenv", "bundle", "app"];
const BUNDLE_FILE_NAMES = ["databricks.yml", "databricks.yaml"] as const;
const APP_FILE_NAMES = ["app.yaml", "app.yml"] as const;
const DOTENV_FILE_NAME = ".env";
const NODE_ENV_ALTERNATIVES = {
  production: ["prod"],
  development: ["dev"],
} as const satisfies Record<string, readonly string[]>;

/** Boolean environment override for project `.env` reads. */
const CONFIG_DOTENV_KEY = "DBX_TOOLS_CONFIG_DOTENV";

/** Boolean environment override for Databricks bundle reads. */
const CONFIG_BUNDLE_KEY = "DBX_TOOLS_CONFIG_BUNDLE";

/** Boolean environment override for Databricks App YAML reads. */
const CONFIG_APP_KEY = "DBX_TOOLS_CONFIG_APP";

/** Exact process-environment lookup for callers that do not read local config files. */
export const ENV_ONLY = { scope: [] as const, sources: "env" as const };

/** Non-empty literal configuration value with unresolved interpolation rejected. */
const valueSchema = z
  .string()
  .trim()
  .min(1)
  .refine((value: string) => !/\$\{[^}]+\}/.test(value), {
    message: "Interpolated values are not allowed",
  });

/** A named bundle or App resource; concrete resource fields pass through. */
const bundleResourceSchema = z.object({ name: valueSchema.optional() }).passthrough();

/** Databricks bundle application environment entry. */
export const bundleEnvEntrySchema = z.object({
  name: valueSchema.optional(),
  value: z.string().optional(),
  value_from: valueSchema.optional(),
});

/** Databricks bundle application fields used by local configuration resolution. */
const bundleAppSchema = z.object({
  name: valueSchema.optional(),
  config: z.object({ env: z.array(bundleEnvEntrySchema).optional() }).optional(),
  resources: z.array(bundleResourceSchema).optional(),
});

/** Databricks App YAML environment entry. */
const appEnvEntrySchema = z.object({
  name: valueSchema,
  value: z.string().optional(),
  valueFrom: valueSchema.optional(),
});

/** Databricks App YAML fields used by local configuration resolution. */
const appSchema = z.object({
  env: z.array(appEnvEntrySchema).optional(),
  resources: z.array(bundleResourceSchema).optional(),
});

const bundleConfigSchema = z.object({
  resources: z.object({ apps: z.record(z.string(), bundleAppSchema).optional() }).optional(),
});

/** Flatten the single bundle App's `config.env`, resolving resource references. */
function flattenBundleEnv(data: unknown): Record<string, string> {
  const parsed = bundleConfigSchema.safeParse(data);
  if (!parsed.success) return {};
  const apps = Object.values(parsed.data.resources?.apps ?? {});
  if (apps.length !== 1) return {};
  const app = apps[0];
  const resources = new Map(
    (app?.resources ?? [])
      .filter((resource) => resource.name)
      .map((resource) => [resource.name!, resource] as const),
  );
  const result: Record<string, string> = {};
  for (const entry of app?.config?.env ?? []) {
    if (!entry.name) continue;
    const literal = valueSchema.safeParse(entry.value);
    if (literal.success) {
      result[entry.name] = literal.data;
      continue;
    }
    const referenced = entry.value_from
      ? resourceValue(resources.get(entry.value_from))
      : undefined;
    if (referenced) result[entry.name] = referenced;
  }
  return result;
}

/** Flatten `app.yaml` env entries, resolving `valueFrom` resource references. */
function flattenAppEnv(data: unknown): Record<string, string> {
  const parsed = appSchema.safeParse(data);
  if (!parsed.success) return {};
  const resources = new Map(
    (parsed.data.resources ?? [])
      .filter((resource) => resource.name)
      .map((resource) => [resource.name!, resource] as const),
  );
  const result: Record<string, string> = {};
  for (const entry of parsed.data.env ?? []) {
    const literal = valueSchema.safeParse(entry.value);
    if (literal.success) {
      result[entry.name] = literal.data;
      continue;
    }
    const referenced = entry.valueFrom ? resourceValue(resources.get(entry.valueFrom)) : undefined;
    if (referenced) result[entry.name] = referenced;
  }
  return result;
}

function resourceValue(resource: unknown): string | undefined {
  for (const path of [
    ["sql_warehouse", "id"],
    ["genie_space", "space_id"],
    ["postgres", "endpoint"],
    ["postgres", "database"],
    ["postgres", "branch"],
  ] as const) {
    let value = resource;
    for (const part of path) value = isRecord(value) ? value[part] : undefined;
    const parsed = valueSchema.safeParse(value);
    if (parsed.success) return parsed.data;
  }
  return undefined;
}

/** Walk a dot-separated path through parsed bundle data. */
export function getBundlePath(data: Record<string, unknown>, path: string): string | undefined {
  const parts = path.split(".").filter(Boolean);
  if (parts.length === 0) return undefined;
  let current: unknown = data;
  for (let index = 0; index < parts.length; index++) {
    if (!isRecord(current)) return undefined;
    const next = current[parts[index]!];
    if (index === parts.length - 1) {
      const direct = valueSchema.safeParse(next);
      if (direct.success) return direct.data;
      if (isRecord(next)) {
        const nested = valueSchema.safeParse(next.value);
        return nested.success ? nested.data : undefined;
      }
      return undefined;
    }
    current = next;
  }
  return undefined;
}

/** Candidate names in scope, prefix, and input precedence order. */
function keys(
  input: ConfigKey,
  options: Pick<ConfigOptions, "scope" | "prefix"> = {},
): readonly string[] {
  const scopes = sequence(options.scope ?? DEFAULT_SCOPE)
    .map(trimToEmpty)
    .filter(Boolean)
    .distinct()
    .toArray();
  const prefixes =
    options.prefix === undefined
      ? []
      : sequence(options.prefix).map(trimToEmpty).filter(Boolean).distinct().toArray();
  return sequence(input)
    .map(trimToEmpty)
    .filter(Boolean)
    .distinct()
    .flatMap((key) => {
      const prefixed = prefixes.length > 0 ? prefixes.map((prefix) => `${prefix}_${key}`) : [key];
      return [
        ...scopes.flatMap((scope) => prefixed.map((name) => `${scope}_${name}`)),
        ...prefixed,
        key,
      ];
    })
    .distinct()
    .toArray();
}

/**
 * Every value that resolves for `input`, in source-then-key precedence order,
 * as a LAZY sequence: nothing past the first consumed element is read, so
 * `values(key).at(0)` never spawns the Databricks CLI when the environment
 * already answered.
 *
 */
type ConfigLookup = ConfigValue | (() => Promise<ConfigValue | undefined>);

function values(input: ConfigKey, options: ConfigOptions = {}): Sequence<ConfigLookup> {
  const candidates = keys(input, options);
  const sources = configSources(options);
  return sequence({
    *[Symbol.iterator](): Generator<ConfigLookup> {
      if (candidates.length === 0) return;
      for (const source of sources) {
        if (source === "secret") {
          yield* secretValues(candidates, options);
          continue;
        }
        for (const map of read(source, options)) {
          for (const key of candidates) {
            const value = configMapValue(map[key]);
            if (value !== null) yield { key, source, value };
          }
        }
      }
    },
  });
}

function configSources(options: ConfigOptions): readonly ConfigSource[] {
  const sources: ConfigSource[] = [
    ...sequence<ConfigSource>(options.sources ?? DEFAULT_SOURCES).distinct(),
  ];
  if (options.sources === undefined && options.secretScope !== undefined) {
    sources.push("secret");
  }
  if (options.data !== undefined && options.sources !== undefined && !sources.includes("config")) {
    sources.push("config");
  }
  return sources;
}

function configMapValue(value: ConfigMapValue | unknown): string | null {
  if (Array.isArray(value)) {
    for (const entry of value) {
      const resolved = trimToNull(entry);
      if (resolved !== null) return resolved;
    }
    return null;
  }
  return trimToNull(value);
}

/**
 * The first value that resolves for `input`, or `undefined`.
 *
 * @example
 * const domain = config.text(["TUNNEL_PUBLIC_DOMAIN", "PUBLIC_DOMAIN"]);
 */
export function text(input: ConfigKey, options: ConfigOptions = {}): string | undefined {
  const value = values(input, options).at(0);
  if (typeof value === "function") {
    throw new TypeError("The secret source requires textAsync or resolveValueAsync");
  }
  return value?.value;
}

/** First non-empty configuration value, awaiting opt-in secret reads in source order. */
export async function textAsync(
  input: ConfigKey,
  options: ConfigOptions = {},
): Promise<string | undefined> {
  for (const lookup of values(input, options)) {
    const value = typeof lookup === "function" ? await lookup() : lookup;
    if (value !== undefined) return value.value;
  }
  return undefined;
}

/** Resolve a human-friendly name through {@link environmentKeys} and {@link text}. */
export function resolveValue(name: string, options: ConfigOptions = {}): string | undefined {
  return text(environmentKeys(name), options);
}

/** Asynchronous human-friendly key resolution through the same candidate and source rules. */
export function resolveValueAsync(
  name: string,
  options: ConfigOptions = {},
): Promise<string | undefined> {
  return textAsync(environmentKeys(name), options);
}

/** Where a resolved option value came from. */
export type OptSource = ConfigSource | "explicit";

/** One option field value before schema validation, tagged with its origin. */
export interface ResolvedOptField {
  /** Value coerced to the field's input type. */
  readonly value: unknown;
  /** `explicit` for caller-supplied values, otherwise the config source. */
  readonly source: OptSource;
  /** Field key for explicit values, otherwise the matched configuration key. */
  readonly key: string;
}

/**
 * Resolve one field from an explicit value or the first present configuration
 * value, coerced but not validated. Union list fields combine the explicit
 * value with the first configured source. Returns `undefined` when nothing is
 * configured, so the schema default applies.
 */
export function resolveOptField(
  field: OptionField,
  explicit: unknown,
  options: ConfigOptions = {},
): ResolvedOptField | undefined {
  if (field.merge !== "union" && isOptionValuePresent(explicit)) {
    return combineOptField(field, explicit, undefined);
  }
  const lookup = values(field.env, options).at(0);
  if (typeof lookup === "function") {
    throw new TypeError("The secret source requires resolveOptsAsync");
  }
  return combineOptField(field, explicit, lookup);
}

async function resolveOptFieldAsync(
  field: OptionField,
  explicit: unknown,
  options: ConfigOptions,
): Promise<ResolvedOptField | undefined> {
  if (field.merge !== "union" && isOptionValuePresent(explicit)) {
    return combineOptField(field, explicit, undefined);
  }
  for (const lookup of values(field.env, options)) {
    const value = typeof lookup === "function" ? await lookup() : lookup;
    if (value !== undefined) return combineOptField(field, explicit, value);
  }
  return combineOptField(field, explicit, undefined);
}

function combineOptField(
  field: OptionField,
  explicit: unknown,
  sourced: ConfigValue | undefined,
): ResolvedOptField | undefined {
  const supplied = isOptionValuePresent(explicit)
    ? { value: coerceOptionValue(field, explicitValue(explicit)), source: "explicit" as const }
    : undefined;
  const configured = sourced && {
    value: coerceOptionValue(field, sourced.value),
    source: sourced.source,
    key: sourced.key,
  };
  if (field.merge === "union" && supplied && configured) {
    return {
      ...configured,
      value: [...new Set([...listEntries(supplied.value), ...listEntries(configured.value)])],
    };
  }
  if (supplied) return { ...supplied, key: field.key };
  return configured;
}

function listEntries(value: unknown): string[] {
  return parseList(
    Array.isArray(value) ? value.map(String) : typeof value === "string" ? value : "",
  );
}

function explicitValue(value: unknown): unknown {
  return typeof value === "string" ? trimToNull(value) : value;
}

/** Explicit field values accepted by {@link resolveOpts}. */
export type ExplicitOpts<S extends z.ZodObject> = Partial<z.input<S>> | null | undefined;

/**
 * Resolve every field of `schema` from explicit values, then layered
 * configuration, then the schema's own `.default()` or `.catch()`.
 *
 * Environment names come from `.meta({ env })`, or from the field key through
 * `environmentKeys`, and expand through the same scope and prefix rules as
 * {@link text}. Lookups stay lazy per field. Explicit keys outside the schema
 * are ignored. Invalid values throw an error naming the field, key, and
 * source; the value itself is never included.
 *
 * @example
 * const config = configUtils.resolveOpts(SearchConfigSchema, options, configUtils.ENV_ONLY);
 */
export function resolveOpts<S extends z.ZodObject>(
  schema: S,
  explicit?: ExplicitOpts<S>,
  options: ConfigOptions = {},
): z.output<S> {
  const supplied = explicitRecord(explicit);
  const resolved = optionFields(schema).map((field) =>
    resolveOptField(field, supplied[field.key], options),
  );
  return parseResolvedOpts(schema, resolved);
}

/** Asynchronous {@link resolveOpts} that also reads the opt-in secret source. */
export async function resolveOptsAsync<S extends z.ZodObject>(
  schema: S,
  explicit?: ExplicitOpts<S>,
  options: ConfigOptions = {},
): Promise<z.output<S>> {
  const supplied = explicitRecord(explicit);
  const resolved: (ResolvedOptField | undefined)[] = [];
  for (const field of optionFields(schema)) {
    resolved.push(await resolveOptFieldAsync(field, supplied[field.key], options));
  }
  return parseResolvedOpts(schema, resolved);
}

function explicitRecord(explicit: unknown): Readonly<Record<string, unknown>> {
  return isRecord(explicit) ? explicit : {};
}

function parseResolvedOpts<S extends z.ZodObject>(
  schema: S,
  resolved: readonly (ResolvedOptField | undefined)[],
): z.output<S> {
  const fields = optionFields(schema);
  const input: Record<string, unknown> = {};
  fields.forEach((field, index) => {
    const value = resolved[index];
    if (value !== undefined) input[field.key] = value.value;
  });
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data as z.output<S>;
  for (const [index, field] of fields.entries()) {
    const value = resolved[index];
    if (!value) continue;
    const issues = parsed.error.issues.filter((issue) => issue.path[0] === field.key);
    if (!issues.length) continue;
    const origin =
      value.source === "explicit" ? "explicit option" : `${value.key} (${value.source})`;
    const detail = issues.map((issue) => issue.message).join("; ");
    throw new Error(`Invalid ${field.key} from ${origin}: ${detail}`);
  }
  throw parsed.error;
}

/**
 * Normalize and validate a secret scope or key name.
 *
 * @param name - Name to lowercase; the result must contain 1–128 ASCII letters,
 * digits, underscores, periods, or hyphens. Scope names also allow `@`.
 * @param key - Validate a secret key instead of a scope name when true.
 * @returns The lowercase name, or `undefined` when missing or invalid.
 */
function secretIdentifier(name?: string, key = false): string | undefined {
  if (!name) return;
  const normalized = name.toLowerCase();
  const pattern = key ? /^[\w.-]{1,128}$/ : /^[\w.@-]{1,128}$/;
  return pattern.test(normalized) ? normalized : undefined;
}

/**
 * Yield deferred secret lookups so a synchronous or earlier-source lookup
 * never starts an authenticated request. The optional auth peer is imported
 * only when the first secret request is consumed, after core has initialized.
 */
function* secretValues(
  candidates: readonly string[],
  options: ConfigOptions,
): Generator<() => Promise<ConfigValue | undefined>> {
  if (candidates.length === 0) return;
  const configuredScope =
    options.secretScope ??
    text("CONFIG_SECRET_SCOPE", {
      ...options,
      scope: undefined,
      prefix: undefined,
      sources: DEFAULT_SOURCES,
    });
  const scopeName = secretIdentifier(
    configuredScope ?? [...tokenize(projectName(options.cwd))].join("-"),
  );
  if (!scopeName) return;
  let authClient: AuthClient | undefined;
  const visited = new Set<string>();
  for (const key of candidates) {
    // Namespace expansion can produce an overlong key; keep trying bare fallbacks.
    const keyName = secretIdentifier(key, true);
    if (!keyName || visited.has(keyName)) continue;
    visited.add(keyName);
    yield async () => {
      let auth: AuthClient;
      try {
        const authModule = await loadSecretAuth();
        if (!authModule) return undefined;
        auth = authClient ??= await authModule.createAuthClient();
      } catch {
        return undefined;
      }
      const value = await secretValue(auth, scopeName, keyName);
      return value === undefined
        ? undefined
        : { key: `${scopeName}/${keyName}`, source: "secret", value };
    };
  }
}

/** Read one secret, treating unavailable or empty responses as configuration misses. */
async function secretValue(
  client: AuthClient,
  scope: string,
  key: string,
): Promise<string | undefined> {
  let body: string | undefined;
  try {
    const signal = AbortSignal.timeout(30_000);
    const url = new URL("/api/2.0/secrets/get", client.host);
    url.search = new URLSearchParams({ scope, key }).toString();
    const response = await fetch(url, {
      headers: await client.headers({ signal }),
      redirect: "error",
      signal,
    });
    if (response.status === 200) body = await response.text();
  } catch {
    return undefined;
  }
  if (!body) return undefined;
  let encoded: string;
  try {
    encoded = secretValueSchema.parse(JSON.parse(body)).value;
  } catch {
    // Do not expose upstream responses, credentials, or secret-bearing causes.
    throw new Error("Unable to read Databricks configuration secrets");
  }
  try {
    const bytes = Buffer.from(encoded, "base64");
    if (bytes.toString("base64") !== encoded) throw new Error();
    return configMapValue(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) ?? undefined;
  } catch {
    throw new Error("Unable to decode Databricks configuration secret as UTF-8");
  }
}

const secretValueSchema = z
  .object({ value: z.string().describe("Base64-encoded secret bytes.") })
  .describe("Databricks Secrets API value response.");

/**
 * The PRIMARY (fully-scoped) name for `input` - what to print in a log line or an
 * error, so the message names the variable a reader should set. Do not index
 * `keys(...)[0]` for this if `input` may be a bare string.
 *
 * @example
 * logger.warn(`${config.name(JWT_SECRET_ENV)} is not set`);
 */
export function name(
  input: ConfigKey,
  options: Pick<ConfigOptions, "scope" | "prefix"> = {},
): string {
  return keys(input, options)[0] ?? "";
}

/**
 * Safe `.env.<name>` suffixes for a Node environment, exact spelling first.
 * Known long and short names are interchangeable; unknown names pass through.
 */
function nodeEnvNames(nodeEnv: unknown): string[] {
  const name = trimToNull(nodeEnv)?.toLowerCase();
  if (!name || !/^[a-z0-9_-]+$/.test(name)) return [];
  for (const [canonical, alternatives] of Object.entries(NODE_ENV_ALTERNATIVES)) {
    const names: readonly string[] = alternatives;
    if (name === canonical || names.includes(name)) {
      return [...sequence(name, canonical, alternatives).distinct()];
    }
  }
  return [name];
}

/**
 * The Databricks bundle output for `cwd` - `databricks bundle validate --output
 * json` run from the directory holding `databricks.yml`, with the config file's
 * path. A non-zero validation may still return partial JSON with usable App
 * config. `undefined` when bundle reads are disabled, the process is production
 * or a deployed App without an explicit override, there is no bundle, or the
 * CLI produces no JSON.
 *
 * Parsed validation output is cached by bundle path and Databricks profile.
 *
 */
export function bundleFile(cwd?: string | null, profile?: string | null): ConfigFile | undefined {
  const override = toBoolean(process.env[CONFIG_BUNDLE_KEY]);
  if (override === false) return undefined;
  if (
    override === undefined &&
    (process.env.NODE_ENV?.trim().toLowerCase() === "production" || isDatabricksAppEnv())
  ) {
    return undefined;
  }
  const resolved = resolveWorkingDirectory(cwd);
  return loadBundleFile(resolved, trimToNull(profile));
}

/** The parsed `app.yaml` / `app.yml` for `cwd`, when local App config reads are enabled. */
export function appFile(cwd?: string | null): ConfigFile | undefined {
  const enabled = toBoolean(process.env[CONFIG_APP_KEY]) ?? !isDatabricksAppEnv();
  if (!enabled) return undefined;
  return loadAppFile(resolveWorkingDirectory(cwd));
}

/** The single bundle App's resolved environment, when available. */
function bundleEnvironment(options: ConfigOptions): Record<string, string> | undefined {
  const data =
    sourceData(options.bundleData) ?? bundleFile(options.cwd, options.bundleProfile)?.data;
  return data ? flattenBundleEnv(data) : undefined;
}

function appEnvironment(options: ConfigOptions): Record<string, string> | undefined {
  const data = sourceData(options.appData) ?? appFile(options.cwd)?.data;
  return data ? flattenAppEnv(data) : undefined;
}

function sourceData(
  source: ConfigFile | Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  if (!source) return undefined;
  if ("path" in source && typeof source.path === "string" && isRecord(source.data)) {
    return source.data;
  }
  return source as Record<string, unknown>;
}

/** Parsed `.env` for `cwd`, or `{}`; parsed file data is cached by path. */
function dotenv(cwd?: string | null): Record<string, string | undefined> {
  const enabled = toBoolean(process.env[CONFIG_DOTENV_KEY]) ?? !isDatabricksAppEnv();
  if (!enabled) return {};
  const resolved = resolveWorkingDirectory(cwd);
  return loadDotenv(resolved, nodeEnvNames(process.env.NODE_ENV));
}

/** Maps for one source in precedence order. */
function read(
  source: ConfigSource,
  options: ConfigOptions,
): Sequence<Readonly<Record<string, unknown>>> {
  return sequence({
    *[Symbol.iterator](): Generator<Readonly<Record<string, unknown>>> {
      switch (source) {
        case "config": {
          const data = options.data;
          if (Array.isArray(data)) {
            yield* data;
          } else if (data !== undefined) {
            yield data as ConfigData;
          }
          break;
        }
        case "env":
          yield process.env;
          break;
        case "dotenv":
          yield dotenv(options.cwd);
          break;
        case "bundle": {
          const environment = bundleEnvironment(options);
          if (environment) yield environment;
          break;
        }
        case "app": {
          const environment = appEnvironment(options);
          if (environment) yield environment;
          break;
        }
        default:
          throw new TypeError(`Unknown config source: ${source}`);
      }
    },
  });
}

/**
 * Locate `names` from `cwd` outward. `cwd` itself is checked before the
 * discovered project roots so a package-local file wins over the workspace's.
 */
function findConfigFile(cwd: string, names: readonly string[]): string | undefined {
  const start = resolve(cwd);
  const key = JSON.stringify([start, ...names]);
  if (configFileCache.has(key)) return configFileCache.get(key);
  const root = resolveProjectRoot(start);
  const boundary = root && relativePathWithin(root, start) !== undefined ? root : undefined;
  for (let dir = start; ; dir = dirname(dir)) {
    for (const name of names) {
      const path = resolve(dir, name);
      if (statSync(path)?.isFile()) {
        configFileCache.set(key, path);
        return path;
      }
    }
    if (boundary === undefined || dir === boundary) break;
  }
  configFileCache.set(key, undefined);
  return undefined;
}

function loadDotenv(
  cwd: string,
  environments: readonly string[],
): Record<string, string | undefined> {
  const names = [...environments.map((name) => `${DOTENV_FILE_NAME}.${name}`), DOTENV_FILE_NAME];
  const path = findConfigFile(cwd, names);
  if (!path) return {};
  return (
    cachedRecord(JSON.stringify(["dotenv", path]), () => {
      try {
        return parseEnv(readFileSync(path, "utf8"));
      } catch {
        logger.warn("failed to read dotenv file", { path });
        return {};
      }
    }) ?? {}
  );
}

function loadBundleFile(cwd: string, profile: string | null): ConfigFile | undefined {
  const path = findConfigFile(cwd, BUNDLE_FILE_NAMES);
  if (!path) return undefined;
  const data = cachedRecord(JSON.stringify(["bundle", path, profile]), () => {
    const args = [
      "bundle",
      "validate",
      "--output",
      "json",
      ...(profile === null ? [] : ["--profile", profile]),
    ];
    const environment = { ...process.env };
    delete environment.DATABRICKS_CONFIG_PROFILE;
    const result = spawnSync("databricks", args, {
      cwd: resolve(path, ".."),
      env: environment,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    const output = trimToNull(result.stdout);
    const error = trimToNull(result.stderr);
    if (output === null) {
      logger.debug("bundle validate produced no JSON", { path, status: result.status, error });
      return undefined;
    }
    const parsed = parseRecord(output);
    if (!parsed) {
      logger.warn("failed to parse bundle validate output", { path, status: result.status });
      return undefined;
    }
    if (result.status !== 0) {
      logger.debug("using partial bundle output", { path, status: result.status, error });
    }
    return parsed;
  });
  return data === undefined ? undefined : { path, data };
}

function loadAppFile(cwd: string): ConfigFile | undefined {
  const path = findConfigFile(cwd, APP_FILE_NAMES);
  if (!path) return undefined;
  const data = cachedRecord(JSON.stringify(["app", path]), () => {
    try {
      const parsed = parseYaml(readFileSync(path, "utf8"));
      return isRecord(parsed) ? parsed : undefined;
    } catch {
      logger.warn("failed to parse app yaml", { path });
      return undefined;
    }
  });
  return data === undefined ? undefined : { path, data };
}
