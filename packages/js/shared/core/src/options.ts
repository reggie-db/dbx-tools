/**
 * Browser-safe option primitives shared across dbx-tools packages.
 *
 * @module
 */

import { z } from "zod";
import { isLoopbackHost, MAX_TCP_PORT, urlBuilder } from "./net.ts";
import { isRecord, sequence, toBoolean, toDuration, toNumber } from "./object.ts";
import { parseList, tokenize, toSlug, trimToNull } from "./string-utils.ts";

const environmentName = <T extends string>(name: T, description: string) =>
  z.literal(name).default(name).describe(description);

/** Cloud provider hosting a Databricks workspace or service. */
export enum CloudProvider {
  Aws = "aws",
  Azure = "azure",
  Gcp = "gcp",
}

export const DatabricksEnvironmentNamesSchema = z
  .object({
    profile: environmentName("DATABRICKS_CONFIG_PROFILE", "Databricks CLI profile environment."),
    host: environmentName("DATABRICKS_HOST", "Databricks host environment."),
    accountId: environmentName("DATABRICKS_ACCOUNT_ID", "Databricks account ID environment."),
    workspaceId: environmentName("DATABRICKS_WORKSPACE_ID", "Databricks workspace ID environment."),
    configFile: environmentName(
      "DATABRICKS_CONFIG_FILE",
      "Databricks CLI config file environment.",
    ),
    clientId: environmentName("DATABRICKS_CLIENT_ID", "Databricks OAuth client ID environment."),
    clientSecret: environmentName(
      "DATABRICKS_CLIENT_SECRET",
      "Databricks OAuth client secret environment.",
    ),
    accessToken: environmentName("DATABRICKS_TOKEN", "Databricks access token environment."),
    groupId: environmentName("DATABRICKS_GROUP_ID", "Databricks group ID environment."),
    authType: environmentName("DATABRICKS_AUTH_TYPE", "Databricks auth type environment."),
    appName: environmentName("DATABRICKS_APP_NAME", "Databricks App name environment."),
    appPort: environmentName("DATABRICKS_APP_PORT", "Databricks App port environment."),
    lakebaseEndpoint: environmentName("LAKEBASE_ENDPOINT", "Lakebase endpoint environment."),
  })
  .strict()
  .describe("Canonical Databricks CLI, SDK, Apps, and Lakebase environment names.");

export type DatabricksEnvironmentNames = z.output<typeof DatabricksEnvironmentNamesSchema>;

/** Canonical Databricks environment names derived from the owning schema. */
export const databricksEnvironmentNames = Object.freeze(DatabricksEnvironmentNamesSchema.parse({}));

export const PostgresEnvironmentNamesSchema = z
  .object({
    postgresRole: environmentName(
      "DBX_TOOLS_POSTGRES_ROLE",
      "PostgreSQL assumed-role environment.",
    ),
  })
  .strict()
  .describe("Canonical dbx-tools PostgreSQL environment names.");

export type PostgresEnvironmentNames = z.output<typeof PostgresEnvironmentNamesSchema>;

/** Canonical PostgreSQL environment names derived from the owning schema. */
export const postgresEnvironmentNames = Object.freeze(PostgresEnvironmentNamesSchema.parse({}));

export const postgresRoleSchema = z
  .string()
  .trim()
  .min(1)
  .regex(
    /^[A-Za-z0-9._@+-]{1,255}$/,
    "PostgreSQL role must contain only letters, numbers, dot, underscore, at, plus, or hyphen.",
  )
  .describe("PostgreSQL role assumed after authentication.");

export const PostgresOptionsSchema = z
  .object({
    postgresRole: postgresRoleSchema
      .optional()
      .describe("PostgreSQL role assumed after authentication.")
      .meta({ env: postgresEnvironmentNames.postgresRole }),
  })
  .strict()
  .describe("Shared PostgreSQL session options.");

export const PostgresConfigOptionsSchema = PostgresOptionsSchema.safeExtend({
  postgresRole: PostgresOptionsSchema.shape.postgresRole.meta({ env: "POSTGRES_ROLE" }),
}).describe("PostgreSQL options resolved through scoped configuration.");

export type PostgresOptions = z.input<typeof PostgresOptionsSchema>;

