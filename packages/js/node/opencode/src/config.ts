/** Idempotent global OpenCode configuration for dbx-tools plugins. */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { applyEdits, modify, parse, printParseErrorCode, type ParseError } from "jsonc-parser";

/** Published Databricks model-provider plugin package. */
export const MODEL_PROVIDER_PACKAGE = "@dbx-tools/opencode-model-provider";
/** Published AI Decide plugin package. */
export const AI_DECIDE_PACKAGE = "@dbx-tools/opencode-ai-decide";

/** Absolute package references written to OpenCode configuration. */
export interface OpenCodePluginReferences {
  readonly modelProvider: string;
  readonly aiDecide: string;
}

/** Inputs for one global OpenCode configuration upsert. */
export interface UpsertOpenCodeConfigOptions {
  readonly references: OpenCodePluginReferences;
  readonly profiles?: readonly string[];
  readonly configFile?: string;
  readonly path?: string;
}

/** Resolve the existing global JSONC config when present, otherwise the JSON path. */
export function globalOpenCodeConfigPath(home = homedir()): string {
  const root = join(home, ".config", "opencode");
  const jsonc = join(root, "opencode.jsonc");
  return existsSync(jsonc) ? jsonc : join(root, "opencode.json");
}

/** Upsert both native plugins while preserving unrelated JSONC settings and comments. */
export function upsertOpenCodeConfig(options: UpsertOpenCodeConfigOptions): string {
  const path = options.path ?? globalOpenCodeConfigPath();
  const original = existsSync(path) ? readFileSync(path, "utf8") : "{}\n";
  const config = parseConfig(original, path);
  if (config.plugins !== undefined && !Array.isArray(config.plugins)) {
    throw new Error(`${path}.plugins must contain an array.`);
  }
  const existing = config.plugins ?? [];
  const plugins = existing.filter((entry) => !ownedPlugin(entry, options.references));
  const pluginOptions = {
    ...(options.profiles?.length ? { profiles: [...options.profiles] } : {}),
    ...(options.configFile ? { configFile: options.configFile } : {}),
  };
  plugins.push(
    Object.keys(pluginOptions).length
      ? { package: options.references.modelProvider, options: pluginOptions }
      : options.references.modelProvider,
    Object.keys(pluginOptions).length
      ? { package: options.references.aiDecide, options: pluginOptions }
      : options.references.aiDecide,
  );
  let updated = applyEdits(
    original,
    modify(original, ["plugins"], plugins, {
      formattingOptions: { insertSpaces: true, tabSize: 2 },
    }),
  );
  if (config.model === undefined) {
    updated = applyEdits(
      updated,
      modify(updated, ["model"], "databricks/auto", {
        formattingOptions: { insertSpaces: true, tabSize: 2 },
      }),
    );
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, updated.endsWith("\n") ? updated : `${updated}\n`);
  return path;
}

function parseConfig(content: string, path: string): Record<string, unknown> {
  const errors: ParseError[] = [];
  const value: unknown = parse(content, errors, {
    allowTrailingComma: true,
    disallowComments: false,
  });
  if (errors.length) {
    throw new Error(
      `${path} is invalid JSONC: ${errors.map(({ error }) => printParseErrorCode(error)).join(", ")}`,
    );
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${path} must contain a JSON object.`);
  }
  return value as Record<string, unknown>;
}

function ownedPlugin(value: unknown, references: OpenCodePluginReferences): boolean {
  const packageName =
    typeof value === "string"
      ? value
      : value && typeof value === "object" && !Array.isArray(value) && "package" in value
        ? (value as { package?: unknown }).package
        : undefined;
  return (
    typeof packageName === "string" &&
    (packageName === references.modelProvider ||
      packageName === references.aiDecide ||
      packageName.includes(MODEL_PROVIDER_PACKAGE) ||
      packageName.includes(AI_DECIDE_PACKAGE) ||
      packageName.includes("@dbx-tools/code"))
  );
}
