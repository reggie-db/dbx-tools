/** npm archive packing helpers. */
import {
  chmodSync,
  constants,
  copyFileSync,
  cpSync,
  existsSync,
  lstatSync,
  readFileSync,
  readdirSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { basename, join } from "node:path";
import { bunExecutable, spawnSync, root, temporaryDirectorySync } from "@dbx-tools/core";
import { removeTemporaryTree } from "./_packaging-output.ts";
import type { NpmArchiveManifest } from "./npm-release.ts";
import { materializeWorkspaceManifest } from "./workspace-manifest.ts";

/** Transform applied to a packed npm manifest before archive verification. */
export type NpmArchiveManifestTransform = (
  manifest: NpmArchiveManifest,
) => Readonly<Record<string, unknown>>;

const PUBLISH_CONFIG_ENTRY_FIELDS = ["main", "types", "bin", "exports"] as const;
const PACK_IGNORED_DIRECTORIES = new Set([".git", "node_modules"]);

function normalizePackageFileModes(directory: string): void {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) normalizePackageFileModes(path);
    if (!entry.isFile()) continue;
    const mode = lstatSync(path).mode & 0o777;
    const normalized = (mode & 0o111) === 0 ? 0o644 : 0o755;
    if (mode !== normalized) chmodSync(path, normalized);
  }
}

/** Fold compiled publish entry points onto an archive manifest. */
export function applyPublishConfig(
  source: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  const manifest = { ...source };
  const publishConfig = manifest.publishConfig as Record<string, unknown> | undefined;
  if (!publishConfig) return manifest;
  for (const field of PUBLISH_CONFIG_ENTRY_FIELDS) {
    if (field in publishConfig) manifest[field] = publishConfig[field];
  }
  return manifest;
}

/** Pack from a private copy so interrupted packers never leave edits in the checkout. */
export function packNpmPackage(
  directory: string,
  destination: string,
  path = process.env.PATH ?? "",
  transformManifest?: NpmArchiveManifestTransform,
  workspaceRoot = root(directory) ?? directory,
): string {
  const source = JSON.parse(readFileSync(join(directory, "package.json"), "utf8")) as Record<
    string,
    unknown
  >;
  const workspaceManifest = JSON.parse(
    readFileSync(join(workspaceRoot, "package.json"), "utf8"),
  ) as Record<string, unknown>;
  const materialized = materializeWorkspaceManifest(source, workspaceManifest);
  const manifest = transformManifest ? transformManifest(materialized) : materialized;
  const scratch = temporaryDirectorySync("projen-npm-pack-");
  try {
    const input = join(scratch, "input");
    cpSync(realpathSync(directory), input, {
      recursive: true,
      verbatimSymlinks: true,
      filter: (file) => !PACK_IGNORED_DIRECTORIES.has(basename(file)),
    });
    normalizePackageFileModes(input);
    // Bundled dependencies stay in the install; its relative links would not survive a copy.
    const modules = join(directory, "node_modules");
    if ((manifest.bundleDependencies || manifest.bundledDependencies) && existsSync(modules)) {
      symlinkSync(realpathSync(modules), join(input, "node_modules"), "junction");
    }
    const stagedManifest = join(input, "package.json");
    if (!lstatSync(stagedManifest).isFile()) {
      throw new Error(`Expected a regular manifest in ${directory}`);
    }
    writeFileSync(stagedManifest, `${JSON.stringify(manifest, null, 2)}\n`);
    spawnSync(
      bunExecutable(),
      ["pm", "pack", "--destination", scratch, "--ignore-scripts", "--quiet"],
      {
        cwd: input,
        env: { ...process.env, PATH: path },
        stdout: "ignore",
        stderr: "inherit",
        stdin: "ignore",
        check: true,
      },
    );
    const archives = readdirSync(scratch).filter((file) => file.endsWith(".tgz"));
    if (archives.length !== 1) {
      throw new Error(`Expected one packed npm archive, found ${archives.length}`);
    }
    const target = join(destination, archives[0]!);
    copyFileSync(join(scratch, archives[0]!), target, constants.COPYFILE_EXCL);
    return target;
  } finally {
    removeTemporaryTree(scratch);
  }
}