export const tcpPortSchema = z.coerce
  .number<number>()
  .int()
  .min(1)
  .max(MAX_TCP_PORT)
  .describe("TCP port from 1 through 65535.");

export const tcpPortOrZeroSchema = z.coerce
  .number<number>()
  .int()
  .min(0)
  .max(MAX_TCP_PORT)
  .describe("TCP port from 0 through 65535, where zero requests automatic allocation.");

export const normalizedUrlSchema = z
  .string()
  .trim()
  .min(1)
  .refine((value) => urlBuilder(value) !== undefined, {
    message: "Expected a valid URL or host.",
  })
  .overwrite(normalizeUrl)
  .describe("URL normalized through the shared URL builder.");

/** Non-empty text with surrounding whitespace removed. */
export const trimmedTextSchema = z.string().trim().min(1).describe("Non-empty trimmed text.");

/** Optional {@link trimmedTextSchema} documented with a field description. */
export function optionalTrimmedText(description: string) {
  return trimmedTextSchema.optional().describe(description);
}

/** Positive integer, coerced from numeric text. */
export const positiveIntSchema = z.coerce
  .number<number>()
  .int()
  .positive()
  .describe("Positive integer.");

/** Zero or a positive integer, coerced from numeric text. */
export const nonNegativeIntSchema = z.coerce
  .number<number>()
  .int()
  .nonnegative()
  .describe("Non-negative integer.");

/** Inclusive millisecond bounds for {@link durationSchema}. */
export interface DurationBounds {
  readonly min?: number;
  readonly max?: number;
}

/**
 * Duration in integer milliseconds. A bare number or numeric text is already
 * milliseconds; shorthand such as `1s`, `5m` or `2h 30m` is converted by
 * {@link toDuration}, the single parser for every option that holds a length of time.
 */
export function durationSchema({ min = 0, max = Number.MAX_SAFE_INTEGER }: DurationBounds = {}) {
  return z
    .preprocess(
      (value) =>
        typeof value === "string" ? (toDuration(value, { parseDate: false }) ?? value) : value,
      z.number().int().min(min).max(max),
    )
    .describe("Duration in milliseconds, or shorthand such as 30s, 5m or 2h.");
}

/** Positive finite number, coerced from numeric text. */
export const positiveNumberSchema = z.coerce
  .number<number>()
  .positive()
  .describe("Positive number.");

function databricksOption<T extends z.ZodType>(
  schema: T,
  description: string,
  env: string,
  flag = false,
) {
  return schema.optional().describe(description).meta({ env, flag, helpDefault: false });
}

export const DatabricksOptionsSchema = z
  .object({
    profile: databricksOption(
      trimmedTextSchema,
      "Databricks CLI profile.",
      databricksEnvironmentNames.profile,
      true,
    ),
    host: databricksOption(
      normalizedUrlSchema,
      "Databricks host.",
      databricksEnvironmentNames.host,
    ),
    accountId: databricksOption(
      trimmedTextSchema,
      "Databricks account ID.",
      databricksEnvironmentNames.accountId,
    ),
    workspaceId: databricksOption(
      trimmedTextSchema,
      "Databricks workspace ID.",
      databricksEnvironmentNames.workspaceId,
    ),
    configFile: databricksOption(
      trimmedTextSchema,
      "Databricks CLI config file.",
      databricksEnvironmentNames.configFile,
    ),
    clientId: databricksOption(
      trimmedTextSchema,
      "Databricks OAuth client ID.",
      databricksEnvironmentNames.clientId,
    ),
    clientSecret: databricksOption(
      trimmedTextSchema,
      "Databricks OAuth client secret.",
      databricksEnvironmentNames.clientSecret,
    ),
    accessToken: databricksOption(
      trimmedTextSchema,
      "Databricks access token.",
      databricksEnvironmentNames.accessToken,
    ),
    groupId: databricksOption(
      trimmedTextSchema,
      "Databricks group ID.",
      databricksEnvironmentNames.groupId,
    ),
    authType: databricksOption(
      trimmedTextSchema,
      "Databricks authentication type.",
      databricksEnvironmentNames.authType,
    ),
    appName: databricksOption(
      trimmedTextSchema,
      "Databricks App name.",
      databricksEnvironmentNames.appName,
    ),
    appPort: databricksOption(
      tcpPortSchema,
      "Databricks App port.",
      databricksEnvironmentNames.appPort,
    ),
    lakebaseEndpoint: databricksOption(
      trimmedTextSchema,
      "Lakebase endpoint.",
      databricksEnvironmentNames.lakebaseEndpoint,
    ),
  })
  .strict()
  .describe("Common Databricks CLI, SDK, Apps, and Lakebase options.");

