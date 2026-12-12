/**
 * Foreground native OpenCode execution through Bun's package cache.
 *
 * @module
 */

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import { bunExecutable, npmRegistry, spawn } from "@dbx-tools/core";

import { codeEnvironment } from "./config.ts";
import type { ResolvedCodeCliOptions } from "./options.ts";
import { OPENCODE_VERSION } from "./version.ts";
import { PACKAGE_VERSION } from "../../index.ts";

/** Package containing the native dbx-tools OpenCode plugin. */
export const CODE_PACKAGE_NAME = "@dbx-tools/code";

/** Package containing the pinned OpenCode executable. */
export const OPENCODE_PACKAGE_NAME = "@opencode/cli";

/** Replaceable launcher boundaries used by parser and process tests. */
export interface CodeRuntimeDependencies {
  readonly bun: () => string;
  readonly pluginReference: () => string;
  readonly registry: () => string | undefined;
  readonly spawn: typeof spawn;
}

const DEFAULT_DEPENDENCIES: CodeRuntimeDependencies = {
  bun: bunExecutable,
  pluginReference: resolveCodePluginReference,
  registry: () => npmRegistry(null, { overrideOnly: true, envVars: true })?.toString(),
  spawn,
};

/** Inputs accepted by one native OpenCode launch. */
export interface RunCodeOptions {
  readonly cwd?: string;
  readonly codeArgs?: readonly string[];
  readonly environment?: NodeJS.ProcessEnv;
  readonly options: ResolvedCodeCliOptions;
  readonly dependencies?: Partial<CodeRuntimeDependencies>;
}

/** Run pinned OpenCode in the foreground and return its exact exit code. */
export async function runCode(input: RunCodeOptions): Promise<number> {
  const dependencies = { ...DEFAULT_DEPENDENCIES, ...input.dependencies };
  const registry = requireCorporateRegistry(dependencies.registry());
  const [profile, ...fallbackProfiles] = input.options.profile ?? [];
  const environment = codeEnvironment({
    environment: input.environment,
    pluginReference: dependencies.pluginReference(),
    ...(profile ? { profile } : {}),
    ...(fallbackProfiles.length > 0 ? { fallbackProfiles } : {}),
    ...(input.options.configFile ? { configFile: input.options.configFile } : {}),
  });
  environment.npm_config_registry = registry;
  environment.NPM_CONFIG_REGISTRY = registry;
  const result = await dependencies.spawn(
    dependencies.bun(),
    [
      "x",
      "--trust",
      "--registry",
      registry,
      "--package",
      `${OPENCODE_PACKAGE_NAME}@${OPENCODE_VERSION}`,
      "opencode",
      ...(input.options.standalone ? ["--standalone"] : []),
      ...(input.codeArgs ?? []),
    ],
    {
      cwd: input.cwd ?? process.cwd(),
      env: environment,
      stdin: "inherit",
      stdout: "inherit",
      stderr: "inherit",
    },
  );
  return result.exitCode;
}

/** Use the workspace package during development and the exact npm package after publication. */
export function resolveCodePluginReference(): string {
  const require = createRequire(import.meta.url);
  let manifestPath: string;
  try {
    manifestPath = require.resolve(`${CODE_PACKAGE_NAME}/package.json`);
  } catch (error) {
    throw new Error(
      `${CODE_PACKAGE_NAME} is missing from this ${PACKAGE_VERSION} CLI installation.`,
      { cause: error },
    );
  }
  const manifest: unknown = JSON.parse(readFileSync(manifestPath, "utf8"));
  if (
    !manifest ||
    typeof manifest !== "object" ||
    Array.isArray(manifest) ||
    !("version" in manifest) ||
    manifest.version !== PACKAGE_VERSION
  ) {
    throw new Error(
      `${CODE_PACKAGE_NAME} must match the installed CLI version ${PACKAGE_VERSION}.`,
    );
  }
  return dirname(manifestPath);
}

function requireCorporateRegistry(value: string | undefined): string {
  if (!value) {
    throw new Error(
      "dbx code requires a configured corporate npm registry. The public npm registry is not accepted.",
    );
  }
  const registry = new URL(value);
  if (registry.hostname === "registry.npmjs.org") {
    throw new Error(
      "dbx code requires a configured corporate npm registry. The public npm registry is not accepted.",
    );
  }
  return registry.toString();
}
