/**
 * Cached local package discovery with check-lock-check refresh coordination.
 *
 * @module
 */

import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { configUtils, readJsonFile, relativePathWithin, writeJsonFile } from "@dbx-tools/core";
import { ignorePatterns, toPathMatcher, type PathMatcher } from "@dbx-tools/path";
import { toStableKey } from "@dbx-tools/shared-core";
import { withLock } from "loqkit";
import { resolvePackageExports } from "./exports.ts";
import {
  PACKAGE_DISCOVERY_CACHE_VERSION,
  PACKAGE_DISCOVERY_PROFILE_VERSION,
  DiscoveredPackageSchema,
  PackageDiscoveryOptionsSchema,
  PackageDiscoverySnapshotSchema,
  type DiscoveredPackage,
  type PackageDiscoveryIssue,
  type PackageDiscoveryOptions,
  type PackageDiscoveryOptionsInput,
  type PackageDiscoverySnapshot,
  type PackageManifestInventoryEntry,
} from "./options.ts";

interface ResultSettings {
  readonly version: number;
  readonly profileVersion: number;
  readonly roots: readonly string[];
  readonly include: readonly string[];
  readonly exclude: readonly string[];
  readonly respectIgnore: boolean;
  readonly ignores: {
    readonly dependencies: boolean;
    readonly build: boolean;
    readonly system: boolean;
    readonly hidden: boolean;
    readonly temporary: boolean;
    readonly tests: boolean;
  };
}

interface NormalizedDiscovery {
  readonly options: PackageDiscoveryOptions;
  readonly settings: ResultSettings;
  readonly settingsHash: string;
  readonly cachePath: string;
}

interface CachedSnapshot {
  readonly snapshot: PackageDiscoverySnapshot;
  readonly mtimeMs: number;
}

interface ReadResult {
  readonly package?: DiscoveredPackage;
  readonly issue?: PackageDiscoveryIssue;
}

function expandHome(path: string): string {
  if (path === "~") return homedir();
  if (path.startsWith(`~${sep}`) || path.startsWith("~/")) {
    return resolve(homedir(), path.slice(2));
  }
  return resolve(path);
}

function sortedUnique(values: readonly string[]): string[] {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b));
}

function groupValue(
  explicit: boolean | undefined,
  defaultIgnores: boolean,
  profileDefault: boolean,
): boolean {
  return explicit ?? (defaultIgnores ? profileDefault : false);
}

function normalizedDiscovery(options?: PackageDiscoveryOptionsInput): NormalizedDiscovery {
  const resolved = configUtils.resolveOpts(PackageDiscoveryOptionsSchema, options);
  const roots = sortedUnique(resolved.root.map(expandHome));
  const cacheDirectory = expandHome(resolved.cacheDirectory);
  const settings: ResultSettings = {
    version: PACKAGE_DISCOVERY_CACHE_VERSION,
    profileVersion: PACKAGE_DISCOVERY_PROFILE_VERSION,
    roots,
    include: sortedUnique(resolved.include),
    exclude: sortedUnique(resolved.exclude),
    respectIgnore: resolved.respectIgnore,
    ignores: {
      dependencies: groupValue(resolved.ignoreDependencies, resolved.defaultIgnores, true),
      build: groupValue(resolved.ignoreBuildOutputs, resolved.defaultIgnores, true),
      system: groupValue(resolved.ignoreSystemData, resolved.defaultIgnores, true),
      hidden: groupValue(resolved.ignoreHiddenPaths, resolved.defaultIgnores, true),
      temporary: groupValue(resolved.ignoreTemporaryPaths, resolved.defaultIgnores, false),
      tests: groupValue(resolved.ignoreTests, resolved.defaultIgnores, false),
    },
  };
  const settingsHash = createHash("sha256").update(toStableKey(settings)).digest("hex");
  return {
    options: { ...resolved, root: roots, cacheDirectory },
    settings,
    settingsHash,
    cachePath: join(cacheDirectory, settingsHash, "index.json"),
  };
}

/**
 * Return the settings-keyed cache snapshot path without traversing the filesystem.
 */
export function packageDiscoveryCachePath(options?: PackageDiscoveryOptionsInput): string {
  return normalizedDiscovery(options).cachePath;
}

