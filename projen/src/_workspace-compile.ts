import { existsSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { delimiter, join, resolve } from "node:path";
import { relativePathWithin, withFileLock } from "@dbx-tools/core";
import { isRecord } from "@dbx-tools/shared-core";

/** Compiler invocation used by the generated root compile and typecheck tasks. */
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

/** Compiled files referenced by a publishConfig entry-point tree. */
export function compiledPublishTargets(value: unknown, outDir: string): string[] {
  const prefix = `./${outDir}/`;
  if (typeof value === "string") return value.startsWith(prefix) ? [value] : [];
  if (Array.isArray(value)) return value.flatMap((entry) => compiledPublishTargets(entry, outDir));
  if (!value || typeof value !== "object") return [];
  return Object.values(value).flatMap((entry) => compiledPublishTargets(entry, outDir));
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
