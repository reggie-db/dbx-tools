/** Install the supported OpenCode CLI, configure plugins, and launch it. */

import { createHash } from "node:crypto";
import {
  existsSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, sep } from "node:path";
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
const SERVICE_FINGERPRINT_FILE = ".dbx-tools-opencode-service-fingerprint";
const CACHE_RESOLVE_SCRIPT = `
const [root, descriptors] = process.argv.slice(1);
const resolved = Object.fromEntries(
  JSON.parse(descriptors).map(({ name, version }) => [
    name,
    Bun.resolveSync(\`\${name}@\${version}/package.json\`, root),
  ]),
);
console.log(JSON.stringify(resolved));
`;

/** Replaceable installation and launch boundaries. */
export interface OpenCodeRuntimeDependencies {
  readonly bun: () => string;
  readonly fingerprint: (references: OpenCodePluginReferences) => string;
  readonly references: (
    bun: string,
    execute: typeof spawn,
  ) => OpenCodePluginReferences | Promise<OpenCodePluginReferences>;
  readonly registry: () => string | undefined;
  readonly spawn: typeof spawn;
  readonly configure: typeof upsertOpenCodeConfig;
}

const DEFAULT_DEPENDENCIES: OpenCodeRuntimeDependencies = {
  bun: bunExecutable,
  fingerprint: resolveOpenCodePluginFingerprint,
  references: (bun, execute) => resolveOpenCodePluginReferences({ bun, execute }),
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

/** Replaceable boundaries for resolving immutable installed plugin paths. */
export interface ResolveOpenCodePluginReferencesOptions {
  readonly bun?: string;
  readonly execute?: typeof spawn;
  readonly installedPackage?: (name: string) => string;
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
  const references = await dependencies.references(dependencies.bun(), dependencies.spawn);
  const configPath = dependencies.configure({
    references,
    ...(input.options.profile?.length ? { profiles: input.options.profile } : {}),
    ...(input.options.configFile ? { configFile: input.options.configFile } : {}),
  });
  if (!input.options.standalone) {
    const fingerprint = dependencies.fingerprint(references);
    const fingerprintPath = openCodeServiceFingerprintPath(configPath);
    const current = existsSync(fingerprintPath)
      ? readFileSync(fingerprintPath, "utf8").trim()
      : undefined;
    const changed = current !== fingerprint;
    const synchronized = await dependencies.spawn(
      "opencode",
      changed ? ["service", "restart"] : ["reload"],
      {
        env: environment,
        stdin: "ignore",
        stdout: "ignore",
        stderr: "inherit",
        forwardTerminationSignals: false,
      },
    );
    if (synchronized.exitCode !== 0) return synchronized.exitCode;
    if (changed) writeFileSync(fingerprintPath, `${fingerprint}\n`);
  }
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

/**
 * Resolve version-specific Bun cache directories for installed plugins.
 *
 * OpenCode servers are intentionally long lived. Referencing mutable
 * `node_modules` directories lets Bun retain stale relative and cross-package
 * modules after a global upgrade. Bun's package cache is immutable by version,
 * so changing the configured paths forces the server to import one consistent
 * plugin graph without requiring the external owner to restart the process.
 */
export async function resolveOpenCodePluginReferences(
  options: ResolveOpenCodePluginReferencesOptions = {},
): Promise<OpenCodePluginReferences> {
  const bun = options.bun ?? bunExecutable();
  const execute = options.execute ?? spawn;
  const installedPackage = options.installedPackage ?? resolvePackageDirectory;
  const installed = {
    modelProvider: installedPackage(MODEL_PROVIDER_PACKAGE),
    aiDecide: installedPackage(AI_DECIDE_PACKAGE),
  };
  const installedValues = Object.values(installed);
  if (installedValues.every((directory) => !withinNodeModules(directory))) return installed;
  if (installedValues.some((directory) => !withinNodeModules(directory))) {
    throw new Error("OpenCode plugins must both resolve from a workspace or installed packages.");
  }

  const cache = await execute(bun, ["pm", "cache"], {
    stdin: "ignore",
    stdout: "capture",
    stderr: "capture",
    forwardTerminationSignals: false,
  });
  if (cache.exitCode !== 0 || !cache.stdout.trim()) {
    throw new Error(`Unable to resolve Bun's package cache: ${cache.stderr.trim()}`);
  }
  const descriptors = [
    {
      name: MODEL_PROVIDER_PACKAGE,
      version: packageVersion(installed.modelProvider),
    },
    {
      name: AI_DECIDE_PACKAGE,
      version: packageVersion(installed.aiDecide),
    },
  ];
  const resolved = await execute(
    bun,
    ["-e", CACHE_RESOLVE_SCRIPT, cache.stdout.trim(), JSON.stringify(descriptors)],
    {
      stdin: "ignore",
      stdout: "capture",
      stderr: "capture",
      forwardTerminationSignals: false,
    },
  );
  if (resolved.exitCode !== 0) {
    throw new Error(`Unable to resolve cached OpenCode plugins: ${resolved.stderr.trim()}`);
  }
  const manifests = parseCachedManifests(resolved.stdout);
  const references = {
    modelProvider: cachedPackageDirectory(
      manifests,
      MODEL_PROVIDER_PACKAGE,
      installed.modelProvider,
    ),
    aiDecide: cachedPackageDirectory(manifests, AI_DECIDE_PACKAGE, installed.aiDecide),
  };
  return references;
}

/** Stable installed-plugin fingerprint used to synchronize OpenCode's background service. */
export function resolveOpenCodePluginFingerprint(references: OpenCodePluginReferences): string {
  return [
    `opencode=${OPENCODE_VERSION}`,
    `modelProvider=${encodeURIComponent(references.modelProvider)}@${packageVersion(references.modelProvider)}`,
    `aiDecide=${encodeURIComponent(references.aiDecide)}@${packageVersion(references.aiDecide)}`,
  ].join("\n");
}

/** Managed background-service fingerprint stored beside the global OpenCode config. */
export function openCodeServiceFingerprintPath(configPath: string): string {
  return join(dirname(configPath), SERVICE_FINGERPRINT_FILE);
}

function resolvePackageDirectory(name: string): string {
  const require = createRequire(import.meta.url);
  const manifestPath = require.resolve(`${name}/package.json`);
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { version?: unknown };
  if (typeof manifest.version !== "string") throw new Error(`${name} has no package version.`);
  return dirname(manifestPath);
}

function packageVersion(directory: string): string {
  const manifest = JSON.parse(readFileSync(join(directory, "package.json"), "utf8")) as {
    version?: unknown;
  };
  if (typeof manifest.version !== "string") {
    throw new Error(`${directory}/package.json has no package version.`);
  }
  return manifest.version;
}

function parseCachedManifests(output: string): Readonly<Record<string, unknown>> {
  try {
    const value: unknown = JSON.parse(output);
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("expected an object");
    }
    return value as Readonly<Record<string, unknown>>;
  } catch (error) {
    throw new Error(
      `Bun returned invalid cached package references: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

function cachedPackageDirectory(
  manifests: Readonly<Record<string, unknown>>,
  name: string,
  installed: string,
): string {
  const manifestPath = manifests[name];
  if (typeof manifestPath !== "string") {
    throw new Error(`Bun did not resolve cached package ${name}.`);
  }
  const directory = realpathSync(dirname(manifestPath));
  if (withinNodeModules(directory)) {
    throw new Error(`Bun resolved mutable node_modules path for cached package ${name}.`);
  }
  if (packageVersion(directory) !== packageVersion(installed)) {
    throw new Error(`Cached package ${name} does not match the installed version.`);
  }
  if (packageContentFingerprint(directory) !== packageContentFingerprint(installed)) {
    throw new Error(`Cached package ${name} does not match the installed package contents.`);
  }
  return directory;
}

function packageContentFingerprint(directory: string): string {
  const hash = createHash("sha256");
  const visit = (current: string): void => {
    for (const entry of readdirSync(current, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      if (entry.name === "node_modules" || entry.name === ".bun-tag") continue;
      const path = join(current, entry.name);
      const name = relative(directory, path);
      hash.update(name);
      hash.update("\0");
      if (entry.isDirectory()) {
        visit(path);
      } else if (entry.isSymbolicLink()) {
        hash.update(readlinkSync(path));
      } else if (entry.isFile()) {
        hash.update(readFileSync(path));
      }
      hash.update("\0");
    }
  };
  visit(directory);
  return hash.digest("hex");
}

function withinNodeModules(path: string): boolean {
  return path.split(sep).includes("node_modules");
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
