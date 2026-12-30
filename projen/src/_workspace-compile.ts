import { existsSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { availableParallelism, totalmem } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { readJsonFileSync, relativePathWithin, withFileLock } from "@dbx-tools/core";
import { isRecord } from "@dbx-tools/shared-core";
import type { TasksManifest } from "projen";
import { runTaskGroup, spawnTaskCommand } from "./_task-command.ts";
import { readPackageManifest, recordedPackages } from "./packages.ts";

/** The generated root task and the release subset share the same compiler invocation. */
export const WORKSPACE_COMPILER = ["bunx", "tsc", "--build"] as const;

function config(directory: string) {
  const file = join(directory, "tsconfig.json");
  if (!existsSync(file)) return undefined;
  const parsed: unknown = Bun.JSONC.parse(readFileSync(file, "utf8"));
  return isRecord(parsed) ? parsed : undefined;
}

function buildInfo(root: string, directory: string, options: unknown): string | undefined {
  const file = isRecord(options) ? options.tsBuildInfoFile : undefined;
  if (typeof file !== "string" || !file.trim()) return undefined;
  const path = resolve(directory, file);
  if (!relativePathWithin(root, path) || !path.endsWith(".tsbuildinfo")) {
    throw new Error(`Invalid workspace TypeScript build info path: ${path}`);
  }
  return path;
}

/** Remove selected outputs and compiler state together, including on retries. */
export function clearCompiledPublishOutput(
  root: string,
  directories: readonly string[],
  outDir: string,
): void {
  for (const directory of directories) {
    const info = buildInfo(root, directory, config(directory)?.compilerOptions);
    rmSync(resolve(directory, outDir), { recursive: true, force: true });
    if (info) rmSync(info, { force: true });
  }
}

/**
 * Split the published projects of a plain generated root compile across workers.
 * Returns `undefined` when the task is customized or the projects are not
 * independent, so the caller runs the workspace compile task instead.
 */
export function releaseCompileGroups(
  root: string,
  directories: readonly string[],
  outDir: string,
  workers: 1 | 2,
): string[][] | undefined {
  const scripts = readPackageManifest(root)?.scripts;
  const file = join(root, ".projen", "tasks.json");
  if (
    !isRecord(scripts) ||
    scripts.compile !== "projen compile" ||
    scripts.precompile ||
    scripts.postcompile ||
    !existsSync(file)
  ) {
    return undefined;
  }
  const manifest = readJsonFileSync(file) as TasksManifest;
  const task = manifest.tasks?.compile;
  const args = task?.steps?.[0]?.execArgs;
  if (
    !args ||
    manifest.shell ||
    // Only the generated Bun PATH probe is equivalent to the root binary path used here.
    (manifest.env &&
      !isDeepStrictEqual(manifest.env, {
        PATH: '$(bun --eval "console.log(process.env.PATH)")',
      })) ||
    !isDeepStrictEqual(task, {
      name: "compile",
      description: task?.description,
      steps: [{ execArgs: args }],
    }) ||
    !isDeepStrictEqual(args.slice(0, WORKSPACE_COMPILER.length), WORKSPACE_COMPILER)
  ) {
    return undefined;
  }
  const projects = args.slice(WORKSPACE_COMPILER.length);
  if (!projects.every((path) => path === "tsconfig.json" || path.endsWith("/tsconfig.json"))) {
    return undefined;
  }
  const selected = new Set(directories.map((dir) => resolve(dir, "tsconfig.json")));
  const paths = projects.filter((path) => selected.delete(resolve(root, path)));
  if (selected.size || paths.length !== directories.length) return undefined;
  const outputs = new Set<string>();
  for (const dir of directories) {
    const project = config(dir);
    const options = project?.compilerOptions;
    if (
      !project ||
      project.extends ||
      project.references ||
      !isRecord(options) ||
      options.outDir !== outDir ||
      options.declarationDir ||
      options.outFile
    ) {
      return undefined;
    }
    const info = buildInfo(root, dir, options);
    if (!info || outputs.has(info)) return undefined;
    outputs.add(info);
  }
  return Array.from({ length: Math.min(workers, paths.length) }, (_, index) =>
    paths.filter((_, position) => position % workers === index),
  );
}

/** Compiled files referenced by a publishConfig entry-point tree. */
export function compiledPublishTargets(value: unknown, outDir: string): string[] {
  const prefix = `./${outDir}/`;
  if (typeof value === "string") return value.startsWith(prefix) ? [value] : [];
  if (Array.isArray(value)) return value.flatMap((entry) => compiledPublishTargets(entry, outDir));
  if (!value || typeof value !== "object") return [];
  return Object.values(value).flatMap((entry) => compiledPublishTargets(entry, outDir));
}

/** Directories of public workspace members whose publishConfig points at compiled output. */
export function compiledPublishDirectories(root: string, outDir: string): string[] {
  return recordedPackages(root)
    .filter(({ manifest }) => manifest && !manifest.private)
    .filter(({ manifest }) => {
      const publishConfig = isRecord(manifest!.publishConfig) ? manifest!.publishConfig : undefined;
      return compiledPublishTargets(publishConfig, outDir).length > 0;
    })
    .map(({ dir }) => dir);
}

/** PATH with the workspace-root `node_modules/.bin` prepended. */
export function workspaceBinPath(root: string): string {
  const binDir = join(root, "node_modules", ".bin");
  const current = process.env.PATH ?? "";
  return current.split(delimiter).includes(binDir) ? current : `${binDir}${delimiter}${current}`;
}

/** Serialize compiles and packing that share one checkout's output and build-info paths. */
export function withPublishBuildLock<T>(root: string, run: () => Promise<T>): Promise<T> {
  return withFileLock(["projen-npm-build", realpathSync(root)], run);
}

/** Options for {@link compilePublishOutput}. */
export interface CompilePublishOutputOptions {
  readonly root: string;
  readonly directories: readonly string[];
  readonly outDir: string;
  /** Remove outputs and build info first so deleted or renamed modules cannot survive. */
  readonly clean: boolean;
  /** Run the workspace compile task when the projects cannot be split into compiler groups. */
  readonly fallback?: boolean;
  readonly log?: (message: string) => void;
}

/**
 * Compile the selected publishable projects, split across up to two root compiler
 * processes when the generated compile task allows it.
 *
 * @returns Whether a compiler ran.
 */
export async function compilePublishOutput(options: CompilePublishOutputOptions): Promise<boolean> {
  const { root, directories, outDir, clean } = options;
  // Two groups peaked near 6 GiB on this workspace; one peaked near 3.5 GiB.
  const memory = Math.min(totalmem(), process.constrainedMemory?.() || Infinity);
  const workers =
    process.env.DBX_TOOLS_SEQUENTIAL_VALIDATION === "1" ||
    availableParallelism() < 2 ||
    memory < 12 * 1024 ** 3
      ? 1
      : 2;
  const groups = releaseCompileGroups(root, directories, outDir, workers);
  if (clean) clearCompiledPublishOutput(root, directories, outDir);
  if (!groups && options.fallback === false) return false;
  const commands = groups?.map((group) => [...WORKSPACE_COMPILER, ...group]) ?? [
    ["bun", "run", "compile"],
  ];
  options.log?.(
    `compiling ${directories.length} publishable packages${clean ? "" : " incrementally"} with ${groups ? `${groups.length} root compiler group(s)` : "the workspace compile task"}`,
  );
  const env = { ...process.env, PATH: workspaceBinPath(root) };
  await runTaskGroup(
    commands.map(
      ([command, ...args]) =>
        () =>
          spawnTaskCommand(root, command!, args, { env }),
    ),
  );
  return true;
}
