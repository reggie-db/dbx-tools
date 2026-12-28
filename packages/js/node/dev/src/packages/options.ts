/**
 * Serialized options and cache records for local package discovery.
 *
 * @module
 */

import { availableParallelism, homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";

const cores = Math.max(1, availableParallelism());

/** Cache record format version. Increment when persisted fields change. */
export const PACKAGE_DISCOVERY_CACHE_VERSION = 1;
/** Ignore and result-selection profile version. Increment when result policy changes. */
export const PACKAGE_DISCOVERY_PROFILE_VERSION = 1;

/** Default cache freshness in milliseconds. */
export const PACKAGE_DISCOVERY_REFRESH_INTERVAL_MS = 10_000;
/** Default concurrent manifest reads, scaled to available CPU parallelism. */
export const PACKAGE_DISCOVERY_JOBS = Math.min(32, Math.max(4, cores * 4));
/** Default ripgrep worker threads, scaled to available CPU parallelism. */
export const PACKAGE_DISCOVERY_THREADS = Math.min(8, cores);
/** Default scan timeout in milliseconds, scaled and bounded by CPU parallelism. */
export const PACKAGE_DISCOVERY_SCAN_TIMEOUT_MS = Math.min(
  180_000,
  Math.max(60_000, 30_000 + 5_000 * cores),
);
/** Default lock timeout in milliseconds. */
export const PACKAGE_DISCOVERY_LOCK_TIMEOUT_MS = PACKAGE_DISCOVERY_SCAN_TIMEOUT_MS + 30_000;

const StringListSchema = z.array(z.string().min(1));

/**
 * CLI-ready package discovery configuration.
 *
 * Per-group ignore flags are optional so an explicitly supplied value can
 * override `defaultIgnores`.
 */
export const PackageDiscoveryOptionsSchema = z
  .object({
    root: StringListSchema.default([homedir()])
      .describe(
        "Root directory to scan; repeat to scan multiple roots; defaults to the home directory",
      )
      .meta({ env: "DEV_PACKAGE_ROOT", merge: "union", helpDefault: false }),
    include: StringListSchema.default([])
      .describe("Manifest-path glob to include after ignored directories are pruned; repeatable")
      .meta({ env: "DEV_PACKAGE_INCLUDE", merge: "union" }),
    exclude: StringListSchema.default([])
      .describe("Additional manifest-path or directory glob to exclude; repeatable")
      .meta({ env: "DEV_PACKAGE_EXCLUDE", merge: "union" }),
    defaultIgnores: z
      .boolean()
      .default(true)
      .describe("Enable the default package discovery ignore profile")
      .meta({ env: "DEV_PACKAGE_DEFAULT_IGNORES" }),
    ignoreDependencies: z
      .boolean()
      .optional()
      .describe("Ignore dependency directories such as node_modules and virtual environments")
      .meta({ env: "DEV_PACKAGE_IGNORE_DEPENDENCIES" }),
    ignoreBuildOutputs: z
      .boolean()
      .optional()
      .describe("Ignore generated outputs, caches, coverage, and build directories")
      .meta({ env: "DEV_PACKAGE_IGNORE_BUILD_OUTPUTS" }),
    ignoreSystemData: z
      .boolean()
      .optional()
      .describe("Ignore operating-system metadata and application-data directories")
      .meta({ env: "DEV_PACKAGE_IGNORE_SYSTEM_DATA" }),
    ignoreHiddenPaths: z
      .boolean()
      .optional()
      .describe("Ignore dot-prefixed files and directories")
      .meta({ env: "DEV_PACKAGE_IGNORE_HIDDEN_PATHS" }),
    ignoreTemporaryPaths: z
      .boolean()
      .optional()
      .describe("Ignore temporary and scratch directories")
      .meta({ env: "DEV_PACKAGE_IGNORE_TEMPORARY_PATHS" }),
    ignoreTests: z
      .boolean()
      .optional()
      .describe("Ignore test directories and test-named files")
      .meta({ env: "DEV_PACKAGE_IGNORE_TESTS" }),
    respectIgnore: z
      .boolean()
      .default(false)
      .describe("Honor .gitignore, .ignore, and .rgignore files during discovery")
      .meta({ env: "DEV_PACKAGE_RESPECT_IGNORE" }),
    cache: z
      .boolean()
      .default(true)
      .describe("Read and update the persistent package discovery cache")
      .meta({ env: "DEV_PACKAGE_CACHE" }),
    cacheDirectory: z
      .string()
      .min(1)
      .default(join(homedir(), ".dbx-tools", "dev", "cache"))
      .describe(
        "Directory containing settings-keyed package discovery snapshots; defaults to ~/.dbx-tools/dev/cache",
      )
      .meta({ env: "DEV_PACKAGE_CACHE_DIRECTORY", helpDefault: false }),
    refreshIntervalMs: z.coerce
      .number()
      .int()
      .nonnegative()
      .default(PACKAGE_DISCOVERY_REFRESH_INTERVAL_MS)
      .describe("Milliseconds a checked cache snapshot remains fresh")
      .meta({ env: "DEV_PACKAGE_REFRESH_INTERVAL_MS" }),
    forceRefresh: z
      .boolean()
      .default(false)
      .describe("Refresh even when the current cache snapshot is fresh")
      .meta({ env: "DEV_PACKAGE_FORCE_REFRESH" }),
    jobs: z.coerce
      .number()
      .int()
      .min(1)
      .max(1_024)
      .default(PACKAGE_DISCOVERY_JOBS)
      .describe("Maximum concurrent package manifest reads; defaults to min(32, max(4, cores * 4))")
      .meta({ env: "DEV_PACKAGE_JOBS", short: "j", helpDefault: false }),
    threads: z.coerce
      .number()
      .int()
      .min(1)
      .max(1_024)
      .default(PACKAGE_DISCOVERY_THREADS)
      .describe("Ripgrep discovery worker threads; defaults to min(8, cores)")
      .meta({ env: "DEV_PACKAGE_THREADS", helpDefault: false }),
    scanTimeoutMs: z.coerce
      .number()
      .int()
      .positive()
      .default(PACKAGE_DISCOVERY_SCAN_TIMEOUT_MS)
      .describe(
        "Maximum milliseconds for filesystem discovery and manifest reads; defaults to clamp(60s, 30s + 5s * cores, 180s)",
      )
      .meta({ env: "DEV_PACKAGE_SCAN_TIMEOUT_MS", helpDefault: false }),
    lockTimeoutMs: z.coerce
      .number()
      .int()
      .positive()
      .default(PACKAGE_DISCOVERY_LOCK_TIMEOUT_MS)
      .describe(
        "Maximum milliseconds to wait for another package-cache refresh; defaults to the scan timeout plus 30s",
      )
      .meta({ env: "DEV_PACKAGE_LOCK_TIMEOUT_MS", helpDefault: false }),
  })
  .describe("Discover local JavaScript packages with grouped ignores and a coordinated cache");

/** Explicit package discovery values accepted before defaults and configuration resolution. */
export type PackageDiscoveryOptionsInput = z.input<typeof PackageDiscoveryOptionsSchema>;
/** Fully resolved package discovery options. */
export type PackageDiscoveryOptions = z.output<typeof PackageDiscoveryOptionsSchema>;

/** One resolved exact package export. */
export const PackageExportSchema = z
  .object({
    specifier: z.string().min(1).describe("Exact bare package or package-subpath specifier"),
    target: z.string().min(1).describe("Absolute runtime module target"),
    condition: z
      .string()
      .min(1)
      .describe("Manifest field or export condition that selected the target"),
  })
  .describe("Exact package export available for development linking");

/** One resolved exact package export. */
export type PackageExport = z.infer<typeof PackageExportSchema>;

/** One discovered package manifest. */
export const DiscoveredPackageSchema = z
  .object({
    name: z.string().min(1).describe("Package name from package.json"),
    directory: z.string().min(1).describe("Absolute directory containing package.json"),
    manifestPath: z.string().min(1).describe("Absolute package.json path"),
    exports: z.array(PackageExportSchema).describe("Resolved exact runtime exports"),
    unsupportedExports: z
      .array(z.string())
      .describe("Package export keys or targets that cannot be linked exactly"),
  })
  .describe("Discovered local package and its exact runtime exports");

/** One discovered package manifest. */
export type DiscoveredPackage = z.infer<typeof DiscoveredPackageSchema>;

/** Filesystem identity used to avoid rereading unchanged manifests. */
export const PackageManifestInventoryEntrySchema = z
  .object({
    path: z.string().min(1).describe("Absolute manifest path"),
    size: z.number().int().nonnegative().describe("Manifest size in bytes"),
    mtimeMs: z.number().nonnegative().describe("Manifest modification time in epoch milliseconds"),
  })
  .describe("Filesystem identity for one package manifest");

/** Filesystem identity used to avoid rereading unchanged manifests. */
export type PackageManifestInventoryEntry = z.infer<typeof PackageManifestInventoryEntrySchema>;

/** A skipped package manifest and the reason it was not indexed. */
export const PackageDiscoveryIssueSchema = z
  .object({
    path: z.string().min(1).describe("Absolute manifest path"),
    kind: z.enum(["invalid", "unreadable", "unnamed"]).describe("Why the manifest was skipped"),
    message: z.string().min(1).describe("Safe diagnostic without manifest contents"),
  })
  .describe("Package discovery warning");

/** A skipped package manifest and the reason it was not indexed. */
export type PackageDiscoveryIssue = z.infer<typeof PackageDiscoveryIssueSchema>;

/** Versioned package discovery cache snapshot. */
export const PackageDiscoverySnapshotSchema = z
  .object({
    version: z.literal(PACKAGE_DISCOVERY_CACHE_VERSION).describe("Persisted cache format version"),
    profileVersion: z
      .literal(PACKAGE_DISCOVERY_PROFILE_VERSION)
      .describe("Package discovery result-policy version"),
    settingsHash: z.string().length(64).describe("SHA-256 hash of normalized result settings"),
    checkedAt: z.number().nonnegative().describe("Epoch milliseconds of the latest complete check"),
    scannedAt: z
      .number()
      .nonnegative()
      .describe("Epoch milliseconds of the latest manifest-content rebuild"),
    inventory: z
      .array(PackageManifestInventoryEntrySchema)
      .describe("Sorted complete manifest path and stat inventory"),
    packages: z.array(DiscoveredPackageSchema).describe("Every discovered named package location"),
    duplicates: z
      .record(z.string(), z.array(z.string().min(1)).min(2))
      .describe("Package names with every duplicate directory in deterministic order"),
    issues: z.array(PackageDiscoveryIssueSchema).describe("Skipped manifest diagnostics"),
  })
  .describe("Atomic persisted package discovery snapshot");

/** Versioned package discovery cache snapshot. */
export type PackageDiscoverySnapshot = z.infer<typeof PackageDiscoverySnapshotSchema>;
