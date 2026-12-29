/**
 * Commander arguments generated from a Zod object schema.
 *
 * Zod owns validation, coercion, metadata, and defaults. Commander owns flags,
 * help, and environment display. {@link configUtils} supplies layered local
 * configuration before the final Zod parse.
 *
 * @module
 */

import { basename, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { configUtils, type ConfigOptions } from "@dbx-tools/core";
import {
  isRecord,
  formatListenAddress,
  type ListenAddress,
  type OptionField,
  type OptionFieldMeta,
  optionFields,
  toSlug,
  tokenize,
} from "@dbx-tools/shared-core";
import { Command, Option, type OptionValueSource } from "commander";

/** Layered config lookup used to resolve argument values and help defaults. */
export interface CliArgsOptions extends ConfigOptions {
  /** Long-flag namespace added before every schema field, such as `watch` in `--watch-include`. */
  readonly flagPrefix?: string;
}

/** Configuration for a command whose name is derived from its source module. */
export interface ModuleArgsOptions extends Omit<CliArgsOptions, "prefix"> {
  /** Environment namespace inserted before the source-module command name. */
  readonly environmentPrefix?: string;
}

/** CLI metadata read from a field's Zod `.meta()` value. */
export type CliArgMeta = OptionFieldMeta;

/** Structural Zod object contract that remains compatible across Zod v4 minors. */
export interface CliObjectSchema<
  TOutput extends Readonly<Record<string, unknown>> = Readonly<Record<string, unknown>>,
> {
  parse(value: unknown): TOutput;
  toJSONSchema(params?: { io?: "input" | "output"; unrepresentable?: "throw" | "any" }): unknown;
}

/** Zod defaults or concrete option values serialized by {@link serializeArgs}. */
export type ArgumentSource = CliObjectSchema | Readonly<Record<string, unknown>>;

const boundOptions = new WeakMap<Command, Map<CliObjectSchema, CliArgsOptions>>();

/** Register Commander arguments for every enabled field on a Zod object schema. */
export function addArgs<TSchema extends CliObjectSchema>(
  command: Command,
  schema: TSchema,
  options: CliArgsOptions = {},
): Command {
  const bindings = boundOptions.get(command) ?? new Map<CliObjectSchema, CliArgsOptions>();
  bindings.set(schema, options);
  boundOptions.set(command, bindings);
  const schemaFields = fields(schema);
  const shortFlags = options.flagPrefix ? new Map<string, string>() : fieldShortFlags(schemaFields);
  for (const field of schemaFields) {
    if (field.flag === false) continue;
    const envName = envArgName(field, options);
    const flags = argFlags(field, shortFlags.get(field.key), options.flagPrefix);
    const sourced =
      field.helpDefault === false
        ? undefined
        : configUtils.resolveOptField(field, undefined, options)?.value;
    const fallback = sourced ?? field.default;
    const option = new Option(flags, field.description);
    Object.defineProperty(option, "schemaHelpDefault", {
      value: field.helpDefault === false ? undefined : field.default,
    });
    if (envName) option.env(envName);
    if (field.choices && field.choices.length > 0) option.choices([...field.choices]);
    if (fallback !== undefined && field.helpDefault !== false) {
      const address = listenAddress(fallback);
      option.default(fallback, address ? formatListenAddress(address) : undefined);
    }
    if (field.type === "array") {
      option.argParser((value: string, previous: unknown) =>
        previous === fallback || !Array.isArray(previous) ? [value] : [...previous, value],
      );
    }
    command.addOption(option);
    if (field.type === "boolean" && option.long) {
      command.addOption(
        new Option(`--no-${option.long.slice(2)}`, `Disable ${field.description.toLowerCase()}`),
      );
    }
  }
  return command;
}

/** Merge CLI values over layered config, then validate and default through Zod. */
export function parseArgs<TSchema extends CliObjectSchema>(
  command: Command,
  schema: TSchema,
  options: CliArgsOptions = boundOptions.get(command)?.get(schema) ?? {},
): ReturnType<TSchema["parse"]> {
  const values: Record<string, unknown> = {};
  for (const field of fields(schema)) {
    const option = command.options.find(
      (candidate) => candidate.long === longFlag(field.key, options.flagPrefix),
    );
    const attribute = option?.attributeName() ?? field.key;
    const explicit =
      command.getOptionValueSource(attribute) === "cli"
        ? command.getOptionValue(attribute)
        : undefined;
    const resolved = configUtils.resolveOptField(field, explicit, options);
    if (resolved !== undefined) values[field.key] = resolved.value;
  }
  return schema.parse(values) as ReturnType<TSchema["parse"]>;
}

/**
 * Values whose Commander source is one of `sources`, keyed by option attribute
 * name. Pass parsed `values` to return schema-validated values instead of raw
 * Commander values.
 */
export function explicitArgs(
  command: Command,
  values: Readonly<Record<string, unknown>> = command.opts(),
  sources: readonly OptionValueSource[] = ["cli"],
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(values).filter(([key]) => {
      const source = command.getOptionValueSource(key);
      return source !== undefined && sources.includes(source);
    }),
  );
}

/** Select the fields accepted by a runtime schema without adding its defaults. */
export function pickArgs(
  values: Readonly<Record<string, unknown>>,
  schema: { readonly shape: Readonly<Record<string, unknown>> },
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(values).filter(([key]) => Object.hasOwn(schema.shape, key)),
  );
}

/** Parse a standalone argv array through Commander and an owning Zod schema. */
export function parseArgv<TSchema extends CliObjectSchema>(
  schema: TSchema,
  argv: readonly string[] = process.argv.slice(2),
  options: CliArgsOptions = {},
): ReturnType<TSchema["parse"]> {
  const command = addArgs(new Command(), schema, options);
  command.parse([...argv], { from: "user" });
  return parseArgs(command, schema, options);
}

