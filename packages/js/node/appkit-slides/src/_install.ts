/** Provision the released dbx-slides server through core's locked package installer. */
import { realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { bin, bunExecutable, readJsonFile, relativePathWithin, spawn } from "@dbx-tools/core";
import { z } from "zod";

const REPOSITORY = "reggie-db/dbx-slides";
const LATEST_RELEASE = `https://api.github.com/repos/${REPOSITORY}/releases/latest`;
const PACKAGE_ROOT = "dbx-slides";
const SERVER_ENTRYPOINT = `${PACKAGE_ROOT}/bin/dbx-slides-server`;
const SERVER_MODULE = "apps/server/run.mjs";
const PREPARE_MODULE = "prepare.mjs";
const RUNTIME_READY = ".runtime-ready.json";
const RELEASE_MANIFEST = "release.json";

/** Consumed format-2 fields; native dbx-slides owns application and dependency metadata. */
const SlidesManifestSchema = z
  .object({
    formatVersion: z.literal(2).describe("Prebuilt Bun release format."),
    name: z.literal("dbx-slides").describe("Native application identity."),
    version: z.string().describe("Exact version selected from the published release."),
    revision: z
      .string()
      .regex(/^[a-f0-9]{40}$/)
      .describe("Immutable native source commit."),
    runtime: z
      .object({
        name: z.literal("bun").describe("Required JavaScript runtime."),
        minimumVersion: z
          .string()
          .regex(/^\d+\.\d+\.\d+$/)
          .describe("Minimum Bun version enforced by native preparation."),
        dependencies: z.literal("package.json").describe("Native frozen runtime package."),
        lockfile: z
          .literal("pnpm-lock.yaml")
          .describe("Registry-independent native dependency lock."),
        prepare: z.literal(PREPARE_MODULE).describe("Native runtime preparation entrypoint."),
        ready: z.literal(RUNTIME_READY).describe("Native preparation completion marker."),
      })
      .describe("Native installation lifecycle."),
    entrypoints: z
      .object({
        server: z.literal("bin/dbx-slides-server").describe("Packaged executable entrypoint."),
        serverModule: z.literal(SERVER_MODULE).describe("Resource-aware prebuilt server module."),
        defaultDeck: z
          .string()
          .min(1)
          .describe("Bundled seed directory relative to the release root."),
      })
      .describe("Native release entrypoints."),
  })
  .describe("The native prebuilt application installation contract consumed by AppKit.");

const SlidesCommitSchema = z
  .object({
    sha: z
      .string()
      .regex(/^[a-f0-9]{40}$/)
      .describe("Commit resolved by GitHub from the published tag."),
  })
  .describe("Resolved immutable release commit.");

const SlidesReadySchema = z
  .object({
    signature: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .describe("Opaque native runtime readiness signature."),
  })
  .describe("Native-owned preparation completion marker; no credentials.");

/** GitHub release fields needed to identify an exact prebuilt package and checksum. */
export const SlidesReleaseSchema = z
  .strictObject({
    tag_name: z.string().describe("Published GitHub release tag."),
    assets: z
      .array(
        z
          .object({
            name: z.string().describe("Release asset filename."),
            browser_download_url: z.url().describe("HTTPS GitHub download URL for this asset."),
          })
          .passthrough()
          .describe("One published release asset."),
      )
      .describe("Published release archives and checksums."),
  })
  .passthrough()
  .describe("GitHub's latest published dbx-slides release response.");

/** Select the portable Bun archive and its sibling checksum without accepting legacy assets. */
export function selectSlidesRelease(release: z.infer<typeof SlidesReleaseSchema>): {
  version: string;
  archive: string;
  checksum: string;
} {
  const match = /^v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/.exec(release.tag_name);
  if (!match) throw new Error("dbx-slides has no compatible published release tag.");
  const version = match[1]!;
  const filename = `dbx-slides-${version}-bun.tar.gz`;
  const archive = release.assets.find((asset) => asset.name === filename);
  const checksum = release.assets.find((asset) => asset.name === `${filename}.sha256`);
  if (!archive || !checksum) {
    throw new Error(`dbx-slides release ${release.tag_name} has no prebuilt Bun server package.`);
  }
  for (const asset of [archive, checksum]) {
    const url = new URL(asset.browser_download_url);
    if (
      url.protocol !== "https:" ||
      url.hostname !== "github.com" ||
      url.pathname !==
        `/${REPOSITORY}/releases/download/${encodeURIComponent(release.tag_name)}/${encodeURIComponent(asset.name)}`
    ) {
      throw new Error("dbx-slides release has an invalid download URL.");
    }
  }
  return {
    version,
    archive: archive.browser_download_url,
    checksum: checksum.browser_download_url,
  };
}

/** Parse the checksum file generated alongside exactly one release archive. */
export function parseSlidesChecksum(contents: string, archiveUrl: string): string {
  const filename = new URL(archiveUrl).pathname.split("/").at(-1);
  const match = /^([a-fA-F0-9]{64})  ([^\r\n]+)\r?\n?$/.exec(contents);
  if (!match || match[2] !== filename) throw new Error("Invalid dbx-slides release checksum.");
  return match[1]!.toLowerCase();
}

async function getJson(url: string, signal?: AbortSignal): Promise<unknown> {
  const response = await fetch(url, {
    headers: { accept: "application/vnd.github+json", "user-agent": "dbx-tools-slides" },
    signal,
  });
  if (!response.ok) throw new Error(`dbx-slides release lookup failed (${response.status}).`);
  return response.json();
}

/** Resolve a manifest-owned path without permitting traversal or escaping symlinks. */
async function releasePath(cwd: string, path: string, directory = false): Promise<string> {
  const resolved = resolve(cwd, path);
  if (isAbsolute(path) || !relativePathWithin(cwd, resolved)) {
    throw new Error("dbx-slides release path must be inside its release package.");
  }
  const [root, target] = await Promise.all([realpath(cwd), realpath(resolved)]);
  const info = await stat(target);
  if (!relativePathWithin(root, target) || !(directory ? info.isDirectory() : info.isFile())) {
    throw new Error("dbx-slides release path must be inside its release package.");
  }
  return resolved;
}

/** Install the native prebuilt application and prepare only its frozen external dependencies. */
export async function provisionSlidesRelease(signal?: AbortSignal): Promise<{
  cwd: string;
  task: string;
  deck: string;
}> {
  signal?.throwIfAborted();
  const release = SlidesReleaseSchema.parse(await getJson(LATEST_RELEASE, signal));
  const selected = selectSlidesRelease(release);
  const commit = SlidesCommitSchema.parse(
    await getJson(
      `https://api.github.com/repos/${REPOSITORY}/commits/${encodeURIComponent(release.tag_name)}`,
      signal,
    ),
  );
  const bun = bunExecutable();
  const bunVersion =
    process.versions.bun ??
    (
      await spawn(bun, ["--version"], {
        stdin: "ignore",
        stdout: "capture",
        stderr: "ignore",
        check: true,
      })
    ).stdout.trim();
  if (!/^\d+\.\d+\.\d+$/.test(bunVersion)) {
    throw new Error("Cannot determine the Bun runtime version.");
  }
  const root = join(
    homedir(),
    ".dbx-tools",
    "slides",
    "releases",
    `${selected.version}-${process.platform}-${process.arch}-bun-${bunVersion}`,
  );
  const path = join(root, SERVER_ENTRYPOINT);
  const validate = async (cwd: string, ready: boolean) => {
    const manifestFile = await releasePath(cwd, RELEASE_MANIFEST);
    const manifest = SlidesManifestSchema.parse(await readJsonFile(manifestFile, { signal }));
    if (manifest.version !== selected.version || manifest.revision !== commit.sha) {
      throw new Error("dbx-slides manifest does not match its published release.");
    }
    await Promise.all([
      releasePath(cwd, manifest.entrypoints.server),
      releasePath(cwd, manifest.entrypoints.serverModule),
      releasePath(cwd, manifest.runtime.prepare),
      releasePath(cwd, manifest.runtime.dependencies),
      releasePath(cwd, manifest.runtime.lockfile),
    ]);
    const deck = await releasePath(cwd, manifest.entrypoints.defaultDeck, true);
    await releasePath(cwd, join(manifest.entrypoints.defaultDeck, "deck.json"));
    if (ready) {
      const marker = await releasePath(cwd, manifest.runtime.ready);
      SlidesReadySchema.parse(await readJsonFile(marker, { signal }));
      await releasePath(cwd, "node_modules", true);
    }
    return { cwd, task: join(cwd, manifest.entrypoints.serverModule), deck };
  };
  const installed = await bin.ensure(
    "dbx-slides",
    async () => {
      signal?.throwIfAborted();
      const response = await fetch(selected.checksum, { signal });
      if (!response.ok) throw new Error(`dbx-slides checksum lookup failed (${response.status}).`);
      return {
        url: selected.archive,
        sha256: parseSlidesChecksum(await response.text(), selected.archive),
      };
    },
    {
      destination: { root, binDir: dirname(path), path },
      package: {
        entrypoint: SERVER_ENTRYPOINT,
        requiredPaths: [
          SERVER_MODULE,
          RELEASE_MANIFEST,
          PREPARE_MODULE,
          RUNTIME_READY,
          "node_modules",
        ].map((file) => `${PACKAGE_ROOT}/${file}`),
      },
      // Core calls this only in disposable extraction staging, under its shared
      // installation lock. Its atomic package replacement remains the sole owner.
      selector: async ({ source }) => {
        signal?.throwIfAborted();
        const cwd = join(source, PACKAGE_ROOT);
        await validate(cwd, false);
        const child = spawn(bun, [join(cwd, PREPARE_MODULE)], {
          cwd,
          stdin: "ignore",
          stdout: "ignore",
          stderr: "ignore",
          check: false,
        });
        const abort = () => {
          void child.shutdown().catch(() => undefined);
        };
        signal?.addEventListener("abort", abort, { once: true });
        if (signal?.aborted) abort();
        try {
          const result = await child;
          signal?.throwIfAborted();
          if (result.exitCode !== 0) {
            throw new Error("dbx-slides runtime dependency preparation failed.");
          }
        } finally {
          signal?.removeEventListener("abort", abort);
          if (signal?.aborted) await child.shutdown();
        }
        await validate(cwd, true);
        signal?.throwIfAborted();
        return join(cwd, "bin/dbx-slides-server");
      },
      skipVersionCheck: true,
    },
  );
  signal?.throwIfAborted();
  return validate(join(installed.root, PACKAGE_ROOT), true);
}
