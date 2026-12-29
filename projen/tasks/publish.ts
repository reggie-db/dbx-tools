#!/usr/bin/env -S bun
/**
 * `bun tasks/publish.ts <version> [--registry <url>] [--exclude <dir>] [--dry-run] [--output <dir>]`
 * validates member versions, compiles and packs every selected package, then
 * publishes the batch. With `--output` it stops after validating the archives.
 *
 *   - Members must already carry the reviewed `VERSION`; publication never
 *     repairs committed metadata and leaves the checkout's sources unchanged.
 *   - Compiled output and incremental state are removed together before every
 *     compile, so deleted or renamed modules cannot survive in a long-lived
 *     checkout. A plain generated root compile is narrowed to the published
 *     projects; any customized compile task runs unchanged.
 *   - Archives are packed from private copies because `bun pm pack` does not fold
 *     `publishConfig` entry points into the manifest. Without that substitution a
 *     published CLI's `bin` would point at TypeScript source, which Node rejects.
 *   - `npm publish` receives the exact validated archive with lifecycle scripts
 *     disabled, so upload never repacks. Packages keep `prepack` for standalone use.
 *   - Exact registry matches are skipped, staged versions are awaited, and any
 *     other content mismatch fails.
 */
import { existsSync, mkdirSync, realpathSync, rmSync } from "node:fs";
import { availableParallelism, totalmem } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { setImmediate } from "node:timers/promises";
import { temporaryDirectorySync, withFileLock } from "@dbx-tools/core";
import { isRecord, log, sequence } from "@dbx-tools/shared-core";
import { z } from "zod";
import { runTaskMain, taskCommand, taskOptions, taskPositionals, taskRoot } from "./cli.ts";
import {
  DEFAULT_PUBLISH_CONCURRENCY,
  npmArchiveLayers,
  publishNpmArchives,
} from "./publish-npm.ts";
import { assertPackagingOutput } from "../src/_packaging-output.ts";
import { runTaskGroup, spawnTaskCommand } from "../src/_task-command.ts";
import {
  clearCompiledPublishOutput,
  releaseCompileGroups,
  WORKSPACE_COMPILER,
} from "../src/_workspace-compile.ts";
import { applyPublishConfig, packNpmPackage } from "../src/npm-packaging.ts";
import { readNpmArchiveIdentity, verifyNpmArchiveRelativeImports } from "../src/npm-release.ts";
import { recordedPackages, type RecordedPackage } from "../src/packages.ts";
import { COMPILED_DIR } from "../src/publish.ts";

const logger = log.logger("projen:publish");
const COMPILED_PUBLISH_PREFIX = `./${COMPILED_DIR}/`;

/** Whether selected workspace members carry readable manifests at the reviewed version. */
function manifestsMatchVersion(members: readonly RecordedPackage[], version: string): boolean {
  return members.every(({ manifest }) => manifest?.version === version);
}

/** Compiled files referenced by a publishConfig entry-point tree. */
function compiledPublishTargets(value: unknown): string[] {
  if (typeof value === "string") return value.startsWith(COMPILED_PUBLISH_PREFIX) ? [value] : [];
  if (Array.isArray(value)) return value.flatMap(compiledPublishTargets);
  if (!value || typeof value !== "object") return [];
  return Object.values(value).flatMap(compiledPublishTargets);
}

export function compiledPublishTargetExists(dir: string, target: string): boolean {
  if (!target.includes("*")) return existsSync(resolve(dir, target));
  const staticRoot = target.slice(0, target.indexOf("*")).replace(/\/+$/, "");
  return existsSync(resolve(dir, staticRoot));
}

/** PATH with the workspace-root `node_modules/.bin` prepended. */
function enrichedPath(root: string): string {
  const binDir = join(root, "node_modules", ".bin");
  const current = process.env.PATH ?? "";
  return current.split(delimiter).includes(binDir) ? current : `${binDir}${delimiter}${current}`;
}

export const PublishOptionsSchema = z.object({
  root: z.string().trim().min(1).optional().describe("Repository or workspace root"),
  registry: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe("npm registry URL")
    .meta({ env: "NPM_CONFIG_REGISTRY" }),
  output: z.string().trim().min(1).optional().describe("Output directory"),
  exclude: z
    .array(z.string().trim().min(1))
    .default([])
    .describe("Repeatable workspace directory to exclude"),
  dryRun: z.boolean().default(false).describe("Validate artifacts without publishing them"),
  skipCompile: z
    .boolean()
    .default(false)
    .describe("Pack the preceding GitHub Actions compile in the same build job")
    .meta({ env: [] }),
  concurrency: z.coerce
    .number()
    .int()
    .positive()
    .default(DEFAULT_PUBLISH_CONCURRENCY)
    .describe("Maximum concurrent npm uploads per dependency layer"),
});