export type DatabricksOptions = z.input<typeof DatabricksOptionsSchema>;

/** Optional ordered profile names; one bare name is accepted as a single-entry list. */
export const DatabricksProfileListSchema = z
  .preprocess(
    (value: string | readonly string[] | undefined) =>
      typeof value === "string" ? [value] : value,
    z.array(DatabricksOptionsSchema.shape.profile.unwrap()).min(1).optional(),
  )
  .meta(DatabricksOptionsSchema.shape.profile.meta() ?? {})
  .describe("Ordered Databricks CLI profiles.");

/** Key format used when serializing parsed options. */
export type OptionSerializationFormat = "flag" | "env";

/** Serialize complete parsed options as a process environment map. */
export function serializeOptsEnvironment<T extends z.ZodRawShape>(
  schema: z.ZodObject<T>,
  values: z.input<z.ZodObject<T>>,
): Readonly<Record<string, string>> {
  return Object.fromEntries(
    Object.entries(serializedOpts(schema, values, "env")).map(([key, value]) => [
      key,
      environmentOptionValue(value),
    ]),
  );
}

function serializedOpts<T extends z.ZodRawShape>(
  schema: z.ZodObject<T>,
  values: z.input<z.ZodObject<T>>,
  format: OptionSerializationFormat,
): Readonly<Record<string, unknown>> {
  const parsed = schema.parse(values) as Readonly<Record<string, unknown>>;
  const entries = optionFields(schema).flatMap((field) => {
    if (format === "flag" && field.flag === false) return [];
    const key = format === "flag" ? `--${toSlug(field.key)}` : field.envName;
    if (!key) return [];
    const value = parsed[field.key];
    return value === undefined ? [] : [[key, serializedOptionValue(value)] as const];
  });
  return Object.fromEntries(entries);
}

export const LakebaseOptionsSchema = z
  .object({
    lakebaseEndpoint: DatabricksOptionsSchema.shape.lakebaseEndpoint.describe(
      "Lakebase project, resource path, host, or URL.",
    ),
  })
  .strict()
  .describe("Common Lakebase options.");

export type LakebaseOptions = z.input<typeof LakebaseOptionsSchema>;

/** Explicit option values or environment entries consumed by option parsing helpers. */
export type OptionValueMap = Readonly<Record<string, unknown>> | null;

/** Parse only supplied flag and environment values through an owning Zod object schema. */
export function parseOpts<T extends z.ZodRawShape>(
  schema: z.ZodObject<T>,
  flags: OptionValueMap = null,
  environment: OptionValueMap = null,
): Partial<z.output<z.ZodObject<T>>> {
  const configured = optionValues(schema, flags, environment);
  const parsed = schema.parse(configured);
  return Object.fromEntries(
    Object.keys(configured).map((key) => [key, parsed[key as keyof typeof parsed]]),
  ) as Partial<z.output<z.ZodObject<T>>>;
}

/** How a field combines values found in more than one configuration source. */
export type OptionMergeMode = "first" | "union";

/** Field policy read from a Zod field's `.meta()` value. */
export interface OptionFieldMeta {
  /** Exact environment name or ordered aliases used instead of field-name derivation. */
  readonly env?: string | readonly string[];
  /** Set false to resolve the field from config without generating a CLI flag. */
  readonly flag?: boolean;
  /** Set false to hide defaults and defer layered configuration loading until parsing. */
  readonly helpDefault?: boolean;
  /** One-character short flag without a dash, or false to disable automatic generation. */
  readonly short?: string | false;
  /** `union` combines list entries from every source instead of taking the first. */
  readonly merge?: OptionMergeMode;
}

