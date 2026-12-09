/** Provision the released dbx-slides server through core's locked package installer. */
import { realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { bin, readJsonFile, relativePathWithin } from "@dbx-tools/core";
import { z } from "zod";

const REPOSITORY = "reggie-db/dbx-slides";
const LATEST_RELEASE = `https://api.github.com/repos/${REPOSITORY}/releases/latest`;
const PACKAGE_ROOT = "dbx-slides";
const SERVER_ENTRYPOINT = `${PACKAGE_ROOT}/bin/dbx-slides-server`;
const SERVER_SOURCE = "apps/server/src/main.ts";
const RELEASE_MANIFEST = "release.json";

/** The native release owns its bundled seed; other manifest fields remain native-owned. */
const SlidesManifestSchema = z
  .object({
    entrypoints: z
      .object({
        defaultDeck: z
          .string()
          .min(1)
          .describe("Bundled seed directory relative to the release root."),
      })
      .describe("Native release entrypoints."),
  })
  .describe("The bundled default-deck field consumed from the native release manifest.");

/** GitHub release fields needed to identify an exact platform package and checksum. */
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

/** Select the platform archive and its sibling checksum without accepting alternate assets. */
export function selectSlidesRelease(
  release: z.infer<typeof SlidesReleaseSchema>,
  platform = process.platform,
  architecture = process.arch,
): { version: string; archive: string; checksum: string } {
  const match = /^v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/.exec(release.tag_name);
  if (!match) throw new Error("dbx-slides has no compatible published release tag.");
  const version = match[1]!;
  const filename = `dbx-slides-${version}-${platform}-${architecture}.tar.gz`;
  const archive = release.assets.find((asset) => asset.name === filename);
  const checksum = release.assets.find((asset) => asset.name === `${filename}.sha256`);
  if (!archive || !checksum) {
    throw new Error(
      `dbx-slides release ${release.tag_name} has no server package for ${platform}-${architecture}.`,
    );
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

/** Install or reuse the latest published server package and its bundled default deck. */
export async function provisionSlidesRelease(signal?: AbortSignal): Promise<{
  cwd: string;
  task: string;
  deck: string;
}> {
  signal?.throwIfAborted();
  const release = SlidesReleaseSchema.parse(await getJson(LATEST_RELEASE, signal));
  const selected = selectSlidesRelease(release);
  const root = join(
    homedir(),
    ".dbx-tools",
    "slides",
    "releases",
    `${selected.version}-${process.platform}-${process.arch}`,
  );
  const path = join(root, SERVER_ENTRYPOINT);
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
        requiredPaths: [`${PACKAGE_ROOT}/${SERVER_SOURCE}`, `${PACKAGE_ROOT}/${RELEASE_MANIFEST}`],
      },
      skipVersionCheck: true,
    },
  );
  signal?.throwIfAborted();
  const cwd = join(installed.root, PACKAGE_ROOT);
  const manifest = SlidesManifestSchema.parse(
    await readJsonFile(join(cwd, RELEASE_MANIFEST), { signal }),
  );
  const seed = manifest.entrypoints.defaultDeck;
  const deck = resolve(cwd, seed);
  if (isAbsolute(seed) || !relativePathWithin(cwd, deck)) {
    throw new Error("dbx-slides default deck must be inside its release package.");
  }
  const [packageRoot, deckRoot] = await Promise.all([realpath(cwd), realpath(deck)]);
  if (!relativePathWithin(packageRoot, deckRoot) || !(await stat(deckRoot)).isDirectory()) {
    throw new Error("dbx-slides default deck must be inside its release package.");
  }
  if (!(await stat(join(deckRoot, "deck.json"))).isFile()) {
    throw new Error("dbx-slides release has no default deck manifest.");
  }
  signal?.throwIfAborted();
  return { cwd, task: join(cwd, SERVER_SOURCE), deck };
}