export async function main(argv: string[] = process.argv.slice(2)): Promise<void> {
  const command = taskCommand(
    import.meta.url,
    "Build and publish the current npm workspace",
    PublishOptionsSchema,
  ).argument("<version>", "Workspace release version");
  const options = await taskOptions(command, PublishOptionsSchema, argv);
  const version = String(taskPositionals(command)[0]);
  const root = taskRoot(options.root);
  const output = options.output ? resolve(root, options.output) : undefined;
  const { registry, dryRun, skipCompile, concurrency } = options;
  if (skipCompile && (!output || process.env.GITHUB_ACTIONS !== "true")) {
    throw new Error("--skip-compile is reserved for the fresh GitHub Actions archive build");
  }
  const excluded = new Set(options.exclude);
  const path = enrichedPath(root);
  const workspaceMembers = recordedPackages(root);
  const members = workspaceMembers.filter(({ path: packagePath }) => !excluded.has(packagePath));
  if (!manifestsMatchVersion(members, version)) {
    throw new Error(`workspace manifests do not match release ${version}; run projen`);
  }
  logger.info(`validated ${members.length} selected member manifests`);

  const publishable = members
    .filter((member) => !member.manifest?.private)
    .map((member) => {
      const { dir, manifest } = member;
      if (!manifest) throw new Error(`Missing package manifest for ${member.path}`);
      const name = member.name ?? dirname(dir);
      const publishConfig = isRecord(manifest.publishConfig) ? manifest.publishConfig : undefined;
      const access = publishConfig?.access;
      if (access !== undefined && access !== "public" && access !== "restricted") {
        throw new Error(`${name} has invalid publishConfig.access ${String(access)}`);
      }
      const compiledTargets = [...sequence(compiledPublishTargets(publishConfig)).distinct()];
      return { dir, name, compiledTargets, access };
    });
  const compiled = publishable.filter((pkg) => pkg.compiledTargets.length);
  const archiveDirectory = output ?? temporaryDirectorySync("projen-npm-publish-");
  try {
    // The selected projects share their checkout's lib and build-info paths.
    await withFileLock(["projen-npm-build", realpathSync(root)], async () => {
      if (output) {
        assertPackagingOutput(
          root,
          output,
          workspaceMembers.map((member) => member.dir),
        );
      }
      if (compiled.length && !skipCompile) {
        const directories = compiled.map((pkg) => pkg.dir);
        // Two groups peaked near 6 GiB on this workspace; one peaked near 3.5 GiB.
        const memory = Math.min(totalmem(), process.constrainedMemory?.() || Infinity);
        const workers =
          process.env.DBX_TOOLS_SEQUENTIAL_VALIDATION === "1" ||
          availableParallelism() < 2 ||
          memory < 12 * 1024 ** 3
            ? 1
            : 2;
        const groups = releaseCompileGroups(root, directories, COMPILED_DIR, workers);
        clearCompiledPublishOutput(root, directories, COMPILED_DIR);
        const commands = groups?.map((group) => [...WORKSPACE_COMPILER, ...group]) ?? [
          ["bun", "run", "compile"],
        ];
        logger.info(
          `compiling ${compiled.length} publishable packages with ${groups ? `${groups.length} root compiler group(s)` : "the workspace compile task"}`,
        );
        await runTaskGroup(
          commands.map(
            ([command, ...args]) =>
              () =>
                spawnTaskCommand(root, command!, args, { env: { ...process.env, PATH: path } }),
          ),
        );
      }
      const missing = compiled.flatMap((pkg) =>
        pkg.compiledTargets
          .filter((target) => !compiledPublishTargetExists(pkg.dir, target))
          .map((target) => `${pkg.name}:${target}`),
      );
      if (missing.length) throw new Error(`Missing compiled output: ${missing.join(", ")}`);
      logger.info(`packing ${publishable.length} packages serially`);
      if (output) rmSync(archiveDirectory, { recursive: true, force: true });
      mkdirSync(archiveDirectory, { recursive: true });
      for (const { dir, name, access } of publishable) {
        const archive = packNpmPackage(dir, archiveDirectory, path, applyPublishConfig, root);
        const local = readNpmArchiveIdentity(archive);
        if (local.name !== name || local.version !== version) {
          throw new Error(
            `Packed npm identity ${local.name}@${local.version} does not match ${name}@${version}`,
          );
        }
        if (local.access !== access) {
          throw new Error(
            `Packed npm access ${String(local.access)} does not match ${String(access)} for ${name}`,
          );
        }
        verifyNpmArchiveRelativeImports(archive);
        logger.info(`packed ${name} @ ${version}`);
        await setImmediate(); // Let lock renewal and cancellation run between packages.
      }
      if (output) npmArchiveLayers(archiveDirectory, version);
    });
    if (!output) {
      await publishNpmArchives({
        concurrency,
        directory: archiveDirectory,
        dryRun,
        registry,
        version,
      });
    }
  } finally {
    if (!output) rmSync(archiveDirectory, { recursive: true, force: true });
  }
  logger.success(
    `${output || dryRun ? "packed" : "published"} ${publishable.length} packages${output ? ` to ${output}` : ""}`,
  );
}

await runTaskMain(import.meta, main);