/** One object-schema field with its configuration policy. */
export interface OptionField extends OptionFieldMeta {
  /** Object key. */
  readonly key: string;
  /** Field description, or an empty string. */
  readonly description: string;
  /** JSON Schema input type used for string coercion. */
  readonly type?: string;
  /** Allowed values from an enum or literal field. */
  readonly choices?: readonly string[];
  /** Schema default, when one is declared. */
  readonly default?: unknown;
  /** Candidate environment names in precedence order. */
  readonly env: readonly string[];
  /** Canonical environment name shown in help and used for serialization. */
  readonly envName: string;
  /** Whether `env` came from `.meta({ env })` rather than the field key. */
  readonly explicitEnv: boolean;
  /** Source merge mode. Defaults to `first`. */
  readonly merge: OptionMergeMode;
}

/** Structural object schema accepted by {@link optionFields}; compatible across Zod v4 minors. */
export interface OptionObjectSchema {
  toJSONSchema(params?: { io?: "input" | "output"; unrepresentable?: "throw" | "any" }): unknown;
}

const optionFieldCache = new WeakMap<object, readonly OptionField[]>();

/** Exact, uppercase, and tokenized-uppercase names for a human-friendly key. */
export function environmentKeys(name: string): readonly string[] {
  const trimmed = name.trim();
  if (!trimmed) return [];
  return sequence(
    trimmed,
    trimmed.toUpperCase(),
    Array.from(tokenize(trimmed)).join("_").toUpperCase(),
  )
    .filter(Boolean)
    .distinct()
    .toArray();
}

/** Describe every field of a Zod object schema, including its `.meta()` policy. */
export function optionFields(schema: OptionObjectSchema): readonly OptionField[] {
  const cached = optionFieldCache.get(schema);
  if (cached) return cached;
  const document = schema.toJSONSchema({ io: "input", unrepresentable: "any" });
  const properties = isRecord(document) ? document.properties : undefined;
  if (!isRecord(properties)) {
    throw new TypeError("Option fields require a z.object() schema");
  }
  // Input mode keeps pre-transform types for coercion; output mode keeps defaults
  // that Zod omits from input documents for preprocessed or piped fields.
  const output = schema.toJSONSchema({ unrepresentable: "any" });
  const outputProperties = isRecord(output) && isRecord(output.properties) ? output.properties : {};
  const fields = Object.entries(properties).map(([key, value]) => {
    if (!isRecord(value)) throw new TypeError(`Cannot describe option field "${key}"`);
    const fallback = outputProperties[key];
    return optionField(
      key,
      value.default === undefined && isRecord(fallback) && fallback.default !== undefined
        ? { ...value, default: fallback.default }
        : value,
    );
  });
  optionFieldCache.set(schema, fields);
  return fields;
}

function optionField(key: string, json: Readonly<Record<string, unknown>>): OptionField {
  const configured =
    typeof json.env === "string"
      ? [json.env]
      : Array.isArray(json.env)
        ? json.env.filter((name): name is string => typeof name === "string")
        : undefined;
  const env = configured ?? environmentKeys(key);
  const choices = Array.isArray(json.enum)
    ? json.enum.map(String)
    : json.const === undefined
      ? undefined
      : [String(json.const)];
  return {
    key,
    description: typeof json.description === "string" ? json.description : "",
    type: typeof json.type === "string" ? json.type : undefined,
    choices,
    default: json.default,
    env,
    envName: configured ? (env[0] ?? "") : canonicalEnvironmentName(env),
    explicitEnv: configured !== undefined,
    flag: typeof json.flag === "boolean" ? json.flag : undefined,
    helpDefault: typeof json.helpDefault === "boolean" ? json.helpDefault : undefined,
    short:
      json.short === false || typeof json.short === "string"
        ? (json.short as string | false)
        : undefined,
    merge: json.merge === "union" ? "union" : "first",
  };
}

function canonicalEnvironmentName(names: readonly string[]): string {
  return (
    names.find((name) => /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)+$/.test(name)) ??
    names.find((name) => name === name.toUpperCase() && /[A-Z]/.test(name)) ??
    names.at(-1) ??
    ""
  );
}

/** Whether a configured value counts as supplied; blank text and empty lists are absent. */
export function isOptionValuePresent(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === "string") return trimToNull(value) !== null;
  if (Array.isArray(value)) return value.some(isOptionValuePresent);
  return true;
}

/**
 * Coerce configuration text to a field's input type: booleans through
 * `toBoolean`, numbers through `toNumber`, lists through `parseList`, and
 * objects through JSON. Non-text values and uninterpretable text pass through
 * unchanged so the field schema reports the error.
 */
