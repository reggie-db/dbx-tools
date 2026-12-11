/**
 * Generic workspace package discovery used by the development supervisor.
 *
 * @module
 */

import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { root as projectRoot } from "@dbx-tools/core";
import { findFilesSync } from "@dbx-tools/path";
import { isRecord } from "@dbx-tools/shared-core";

/** Parsed package information needed by watcher ownership and graph selection. */
export interface WorkspacePackage {
  /** Absolute package directory. */
  readonly dir: string;
  /** Package name when the manifest declares one. */
  readonly name?: string;
  /** Parsed package manifest. */
  readonly manifest?: Readonly<Record<string, unknown>>;
}

/** Resolve the nearest project root, falling back to the supplied directory. */
export function resolveWorkspaceRoot(cwd: string = process.cwd()): string {
  return resolve(projectRoot(cwd) ?? cwd);
}

function readManifest(path: string): Readonly<Record<string, unknown>> | undefined {
  try {
    const value: unknown = JSON.parse(readFileSync(path, "utf8"));
    return isRecord(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Discover named and unnamed package manifests below a project root without
 * relying on Projen-generated workspace metadata.
 */
export function workspacePackages(root: string): WorkspacePackage[] {
  const packages: WorkspacePackage[] = [];
  for (const manifestPath of findFilesSync("**/package.json", {
    cwd: root,
    absolute: true,
    ignoreOptions: {
      defaults: false,
      dependencies: true,
      build: true,
      system: true,
      dot: true,
      temp: false,
      test: false,
      lock: false,
    },
  })) {
    if (!existsSync(manifestPath)) continue;
    const manifest = readManifest(manifestPath);
    const name = typeof manifest?.name === "string" ? manifest.name : undefined;
    packages.push({
      dir: dirname(manifestPath),
      ...(name ? { name } : {}),
      ...(manifest ? { manifest } : {}),
    });
  }
  return packages.sort(
    (left, right) => right.dir.length - left.dir.length || left.dir.localeCompare(right.dir),
  );
}

function dependencyNames(manifest: Readonly<Record<string, unknown>>): string[] {
  const result = new Set<string>();
  for (const field of ["dependencies", "optionalDependencies", "peerDependencies"] as const) {
    const dependencies = manifest[field];
    if (!isRecord(dependencies)) continue;
    for (const name of Object.keys(dependencies)) result.add(name);
  }
  return [...result].sort();
}

/** Package directory plus its transitive local runtime dependencies. */
export function workspaceDependencyDirectories(
  packageName: string,
  packages: readonly WorkspacePackage[],
): string[] {
  const byName = new Map(
    packages.flatMap((pkg) => (pkg.name && pkg.manifest ? [[pkg.name, pkg] as const] : [])),
  );
  const directories = new Set<string>();
  const visit = (name: string): void => {
    const pkg = byName.get(name);
    if (!pkg || directories.has(pkg.dir)) return;
    directories.add(pkg.dir);
    for (const dependency of dependencyNames(pkg.manifest!)) visit(dependency);
  };
  visit(packageName);
  return [...directories].sort();
}
