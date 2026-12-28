/**
 * Resolve exact runtime package exports for Bun development linking.
 *
 * @module
 */

import { isAbsolute, resolve } from "node:path";
import type { PackageExport } from "./options.ts";

const CONDITIONS = ["bun", "development", "import", "default"] as const;
const TYPE_ONLY_CONDITIONS = new Set(["types", "typings"]);

interface ExportResolution {
  readonly target?: string;
  readonly condition?: string;
  readonly unsupported?: string;
}

/** Result of resolving exact package exports from one manifest. */
export interface ResolvedPackageExports {
  /** Exact package root and subpath mappings. */
  readonly exports: PackageExport[];
  /** Wildcard or otherwise unsupported export entries. */
  readonly unsupported: string[];
}

function targetResolution(value: unknown, inheritedCondition?: string): ExportResolution {
  if (typeof value === "string") {
    if (value.includes("*")) return { unsupported: value };
    return { target: value, condition: inheritedCondition ?? "exports" };
  }
  if (Array.isArray(value)) {
    for (const candidate of value) {
      const result = targetResolution(candidate, inheritedCondition);
      if (result.target || result.unsupported) return result;
    }
    return {};
  }
  if (value === null || typeof value !== "object") return {};
  const record = value as Record<string, unknown>;
  for (const condition of CONDITIONS) {
    if (!(condition in record)) continue;
    const result = targetResolution(record[condition], condition);
    if (result.target || result.unsupported) return result;
  }
  for (const [condition, candidate] of Object.entries(record)) {
    if (TYPE_ONLY_CONDITIONS.has(condition)) continue;
    const result = targetResolution(candidate, condition);
    if (result.target || result.unsupported) return result;
  }
  return {};
}

function absoluteTarget(directory: string, target: string): string | undefined {
  if (!target.startsWith(".") && !isAbsolute(target)) return undefined;
  return resolve(directory, target);
}

/**
 * Resolve a package manifest's exact root and explicit subpath exports.
 *
 * Conditional branches use `bun`, `development`, `import`, then `default`.
 * Type-only branches are ignored. Wildcard exports are reported instead of
 * being registered as misleading exact mappings.
 */
export function resolvePackageExports(
  name: string,
  directory: string,
  manifest: Readonly<Record<string, unknown>>,
): ResolvedPackageExports {
  const exports: PackageExport[] = [];
  const unsupported: string[] = [];
  const add = (specifier: string, value: unknown, fallbackCondition?: string): void => {
    if (specifier.includes("*")) {
      unsupported.push(specifier);
      return;
    }
    const resolution = targetResolution(value, fallbackCondition);
    if (resolution.unsupported) {
      unsupported.push(`${specifier} -> ${resolution.unsupported}`);
      return;
    }
    if (!resolution.target || !resolution.condition) return;
    const target = absoluteTarget(directory, resolution.target);
    if (!target) {
      unsupported.push(`${specifier} -> ${resolution.target}`);
      return;
    }
    exports.push({ specifier, target, condition: resolution.condition });
  };

  const manifestExports = manifest.exports;
  if (typeof manifestExports === "string" || Array.isArray(manifestExports)) {
    add(name, manifestExports);
  } else if (manifestExports && typeof manifestExports === "object") {
    const entries = Object.entries(manifestExports as Record<string, unknown>);
    const subpaths = entries.some(([key]) => key.startsWith("."));
    if (subpaths) {
      for (const [key, value] of entries) {
        if (key === ".") add(name, value);
        else if (key.startsWith("./")) add(`${name}/${key.slice(2)}`, value);
        else unsupported.push(key);
      }
    } else {
      add(name, manifestExports);
    }
  } else {
    for (const field of ["module", "main"] as const) {
      if (typeof manifest[field] !== "string") continue;
      add(name, manifest[field], field);
      if (exports.length > 0) break;
    }
  }

  exports.sort((a, b) =>
    a.specifier === b.specifier
      ? a.target.localeCompare(b.target)
      : a.specifier.localeCompare(b.specifier),
  );
  unsupported.sort();
  return { exports, unsupported };
}