export function coerceOptionValue(field: Pick<OptionField, "type">, value: unknown): unknown {
  if (typeof value !== "string") return value;
  switch (field.type) {
    case "boolean":
      return toBoolean(value) ?? value;
    case "number":
    case "integer":
      return toNumber(value) ?? value;
    case "array":
      return parseList(value);
    case "object":
      try {
        const parsed: unknown = JSON.parse(value);
        return isRecord(parsed) ? parsed : value;
      } catch {
        return value;
      }
    default:
      return value;
  }
}

/** Supported listener transport schemes. */
export type ListenScheme = ListenAddress["scheme"];

export const TcpListenAddressSchema = z
  .object({
    scheme: z.literal("tcp"),
    host: z.string().trim().toLowerCase().min(1),
    port: tcpPortOrZeroSchema,
  })
  .strict()
  .describe("TCP listener address.");

export const UnixListenAddressSchema = z
  .object({
    scheme: z.literal("unix"),
    path: z.string().trim().min(1),
  })
  .strict()
  .describe("Unix-domain listener address.");

/** TCP listener returned by {@link listenAddressSchema}. */
export type TcpListenAddress = z.output<typeof TcpListenAddressSchema>;
/** Unix-domain listener returned by {@link listenAddressSchema}. */
export type UnixListenAddress = z.output<typeof UnixListenAddressSchema>;
/** Transport-aware listener address. */
export type ListenAddress = TcpListenAddress | UnixListenAddress;

/** Defaults and validation policy for {@link listenAddressSchema}. */
export interface ListenAddressOptions {
  readonly port: number;
  readonly host?: string;
  readonly loopback?: boolean;
  readonly scheme?: ListenScheme;
  readonly schemes?: readonly ListenScheme[];
  readonly withDefault?: boolean;
}

/** Raw listener input accepted before transport-aware normalization. */
export type ListenAddressInput = ListenAddress | string | number | undefined;

export function listenAddressSchema(
  options: ListenAddressOptions & {
    readonly schemes: readonly ["tcp", "unix"];
    readonly withDefault: false;
  },
): z.ZodType<ListenAddress, unknown>;

export function listenAddressSchema(
  options: ListenAddressOptions & { readonly schemes: readonly ["tcp", "unix"] },
): z.ZodDefault<z.ZodType<ListenAddress, unknown>>;

export function listenAddressSchema(
  options: ListenAddressOptions & { readonly withDefault: false },
): z.ZodType<TcpListenAddress, unknown>;

export function listenAddressSchema(
  options: ListenAddressOptions,
): z.ZodDefault<z.ZodType<TcpListenAddress, unknown>>;

/** Build a transport-aware listener schema. Bare addresses use the configured default scheme. */
export function listenAddressSchema(
  options: ListenAddressOptions,
): z.ZodType<ListenAddress, unknown> | z.ZodDefault<z.ZodType<ListenAddress, unknown>> {
  const defaults: TcpListenAddress = {
    scheme: "tcp",
    host: options.host ?? "localhost",
    port: options.port,
  };
  const allowed = new Set<ListenScheme>(options.schemes ?? ["tcp"]);
  const schema = z
    .preprocess(
      (value) => parseListenAddress(value, defaults, options.scheme ?? "tcp"),
      z.discriminatedUnion("scheme", [
        TcpListenAddressSchema.extend({
          host: TcpListenAddressSchema.shape.host.default(defaults.host),
          port: TcpListenAddressSchema.shape.port.default(defaults.port),
        }),
        UnixListenAddressSchema,
      ]),
    )
    .refine((address) => allowed.has(address.scheme), "Listener scheme is not allowed.")
    .refine(
      (address) => address.scheme !== "tcp" || !options.loopback || isLoopbackHost(address.host),
      "Listener host must be loopback.",
    )
    .describe("TCP or Unix-domain listener address.") as z.ZodType<ListenAddress, unknown>;
  return options.withDefault === false ? schema : schema.default(defaults);
}

