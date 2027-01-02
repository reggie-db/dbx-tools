/**
 * Attach the files published to npm and PyPI to the GitHub release of one tag.
 *
 * Nothing is built or packed. Every asset is compared once with the digest its
 * registry reports, and a local file that differs is replaced by the registry
 * file. Nothing waits for a registry to serve a version. A new release stays a draft until GitHub reports the expected set.
 *
 * @module
 */
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { spawn, temporaryDirectorySync, type ExecResult } from "@dbx-tools/core";
import { log, mapConcurrent, toError } from "@dbx-tools/shared-core";
import { z } from "zod";
import { pythonDistributionName } from "./_python-distribution.ts";
import { readNpmArchiveManifest } from "./npm-release.ts";
import { DEFAULT_PUBLICATION_CONCURRENCY, distributionFiles } from "./publications.ts";
import { PUBLICATION_REQUEST_TIMEOUT_SECONDS } from "./release-context.ts";

const logger = log.logger("projen:release-assets");

/** GitHub limit of assets on one release. */
export const MAX_RELEASE_ASSETS = 1_000;

const DOWNLOAD_TIMEOUT_MS = 5 * 60 * 1_000;

const NpmPackumentSchema = z
  .object({
    versions: z.record(z.string(), z.unknown()).describe("Published metadata keyed by version"),
  })
  .describe("Abbreviated npm package metadata");

const NpmVersionSchema = z
  .object({
    dist: z
      .object({
        integrity: z.string().describe("Subresource integrity of the published tarball"),
        tarball: z.string().describe("Download URL of the published tarball"),
      })
      .describe("Published tarball"),
  })
  .describe("One published npm version");

const PypiProjectSchema = z
  .object({
    files: z
      .array(
        z
          .object({
            filename: z.string().describe("Published distribution filename"),
            url: z.string().describe("Download URL, absolute or relative to the index page"),
            hashes: z
              .object({
                sha256: z.string().optional().describe("Hex SHA-256 of the distribution"),
              })
              .describe("Published distribution digests"),
          })
          .describe("One published Python distribution"),
      )
      .describe("Every published distribution of the project"),
  })
  .describe("PyPI simple index project page");

const GithubReleaseSchema = z
  .object({
    isDraft: z.boolean().describe("Whether the release is unpublished"),
    assets: z
      .array(
        z
          .object({
            name: z.string().describe("Asset filename"),
            digest: z.string().nullish().describe("Algorithm-prefixed asset digest"),
            state: z.string().describe("Upload state, `uploaded` once complete"),
          })
          .describe("One release asset"),
      )
      .describe("Assets attached to the release"),
  })
  .describe("Release state reported by `gh release view`");

type GithubRelease = z.infer<typeof GithubReleaseSchema>;

/** Run one `gh` command and report its exit code and output without throwing. */
export type GhRunner = (
  args: readonly string[],
) => PromiseLike<Pick<ExecResult, "exitCode" | "stdout" | "stderr">>;

/** Inputs of one release asset publication. */
export interface ReleaseAssetsOptions {
  /** Version every package file must carry. */
  readonly version: string;
  /** Tag of the GitHub release. */
  readonly tag: string;
  /** Directory holding the published npm archives. */
  readonly npmDirectory?: string;
  /** Directory holding the published Python distributions, at any depth. */
  readonly pypiDirectory?: string;
  /** npm registry that reports the published digests. */
  readonly npmRegistry: string;
  /** PyPI simple index that reports the published digests. */
  readonly pypiIndex: string;
  /**
   * Attach local files that a registry does not serve yet. Use it only when they
   * are the files the publisher uploaded, not a later rebuild.
   */
  readonly allowUnserved?: boolean;
  /** Run every check and log the planned changes without writing to GitHub. */
  readonly dryRun?: boolean;
  /** Replacement for the `gh` CLI. */
  readonly gh?: GhRunner;
}

interface PackageFile {
  readonly ecosystem: "npm" | "pypi";
  readonly name: string;
  readonly path: string;
  readonly project: string;
}

interface RegistryFile {
  readonly digest: string;
  readonly url: string;
}

interface ReleaseAsset {
  readonly digest: string;
  readonly name: string;
  readonly path: string;
}

const runGh: GhRunner = (args) =>
  spawn("gh", args, { stdin: "ignore", stdout: "capture", stderr: "capture", check: false });

/**
 * Create or complete the GitHub release of a tag so that it holds exactly the
 * published package files. A published release is only ever added to.
 */
