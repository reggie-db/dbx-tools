#!/usr/bin/env -S bun
/**
 * `bun tasks/publish.ts <version> [--registry <url>] [--exclude <dir>] [--dry-run] [--skip-compile]`
 * - verify every workspace member carries the release version, then pack and
 * publish each package owned by the standard Node release.
 *
 * Bun has no `pnpm -r publish`, so this loop is the recursive-publish stand-in.
 * It leans on native bun for everything bun already does:
 *
 *   - **version validation** fails when any member differs from the reviewed
 *     `VERSION`; publication never repairs committed release metadata;
 *   - **`workspace:` / `catalog:` rewriting** is NOT done here - `bun pm pack`
 *     strips both protocols in the PACKED tarball, resolving `workspace:*` to the
 *     sibling's version and `catalog:` to the root catalog entry. (Verified: a
 *     packed manifest shows `"@scope/x": "<version>"` and the real catalog range,
 *     while the on-disk manifest keeps the protocols.) Setting each member's
 *     version first is the only prerequisite, so a sibling resolves the release
 *   - **`publishConfig` substitution** (compiled `lib/` entry points) is done
 *     in the temporary manifest used only for packing, NOT in the checkout:
 *     unlike pnpm/npm, `bun
 *     publish`/`bun pm pack` do NOT fold `publishConfig`'s `main`/`types`/`bin`/
 *     `exports` into the packed manifest (verified: the packed manifest keeps the
 *     raw `.ts` source paths and an inert `publishConfig`). Left unsubstituted, a
 *     published CLI's `bin` points at `./bin/x.ts`, and because the bin runs via
 *     its `#!/usr/bin/env node` shebang, node chokes on the `.ts`
 *     (ERR_UNKNOWN_FILE_EXTENSION). We merge `publishConfig` onto the temporary
 *     top-level manifest so Bun emits the compiled `lib/` entry points directly;
 *   - **compiled output** is emitted once, before packing, by one root-level
 *     filtered `bun run` that fans out to every publishable member in parallel.
 *     Existing `lib/` trees are removed first so deleted or renamed outputs
 *     cannot survive into a local release built from a long-lived checkout.
 *     Every package is then packed once with lifecycle scripts disabled. The
 *     exact validated archive is passed to `npm publish`, so upload never
 *     repacks or repeats a member's `prepack`. Packages retain `prepack` for
 *     standalone publishes.
 *   - **release recovery** compares each packed archive's integrity and
 *     repository identity with registry metadata. A matching immutable version
 *     is skipped. A 409 for a previously staged version waits for that exact
 *     public artifact instead of publishing again. Any other mismatch fails.
 *
 * `--dry-run` forwards to `npm publish`: it packs + validates
 * but uploads nothing. `--registry` targets a non-default registry (a local
 * verdaccio); `--exclude <dir>` (repeatable, repo-relative) skips a member owned
 * by another publication flow.
 *
 * The checkout remains byte-for-byte unchanged. A stale manifest is a release
 * error rather than something publication repairs. Local lockfiles are ignored
 * because configured registries can leak into them.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { delimiter, dirname, join, resolve } from "node:path";
import { relativePathWithin, root, temporaryDirectorySync } from "@dbx-tools/core";
import { isRecord, log, mapConcurrent, sequence } from "@dbx-tools/shared-core";
import { z } from "zod";
import { runTaskMain, taskCommand, taskOptions, taskPositionals, taskRoot } from "./cli.ts";
import { publishNpmArchives } from "./publish-npm.ts";
import { runTaskCommand } from "../src/_task-command.ts";
import { applyPublishConfig, packNpmPackage } from "../src/npm-packaging.ts";
import { readNpmArchiveIdentity, verifyNpmArchiveRelativeImports } from "../src/npm-release.ts";
import { recordedPackages, type RecordedPackage } from "../src/packages.ts";

const logger = log.logger("projen:publish");
const COMPILED_PUBLISH_PREFIX = "./lib/";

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

function compiledBuildInfoFile(directory: string): string | undefined {
  const tsconfig = resolve(directory, "tsconfig.json");
  if (!existsSync(tsconfig)) return undefined;
  const parsed = JSON.parse(readFileSync(tsconfig, "utf8").replace(/^\s*\/\/.*$/gm, "")) as {
    compilerOptions?: { tsBuildInfoFile?: unknown };
  };
  const configured = parsed.compilerOptions?.tsBuildInfoFile;
  if (typeof configured !== "string" || configured.trim().length === 0) return undefined;
  const buildInfo = resolve(directory, configured);
  const workspaceRoot = root(directory) ?? directory;
  if (!relativePathWithin(workspaceRoot, buildInfo)) {
    throw new Error(`TypeScript build info must stay inside the workspace: ${buildInfo}`);
  }
  return buildInfo;
}

/** Remove prior compiled output and incremental state so the rebuild emits every file. */
export function clearCompiledPublishOutput(directories: readonly string[]): void {
  for (const directory of directories) {
    rmSync(resolve(directory, COMPILED_PUBLISH_PREFIX), { recursive: true, force: true });
    const buildInfo = compiledBuildInfoFile(directory);
    if (buildInfo) rmSync(buildInfo, { force: true });
  }
}