/** Create a schema-bound command named and described by its source module. */
export function addModuleArgs<TSchema extends CliObjectSchema>(
  moduleUrl: string,
  schema: TSchema,
  options: ModuleArgsOptions = {},
): Command {
  const name = moduleName(moduleUrl);
  const command = new Command().name(name);
  const description = schemaDescription(schema);
  if (description) command.description(description);
  const { environmentPrefix, ...config } = options;
  const prefix = environmentPrefix
    ? `${environmentPrefix}_${[...tokenize(name)].join("_").toUpperCase()}`
    : undefined;
  return addArgs(command, schema, { ...config, ...(prefix ? { prefix } : {}) });
}

/** Parse argv for a command named and described by its source module. */
export function parseModuleArgv<TSchema extends CliObjectSchema>(
  moduleUrl: string,
  schema: TSchema,
  argv: readonly string[] = process.argv.slice(2),
  options: ModuleArgsOptions = {},
): ReturnType<TSchema["parse"]> {
  const command = addModuleArgs(moduleUrl, schema, options);
  command.parse([...argv], { from: "user" });
  return parseArgs(command, schema);
}

/** Convert schema defaults or concrete option values into Commander arguments. */
export function serializeArgs(
  source: ArgumentSource,
  options: Pick<CliArgsOptions, "flagPrefix"> = {},
): string[] {
  if (isCliObjectSchema(source)) {
    const values = source.parse({}) as Readonly<Record<string, unknown>>;
    return fields(source).flatMap((field) =>
      field.flag === false ? [] : valueArguments(field.key, values[field.key], options.flagPrefix),
    );
  }
  return Object.entries(source).flatMap(([key, value]) =>
    valueArguments(key, value, options.flagPrefix),
  );
}

function fields(schema: CliObjectSchema): readonly OptionField[] {
  try {
    return optionFields(schema);
  } catch (error) {
    throw new TypeError("Zod Commander binding requires a z.object() schema", { cause: error });
  }
}

function moduleName(moduleUrl: string): string {
  const file = basename(fileURLToPath(moduleUrl));
  return file.slice(0, -extname(file).length);
}

function schemaDescription(schema: CliObjectSchema): string | undefined {
  const document = schema.toJSONSchema();
  return isRecord(document) && typeof document.description === "string"
    ? document.description
    : undefined;
}

function isCliObjectSchema(value: ArgumentSource): value is CliObjectSchema {
  return typeof value.parse === "function" && typeof value.toJSONSchema === "function";
}

function longFlag(key: string, prefix?: string): string {
  const slug = toSlug(key);
  return `--${prefix ? `${toSlug(prefix)}-` : ""}${slug}`;
}

function argFlags(field: OptionField, short: string | undefined, prefix?: string): string {
  const long = longFlag(field.key, prefix);
  const value = field.type === "boolean" ? "" : " <value>";
  if (short) return `-${short}, ${long}${value}`;
  return `${long}${value}`;
}

function fieldShortFlags(fields: readonly OptionField[]): ReadonlyMap<string, string> {
  const result = new Map<string, string>();
  const reserved = new Map<string, string>([["h", "help"]]);
  for (const field of fields) {
    if (field.short === false || field.short === undefined) continue;
    if (!/^[A-Za-z]$/.test(field.short)) {
      throw new TypeError(`Short flag for "${field.key}" must be one letter or false`);
    }
    const short = field.short.toLowerCase();
    const existing = reserved.get(short);
    if (existing) {
      throw new TypeError(`Short flag -${short} is shared by "${existing}" and "${field.key}"`);
    }
    reserved.set(short, field.key);
    result.set(field.key, short);
  }
  const candidates = new Map<string, OptionField[]>();
  for (const field of fields) {
    if (field.short !== undefined) continue;
    const short = [...tokenize(field.key)][0]?.[0]?.toLowerCase();
    if (!short || reserved.has(short)) continue;
    const matching = candidates.get(short) ?? [];
    matching.push(field);
    candidates.set(short, matching);
  }
  for (const [short, matching] of candidates) {
    if (matching.length === 1) result.set(matching[0]!.key, short);
  }
  return result;
}

function envArgName(field: OptionField, options: CliArgsOptions): string {
  if (field.explicitEnv) return field.envName;
  // Help shows the unscoped name; configUtils still reads DBX_TOOLS_ aliases.
  return configUtils.name(field.envName, { ...options, scope: [] });
}

function valueArguments(key: string, value: unknown, prefix?: string): string[] {
  if (value === undefined || value === null) return [];
  const flag = longFlag(key, prefix);
  if (typeof value === "boolean") return [value ? flag : `--no-${flag.slice(2)}`];
  if (Array.isArray(value)) {
    return value.flatMap((entry) => [flag, scalarArgument(key, entry)]);
  }
  return [flag, scalarArgument(key, value)];
}

function scalarArgument(key: string, value: unknown): string {
  if (typeof value === "string" || typeof value === "number" || typeof value === "bigint") {
    return String(value);
  }
  const address = listenAddress(value);
  if (address) return formatListenAddress(address);
  throw new TypeError(`Cannot serialize CLI argument "${key}" with a non-scalar value`);
}

function listenAddress(value: unknown): ListenAddress | undefined {
  if (!isRecord(value)) return undefined;
  if (value.scheme === "tcp" && typeof value.host === "string" && typeof value.port === "number") {
    return { scheme: "tcp", host: value.host, port: value.port };
  }
  if (value.scheme === "unix" && typeof value.path === "string") {
    return { scheme: "unix", path: value.path };
  }
  return undefined;
}