export async function publishReleaseAssets(options: ReleaseAssetsOptions): Promise<void> {
  const files = packageFiles(options);
  const published = await registryFiles(files, options);
  const scratch = temporaryDirectorySync("projen-release-assets-");
  try {
    const assets = await mapConcurrent(
      files,
      (file) => verifiedAsset(file, published.get(file.name), scratch),
      { concurrency: DEFAULT_PUBLICATION_CONCURRENCY },
    );
    await updateRelease(assets, options);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

/** Collect and validate the expected asset set from the build output directories. */
function packageFiles(options: ReleaseAssetsOptions): PackageFile[] {
  const { version } = options;
  const files: PackageFile[] = [];
  if (options.npmDirectory) {
    const directory = resolve(options.npmDirectory);
    const archives = readdirSync(directory)
      .filter((name) => name.endsWith(".tgz"))
      .sort();
    if (!archives.length) throw new Error(`No npm archives found in ${directory}`);
    for (const name of archives) files.push(npmFile(join(directory, name), version));
  }
  if (options.pypiDirectory) {
    const directory = resolve(options.pypiDirectory);
    const paths = distributionFiles(directory).sort();
    if (!paths.length) throw new Error(`No Python distributions found in ${directory}`);
    for (const path of paths) {
      const project = pythonDistributionName(path, version);
      files.push({ ecosystem: "pypi", name: basename(path), path, project });
    }
  }
  if (!files.length) throw new Error("No package directory was provided");
  if (files.length > MAX_RELEASE_ASSETS) {
    throw new Error(
      `A GitHub release holds at most ${MAX_RELEASE_ASSETS} assets, found ${files.length}`,
    );
  }
  const names = new Set<string>();
  for (const { name } of files) {
    if (names.has(name)) throw new Error(`Release asset name is not unique: ${name}`);
    names.add(name);
  }
  return files;
}

function npmFile(path: string, version: string): PackageFile {
  const manifest = readNpmArchiveManifest(path);
  if (!manifest.name) throw new Error(`npm archive has no package name: ${path}`);
  if (manifest.private === true) {
    throw new Error(`npm archive ${path} holds the private package ${manifest.name}`);
  }
  if (manifest.version !== version) {
    throw new Error(`npm archive ${path} carries ${manifest.version}, expected ${version}`);
  }
  const name = basename(path);
  const expected = `${manifest.name.replace("@", "").replaceAll("/", "-")}-${version}.tgz`;
  if (name !== expected) {
    throw new Error(`npm archive of ${manifest.name} is named ${name}, expected ${expected}`);
  }
  return { ecosystem: "npm", name, path, project: manifest.name };
}

/**
 * Ask each registry once for the published digests, keyed by filename. npm can
 * take an unpredictable time to serve an accepted version, so nothing waits.
 */
async function registryFiles(
  files: readonly PackageFile[],
  options: ReleaseAssetsOptions,
): Promise<ReadonlyMap<string, RegistryFile>> {
  const records = new Map<string, RegistryFile>();
  const projects = new Map<string, PackageFile[]>();
  for (const file of files) {
    const key = `${file.ecosystem}:${file.project}`;
    projects.set(key, [...(projects.get(key) ?? []), file]);
  }
  await mapConcurrent(
    [...projects.values()],
    async (expected) => {
      const { ecosystem, project } = expected[0]!;
      try {
        if (ecosystem === "npm") await readNpmRecord(expected[0]!, options, records);
        else await readPypiRecords(project, expected, options, records);
      } catch (error) {
        logger.warn(`registry lookup failed for ${project}: ${toError(error).message}`);
      }
    },
    { concurrency: DEFAULT_PUBLICATION_CONCURRENCY },
  );
  const unserved = files.filter(({ name }) => !records.has(name)).map(({ name }) => name);
  if (unserved.length) {
    const message = `${unserved.length} files are not served by their registry yet: ${unserved.join(", ")}`;
    if (!options.allowUnserved) throw new Error(`${message}. Run this again later.`);
    logger.warn(`${message}; attaching the uploaded build artifacts`);
  }
  return records;
}

async function readNpmRecord(
  file: PackageFile,
  options: ReleaseAssetsOptions,
  records: Map<string, RegistryFile>,
): Promise<void> {
  const url = `${options.npmRegistry.replace(/\/+$/, "")}/${encodeURIComponent(file.project)}`;
  const page = await registryPage(url, "application/vnd.npm.install-v1+json");
  const published = page && NpmPackumentSchema.parse(page.body).versions[options.version];
  if (!published) return;
  const { dist } = NpmVersionSchema.parse(published);
  records.set(file.name, { digest: dist.integrity, url: new URL(dist.tarball, page.url).href });
}

async function readPypiRecords(
  project: string,
  expected: readonly PackageFile[],
  options: ReleaseAssetsOptions,
  records: Map<string, RegistryFile>,
): Promise<void> {
  const url = `${options.pypiIndex.replace(/\/+$/, "")}/${encodeURIComponent(project)}/`;
  const page = await registryPage(url, "application/vnd.pypi.simple.v1+json");
  if (!page) return;
  const names = new Set(expected.map(({ name }) => name));
  for (const { filename, hashes, url: href } of PypiProjectSchema.parse(page.body).files) {
    if (!names.has(filename)) continue;
    if (!hashes.sha256) throw new Error(`PyPI reports no SHA-256 for ${filename}`);
    records.set(filename, { digest: hashes.sha256, url: new URL(href, page.url).href });
  }
}

/** Read one registry document, or `undefined` while the registry does not have it. */
async function registryPage(
  url: string,
  accept: string,
): Promise<{ readonly body: unknown; readonly url: string } | undefined> {
  const response = await fetch(url, {
    headers: { accept },
    signal: AbortSignal.timeout(PUBLICATION_REQUEST_TIMEOUT_SECONDS * 1_000),
  });
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error(`Registry lookup failed for ${url}: ${response.status}`);
  return { body: await response.json(), url: response.url || url };
}

/** Select the published bytes: the local file, or a download when the registry reports others. */
async function verifiedAsset(
  file: PackageFile,
  published: RegistryFile | undefined,
  scratch: string,
): Promise<ReleaseAsset> {
  const registryDigest = (bytes: Uint8Array): string =>
    file.ecosystem === "npm"
      ? `sha512-${createHash("sha512").update(bytes).digest("base64")}`
      : createHash("sha256").update(bytes).digest("hex");
  let path = file.path;
  let bytes: Uint8Array = readFileSync(path);
  if (published && registryDigest(bytes) !== published.digest) {
    logger.warn(`${file.name} differs from the registry; attaching the registry file`);
    const response = await fetch(published.url, {
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`Registry download failed for ${file.name}: ${response.status}`);
    }
    bytes = new Uint8Array(await response.arrayBuffer());
    if (registryDigest(bytes) !== published.digest) {
      throw new Error(`Registry download of ${file.name} does not match its published digest`);
    }
    path = join(scratch, file.name);
    writeFileSync(path, bytes);
  }
  const digest = `sha256:${createHash("sha256").update(bytes).digest("hex")}`;
  return { digest, name: file.name, path };
}

/** Bring the GitHub release to the verified asset set and publish it if it is a draft. */
async function updateRelease(
  assets: readonly ReleaseAsset[],
  options: ReleaseAssetsOptions,
): Promise<void> {
  const { tag } = options;
  const gh = options.gh ?? runGh;
  const run = async (...args: string[]): Promise<void> => {
    const result = await gh(args);
    if (result.exitCode !== 0) {
      throw new Error(`gh ${args.slice(0, 3).join(" ")} failed: ${result.stderr.trim()}`);
    }
  };

  const release = await githubRelease(gh, tag);
  const isDraft = release?.isDraft ?? true;
  const { missing, differing, unexpected } = compareAssets(assets, release);
  if (unexpected.length) {
    throw new Error(`Release ${tag} has unexpected assets: ${unexpected.join(", ")}`);
  }
  if (!isDraft && differing.length) {
    throw new Error(
      `Published release ${tag} has different files and is not changed: ${names(differing)}`,
    );
  }

  const prefix = options.dryRun ? "dry run: would " : "";
  if (!release) logger.info(`${prefix}create draft release ${tag}`);
  if (missing.length) logger.info(`${prefix}upload ${missing.length}: ${names(missing)}`);
  if (differing.length) logger.info(`${prefix}replace ${differing.length}: ${names(differing)}`);
  const skipped = assets.length - missing.length - differing.length;
  if (skipped) logger.info(`${prefix}skip ${skipped} matching assets`);
  if (isDraft) logger.info(`${prefix}publish release ${tag}`);
  if (options.dryRun) return;

  if (!release) {
    await run(
      "release",
      "create",
      tag,
      "--draft",
      "--verify-tag",
      "--title",
      tag,
      "--notes",
      `Package files of version ${options.version} as published to the package registries.`,
    );
  }
  if (missing.length) await run("release", "upload", tag, ...missing.map(({ path }) => path));
  if (differing.length) {
    await run("release", "upload", tag, ...differing.map(({ path }) => path), "--clobber");
  }

  const uploaded = compareAssets(assets, await githubRelease(gh, tag));
  const wrong = [
    ...uploaded.unexpected,
    ...[...uploaded.missing, ...uploaded.differing].map(({ name }) => name),
  ];
  if (wrong.length) {
    throw new Error(`Release ${tag} does not hold the expected assets: ${wrong.join(", ")}`);
  }
  if (isDraft) await run("release", "edit", tag, "--draft=false", "--verify-tag");
}

/** Read a release, drafts included, or `undefined` when the tag has none. */
async function githubRelease(gh: GhRunner, tag: string): Promise<GithubRelease | undefined> {
  const result = await gh(["release", "view", tag, "--json", "isDraft,assets"]);
  if (result.exitCode === 1 && result.stderr.includes("release not found")) return undefined;
  if (result.exitCode !== 0) {
    throw new Error(`gh release view ${tag} failed: ${result.stderr.trim()}`);
  }
  return GithubReleaseSchema.parse(JSON.parse(result.stdout));
}

function compareAssets(assets: readonly ReleaseAsset[], release: GithubRelease | undefined) {
  const remote = new Map(release?.assets.map((asset) => [asset.name, asset]));
  const expected = new Set(assets.map(({ name }) => name));
  return {
    missing: assets.filter(({ name }) => !remote.has(name)),
    differing: assets.filter(({ name, digest }) => {
      const asset = remote.get(name);
      return asset !== undefined && (asset.state !== "uploaded" || asset.digest !== digest);
    }),
    unexpected: [...remote.keys()].filter((name) => !expected.has(name)),
  };
}

function names(assets: readonly ReleaseAsset[]): string {
  return assets.map(({ name }) => name).join(", ");
}