/**
 * PATH with the workspace-root `node_modules/.bin` prepended. The root-level
 * compile reaches each package's projen/dax task, which resolves `tsc` off PATH;
 * under the hoisted linker `tsc` lives only in the root `.bin`.
 */
function enrichedPath(root: string): string {
  const binDir = join(root, "node_modules", ".bin");
  const current = process.env.PATH ?? "";
  return current.split(delimiter).includes(binDir) ? current : `${binDir}${delimiter}${current}`;
}

function outputDirectory(root: string, value: string | undefined): string | undefined {
  if (!value) return undefined;
  const output = resolve(root, value);
  if (!relativePathWithin(root, output)) {
    throw new Error("--output must be a non-root directory inside the workspace");
  }
  return output;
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
  skipCompile: z.boolean().default(false).describe("Reuse already validated compiled output"),
  concurrency: z.coerce.number().int().positive().default(4).describe("Maximum concurrent workers"),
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
  const output = outputDirectory(root, options.output);
  const { registry, dryRun, skipCompile, concurrency } = options;
  const excluded = new Set(options.exclude);

  const path = enrichedPath(root);
  const members = recordedPackages(root).filter(
    ({ path: packagePath }) => !excluded.has(packagePath),
  );

  if (!manifestsMatchVersion(members, version)) {
    throw new Error(`workspace manifests do not match release ${version}; run projen`);
  }
  logger.info(`validated ${members.length} selected member manifests`);

  const publishable: Array<{
    dir: string;
    name: string;
    version: string;
    compile: boolean;
    compiledTargets: string[];
    access?: "public" | "restricted";
  }> = [];
  for (const member of members) {
    const { dir, manifest } = member;
    if (!manifest) {
      throw new Error(`Missing package manifest for ${member.path}`);
    }
    const name = member.name ?? dirname(dir);
    if (manifest.private === true) {
      logger.info(`skip private ${name}`);
      continue;
    }
    const packageVersion = manifest.version;
    if (typeof packageVersion !== "string") {
      throw new Error(`Missing package version for ${name}`);
    }
    const publishConfig = isRecord(manifest.publishConfig) ? manifest.publishConfig : undefined;
    const access = publishConfig?.access;
    if (access !== undefined && access !== "public" && access !== "restricted") {
      throw new Error(`${name} has invalid publishConfig.access ${String(access)}`);
    }
    const compiledTargets = [...sequence(compiledPublishTargets(publishConfig)).distinct()];
    publishable.push({
      dir,
      name,
      version: packageVersion,
      compile: compiledTargets.length > 0,
      compiledTargets,
      ...(access ? { access } : {}),
    });
  }

  const compiled = publishable.filter((pkg) => pkg.compile);
  if (compiled.length > 0) {
    if (skipCompile) {
      const missing = compiled.flatMap((pkg) =>
        pkg.compiledTargets
          .filter((target) => !compiledPublishTargetExists(pkg.dir, target))
          .map((target) => `${pkg.name}:${target}`),
      );
      if (missing.length > 0) {
        throw new Error(
          `--skip-compile requires validated compiled output; missing ${missing.join(", ")}`,
        );
      }
      logger.info(`reusing validated compiled output for ${compiled.length} publishable packages`);
    } else {
      clearCompiledPublishOutput(compiled.map((pkg) => pkg.dir));
      logger.info(`compiling ${compiled.length} publishable packages from the workspace root`);
      runTaskCommand(
        root,
        "bun",
        ["run", ...compiled.flatMap((pkg) => ["--filter", pkg.name]), "compile"],
        { env: { ...process.env, PATH: path } },
      );
    }
  }

  logger.info(`packing ${publishable.length} packages with concurrency ${concurrency}`);
  const archiveDirectory = output ?? temporaryDirectorySync("projen-npm-publish-");
  if (output) rmSync(archiveDirectory, { recursive: true, force: true });
  mkdirSync(archiveDirectory, { recursive: true });
  try {
    await mapConcurrent(
      publishable,
      async ({ dir, name, version: packageVersion, access }) => {
        const packed = temporaryDirectorySync("projen-npm-release-");
        try {
          const archive = packNpmPackage(dir, packed, path, applyPublishConfig);
          const local = readNpmArchiveIdentity(archive);
          if (local.name !== name || local.version !== packageVersion) {
            throw new Error(
              `Packed npm identity ${local.name}@${local.version} does not match ${name}@${packageVersion}`,
            );
          }
          if (local.access !== access) {
            throw new Error(
              `Packed npm access ${String(local.access)} does not match ${String(access)} for ${name}`,
            );
          }
          verifyNpmArchiveRelativeImports(archive);
          const destination = join(archiveDirectory, archive.split(/[\\/]/).at(-1)!);
          if (existsSync(destination)) {
            throw new Error(`Duplicate npm archive name: ${destination}`);
          }
          copyFileSync(archive, destination);
          logger.info(`packed ${name} @ ${packageVersion}`);
        } finally {
          rmSync(packed, { recursive: true, force: true });
        }
      },
      { concurrency, errorMode: "settle" },
    );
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
