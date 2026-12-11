/**
 * Register exact local package modules with Bun's runtime plugin API.
 *
 * @module
 */

import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { configUtils } from "@dbx-tools/core";
import { DevLinkOptionsSchema, type DevLinkOptionsInput } from "./options.ts";
import { discoverPackages } from "../packages/discovery.ts";
import { resolvePackageExports } from "../packages/exports.ts";
import type { DiscoveredPackage, PackageDiscoverySnapshot } from "../packages/options.ts";

/** One exact module mapping registered with Bun. */
export interface LocalPackageMapping {
  /** Bare package or explicit subpath specifier. */
  readonly specifier: string;
  /** Absolute local module target. */
  readonly target: string;
  /** Local package directory selected for the mapping. */
  readonly packageDirectory: string;
}

/** Result of one Bun local-package registration. */
export interface LocalPackageRegistration {
  /** Discovery snapshot used to build the mappings. */
  readonly snapshot: PackageDiscoverySnapshot;
  /** Exact mappings installed with `builder.module()`. */
  readonly mappings: readonly LocalPackageMapping[];
  /** Duplicate and unsupported-export diagnostics. */
  readonly warnings: readonly string[];
}

function consumerPackageMappings(
  names: readonly string[],
  warnings: string[],
): LocalPackageMapping[] {
  const mappings: LocalPackageMapping[] = [];
  for (const name of [...new Set(names)].sort()) {
    let manifestPath: string;
    try {
      manifestPath = Bun.resolveSync(`${name}/package.json`, process.cwd());
    } catch (error) {
      throw new Error(`Consumer package ${name} is not installed from ${process.cwd()}`, {
        cause: error,
      });
    }
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as Record<string, unknown>;
    if (manifest.name !== name) {
      throw new Error(`Resolved consumer manifest for ${name} declares ${String(manifest.name)}`);
    }
    const directory = dirname(manifestPath);
    const resolved = resolvePackageExports(name, directory, manifest);
    for (const unsupported of resolved.unsupported) {
      warnings.push(`Unsupported consumer export for ${name}: ${unsupported}`);
    }
    for (const entry of resolved.exports) {
      if (entry.specifier.endsWith("/package.json")) continue;
      mappings.push({
        specifier: entry.specifier,
        target: entry.target,
        packageDirectory: directory,
      });
    }
  }
  return mappings;
}

function selectedPackages(
  snapshot: PackageDiscoverySnapshot,
  duplicatePolicy: "warn" | "error",
  warnings: string[],
): DiscoveredPackage[] {
  const byName = new Map<string, DiscoveredPackage[]>();
  for (const pkg of snapshot.packages) {
    const current = byName.get(pkg.name) ?? [];
    current.push(pkg);
    byName.set(pkg.name, current);
  }
  const selected: DiscoveredPackage[] = [];
  for (const [name, packages] of [...byName].sort(([a], [b]) => a.localeCompare(b))) {
    packages.sort(
      (a, b) => a.directory.length - b.directory.length || a.directory.localeCompare(b.directory),
    );
    if (packages.length > 1) {
      const message =
        `Duplicate local package ${name}; selected ${packages[0]!.directory} from ` +
        packages.map((pkg) => pkg.directory).join(", ");
      if (duplicatePolicy === "error") throw new Error(message);
      warnings.push(message);
    }
    selected.push(packages[0]!);
  }
  return selected;
}

/**
 * Discover local packages and register every exact root and subpath export.
 *
 * Duplicate package names select the shortest directory path, then lexical
 * order. Wildcard exports are reported and are never registered as exact names.
 */
export async function registerLocalPackages(
  options?: DevLinkOptionsInput,
): Promise<LocalPackageRegistration> {
  if (typeof Bun === "undefined" || typeof Bun.plugin !== "function") {
    throw new Error("Local package linking requires the Bun runtime");
  }
  const resolved = configUtils.resolveOpts(DevLinkOptionsSchema, options);
  const snapshot = await discoverPackages(resolved);
  const warnings: string[] = [];
  const mappings = consumerPackageMappings(resolved.consumerPackages, warnings);
  const consumerSpecifiers = new Set(mappings.map(({ specifier }) => specifier));
  for (const pkg of selectedPackages(snapshot, resolved.duplicatePolicy, warnings)) {
    for (const unsupported of pkg.unsupportedExports) {
      warnings.push(`Unsupported local export for ${pkg.name}: ${unsupported}`);
    }
    for (const entry of pkg.exports) {
      if (consumerSpecifiers.has(entry.specifier)) {
        warnings.push(`Consumer package mapping for ${entry.specifier} overrides ${pkg.directory}`);
        continue;
      }
      mappings.push({
        specifier: entry.specifier,
        target: entry.target,
        packageDirectory: pkg.directory,
      });
    }
  }
  mappings.sort((a, b) => a.specifier.localeCompare(b.specifier));
  for (const warning of warnings) console.warn(warning);

  Bun.plugin({
    name: "@dbx-tools/dev-local-packages",
    setup(builder) {
      for (const mapping of mappings) {
        builder.module(mapping.specifier, async () => ({
          exports: await import(pathToFileURL(mapping.target).href),
          loader: "object",
        }));
      }
    },
  });
  return { snapshot, mappings, warnings };
}
