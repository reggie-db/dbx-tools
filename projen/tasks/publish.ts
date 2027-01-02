#!/usr/bin/env -S bun
/**
 * `bun tasks/publish.ts <version> --output <dir> [--exclude <dir>] [--skip-compile]`
 * validates member versions, compiles and packs every selected package, then
 * checks the archives. The release workflow uploads them with `publish-npm.ts`.
 *
 *   - Members must already carry the reviewed `VERSION`; packing never
 *     repairs committed metadata and leaves the checkout's sources unchanged.
 *   - Compiled output and incremental state are removed together before every
 *     compile, so deleted or renamed modules cannot survive in a long-lived
 *     checkout.
 *   - Archives are packed from private copies because `bun pm pack` does not fold
 *     `publishConfig` entry points into the manifest. Without that substitution a
 *     published CLI's `bin` would point at TypeScript source, which Node rejects.
 *   - Packages keep `prepack` for standalone use.
 */
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { setImmediate } from "node:timers/promises";
import { isRecord, log, sequence } from "@dbx-tools/shared-core";
import { z } from "zod";
import { runTaskMain, taskCommand, taskOptions, taskPositionals, taskRoot } from "./cli.ts";
import { npmArchiveLayers } from "./publish-npm.ts";
import { assertPackagingOutput } from "../src/_packaging-output.ts";
import { runTaskCommand } from "../src/_task-command.ts";
import {
  clearCompiledPublishOutput,
  compiledPublishTargets,
  withPublishBuildLock,
  workspaceBinPath,
} from "../src/_workspace-compile.ts";
import { applyPublishConfig, packNpmPackage } from "../src/npm-packaging.ts";
import { readNpmArchiveIdentity, verifyNpmArchiveRelativeImports } from "../src/npm-release.ts";
import { recordedPackages, type RecordedPackage } from "../src/packages.ts";
import { COMPILED_DIR } from "../src/publish.ts";

const logger = log.logger("projen:publish");

/** Whether selected workspace members carry readable manifests at the reviewed version. */
function manifestsMatchVersion(members: readonly RecordedPackage[], version: string): boolean {
  return members.every(({ manifest }) => manifest?.version === version);
}

export function compiledPublishTargetExists(dir: string, target: string): boolean {
  if (!target.includes("*")) return existsSync(resolve(dir, target));
  const staticRoot = target.slice(0, target.indexOf("*")).replace(/\/+$/, "");
  return existsSync(resolve(dir, staticRoot));
}

export const PublishOptionsSchema = z.object({
  root: z.string().trim().min(1).optional().describe("Repository or workspace root"),
  output: z.string().trim().min(1).describe("Directory that receives the npm archives"),
  exclude: z
    .array(z.string().trim().min(1))
    .default([])
    .describe("Repeatable workspace directory to exclude"),
  skipCompile: z
    .boolean()
    .default(false)
    .describe("Pack the preceding GitHub Actions compile in the same build job")
    .meta({ env: [] }),
});

export async function main(argv: string[] = process.argv.slice(2)): Promise<void> {
  const command = taskCommand(
    import.meta.url,
    "Build npm release archives for the current workspace",
    PublishOptionsSchema,
  ).argument("<version>", "Workspace release version");
  const options = await taskOptions(command, PublishOptionsSchema, argv);
  const version = String(taskPositionals(command)[0]);
  const root = taskRoot(options.root);
  const output = resolve(root, options.output);
  const { skipCompile } = options;
  if (skipCompile && process.env.GITHUB_ACTIONS !== "true") {
    throw new Error("--skip-compile is reserved for the fresh GitHub Actions archive build");
  }
  const excluded = new Set(options.exclude);
  const path = workspaceBinPath(root);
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
      const compiledTargets = [
        ...sequence(compiledPublishTargets(publishConfig, COMPILED_DIR)).distinct(),
      ];
      return { dir, name, compiledTargets, access };
    });
  const compiled = publishable.filter((pkg) => pkg.compiledTargets.length);
  // The selected projects share their checkout's lib and build-info paths.
  await withPublishBuildLock(root, async () => {
    assertPackagingOutput(
      root,
      output,
      workspaceMembers.map((member) => member.dir),
    );
    if (compiled.length && !skipCompile) {
      clearCompiledPublishOutput(
        root,
        compiled.map((pkg) => pkg.dir),
        COMPILED_DIR,
      );
      runTaskCommand(root, "bun", ["run", "compile"], { env: { ...process.env, PATH: path } });
    }
    const missing = compiled.flatMap((pkg) =>
      pkg.compiledTargets
        .filter((target) => !compiledPublishTargetExists(pkg.dir, target))
        .map((target) => `${pkg.name}:${target}`),
    );
    if (missing.length) throw new Error(`Missing compiled output: ${missing.join(", ")}`);
    logger.info(`packing ${publishable.length} packages serially`);
    rmSync(output, { recursive: true, force: true });
    mkdirSync(output, { recursive: true });
    for (const { dir, name, access } of publishable) {
      const archive = packNpmPackage(dir, output, path, applyPublishConfig, root);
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
    npmArchiveLayers(output, version);
  });
  logger.success(`packed ${publishable.length} packages to ${output}`);
}

await runTaskMain(import.meta, main);
