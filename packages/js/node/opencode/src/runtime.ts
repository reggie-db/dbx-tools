/** Install the supported OpenCode CLI, configure plugins, and launch it. */

import { createHash } from "node:crypto";
import {
  constants,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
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
const PLUGIN_CAPSULE_FORMAT = 1;
const PLUGIN_CAPSULE_MANIFEST = "capsule.json";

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
  readonly cacheDirectory?: string;
  readonly execute?: typeof spawn;
  readonly immutablePackage?: (directory: string) => string;
  readonly installedPackage?: (name: string) => string;
}

interface PackageSnapshotSource {
  readonly directory: string;
  readonly link: boolean;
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
 * Resolve a version-specific, self-contained plugin capsule.
 *
 * OpenCode servers are intentionally long lived. Referencing mutable
 * `node_modules` directories lets Bun retain stale relative and cross-package
 * modules after a global upgrade. Referencing Bun's package cache directly is
 * also invalid because cached package directories do not contain a resolvable
 * dependency tree. A content-addressed capsule copies the exact installed
 * package graph once, then gives OpenCode a new immutable module tree whenever
 * plugin contents change.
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
  return pluginCapsuleReferences(
    installed,
    options.cacheDirectory ?? defaultPluginCapsuleDirectory(),
    options.immutablePackage
      ? async () =>
          (directory: string): PackageSnapshotSource => ({
            directory: options.immutablePackage!(directory),
            link: true,
          })
      : async () => resolveImmutablePackageGraph(installed, bun, execute),
  );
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

async function resolveImmutablePackageGraph(
  installed: OpenCodePluginReferences,
  bun: string,
  execute: typeof spawn,
): Promise<(directory: string) => PackageSnapshotSource> {
  const sources = collectPackageGraph(Object.values(installed));
  const cache = await execute(bun, ["pm", "cache"], {
    stdin: "ignore",
    stdout: "capture",
    stderr: "capture",
    forwardTerminationSignals: false,
  });
  if (cache.exitCode !== 0 || !cache.stdout.trim()) {
    throw new Error(`Unable to resolve Bun's package cache: ${cache.stderr.trim()}`);
  }
  const cacheDirectory = cache.stdout.trim();
  const fingerprints = new Map<string, string>();
  const fingerprint = (directory: string): string => {
    const source = realpathSync(directory);
    const existing = fingerprints.get(source);
    if (existing) return existing;
    const value = packageContentFingerprint(source);
    fingerprints.set(source, value);
    return value;
  };
  const immutable = new Map<string, PackageSnapshotSource>();
  const cacheListings = new Map<string, readonly string[]>();
  for (const source of sources) {
    const manifest = packageManifest(source);
    const expected = fingerprint(source);
    const cached = cachedPackageCandidates(
      cacheDirectory,
      manifest.name,
      manifest.version,
      cacheListings,
    ).find((candidate) => fingerprint(candidate) === expected);
    immutable.set(
      source,
      cached ? { directory: cached, link: true } : { directory: source, link: false },
    );
  }
  return (directory) => {
    const source = realpathSync(directory);
    const cached = immutable.get(source);
    if (!cached) throw new Error(`No immutable package snapshot resolved for ${source}.`);
    return cached;
  };
}

function collectPackageGraph(roots: readonly string[]): string[] {
  const packages = new Set<string>();
  const visit = (directory: string): void => {
    const source = realpathSync(directory);
    if (packages.has(source)) return;
    packages.add(source);
    const manifest = packageManifest(source);
    const optional = new Set(Object.keys(manifest.optionalDependencies ?? {}));
    const dependencies = {
      ...(manifest.dependencies ?? {}),
      ...(manifest.optionalDependencies ?? {}),
      ...requiredPeerDependencies(manifest),
    };
    for (const name of Object.keys(dependencies).sort()) {
      try {
        visit(resolvePackageDependency(source, name));
      } catch (error) {
        if (optional.has(name)) continue;
        throw new Error(
          `Unable to collect ${manifest.name}@${manifest.version}: dependency ${name} is not installed.`,
          { cause: error },
        );
      }
    }
  };
  for (const root of roots) visit(root);
  return [...packages].sort();
}

function cachedPackageCandidates(
  cacheDirectory: string,
  name: string,
  version: string,
  listings: Map<string, readonly string[]>,
): string[] {
  const segments = name.startsWith("@") ? name.split("/") : [name];
  const parent = segments.length === 2 ? join(cacheDirectory, segments[0]!) : cacheDirectory;
  const packageName = segments.at(-1)!;
  if (!existsSync(parent)) return [];
  const prefix = `${packageName}@${version}`;
  let entries = listings.get(parent);
  if (!entries) {
    entries = readdirSync(parent, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
    listings.set(parent, entries);
  }
  return entries
    .filter((entry) => entry === prefix || entry.startsWith(`${prefix}@`))
    .map((entry) => realpathSync(join(parent, entry)));
}

interface PluginCapsuleManifest {
  readonly format: number;
  readonly modelProvider: string;
  readonly modelProviderGraph: string;
  readonly aiDecide: string;
  readonly aiDecideGraph: string;
}

async function pluginCapsuleReferences(
  installed: OpenCodePluginReferences,
  cacheDirectory: string,
  snapshotSource: () => Promise<(directory: string) => PackageSnapshotSource>,
): Promise<OpenCodePluginReferences> {
  const graphFingerprint = createPackageGraphFingerprinter();
  const modelProviderGraph = graphFingerprint(installed.modelProvider);
  const aiDecideGraph = graphFingerprint(installed.aiDecide);
  const identity = createHash("sha256")
    .update(
      JSON.stringify({
        format: PLUGIN_CAPSULE_FORMAT,
        modelProvider: {
          version: packageVersion(installed.modelProvider),
          graph: modelProviderGraph,
        },
        aiDecide: {
          version: packageVersion(installed.aiDecide),
          graph: aiDecideGraph,
        },
      }),
    )
    .digest("hex");
  const destination = join(cacheDirectory, identity);
  const expectedGraphs = { modelProvider: modelProviderGraph, aiDecide: aiDecideGraph };
  if (existsSync(destination)) return readPluginCapsule(destination, installed, expectedGraphs);

  mkdirSync(cacheDirectory, { recursive: true });
  const staging = mkdtempSync(join(cacheDirectory, `.${identity}.`));
  try {
    const snapshots = await snapshotSource();
    const packages = join(staging, "packages");
    mkdirSync(packages, { recursive: true });
    const copies = new Map<string, string>();
    const contents = new Map<string, string>();
    const modelProvider = snapshotPackage(
      installed.modelProvider,
      packages,
      copies,
      contents,
      graphFingerprint,
      snapshots,
    );
    const aiDecide = snapshotPackage(
      installed.aiDecide,
      packages,
      copies,
      contents,
      graphFingerprint,
      snapshots,
    );
    const manifest: PluginCapsuleManifest = {
      format: PLUGIN_CAPSULE_FORMAT,
      modelProvider: relative(staging, modelProvider),
      modelProviderGraph,
      aiDecide: relative(staging, aiDecide),
      aiDecideGraph,
    };
    writeFileSync(join(staging, PLUGIN_CAPSULE_MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`);
    try {
      renameSync(staging, destination);
    } catch (error) {
      if (!existsSync(destination)) throw error;
    }
  } finally {
    if (existsSync(staging)) rmSync(staging, { recursive: true, force: true });
  }
  return readPluginCapsule(destination, installed, expectedGraphs);
}

function snapshotPackage(
  sourceDirectory: string,
  packagesDirectory: string,
  copies: Map<string, string>,
  contents: Map<string, string>,
  graphFingerprint: (directory: string) => string,
  snapshotSource: (directory: string) => PackageSnapshotSource,
): string {
  const source = realpathSync(sourceDirectory);
  const existing = copies.get(source);
  if (existing) return existing;
  const manifest = packageManifest(source);
  const contentKey = `${manifest.name}@${manifest.version}\0${graphFingerprint(source)}`;
  const shared = contents.get(contentKey);
  if (shared) {
    copies.set(source, shared);
    return shared;
  }
  const key = createHash("sha256").update(contentKey).digest("hex");
  const destination = join(packagesDirectory, key);
  copies.set(source, destination);
  contents.set(contentKey, destination);
  mkdirSync(destination, { recursive: true });
  const snapshot = snapshotSource(source);
  if (snapshot.link) {
    linkPackageContents(snapshot.directory, destination);
  } else {
    cpSync(snapshot.directory, destination, {
      recursive: true,
      mode: constants.COPYFILE_FICLONE,
      filter: (path) => !["node_modules", ".bun-tag"].includes(path.split(sep).at(-1)!),
    });
  }

  const optional = new Set([
    ...Object.keys(manifest.optionalDependencies ?? {}),
    ...Object.entries(manifest.peerDependenciesMeta ?? {})
      .filter(([, metadata]) => metadata.optional)
      .map(([name]) => name),
  ]);
  const dependencies = {
    ...(manifest.dependencies ?? {}),
    ...(manifest.optionalDependencies ?? {}),
    ...requiredPeerDependencies(manifest),
  };
  for (const name of Object.keys(dependencies).sort()) {
    let dependency: string;
    try {
      dependency = resolvePackageDependency(source, name);
    } catch (error) {
      if (optional.has(name)) continue;
      throw new Error(
        `Unable to snapshot ${manifest.name}@${manifest.version}: dependency ${name} is not installed.`,
        { cause: error },
      );
    }
    const snapshot = snapshotPackage(
      dependency,
      packagesDirectory,
      copies,
      contents,
      graphFingerprint,
      snapshotSource,
    );
    const link = packageLink(destination, name);
    mkdirSync(dirname(link), { recursive: true });
    symlinkSync(relative(dirname(link), snapshot), link, "dir");
  }
  return destination;
}

function linkPackageContents(sourceDirectory: string, destination: string): void {
  const source = realpathSync(sourceDirectory);
  for (const entry of readdirSync(source, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".bun-tag") continue;
    symlinkSync(
      join(source, entry.name),
      join(destination, entry.name),
      entry.isDirectory() ? "dir" : "file",
    );
  }
}

function readPluginCapsule(
  directory: string,
  installed: OpenCodePluginReferences,
  expectedGraphs: Readonly<Record<keyof OpenCodePluginReferences, string>>,
): OpenCodePluginReferences {
  const manifest = JSON.parse(
    readFileSync(join(directory, PLUGIN_CAPSULE_MANIFEST), "utf8"),
  ) as Partial<PluginCapsuleManifest>;
  if (
    manifest.format !== PLUGIN_CAPSULE_FORMAT ||
    typeof manifest.modelProvider !== "string" ||
    manifest.modelProviderGraph !== expectedGraphs.modelProvider ||
    typeof manifest.aiDecide !== "string" ||
    manifest.aiDecideGraph !== expectedGraphs.aiDecide
  ) {
    throw new Error(`Invalid OpenCode plugin capsule at ${directory}.`);
  }
  const references = {
    modelProvider: join(directory, manifest.modelProvider),
    aiDecide: join(directory, manifest.aiDecide),
  };
  validateCapsulePackage(MODEL_PROVIDER_PACKAGE, references.modelProvider, installed.modelProvider);
  validateCapsulePackage(AI_DECIDE_PACKAGE, references.aiDecide, installed.aiDecide);
  return references;
}

function validateCapsulePackage(name: string, capsule: string, installed: string): void {
  if (
    packageVersion(capsule) !== packageVersion(installed) ||
    packageContentFingerprint(capsule) !== packageContentFingerprint(installed)
  ) {
    throw new Error(`OpenCode plugin capsule ${name} does not match the installed package.`);
  }
}

function packageLink(directory: string, name: string): string {
  const segments = name.startsWith("@") ? name.split("/") : [name];
  if (
    segments.some((segment) => !segment || segment === "." || segment === "..") ||
    (name.startsWith("@") && segments.length !== 2) ||
    (!name.startsWith("@") && segments.length !== 1)
  ) {
    throw new Error(`Invalid package name ${JSON.stringify(name)}.`);
  }
  return join(directory, "node_modules", ...segments);
}

function packageManifest(directory: string): {
  readonly name: string;
  readonly version: string;
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly optionalDependencies?: Readonly<Record<string, string>>;
  readonly peerDependencies?: Readonly<Record<string, string>>;
  readonly peerDependenciesMeta?: Readonly<Record<string, { readonly optional?: boolean }>>;
} {
  const manifest = JSON.parse(readFileSync(join(directory, "package.json"), "utf8")) as {
    name?: unknown;
    version?: unknown;
    dependencies?: unknown;
    optionalDependencies?: unknown;
    peerDependencies?: unknown;
    peerDependenciesMeta?: unknown;
  };
  if (typeof manifest.name !== "string" || typeof manifest.version !== "string") {
    throw new Error(`${directory}/package.json has no package identity.`);
  }
  return {
    name: manifest.name,
    version: manifest.version,
    ...(recordOfStrings(manifest.dependencies)
      ? { dependencies: manifest.dependencies as Readonly<Record<string, string>> }
      : {}),
    ...(recordOfStrings(manifest.optionalDependencies)
      ? { optionalDependencies: manifest.optionalDependencies as Readonly<Record<string, string>> }
      : {}),
    ...(recordOfStrings(manifest.peerDependencies)
      ? { peerDependencies: manifest.peerDependencies as Readonly<Record<string, string>> }
      : {}),
    ...(peerDependencyMetadata(manifest.peerDependenciesMeta)
      ? { peerDependenciesMeta: manifest.peerDependenciesMeta }
      : {}),
  };
}

function recordOfStrings(value: unknown): value is Readonly<Record<string, string>> {
  return Boolean(
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.values(value).every((entry) => typeof entry === "string"),
  );
}

function peerDependencyMetadata(
  value: unknown,
): value is Readonly<Record<string, { readonly optional?: boolean }>> {
  return Boolean(
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.values(value).every(
      (entry) =>
        entry &&
        typeof entry === "object" &&
        !Array.isArray(entry) &&
        (!("optional" in entry) || typeof entry.optional === "boolean"),
    ),
  );
}

function requiredPeerDependencies(
  manifest: ReturnType<typeof packageManifest>,
): Readonly<Record<string, string>> {
  return Object.fromEntries(
    Object.entries(manifest.peerDependencies ?? {}).filter(
      ([name]) => !manifest.peerDependenciesMeta?.[name]?.optional,
    ),
  );
}

function defaultPluginCapsuleDirectory(): string {
  return join(process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache"), "dbx-tools", "opencode");
}

function createPackageGraphFingerprinter(): (directory: string) => string {
  const complete = new Map<string, string>();
  const visiting = new Map<string, string>();
  const visit = (current: string): string => {
    const source = realpathSync(current);
    const cached = complete.get(source);
    if (cached) return cached;
    const manifest = packageManifest(source);
    const localIdentity = JSON.stringify({
      name: manifest.name,
      version: manifest.version,
      state: packageStateFingerprint(source),
    });
    const cycle = visiting.get(source);
    if (cycle) return cycle;
    const cycleIdentity = createHash("sha256").update(`cycle\0${localIdentity}`).digest("hex");
    visiting.set(source, cycleIdentity);
    const optional = new Set([
      ...Object.keys(manifest.optionalDependencies ?? {}),
      ...Object.entries(manifest.peerDependenciesMeta ?? {})
        .filter(([, metadata]) => metadata.optional)
        .map(([name]) => name),
    ]);
    const dependencies = {
      ...(manifest.dependencies ?? {}),
      ...(manifest.optionalDependencies ?? {}),
      ...requiredPeerDependencies(manifest),
    };
    const graph = Object.keys(dependencies)
      .sort()
      .flatMap((name) => {
        try {
          return [[name, visit(resolvePackageDependency(source, name))] as const];
        } catch (error) {
          if (optional.has(name)) return [];
          throw new Error(
            `Unable to fingerprint ${manifest.name}@${manifest.version}: dependency ${name} is not installed.`,
            { cause: error },
          );
        }
      });
    visiting.delete(source);
    const fingerprint = createHash("sha256")
      .update(JSON.stringify({ localIdentity, graph }))
      .digest("hex");
    complete.set(source, fingerprint);
    return fingerprint;
  };
  return visit;
}

function packageStateFingerprint(directory: string): string {
  const hash = createHash("sha256");
  const visit = (current: string, prefix = ""): void => {
    for (const entry of readdirSync(current, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      if (entry.name === "node_modules" || entry.name === ".bun-tag") continue;
      const path = join(current, entry.name);
      const name = prefix ? join(prefix, entry.name) : entry.name;
      const stat = statSync(path);
      hash.update(name);
      hash.update("\0");
      hash.update(`${stat.size}\0${stat.mtimeMs}\0`);
      if (entry.isDirectory()) visit(path, name);
    }
  };
  visit(directory);
  return hash.digest("hex");
}

function resolvePackageDependency(directory: string, name: string): string {
  const segments = name.startsWith("@") ? name.split("/") : [name];
  if (
    segments.some((segment) => !segment || segment === "." || segment === "..") ||
    (name.startsWith("@") && segments.length !== 2) ||
    (!name.startsWith("@") && segments.length !== 1)
  ) {
    throw new Error(`Invalid package name ${JSON.stringify(name)}.`);
  }
  let current = directory;
  while (true) {
    const manifest = join(current, "node_modules", ...segments, "package.json");
    if (existsSync(manifest)) return realpathSync(dirname(manifest));
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  throw new Error(`Cannot resolve ${name} from ${directory}.`);
}

function packageContentFingerprint(directory: string): string {
  const hash = createHash("sha256");
  const visit = (current: string, prefix = ""): void => {
    for (const entry of readdirSync(current, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      if (entry.name === "node_modules" || entry.name === ".bun-tag") continue;
      const path = join(current, entry.name);
      const name = prefix ? join(prefix, entry.name) : entry.name;
      hash.update(name);
      hash.update("\0");
      if (entry.isDirectory()) {
        visit(path, name);
      } else if (entry.isSymbolicLink()) {
        const target = statSync(path);
        if (target.isDirectory()) visit(realpathSync(path), name);
        else if (target.isFile()) hash.update(readFileSync(path));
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
