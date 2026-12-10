/**
 * Built-in ignore glob patterns for file scanning and watching.
 *
 * This module owns the pattern catalog and option toggles only. Each group is
 * compiled into {@link PathMatchPredicate} instances via {@link toPathMatcher};
 * composition (`and`/`or`/`negate`) lives in {@link ./match}.
 *
 * Consumers:
 * - {@link ignorePatterns} - yields the enabled glob strings (for projen
 *   prettier/gitignore). Pass `{ test: false }` there: the `test` group is for
 *   filesystem scanning only (skip test dirs when discovering packages /
 *   watching), not for VCS or formatter ignore files.
 * - {@link ignorePathMatcher} - returns a single {@link PathMatcher} for
 *   {@link findFiles} and {@link watchFiles} (keeps `test: true` by default).
 *
 * This is the repository owner for generated, dependency, VCS, temporary, test,
 * and lockfile ignore policy. Extend these groups instead of copying ignore
 * lists into individual generators or watchers.
 *
 * @module
 */

import { npmRegistry } from "@dbx-tools/core";
import { type Sequence, memoize, sequence } from "@dbx-tools/shared-core";
import { PathMatcher, PathMatchPredicate, toPathMatcher } from "./match.ts";
import { directoryNamePattern, fileExtensionPattern } from "./pattern.ts";

/** Toggles for each built-in ignore group; omitted flags default to `true`. */
export type IgnorePatternOptions = {
  /**
   * Legacy umbrella for dependency, build, and system groups. Omitted values
   * default to `true`; an explicitly supplied group overrides this value.
   */
  defaults?: boolean;
  /** JavaScript, Python, and other package-manager dependency directories. */
  dependencies?: boolean;
  /** Generated outputs, caches, coverage, and build artifacts. */
  build?: boolean;
  /** Operating-system metadata and application-data directories. */
  system?: boolean;
  /** Hidden dot-files and dot-directories (`.git`, `.vscode`, `.gitignore`, etc.). */
  dot?: boolean;
  /** Temporary directories (`tmp`, `.tmp`, `scratch`, etc.). */
  temp?: boolean;
  /**
   * Test directories and `*.test.*` / `*.spec.*` naming conventions.
   * Scanning/watch default on; omit (`false`) when emitting `.gitignore` /
   * `.prettierignore` so tests stay tracked and formatable.
   */
  test?: boolean;
  /**
   * Lockfile ignore group (`package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`,
   * `bun.lockb`, etc.).
   *
   * - `true` - always ignore lockfiles.
   * - `false` - never ignore lockfiles.
   * - `"auto"` (default) - ignore when the active npm registry is not the public
   *   npm registry (`registry.npmjs.org`), e.g. a company-internal registry.
   */
  lock?: boolean | "auto";
};

/** Host of the public npm registry; anything else is treated as private. */
const PUBLIC_NPM_REGISTRY_HOST = "registry.npmjs.org";

/**
 * Memoized probe for {@link IgnorePatternOptions.lock} `"auto"`.
 *
 * Resolves the active registry through `@dbx-tools/core`'s
 * {@link project.npmRegistry} and returns `true` when it is not the public npm
 * registry - a lockfile produced against a private mirror pins URLs that other
 * machines cannot reach, so it should not be committed.
 */
const lockIgnoreMatchersAutoEnabled = memoize(() => {
  const registry = npmRegistry();
  return registry !== undefined && registry.hostname !== PUBLIC_NPM_REGISTRY_HOST;
});

/** Resolves whether the lockfile ignore group is enabled for the given options. */
function lockIgnoreMatchersEnabled(options?: IgnorePatternOptions): boolean {
  const value = options?.lock ?? "auto";
  if (value === "auto") {
    return lockIgnoreMatchersAutoEnabled();
  }
  return value;
}

/**
 * Compiles glob strings into a `{ [glob]: PathMatchPredicate }` map.
 *
 * Keying by the source glob de-dupes and keeps each matcher beside its pattern.
 */
function compileMatchers(patterns: readonly string[]): Record<string, PathMatchPredicate> {
  return Object.fromEntries(patterns.map((glob) => [glob, toPathMatcher(glob)]));
}

/** Package-manager dependency directories. */
const dependencyIgnoreMatchers = compileMatchers(
  [
    "node_modules",
    "bower_components",
    "jspm_packages",
    "venv",
    "virtualenv",
    "site-packages",
    "__pycache__",
  ].map((name) => directoryNamePattern(name)),
);

/** Build artifacts, generated outputs, caches, coverage, and logs. */
const buildIgnoreMatchers = compileMatchers([
  ...["log", "tsbuildinfo"].map((ext) => fileExtensionPattern(ext)),
  "**/*-debug.log*",
  "**/yarn-error.log*",
  "**/*.egg-info/**",
  ...[
    "dist",
    "build",
    "out",
    "coverage",
    "generated",
    ".cache",
    ".parcel-cache",
    ".turbo",
    ".next",
    ".nuxt",
    ".svelte-kit",
    ".pnpm-store",
    ".nyc_output",
  ].map((name) => directoryNamePattern(name)),
]);

