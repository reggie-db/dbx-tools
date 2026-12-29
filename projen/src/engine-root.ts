/**
 * Resolution of the projen engine package root.
 *
 * Deliberately projen-free and dependency-light, so locating the engine's
 * install never pulls in projen itself.
 */
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { root } from "@dbx-tools/core";
import { memoize } from "@dbx-tools/shared-core";

const ENGINE_PKG = "@dbx-tools/projen";

/**
 * Absolute path to the projen engine package root.
 *
 * Walks up from this module with `@dbx-tools/core`'s `root` (the nearest package
 * bounded by the enclosing npm/git root), so it resolves both in-repo and when
 * installed as a dependency. `memoize` caches only a successful result, so a
 * throw is retried on the next call.
 */
export const resolvePkgRoot = memoize((): string => {
  const found = root(dirname(fileURLToPath(import.meta.url)));
  if (!found) throw new Error(`${ENGINE_PKG} package root not found`);
  return found;
});
