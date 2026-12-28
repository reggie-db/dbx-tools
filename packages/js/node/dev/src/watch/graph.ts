/**
 * Decide whether a changed file needs a backend restart by comparing it with the
 * supervised command's server module graph.
 *
 * The graph comes from Bun's bundler metafile for the command entry with every
 * non-workspace package left external, so only repository sources (the app and
 * the workspace packages it imports) are traced. Files outside that graph that
 * Vite can hot-update are left to the browser; everything else restarts.
 *
 * @module
 */

import { existsSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import { relativePathWithin } from "@dbx-tools/core";

/** Result of classifying one changed file. */
export type DevWatchChangeKind = "backend" | "frontend";

/** Server module graph for one supervised command entry. */
export interface ServerModuleGraph {
  /** Absolute path of the command entry file. */
  readonly entry: string;
  /** Additional backend-loaded entries traced with it (for example Vite configs). */
  readonly extraEntries: readonly string[];
  /** Absolute paths of every repository source the entry loads. */
  readonly files: ReadonlySet<string>;
}

/**
 * Extensions Vite can apply in the browser without a backend restart when the
 * file is not part of the server graph. Anything else (manifests, YAML, SQL,
 * Python, Markdown read at runtime) restarts conservatively.
 */
const FRONTEND_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".css",
  ".scss",
  ".sass",
  ".less",
  ".html",
  ".svg",
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".avif",
  ".ico",
  ".woff",
  ".woff2",
]);

/**
 * Resolve symlinks (for example macOS `/var` -> `/private/var`) so watcher event
 * paths and bundler inputs compare equal. Deleted files resolve through their
 * nearest existing parent.
 */
function canonicalPath(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    const parent = dirname(path);
    return parent === path ? path : join(canonicalPath(parent), basename(path));
  }
}

/**
 * Files an AppKit backend loads at runtime with dynamic imports the bundler
 * cannot follow, relative to the application package.
 */
export const RUNTIME_LOADED_FILES = [
  "client/vite.config.ts",
  "client/vite.config.override.ts",
] as const;

const ENTRY_EXTENSIONS = new Set([".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"]);
const COMMAND_OPTIONS_WITH_VALUES = new Set([
  "--config",
  "--cwd",
  "--define",
  "--filter",
  "--preload",
  "-F",
  "-r",
]);

/**
 * First command token that names an existing script file, resolved against the
 * command working directory. Returns `undefined` for commands that run a task or
 * binary rather than a script.
 */
export function commandEntryFile(
  command: readonly string[],
  commandCwd: string,
): string | undefined {
  let skipValue = false;
  for (const token of command.slice(1)) {
    if (skipValue) {
      skipValue = false;
      continue;
    }
    if (COMMAND_OPTIONS_WITH_VALUES.has(token)) {
      skipValue = true;
      continue;
    }
    if (token.startsWith("-") || !ENTRY_EXTENSIONS.has(extname(token))) continue;
    const candidate = resolve(commandCwd, token);
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return undefined;
}

/** Package name of a bare import specifier, or `undefined` for relative/absolute paths. */
function bareSpecifierPackage(specifier: string): string | undefined {
  if (specifier.startsWith(".") || specifier.startsWith("/") || specifier.includes(":")) {
    return undefined;
  }
  const [first, second] = specifier.split("/");
  return first?.startsWith("@") && second ? `${first}/${second}` : first;
}

/**
 * Trace the repository sources loaded by `entry`. Workspace packages named in
 * `workspacePackages` are followed; every other bare import is external.
 *
 * @throws When Bun cannot resolve the entry graph
 */
export async function serverModuleGraph(
  entry: string,
  root: string,
  workspacePackages: ReadonlySet<string>,
  extraEntries: readonly string[] = [],
): Promise<ServerModuleGraph> {
  const result = await Bun.build({
    entrypoints: [entry, ...extraEntries],
    root,
    target: "bun",
    metafile: true,
    throw: false,
    plugins: [
      {
        name: "dbx-tools-dev-watch-externals",
        setup(build) {
          build.onResolve({ filter: /^[^./]/ }, (args) => {
            const name = bareSpecifierPackage(args.path);
            if (name === undefined || workspacePackages.has(name)) return undefined;
            return { path: args.path, external: true };
          });
        },
      },
    ],
  });
  if (!result.success || !result.metafile) {
    throw new AggregateError(result.logs, `Unable to trace server modules from ${entry}`);
  }
  const files = new Set<string>();
  // Bun reports metafile inputs relative to the process working directory.
  const base = process.cwd();
  for (const input of Object.keys(result.metafile.inputs)) {
    if (input.includes(":")) continue;
    const absolute = resolve(base, input);
    if (absolute.split(/[\\/]/).includes("node_modules")) continue;
    files.add(canonicalPath(absolute));
  }
  const canonicalEntry = canonicalPath(entry);
  files.add(canonicalEntry);
  const canonicalExtras = extraEntries.map(canonicalPath);
  for (const extra of canonicalExtras) files.add(extra);
  return { entry: canonicalEntry, extraEntries: canonicalExtras, files };
}

/**
 * Classify one changed file. Without a graph every change restarts, which keeps
 * the previous behavior whenever tracing is unavailable.
 */
export function classifyDevWatchChange(
  absolutePath: string,
  graph: ServerModuleGraph | undefined,
  backendDirectories: readonly string[] = [],
): DevWatchChangeKind {
  if (!graph) return "backend";
  const path = canonicalPath(absolutePath);
  if (
    backendDirectories.some(
      (directory) => relativePathWithin(canonicalPath(directory), path) !== undefined,
    )
  ) {
    return "backend";
  }
  if (graph.files.has(path)) return "backend";
  if (relativePathWithin(dirname(graph.entry), path) !== undefined) return "backend";
  if (absolutePath.endsWith(".d.ts")) return "frontend";
  return FRONTEND_EXTENSIONS.has(extname(absolutePath).toLowerCase()) ? "frontend" : "backend";
}
