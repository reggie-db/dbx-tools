/** Workspace dependency and test selection used by generated Projen tasks. */
import { existsSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { readJsonFileSync, spawn, spawnSync, writeJsonFileSync } from "@dbx-tools/core";
import { findFilesSync } from "@dbx-tools/path";
import { log, sequence } from "@dbx-tools/shared-core";
import type { TasksManifest } from "projen";
import { recordedPackages, toPosix, workspaceDependencyNames } from "./packages.ts";

const logger = log.logger("projen:test");

/** Explicit test tiers shared by generated and dependency-aware runners. */
export const TEST_TIERS = ["unit", "integration", "smoke"] as const;

/** A deterministic correctness tier or the live-dependency smoke tier. */
export type TestTier = (typeof TEST_TIERS)[number];

/** Native Bun correctness policy: clean up descendants, isolate files, and impose no time budget. */
export const BUN_CORRECTNESS_ARGS = ["--no-orphans", "--isolate", "--timeout=0"] as const;

/** Native Vitest correctness policy: impose no test or hook elapsed-time budget. */
export const VITEST_CORRECTNESS_ARGS = ["--testTimeout=0", "--hookTimeout=0"] as const;

/** One recorded workspace package and its internal dependency edges. */
export interface WorkspaceGraphPackage {
  /** Published package name. */
  readonly name: string;
  /** Repository-relative package directory. */
  readonly path: string;
  /** Direct internal workspace dependencies. */
  readonly dependencies: readonly string[];
  /** Workspace packages that directly depend on this package. */
  readonly reverseDependencies: readonly string[];
}

/** Generated package dependency graph used for local test selection. */
export interface WorkspaceGraph {
  /** Recorded workspace packages sorted by package name. */
  readonly packages: readonly WorkspaceGraphPackage[];
}

/** Runtime workspace diagnostic or test-selection mode. */
export type DynamicTestMode = "focused" | "changed" | "graph";

/** Build the workspace and reverse-dependency graph from recorded package manifests. */
export function workspaceGraph(root: string): WorkspaceGraph {
  const packages = new Map<string, { path: string; manifest: Readonly<Record<string, unknown>> }>();
  for (const pkg of recordedPackages(root)) {
    if (pkg.name && pkg.manifest) {
      packages.set(pkg.name, { path: pkg.path, manifest: pkg.manifest });
    }
  }
  const reverse = new Map<string, Set<string>>();
  const rows = [...packages].map(([name, pkg]) => {
    const dependencies = new Set<string>();
    for (const dependency of workspaceDependencyNames(pkg.manifest, { includeDev: true })) {
      if (!packages.has(dependency)) continue;
      dependencies.add(dependency);
      const dependents = reverse.get(dependency) ?? new Set<string>();
      dependents.add(name);
      reverse.set(dependency, dependents);
    }
    return { name, path: pkg.path, dependencies: [...dependencies].sort() };
  });
  return {
    packages: rows
      .map((pkg) => ({
        ...pkg,
        reverseDependencies: [...(reverse.get(pkg.name) ?? [])].sort(),
      }))
      .sort((left, right) => left.name.localeCompare(right.name)),
  };
}

/** Write the generated workspace graph consumed by diagnostics and local tooling. */
export function writeWorkspaceGraph(root: string, graph: WorkspaceGraph): void {
  const path = join(root, ".projen", "workspace-graph.json");
  writeJsonFileSync(path, graph);
  logger.info(`wrote ${relative(root, path)}`);
}

/** Discover maintained tests, including colocated source tests, beneath a package. */
export function packageTestFiles(directory: string): string[] {
  return [
    ...findFilesSync("**/*.{test,spec}.{js,jsx,ts,tsx,mjs,cjs,mts,cts}", {
      cwd: directory,
      absolute: true,
      nodir: true,
      ignoreOptions: { test: false },
    }),
  ].sort();
}

/** Classify by explicit filename, never by a package or historical basename. */
export function workspaceTestTier(path: string): TestTier {
  if (path.includes(".smoke.test.") || path.includes(".smoke.spec.")) return "smoke";
  if (path.includes(".integration.test.") || path.includes(".integration.spec.")) {
    return "integration";
  }
  return "unit";
}

/** Every JavaScript and TypeScript test owned by the workspace. */
export function workspaceTestFiles(root: string, graph = workspaceGraph(root)): string[] {
  return [
    ...graph.packages.flatMap((pkg) => packageTestFiles(join(root, pkg.path))),
    ...packageTestFiles(join(root, "test")),
    ...packageTestFiles(join(root, "scripts")),
    ...packageTestFiles(join(root, "docs/scripts")),
  ];
}

function packageForPath(
  packagesByPath: readonly WorkspaceGraphPackage[],
  path: string,
): WorkspaceGraphPackage | undefined {
  const normalized = toPosix(path);
  return packagesByPath.find(
    (pkg) => normalized === pkg.path || normalized.startsWith(`${pkg.path}/`),
  );
}

function affectedPackages(graph: WorkspaceGraph, changed: readonly string[]): Set<string> | "all" {
  const byName = new Map(graph.packages.map((pkg) => [pkg.name, pkg]));
  const byPath = [...graph.packages].sort((left, right) => right.path.length - left.path.length);
  const affected = new Set<string>();
  const pending: string[] = [];
  for (const path of changed) {
    const pkg = packageForPath(byPath, path);
    if (!pkg) return "all";
    if (!affected.has(pkg.name)) pending.push(pkg.name);
  }
  while (pending.length > 0) {
    const name = pending.pop()!;
    if (affected.has(name)) continue;
    affected.add(name);
    pending.push(...(byName.get(name)?.reverseDependencies ?? []));
  }
  return affected;
}

function changedFiles(root: string, base?: string): string[] {
  const candidates = base ? [base] : ["origin/main", "main", "HEAD~1"];
  let committed: string[] = [];
  for (const candidate of candidates) {
    const result = spawnSync("git", ["diff", "--name-only", `${candidate}...HEAD`], {
      cwd: root,
      stdin: "ignore",
      stdout: "capture",
      stderr: "ignore",
    });
    if (result.exitCode === 0) {
      committed = result.stdoutLines.filter(Boolean);
      break;
    }
  }
  const working = spawnSync("git", ["diff", "--name-only", "HEAD"], {
    cwd: root,
    stdin: "ignore",
    stdout: "capture",
    stderr: "ignore",
    check: true,
  }).stdoutLines;
  const untracked = spawnSync("git", ["ls-files", "--others", "--exclude-standard"], {
    cwd: root,
    stdin: "ignore",
    stdout: "capture",
    stderr: "ignore",
    check: true,
  }).stdoutLines;
  return [...sequence(committed, working, untracked).filter(Boolean).distinct()].sort();
}

/** Select tests for dependency-aware local modes whose inputs cannot be generated. */
export function selectWorkspaceTests(
  root: string,
  graph: WorkspaceGraph,
  mode: Exclude<DynamicTestMode, "graph">,
  selections: readonly string[],
  base?: string,
  tier: TestTier | "all" = "unit",
): string[] {
  const inventory = workspaceTestFiles(root, graph);
  const all = inventory.filter((path) => tier === "all" || workspaceTestTier(path) === tier);
  let names: Set<string> | "all";
  if (mode === "changed") {
    const changed = changedFiles(root, base);
    if (changed.length === 0) return [];
    names = affectedPackages(graph, changed);
  } else {
    if (selections.length === 0) throw new Error("test:focused requires a package name or path");
    names = new Set<string>();
    const packagesByPath = [...graph.packages].sort(
      (left, right) => right.path.length - left.path.length,
    );
    const explicitFiles = new Set<string>();
    for (const value of selections) {
      const file = resolve(root, value);
      if (all.includes(file)) {
        explicitFiles.add(file);
        continue;
      }
      if (inventory.includes(file)) continue;
      const direct = graph.packages.find((pkg) => pkg.name === value);
      const byPath =
        direct ?? packageForPath(packagesByPath, toPosix(relative(root, resolve(root, value))));
      if (!byPath) throw new Error(`Unknown workspace package or path: ${value}`);
      names.add(byPath.name);
    }
    const selectedNames = names;
    return all.filter(
      (file) =>
        explicitFiles.has(file) ||
        graph.packages.some(
          (pkg) =>
            selectedNames.has(pkg.name) && toPosix(relative(root, file)).startsWith(`${pkg.path}/`),
        ),
    );
  }
  if (names === "all") return all;
  const paths = new Set(graph.packages.filter((pkg) => names.has(pkg.name)).map((pkg) => pkg.path));
  return all.filter((path) => {
    const relativePath = toPosix(relative(root, path));
    return [...paths].some((pkg) => relativePath.startsWith(`${pkg}/`));
  });
}

function runnerGroup(root: string, path: string): string {
  const relativePath = toPosix(relative(root, path));
  if (relativePath.startsWith("packages/js/shared/")) return "browser-shared";
  if (
    relativePath.startsWith("packages/js/ui/") ||
    relativePath.startsWith("packages/demo/client/")
  ) {
    return "react-ui";
  }
  if (relativePath.startsWith("projen/")) return "projen";
  if (relativePath.startsWith("docs/scripts/")) return "docs";
  if (relativePath.startsWith("packages/demo/")) return "demo";
  return "node";
}

/** Run selected tests in the established root runner groups. */
export async function runWorkspaceTests(root: string, files: readonly string[]): Promise<void> {
  if (files.length === 0) {
    logger.info("no tests selected");
    return;
  }
  const selected = new Set(files.map((file) => resolve(root, file)));
  const runners: { name: string; cwd: string; command: string; args: string[] }[] = [];
  const manifestPath = join(root, ".projen", "tasks.json");
  const manifest = existsSync(manifestPath)
    ? (readJsonFileSync(manifestPath) as TasksManifest)
    : undefined;
  for (const [name, task] of Object.entries(manifest?.tasks ?? {})) {
    for (const step of task.steps ?? []) {
      const args = step.execArgs;
      if (args?.[0] !== "bunx" || args[1] !== "vitest" || args[2] !== "run") continue;
      const cwd = resolve(root, step.cwd ?? ".");
      const paths = args.slice(3).filter((arg) => selected.has(resolve(cwd, arg)));
      if (paths.length === 0) continue;
      const ownedTests = new Set(packageTestFiles(cwd));
      const selectedArgs = args
        .slice(1)
        .filter((arg) => !ownedTests.has(resolve(cwd, arg)) || selected.has(resolve(cwd, arg)));
      for (const path of paths) selected.delete(resolve(cwd, path));
      runners.push({ name, cwd, command: args[0], args: selectedArgs });
    }
  }
  const groups = new Map<string, string[]>();
  for (const file of files) {
    if (!selected.has(resolve(root, file))) continue;
    const name = runnerGroup(root, file);
    const paths = groups.get(name) ?? [];
    paths.push(relative(root, file));
    groups.set(name, paths);
  }
  for (const [name, paths] of groups) {
    runners.push({
      name,
      cwd: root,
      command: "bun",
      args: ["test", ...BUN_CORRECTNESS_ARGS, ...paths],
    });
  }
  const run = async ({ name, cwd, command, args }: (typeof runners)[number]) => ({
    name,
    result: await spawn(command, args, {
      cwd,
      stdin: "ignore",
      stdout: "inherit",
      stderr: "inherit",
    }),
  });
  const results = [];
  if (process.env.DBX_TOOLS_SEQUENTIAL_VALIDATION === "1") {
    for (const runner of runners) results.push(await run(runner));
  } else {
    results.push(...(await Promise.all(runners.map(run))));
  }
  const failed = results.filter(({ result }) => result.exitCode !== 0);
  if (failed.length > 0) {
    throw new Error(`Test groups failed: ${failed.map(({ name }) => name).join(", ")}`);
  }
}
