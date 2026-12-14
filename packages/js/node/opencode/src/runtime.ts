/** Install the supported OpenCode CLI, configure plugins, and launch it. */

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import { bunExecutable, npmRegistry, spawn } from "@dbx-tools/core";

import {
  AI_DECIDE_PACKAGE,
  MODEL_PROVIDER_PACKAGE,
  upsertOpenCodeConfig,
  type OpenCodePluginReferences,
} from "./config.ts";
import type { ResolvedOpenCodeOptions } from "./options/schema.ts";
import { OPENCODE_VERSION } from "./version.ts";

/** Globally installed OpenCode CLI package. */
export const OPENCODE_PACKAGE_NAME = "@opencode/cli";

const OPENCODE_DISABLE_FREE_MODELS = "OPENCODE_DISABLE_FREE_MODELS";

/** Replaceable installation and launch boundaries. */
export interface OpenCodeRuntimeDependencies {
  readonly bun: () => string;
  readonly references: () => OpenCodePluginReferences;
  readonly registry: () => string | undefined;
  readonly spawn: typeof spawn;
  readonly configure: typeof upsertOpenCodeConfig;
}

const DEFAULT_DEPENDENCIES: OpenCodeRuntimeDependencies = {
  bun: bunExecutable,
  references: resolveOpenCodePluginReferences,
  registry: () => npmRegistry(null, { overrideOnly: true, envVars: true })?.toString(),
  spawn,
  configure: upsertOpenCodeConfig,
};

/** Inputs accepted by one managed OpenCode launch. */
export interface RunOpenCodeOptions {
  readonly cwd?: string;
  readonly codeArgs?: readonly string[];
  readonly environment?: NodeJS.ProcessEnv;
  readonly options: ResolvedOpenCodeOptions;
  readonly dependencies?: Partial<OpenCodeRuntimeDependencies>;
}

/** Install/update OpenCode globally, upsert both plugins, and run it in the foreground. */
export async function runOpenCode(input: RunOpenCodeOptions): Promise<number> {
  const dependencies = { ...DEFAULT_DEPENDENCIES, ...input.dependencies };
  const registry = requireCorporateRegistry(dependencies.registry());
  const environment = { ...(input.environment ?? process.env) };
  environment.npm_config_registry = registry;
  environment.NPM_CONFIG_REGISTRY = registry;
  environment[OPENCODE_DISABLE_FREE_MODELS] = "1";
  const version = await dependencies.spawn("opencode", ["--version"], {
    env: environment,
    stdin: "ignore",
    stdout: "capture",
    stderr: "capture",
    forwardTerminationSignals: false,
  });
  if (version.exitCode !== 0 || !hasVersion(version.stdout, OPENCODE_VERSION)) {
    const installed = await dependencies.spawn(
      dependencies.bun(),
      [
        "add",
        "--global",
        "--trust",
        "--registry",
        registry,
        `${OPENCODE_PACKAGE_NAME}@${OPENCODE_VERSION}`,
      ],
      { env: environment, stdin: "ignore", stdout: "inherit", stderr: "inherit" },
    );
    if (installed.exitCode !== 0) return installed.exitCode;
  }
  dependencies.configure({
    references: dependencies.references(),
    ...(input.options.profile?.length ? { profiles: input.options.profile } : {}),
    ...(input.options.configFile ? { configFile: input.options.configFile } : {}),
  });
  const result = await dependencies.spawn(
    "opencode",
    [...(input.options.standalone ? ["--standalone"] : []), ...(input.codeArgs ?? [])],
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

/** Resolve installed plugin directories without loading their runtime modules. */
export function resolveOpenCodePluginReferences(): OpenCodePluginReferences {
  return {
    modelProvider: resolvePackageDirectory(MODEL_PROVIDER_PACKAGE),
    aiDecide: resolvePackageDirectory(AI_DECIDE_PACKAGE),
  };
}

function resolvePackageDirectory(name: string): string {
  const require = createRequire(import.meta.url);
  const manifestPath = require.resolve(`${name}/package.json`);
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { version?: unknown };
  if (typeof manifest.version !== "string") throw new Error(`${name} has no package version.`);
  return dirname(manifestPath);
}

function requireCorporateRegistry(value: string | undefined): string {
  if (!value) throw new Error("dbx opencode requires a configured corporate npm registry.");
  const registry = new URL(value);
  if (registry.hostname === "registry.npmjs.org") {
    throw new Error("dbx opencode requires a configured corporate npm registry.");
  }
  return registry.toString();
}

function hasVersion(output: string, version: string): boolean {
  return new RegExp(`(?:^|\\s)v?${version.replaceAll(".", "\\.")}(?:$|\\s)`).test(output.trim());
}