/** Render a listener address as a `tcp://` or `unix://` URL. */
export function formatListenAddress(address: ListenAddress): string {
  if (address.scheme === "unix") {
    return `unix://${address.path.startsWith("/") ? "" : "/"}${address.path}`;
  }
  const host = address.host.includes(":") ? `[${address.host}]` : address.host;
  return `tcp://${host}:${address.port}`;
}

/** HTTP URL for connecting to a local listener. Wildcards use loopback; Unix stays `unix://`. */
export function listenClientUrl(listen: ListenAddress): string {
  if (listen.scheme !== "tcp") return formatListenAddress(listen);
  const host = listen.host === "0.0.0.0" ? "127.0.0.1" : listen.host === "::" ? "::1" : listen.host;
  return `http://${host.includes(":") ? `[${host}]` : host}:${listen.port}`;
}

function parseListenAddress(
  value: unknown,
  defaults: TcpListenAddress,
  defaultScheme: ListenScheme,
): unknown {
  if (isRecord(value) && value.scheme === undefined) {
    if (typeof value.host === "string" && value.port !== undefined) {
      return { ...value, scheme: "tcp" };
    }
    if (typeof value.path === "string") {
      return { ...value, scheme: "unix" };
    }
  }
  if (typeof value === "number") {
    return defaultScheme === "tcp"
      ? { scheme: "tcp", host: defaults.host, port: value }
      : { scheme: "unix", path: String(value) };
  }
  if (typeof value !== "string") return value;
  const text = value.trim();
  if (text.startsWith("unix://")) {
    const path = text.slice("unix://".length);
    return { scheme: "unix", path: path.startsWith("/") ? path : `/${path}` };
  }
  const tcp = text.startsWith("tcp://") ? text.slice("tcp://".length) : text;
  if (defaultScheme === "unix" && !text.startsWith("tcp://")) {
    return { scheme: "unix", path: text };
  }
  if (/^\d+$/.test(tcp)) return { scheme: "tcp", host: defaults.host, port: tcp };
  if (/^:\d+$/.test(tcp)) {
    return { scheme: "tcp", host: defaults.host, port: tcp.slice(1) };
  }
  const bracketed = tcp.match(/^\[([^\]]+)\](?::(\d+))?$/);
  if (bracketed) {
    return {
      scheme: "tcp",
      host: bracketed[1],
      port: bracketed[2] ?? defaults.port,
    };
  }
  const separator = tcp.lastIndexOf(":");
  if (separator > 0 && !tcp.slice(0, separator).includes(":")) {
    return {
      scheme: "tcp",
      host: tcp.slice(0, separator),
      port: tcp.slice(separator + 1),
    };
  }
  return { scheme: "tcp", host: tcp || defaults.host, port: defaults.port };
}

function serializedOptionValue(value: unknown): unknown {
  if (isRecord(value) && value.scheme === "tcp") {
    if (typeof value.host === "string" && typeof value.port === "number") {
      return formatListenAddress({ scheme: "tcp", host: value.host, port: value.port });
    }
  }
  if (isRecord(value) && value.scheme === "unix" && typeof value.path === "string") {
    return formatListenAddress({ scheme: "unix", path: value.path });
  }
  return value;
}

function environmentOptionValue(value: unknown): string {
  if (Array.isArray(value)) return value.map(String).join(",");
  if (typeof value === "object" && value !== null) return JSON.stringify(value);
  return String(value);
}

function optionValues<T extends z.ZodRawShape>(
  schema: z.ZodObject<T>,
  values: OptionValueMap,
  environment: OptionValueMap,
): Record<string, unknown> {
  const configured: Record<string, unknown> = {};
  for (const field of optionFields(schema)) {
    const value =
      firstOptionValue(values, [field.key, `--${toSlug(field.key)}`]) ??
      firstOptionValue(environment, field.env);
    if (value !== undefined) configured[field.key] = coerceOptionValue(field, value);
  }
  return configured;
}

function firstOptionValue(source: OptionValueMap, keys: readonly string[]): unknown | undefined {
  if (!source) return undefined;
  for (const key of keys) {
    const value = source[key];
    if (isOptionValuePresent(value)) return value;
  }
  return undefined;
}

function normalizeUrl(value: string): string {
  const url = urlBuilder(value);
  if (!url) return value;
  const normalized = url.toString();
  return url.pathname === "/" && !url.search && !url.hash ? normalized.slice(0, -1) : normalized;
}