async function readCachedSnapshot(
  path: string,
  settingsHash: string,
): Promise<CachedSnapshot | undefined> {
  try {
    const [value, fileStat] = await Promise.all([readJsonFile(path), stat(path)]);
    const snapshot = PackageDiscoverySnapshotSchema.parse(value);
    if (snapshot.settingsHash !== settingsHash) return undefined;
    return { snapshot, mtimeMs: fileStat.mtimeMs };
  } catch {
    return undefined;
  }
}

function fresh(snapshot: PackageDiscoverySnapshot, now: number, intervalMs: number): boolean {
  return now - snapshot.checkedAt <= intervalMs;
}

function rootRelativePath(path: string, roots: readonly string[]): string | undefined {
  let selected: string | undefined;
  for (const root of roots) {
    const candidate = relativePathWithin(root, path);
    if (candidate === undefined) continue;
    if (selected === undefined || candidate.length < selected.length) selected = candidate;
  }
  return selected?.split(sep).join("/");
}

function included(path: string, roots: readonly string[], matcher?: PathMatcher): boolean {
  if (!matcher) return true;
  const relativePath = rootRelativePath(path, roots);
  return relativePath !== undefined && matcher(relativePath);
}

function inventoriesEqual(
  previous: readonly PackageManifestInventoryEntry[],
  next: readonly PackageManifestInventoryEntry[],
): boolean {
  if (previous.length !== next.length) return false;
  for (let index = 0; index < previous.length; index++) {
    const a = previous[index]!;
    const b = next[index]!;
    if (a.path !== b.path || a.size !== b.size || a.mtimeMs !== b.mtimeMs) return false;
  }
  return true;
}

function inventorySort(a: PackageManifestInventoryEntry, b: PackageManifestInventoryEntry): number {
  return a.path.localeCompare(b.path);
}

function packageSort(a: DiscoveredPackage, b: DiscoveredPackage): number {
  return (
    a.name.localeCompare(b.name) ||
    a.directory.length - b.directory.length ||
    a.directory.localeCompare(b.directory)
  );
}

function duplicateLocations(packages: readonly DiscoveredPackage[]): Record<string, string[]> {
  const locations = new Map<string, string[]>();
  for (const pkg of packages) {
    const current = locations.get(pkg.name) ?? [];
    current.push(pkg.directory);
    locations.set(pkg.name, current);
  }
  return Object.fromEntries(
    [...locations]
      .filter(([, paths]) => paths.length > 1)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, paths]) => [
        name,
        sortedUnique(paths).sort((a, b) => a.length - b.length || a.localeCompare(b)),
      ]),
  );
}

async function readManifest(path: string, signal: AbortSignal): Promise<ReadResult> {
  let text: string;
  try {
    text = await readFile(path, { encoding: "utf8", signal });
  } catch (error) {
    if (signal.aborted) throw error;
    return {
      issue: {
        path,
        kind: "unreadable",
        message: "Package manifest could not be read",
      },
    };
  }
  let manifest: unknown;
  try {
    manifest = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  } catch {
    return {
      issue: {
        path,
        kind: "invalid",
        message: "Package manifest is not valid JSON",
      },
    };
  }
  if (manifest === null || typeof manifest !== "object") {
    return {
      issue: {
        path,
        kind: "unnamed",
        message: "Package manifest has no non-empty name",
      },
    };
  }
  const record = manifest as Record<string, unknown>;
  if (typeof record.name !== "string" || record.name.trim().length === 0) {
    return {
      issue: {
        path,
        kind: "unnamed",
        message: "Package manifest has no non-empty name",
      },
    };
  }
  const directory = dirname(path);
  const resolved = resolvePackageExports(record.name, directory, record);
  return {
    package: DiscoveredPackageSchema.parse({
      name: record.name,
      directory,
      manifestPath: path,
      exports: resolved.exports,
      unsupportedExports: resolved.unsupported,
    }),
  };
}

class ManifestReadPool {
  readonly #jobs: number;
  readonly #signal: AbortSignal;
  readonly #queue: string[] = [];
  readonly #results: ReadResult[] = [];
  readonly #running = new Set<Promise<void>>();
  #error: unknown;

  constructor(jobs: number, signal: AbortSignal) {
    this.#jobs = jobs;
    this.#signal = signal;
  }

