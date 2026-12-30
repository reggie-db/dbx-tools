/**
 * Lazy installation of the packages a `dbx` command needs.
 *
 * Optional peers declared by the CLI manifest are installed into the CLI
 * package's own `node_modules` the first time a command that needs them runs, so
 * its modules resolve them like any other dependency. Versions come from that
 * manifest: workspace packages are pinned to the CLI version and third-party
 * packages to the catalog range, both materialized at publish time. Its
 * `overrides` apply to the installation as they do in the workspace.
 *
 * Bun resolves every `devDependencies` entry of the project it installs into.
 * The published manifest lists the whole workspace there, so the first
 * installation replaces them with the installed packages, which later
 * installations extend.
 *
 * @module
 */
import { existsSync, realpathSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { installPackage } from "@antfu/install-pkg";
import {
  bunExecutable,
  executableOnPath,
  readJsonFileSync,
  spawn,
  withFileLock,
  writeJsonFileSync,
} from "@dbx-tools/core";
import { isRecord } from "@dbx-tools/shared-core";
import { satisfies, valid, validRange } from "semver";

import { PACKAGE_IDENTIFIER } from "../index.ts";
import { bunRegistryArgs } from "./bun.ts";
import { FEATURE_PACKAGES, type FeatureName } from "./features/features.ts";

/** Replaceable boundaries for package installation. */
export interface EnsurePackagesOptions {
  /** Package directory whose manifest declares the versions. Defaults to this CLI package. */
  readonly root?: string;
  /** Package installer. Defaults to `@antfu/install-pkg`. */
  readonly install?: typeof installPackage;
}

/** Set in a relaunched process so a package that stays unresolvable cannot loop. */
const RELAUNCHED_ENVIRONMENT = "DBX_TOOLS_CLI_PACKAGES_RELAUNCHED";
/** Manifest field that records the published `devDependencies` were replaced. */
const INSTALLED_FIELD = "dbxToolsLazyPackages";
const MODULE_DIRECTORY = dirname(fileURLToPath(import.meta.url));
/** Roots this process installed into, where its resolver may keep failed lookups. */
const installedRoots = new Set<string>();
const PROCESS_STARTED_MS = Date.now() - process.uptime() * 1000;

/**
 * Whether an installation finished after this process started. Bun keeps the
 * directory listings it read at startup, so such a process may not see the new
 * packages even when a fresh lookup finds them.
 */
function installedSinceStart(root: string): boolean {
  const modified = statSync(join(root, "bun.lock"), { throwIfNoEntry: false })?.mtimeMs;
  return modified !== undefined && modified > PROCESS_STARTED_MS;
}

/** Nearest directory at or above `start` whose manifest is named `name`. */
function namedPackageRoot(start: string, name: string): string | undefined {
  let current = start;
  while (true) {
    const manifest = join(current, "package.json");
    if (existsSync(manifest)) {
      const value = readJsonFileSync(manifest);
      if (isRecord(value) && value.name === name) return current;
    }
    const parent = dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
}

const RESOLUTION_FAILURES = new Set(["MODULE_NOT_FOUND", "ERR_PACKAGE_PATH_NOT_EXPORTED"]);

/**
 * Version of the `name` package whose entry point resolves from `root`, if any.
 *
 * The version comes from the manifest that owns the resolved entry, so a stale
 * or partially extracted copy without an importable entry counts as missing.
 */
function resolvedVersion(root: string, name: string): string | undefined {
  let entry: string;
  try {
    entry = createRequire(join(root, "package.json")).resolve(name);
  } catch (error) {
    if (RESOLUTION_FAILURES.has((error as NodeJS.ErrnoException).code ?? "")) return undefined;
    throw error;
  }
  const directory = namedPackageRoot(dirname(entry), name);
  return directory ? manifestVersion(directory) : undefined;
}

/**
 * Version of the first `name` manifest on the lookup path from `root`, read from
 * disk. Bun's resolver keeps failed lookups for the life of the process, so a
 * check repeated after another process installed the package reads the file
 * system directly.
 */
function storedVersion(root: string, name: string): string | undefined {
  for (const path of createRequire(join(root, "package.json")).resolve.paths(name) ?? []) {
    const directory = join(path, name);
    if (existsSync(join(directory, "package.json"))) return manifestVersion(directory);
  }
  return undefined;
}

function manifestVersion(directory: string): string | undefined {
  const value = readJsonFileSync(join(directory, "package.json"));
  return isRecord(value) && typeof value.version === "string" ? value.version : undefined;
}

function matchesSpecifier(version: string, specifier: string): boolean {
  if (valid(specifier)) return version === valid(specifier);
  if (validRange(specifier)) return satisfies(version, specifier, { includePrerelease: true });
  return true;
}

function declaredSpecifier(peers: Readonly<Record<string, unknown>>, name: string): string {
  const specifier = peers[name];
  if (typeof specifier !== "string" || !specifier) {
    throw new Error(`${name} is not declared as a peer dependency of the dbx CLI`);
  }
  return specifier;
}

function missingPackages(
  root: string,
  packages: readonly string[],
  peers: Readonly<Record<string, unknown>>,
  installedVersion: (root: string, name: string) => string | undefined,
): string[] {
  return packages
    .filter((name) => {
      const version = installedVersion(root, name);
      return version === undefined || !matchesSpecifier(version, declaredSpecifier(peers, name));
    })
    .map((name) => `${name}@${declaredSpecifier(peers, name)}`);
}

/**
 * Install the packages that are missing or at a version their declared peer
 * specifier does not accept. Concurrent callers install once. Resolves to
 * whether this process must start again to import them: it installed packages,
 * or another process installed packages after this one started.
 *
 * Does nothing when no manifest sits beside the code, as in a compiled service
 * executable that bundles everything it runs. Installs only into a package a
 * package manager placed under `node_modules`; a source checkout keeps its
 * manifest and installs through its own workspace.
 */
export async function ensurePackages(
  packages: readonly string[],
  options: EnsurePackagesOptions = {},
): Promise<boolean> {
  if (packages.length === 0) return false;
  const root = options.root ?? namedPackageRoot(MODULE_DIRECTORY, PACKAGE_IDENTIFIER);
  if (!root) return false;
  const manifestPath = join(root, "package.json");
  const peers = peerDependencies(readJsonFileSync(manifestPath));
  // Checks run under the lock so a concurrent installation never shows a
  // partially written package tree.
  const install = async (): Promise<boolean> => {
    const unresolvable = missingPackages(root, packages, peers, resolvedVersion);
    if (unresolvable.length === 0) return installedSinceStart(root);
    // After an installation by this process, or by another since this one
    // started, the resolver may still hold earlier failed lookups, so trust the
    // file system. Otherwise, a stored package that does not resolve is broken.
    const stored = missingPackages(root, packages, peers, storedVersion);
    const missing = installedSinceStart(root) || installedRoots.has(root) ? stored : unresolvable;
    if (missing.length === 0) return true;
    const broken = missing.some((specifier) => !stored.includes(specifier));
    const unresolved = missing.filter((specifier) => /@(?:workspace|catalog):/.test(specifier));
    if (unresolved.length > 0) {
      throw new Error(
        `${unresolved.join(", ")} must be installed by the workspace; run bun install from its root`,
      );
    }
    if (!realpathSync(root).split(sep).includes("node_modules")) {
      throw new Error(
        `${missing.join(", ")} must be installed by the project at ${root}; it is not an installed package`,
      );
    }
    process.stderr.write(`Installing dbx command packages: ${missing.join(", ")}\n`);
    replacePublishedDevDependencies(manifestPath);
    // Bun saves a package that is also an optional peer only as a development
    // dependency, which later installations keep.
    await (options.install ?? installPackage)(missing, {
      cwd: root,
      dev: true,
      packageManager: bunExecutable(),
      additionalArgs: [
        "--no-progress",
        "--no-summary",
        ...(broken ? ["--force"] : []),
        ...bunRegistryArgs(["add"]),
      ],
    });
    installedRoots.add(root);
    return true;
  };
  return withFileLock(["dbx-tools-cli-packages", root], install);
}

function peerDependencies(manifest: unknown): Readonly<Record<string, unknown>> {
  return isRecord(manifest) && isRecord(manifest.peerDependencies) ? manifest.peerDependencies : {};
}

function replacePublishedDevDependencies(manifestPath: string): void {
  const manifest = readJsonFileSync(manifestPath);
  if (!isRecord(manifest) || manifest[INSTALLED_FIELD] === true) return;
  writeJsonFileSync(manifestPath, { ...manifest, devDependencies: {}, [INSTALLED_FIELD]: true });
}

/** Install the packages one `dbx` command needs before its modules load. */
export function ensureFeature(
  feature: FeatureName,
  options: EnsurePackagesOptions = {},
): Promise<boolean> {
  return ensurePackages(FEATURE_PACKAGES[feature], options);
}

/**
 * Make `packages` resolvable for the current invocation.
 *
 * Bun installs these packages and some use its APIs, so a bin that started
 * under Node first runs the same command line under Bun. When any package was
 * missing, the command line runs again in a fresh process once they are
 * installed, so every module resolves against them without re-running a failed
 * import. A relaunching process exits with its child's status.
 */
export async function preparePackages(
  packages: readonly string[],
  options: EnsurePackagesOptions = {},
): Promise<void> {
  if (packages.length === 0) return;
  if (!process.versions.bun) {
    if (!executableOnPath("bun")) {
      throw new Error("This command runs on Bun. Install it from https://bun.sh, then try again.");
    }
    // Node's own flags mean nothing to Bun.
    await relaunch(bunExecutable(), process.argv.slice(1), process.env);
  }
  // Child processes of this command prepare their own packages independently.
  const relaunchedProcess = process.env[RELAUNCHED_ENVIRONMENT] !== undefined;
  delete process.env[RELAUNCHED_ENVIRONMENT];
  if (!(await ensurePackages(packages, options))) return;
  if (relaunchedProcess) {
    throw new Error(
      `Packages ${packages.join(", ")} are installed but cannot be resolved; ` +
        "reinstall the dbx CLI to replace its command packages",
    );
  }
  await relaunch(process.execPath, [...process.execArgv, ...process.argv.slice(1)], {
    ...process.env,
    [RELAUNCHED_ENVIRONMENT]: "1",
  });
}

/** Run this command again in a new process and exit with its status. */
async function relaunch(command: string, args: string[], env: NodeJS.ProcessEnv): Promise<never> {
  const child = await spawn(command, args, {
    env,
    stdin: "inherit",
    stdout: "inherit",
    stderr: "inherit",
  });
  process.exit(child.exitCode);
}

/** {@link preparePackages} for one `dbx` command's package set. */
export function prepareFeature(feature: FeatureName): Promise<void> {
  return preparePackages(FEATURE_PACKAGES[feature]);
}
