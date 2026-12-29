import { existsSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { readJsonFileSync, relativePathWithin } from "@dbx-tools/core";
import { isRecord } from "@dbx-tools/shared-core";
import type { TasksManifest } from "projen";
import { readPackageManifest } from "./packages.ts";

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