  enqueue(path: string): void {
    this.#queue.push(path);
    this.#pump();
  }

  async finish(): Promise<readonly ReadResult[]> {
    this.#pump();
    while (this.#running.size > 0) await Promise.all([...this.#running]);
    if (this.#error !== undefined) throw this.#error;
    return this.#results;
  }

  #pump(): void {
    while (this.#running.size < this.#jobs && this.#queue.length > 0) {
      const path = this.#queue.shift()!;
      const task = readManifest(path, this.#signal)
        .then((result) => {
          this.#results.push(result);
        })
        .catch((error: unknown) => {
          this.#error ??= error;
        })
        .finally(() => {
          this.#running.delete(task);
          this.#pump();
        });
      this.#running.add(task);
    }
  }
}

function ripgrepArguments(settings: ResultSettings, threads: number): string[] {
  const patterns = [
    ...ignorePatterns({
      defaults: false,
      dependencies: settings.ignores.dependencies,
      build: settings.ignores.build,
      system: settings.ignores.system,
      dot: settings.ignores.hidden,
      temp: settings.ignores.temporary,
      test: settings.ignores.tests,
      lock: false,
    }),
    ...settings.exclude,
  ];
  return [
    "--files",
    "--null",
    "--no-config",
    "--line-buffered",
    ...(settings.respectIgnore ? ["--no-require-git"] : ["--no-ignore"]),
    ...(!settings.ignores.hidden ? ["--hidden"] : []),
    "--threads",
    String(threads),
    "--glob",
    "package.json",
    ...patterns.flatMap((pattern) => ["--glob", `!${pattern}`]),
    "--",
    ...settings.roots,
  ];
}

async function scanSnapshot(
  normalized: NormalizedDiscovery,
  previous?: PackageDiscoverySnapshot,
): Promise<PackageDiscoverySnapshot> {
  const { options, settings, settingsHash } = normalized;
  for (const root of settings.roots) {
    const rootStat = await stat(root);
    if (!rootStat.isDirectory()) {
      throw new Error(`Package discovery root is not a directory: ${root}`);
    }
  }
  const rg = Bun.which("rg");
  if (!rg) throw new Error("Package discovery requires ripgrep (rg) on PATH");

  const includeMatcher =
    settings.include.length > 0 ? toPathMatcher(...settings.include) : undefined;
  const previousInventory = new Map(previous?.inventory.map((entry) => [entry.path, entry]));
  const inventory: PackageManifestInventoryEntry[] = [];
  const seen = new Set<string>();
  const controller = new AbortController();
  const readPool = new ManifestReadPool(options.jobs, controller.signal);
  let changed = previous === undefined;
  let readsStarted = false;
  const startReads = (): void => {
    if (readsStarted) return;
    readsStarted = true;
    for (const entry of inventory) readPool.enqueue(entry.path);
  };
  if (changed) startReads();

  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, options.scanTimeoutMs);
  timer.unref?.();

  const child = Bun.spawn([rg, ...ripgrepArguments(settings, options.threads)], {
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
    signal: controller.signal,
  });
  const stderr = new Response(child.stderr).text();

  try {
    const decoder = new TextDecoder();
    let carry = "";
    const reader = child.stdout.getReader();
    while (true) {
      const { done, value: chunk } = await reader.read();
      if (done) break;
      carry += decoder.decode(chunk, { stream: true });
      let end: number;
      while ((end = carry.indexOf("\0")) !== -1) {
        const raw = carry.slice(0, end);
        carry = carry.slice(end + 1);
        if (!raw) continue;
        const path = resolve(raw);
        if (seen.has(path) || !included(path, settings.roots, includeMatcher)) continue;
        seen.add(path);
        const fileStat = await stat(path);
        const entry = { path, size: fileStat.size, mtimeMs: fileStat.mtimeMs };
        const readingBeforeEntry = readsStarted;
        inventory.push(entry);
        if (!changed) {
          const old = previousInventory.get(path);
          if (!old || old.size !== entry.size || old.mtimeMs !== entry.mtimeMs) {
            changed = true;
            startReads();
          }
        }
        if (readingBeforeEntry) readPool.enqueue(path);
      }
    }
    carry += decoder.decode();
    if (carry) throw new Error("ripgrep returned an unterminated package manifest path");
    const exitCode = await child.exited;
    const errorText = (await stderr).trim();
    if (timedOut) {
      throw new Error(`Package discovery timed out after ${options.scanTimeoutMs}ms`);
    }
    if (exitCode !== 0 && exitCode !== 1) {
      throw new Error(
        `ripgrep package discovery exited with ${exitCode}${errorText ? `: ${errorText}` : ""}`,
      );
    }
  } catch (error) {
    child.kill();
    clearTimeout(timer);
    if (timedOut) {
      throw new Error(`Package discovery timed out after ${options.scanTimeoutMs}ms`, {
        cause: error,
      });
    }
    throw error;
  }

  inventory.sort(inventorySort);
  if (!changed && !inventoriesEqual(previous!.inventory, inventory)) {
    changed = true;
    startReads();
  }

  const now = Date.now();
  if (!changed) {
    clearTimeout(timer);
    return {
      ...previous!,
      checkedAt: now,
      inventory,
    };
  }

  let results: readonly ReadResult[];
  try {
    results = await readPool.finish();
    if (timedOut) {
      throw new Error(`Package discovery timed out after ${options.scanTimeoutMs}ms`);
    }
  } finally {
    clearTimeout(timer);
  }
  const packages = results
    .flatMap((result) => (result.package ? [result.package] : []))
    .sort(packageSort);
  const issues = results
    .flatMap((result) => (result.issue ? [result.issue] : []))
    .sort((a, b) => a.path.localeCompare(b.path));
  return PackageDiscoverySnapshotSchema.parse({
    version: PACKAGE_DISCOVERY_CACHE_VERSION,
    profileVersion: PACKAGE_DISCOVERY_PROFILE_VERSION,
    settingsHash,
    checkedAt: now,
    scannedAt: now,
    inventory,
    packages,
    duplicates: duplicateLocations(packages),
    issues,
  });
}

/**
 * Discover every local package matching the resolved roots and ignore profile.
 *
 * Fresh cache hits do not traverse the filesystem. Stale cached scans compare
 * manifest stats first and begin manifest reads immediately when the first
 * changed or added path is observed. With no cache, reads begin with the first
 * discovered path while the remaining path/stat inventory is still collected.
 */
export async function discoverPackages(
  options?: PackageDiscoveryOptionsInput,
): Promise<PackageDiscoverySnapshot> {
  const normalized = normalizedDiscovery(options);
  const now = Date.now();
  if (!normalized.options.cache) return scanSnapshot(normalized);

  const initial = await readCachedSnapshot(normalized.cachePath, normalized.settingsHash);
  if (
    initial &&
    !normalized.options.forceRefresh &&
    fresh(initial.snapshot, now, normalized.options.refreshIntervalMs)
  ) {
    return initial.snapshot;
  }

  const preLockMtime = initial?.mtimeMs ?? -1;
  let accepted: PackageDiscoverySnapshot | undefined;
  const result = await withLock(
    {
      cachePath: normalized.cachePath,
      settingsHash: normalized.settingsHash,
      preLockMtime,
    },
    async () => {
      const current = await readCachedSnapshot(normalized.cachePath, normalized.settingsHash);
      const snapshot = await scanSnapshot(normalized, current?.snapshot ?? initial?.snapshot);
      await writeJsonFile(normalized.cachePath, snapshot, {
        atomic: true,
        createDirectory: true,
      });
      return snapshot;
    },
    {
      key: normalized.settingsHash,
      // Loqkit otherwise derives the namespace from the working directory, which would let
      // processes sharing this cache take different locks.
      namespace: "@dbx-tools/dev",
      // Native flock depends on whether fs-ext built, and holders of it skip the polling lock.
      scope: { flock: false },
      lockDirectory: join(normalized.options.cacheDirectory, ".locks"),
      timeout: normalized.options.lockTimeoutMs,
      predicate: async ({ state }) => {
        if (state === "predicate-before") return true;
        const current = await readCachedSnapshot(normalized.cachePath, normalized.settingsHash);
        if (current && current.mtimeMs > preLockMtime) {
          accepted = current.snapshot;
          return false;
        }
        return true;
      },
    },
  );
  if (result.value) return result.value;
  if (accepted) return accepted;
  throw new Error("Package discovery refresh ended without a cache snapshot");
}
