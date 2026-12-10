/**
 * Register exact local package modules with Bun's runtime plugin API.
 *
 * @module
 */

import { pathToFileURL } from "node:url";
import { configUtils } from "@dbx-tools/core";
import { discoverPackages } from "../packages/discovery.ts";
import type {
  DiscoveredPackage,
  PackageDiscoverySnapshot,
} from "../packages/options.ts";
import { DevLinkOptionsSchema, type DevLinkOptionsInput } from "./options.ts";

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
      (a, b) =>
        a.directory.length - b.directory.length ||
        a.directory.localeCompare(b.directory),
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
  const mappings: LocalPackageMapping[] = [];
  for (const pkg of selectedPackages(snapshot, resolved.duplicatePolicy, warnings)) {
    for (const unsupported of pkg.unsupportedExports) {
      warnings.push(`Unsupported local export for ${pkg.name}: ${unsupported}`);
    }
    for (const entry of pkg.exports) {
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