/** Operating-system files and large per-user application-data trees. */
const systemIgnoreMatchers = compileMatchers([
  "**/.DS_Store",
  "**/Thumbs.db",
  "**/Desktop.ini",
  ...["Library", "AppData"].map((name) => directoryNamePattern(name)),
]);

/**
 * Historical default ignored `lib`. Keep that general scanning behavior while
 * allowing source-index consumers to enable the explicit build group without
 * losing source packages that intentionally live below `lib`.
 */
const legacyDefaultIgnoreMatchers = compileMatchers([directoryNamePattern("lib")]);

/** Hidden dot-files and dot-directories such as `.git`, `.vscode`, `.idea`, etc. */
const dotIgnoreMatchers = compileMatchers(
  [".*"].flatMap((glob) => [`**/${glob}`, directoryNamePattern(glob, false)]),
);

/** Temporary directories, including hidden variants (`.tmp`, etc.). */
const tempIgnoreMatchers = compileMatchers(
  ["temp", "tmp", "temps", "scratch"]
    .flatMap((name) => [name, `.${name}`])
    .map((name) => directoryNamePattern(name)),
);

/** Test directories and common test-file naming conventions. */
const testIgnoreMatchers = compileMatchers([
  ...["test", "tests", "__tests__", "__snapshots__"]
    .flatMap((name) => [name, `.${name}`])
    .map((name) => directoryNamePattern(name)),
  "**/*.test.*",
  "**/*.spec.*",
  "**/test.*",
  "**/spec.*",
]);

/** Lockfiles (`package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`, `bun.lockb`, …). */
const lockIgnoreMatchers = compileMatchers([
  "**/bun.lockb",
  ...["json", "yaml", "yml"].map((ext) => `**/*-lock.${ext}`),
  ...["lock"].map((ext) => fileExtensionPattern(ext)),
]);

/**
 * Collects the pre-compiled matcher maps for each enabled built-in group.
 *
 * Group toggles come from `options`; the lock group also respects
 * {@link lockIgnoreMatchersEnabled} (`lock: "auto"` probes the npm registry).
 */
function ignoreMatchPredicates(
  options?: IgnorePatternOptions,
): Record<string, PathMatchPredicate>[] {
  const ignoreMatchRecords: Record<string, PathMatchPredicate>[] = [];
  const defaults = options?.defaults ?? true;
  if (options?.dependencies ?? defaults) ignoreMatchRecords.push(dependencyIgnoreMatchers);
  if (options?.build ?? defaults) ignoreMatchRecords.push(buildIgnoreMatchers);
  if (options?.system ?? defaults) ignoreMatchRecords.push(systemIgnoreMatchers);
  if (
    defaults &&
    options?.dependencies === undefined &&
    options?.build === undefined &&
    options?.system === undefined
  ) {
    ignoreMatchRecords.push(legacyDefaultIgnoreMatchers);
  }
  if (options?.temp ?? true) ignoreMatchRecords.push(tempIgnoreMatchers);
  if (options?.test ?? true) ignoreMatchRecords.push(testIgnoreMatchers);
  if (options?.dot ?? true) ignoreMatchRecords.push(dotIgnoreMatchers);
  if (lockIgnoreMatchersEnabled(options)) ignoreMatchRecords.push(lockIgnoreMatchers);
  return ignoreMatchRecords;
}

/**
 * Yields the glob strings for each enabled built-in ignore group.
 *
 * Useful when a consumer needs literal patterns (e.g. projen `.gitignore` /
 * `.prettierignore`) rather than a compiled {@link PathMatcher}. For those
 * file emitters pass `{ test: false }` - the test group belongs to scanning
 * only ({@link ignorePathMatcher}), not VCS/formatter ignores.
 *
 * @param options - Group toggles; omitted flags default to enabled.
 */
export function ignorePatterns(options?: IgnorePatternOptions): Sequence<string> {
  return sequence(ignoreMatchPredicates(options)).flatMap(Object.keys).distinct();
}

/**
 * Returns a {@link PathMatcher} for paths ignored by the enabled built-in groups.
 *
 * Matchers for each group are compiled once at module load; `options` only
 * selects which groups participate. The lock group is included when
 * {@link lockIgnoreMatchersEnabled} returns `true`.
 *
 * @param options - Group toggles; omitted flags default to enabled.
 */
export function ignorePathMatcher(options?: IgnorePatternOptions): PathMatcher {
  const predicates = ignoreMatchPredicates(options).flatMap(Object.values);
  return toPathMatcher(...predicates);
}
