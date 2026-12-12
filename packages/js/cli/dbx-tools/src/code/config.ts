/**
 * Inline OpenCode configuration for the installed dbx-tools plugin.
 *
 * @module
 */

import { isRecord } from "@dbx-tools/shared-core";
import { parse, printParseErrorCode, type ParseError } from "jsonc-parser";

/** OpenCode environment field containing the highest-priority inline configuration layer. */
export const OPENCODE_CONFIG_CONTENT = "OPENCODE_CONFIG_CONTENT";

const OPENCODE_DISABLE_FREE_MODELS = "OPENCODE_DISABLE_FREE_MODELS";
const DEFAULT_CODE_MODEL = "databricks/auto";

interface CodePluginOptions {
  readonly profile?: string;
  readonly fallbackProfiles?: readonly string[];
  readonly configFile?: string;
}

/** Inputs used to prepare one OpenCode child environment. */
export interface CodeEnvironmentOptions extends CodePluginOptions {
  readonly pluginReference: string;
  readonly environment?: NodeJS.ProcessEnv;
}

/** Merge the installed plugin into existing inline OpenCode JSON or JSONC configuration. */
export function codeEnvironment(options: CodeEnvironmentOptions): NodeJS.ProcessEnv {
  const environment = { ...(options.environment ?? process.env) };
  const config = parseInlineConfig(environment[OPENCODE_CONFIG_CONTENT]);
  const plugins = pluginEntries(config.plugins).filter(
    (entry) => !isDbxCodePlugin(entry, options.pluginReference),
  );
  const pluginOptions = {
    ...(options.profile ? { profile: options.profile } : {}),
    ...(options.fallbackProfiles?.length
      ? { fallbackProfiles: [...options.fallbackProfiles] }
      : {}),
    ...(options.configFile ? { configFile: options.configFile } : {}),
  };
  plugins.push(
    Object.keys(pluginOptions).length > 0
      ? { package: options.pluginReference, options: pluginOptions }
      : options.pluginReference,
  );
  config.model ??= DEFAULT_CODE_MODEL;
  config.plugins = plugins;
  environment[OPENCODE_CONFIG_CONTENT] = JSON.stringify(config);
  environment[OPENCODE_DISABLE_FREE_MODELS] = "1";
  return environment;
}

function parseInlineConfig(content: string | undefined): Record<string, unknown> {
  if (!content?.trim()) return {};
  const errors: ParseError[] = [];
  const value: unknown = parse(content, errors, {
    allowTrailingComma: true,
    disallowComments: false,
  });
  if (errors.length > 0) {
    throw new Error(
      `Invalid ${OPENCODE_CONFIG_CONTENT}: ${errors
        .map((error) => printParseErrorCode(error.error))
        .join(", ")}`,
    );
  }
  if (!isRecord(value)) {
    throw new Error(`${OPENCODE_CONFIG_CONTENT} must contain a JSON object.`);
  }
  return { ...value };
}

function pluginEntries(value: unknown): unknown[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    throw new Error(`${OPENCODE_CONFIG_CONTENT}.plugins must be an array.`);
  }
  return [...value];
}

function isDbxCodePlugin(value: unknown, pluginReference: string): boolean {
  const packageReference =
    typeof value === "string"
      ? value
      : isRecord(value) && typeof value.package === "string"
        ? value.package
        : undefined;
  return (
    packageReference === pluginReference || (packageReference?.includes("@dbx-tools/code") ?? false)
  );
}
