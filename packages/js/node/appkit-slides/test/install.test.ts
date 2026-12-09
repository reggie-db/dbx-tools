import { afterEach, describe, expect, it, mock } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as core from "@dbx-tools/core";

const version = "1.2.3";
const revision = "b".repeat(40);
const filename = `dbx-slides-${version}-bun.tar.gz`;
const releaseUrl = `https://github.com/reggie-db/dbx-slides/releases/download/v${version}/${filename}`;
const checksumUrl = `${releaseUrl}.sha256`;
const digest = "a".repeat(64);
const installations: string[] = [];
let defaultDeck = "decks/dbx-tools";
let manifestDeck: unknown = defaultDeck;
let manifestVersion = version;
let manifestRevision = revision;
let missingDeck = false;
let linkedDeck = false;
let linkedPrepare = false;
let prepareFailure = false;
let missingReady = false;
let preparedCache = false;
let abortDuringPrepare: AbortController | undefined;

function manifest() {
  return {
    formatVersion: 2,
    name: "dbx-slides",
    version: manifestVersion,
    revision: manifestRevision,
    runtime: {
      name: "bun",
      minimumVersion: "1.4.4",
      dependencies: "package.json",
      lockfile: "pnpm-lock.yaml",
      prepare: "prepare.mjs",
      ready: ".runtime-ready.json",
    },
    entrypoints: {
      defaultDeck: manifestDeck,
      server: "bin/dbx-slides-server",
      serverModule: "apps/server/run.mjs",
    },
  };
}

const nativeSpawn = core.spawn;
const spawn = mock((...args: Parameters<typeof core.spawn>) => {
  const child = nativeSpawn(...args);
  if (abortDuringPrepare) {
    const controller = abortDuringPrepare;
    queueMicrotask(() => controller.abort(new Error("stopped during preparation")));
  }
  return child;
});
const ensure = mock(async (...[_name, source, options]: Parameters<typeof core.bin.ensure>) => {
  if (typeof source !== "function" || !options?.destination || !options.selector) {
    throw new Error("Expected native locked-install options, lazy source and staged preparation.");
  }
  const root = await mkdtemp(join(tmpdir(), "dbx-slides-install-"));
  installations.push(root);
  const cwd = join(root, "dbx-slides");
  await mkdir(join(cwd, defaultDeck), { recursive: true });
  await mkdir(join(cwd, "bin"), { recursive: true });
  await mkdir(join(cwd, "apps/server"), { recursive: true });
  await writeFile(join(cwd, "release.json"), JSON.stringify(manifest()));
  for (const file of [
    "bin/dbx-slides-server",
    "apps/server/run.mjs",
    "package.json",
    "pnpm-lock.yaml",
  ]) {
    await writeFile(join(cwd, file), "{}");
  }
  if (!missingDeck) await writeFile(join(cwd, defaultDeck, "deck.json"), "{}");
  if (linkedDeck || linkedPrepare) {
    await mkdir(join(root, "outside"));
    if (linkedDeck) await symlink(join(root, "outside"), join(cwd, "linked"));
  }
  const prepare = prepareFailure
    ? `throw new Error("secret-provider-detail");`
    : `
import { mkdir, writeFile } from 'node:fs/promises';
await mkdir('node_modules', { recursive: true });
${missingReady ? "" : `await writeFile('.runtime-ready.json', JSON.stringify({ signature: '${digest}' }));`}
`;
  if (linkedPrepare) {
    await writeFile(join(root, "outside", "prepare.mjs"), prepare);
    await symlink(join(root, "outside", "prepare.mjs"), join(cwd, "prepare.mjs"));
  } else {
    await writeFile(join(cwd, "prepare.mjs"), prepare);
  }
  if (preparedCache) {
    await mkdir(join(cwd, "node_modules"));
    await writeFile(join(cwd, ".runtime-ready.json"), JSON.stringify({ signature: digest }));
  } else {
    await source({ tempDir: root });
    const selected = await options.selector({
      source: root,
      destination: options.destination,
      downloadPath: join(root, filename),
    });
    expect(selected).toBe(join(cwd, "bin/dbx-slides-server"));
  }
  return { ...options.destination, root };
});
mock.module("@dbx-tools/core", () => ({ ...core, spawn, bin: { ...core.bin, ensure } }));

const { parseSlidesChecksum, provisionSlidesRelease, selectSlidesRelease } =
  await import("../src/_install.ts");
const originalFetch = globalThis.fetch;

function release(assets = [filename, `${filename}.sha256`]) {
  return {
    tag_name: `v${version}`,
    assets: assets.map((name) => ({
      name,
      browser_download_url: `https://github.com/reggie-db/dbx-slides/releases/download/v${version}/${name}`,
      size: 1,
    })),
    draft: false,
  };
}

afterEach(async () => {
  globalThis.fetch = originalFetch;
  ensure.mockClear();
  spawn.mockClear();
  defaultDeck = "decks/dbx-tools";
  manifestDeck = defaultDeck;
  manifestVersion = version;
  manifestRevision = revision;
  missingDeck = false;
  linkedDeck = false;
  linkedPrepare = false;
  prepareFailure = false;
  missingReady = false;
  preparedCache = false;
  abortDuringPrepare = undefined;
  await Promise.all(
    installations.splice(0).map((path) => rm(path, { recursive: true, force: true })),
  );
});

describe("dbx-slides release provisioning", () => {
  it("selects only the portable Bun archive and checksum", () => {
    expect(selectSlidesRelease(release())).toEqual({
      version,
      archive: releaseUrl,
      checksum: checksumUrl,
    });
    expect(() => selectSlidesRelease(release([filename]))).toThrow(
      "no prebuilt Bun server package",
    );
    expect(() =>
      selectSlidesRelease(
        release([`dbx-slides-${version}-${process.platform}-${process.arch}.tar.gz`]),
      ),
    ).toThrow("no prebuilt Bun server package");
    expect(() => selectSlidesRelease({ ...release(), tag_name: "latest" })).toThrow(
      "no compatible published release tag",
    );
  });

  it("rejects checksum substitution and untrusted asset URLs", () => {
    expect(parseSlidesChecksum(`${digest}  ${filename}\n`, releaseUrl)).toBe(digest);
    expect(() => parseSlidesChecksum(`${digest}  other.tar.gz\n`, releaseUrl)).toThrow(
      "Invalid dbx-slides release checksum",
    );
    const untrusted = release();
    untrusted.assets[0]!.browser_download_url = `https://example.com/${filename}`;
    expect(() => selectSlidesRelease(untrusted)).toThrow("invalid download URL");
  });

  it("prepares native dependencies in core staging and returns the prebuilt resource-aware module", async () => {
    const requests = mockReleaseRequests();
    const installed = await provisionSlidesRelease();
    expect(requests).toEqual([
      "https://api.github.com/repos/reggie-db/dbx-slides/releases/latest",
      `https://api.github.com/repos/reggie-db/dbx-slides/commits/v${version}`,
      checksumUrl,
    ]);
    const [name, , options] = ensure.mock.calls[0]!;
    expect(name).toBe("dbx-slides");
    expect(options).toMatchObject({
      package: {
        entrypoint: "dbx-slides/bin/dbx-slides-server",
        requiredPaths: [
          "dbx-slides/apps/server/run.mjs",
          "dbx-slides/release.json",
          "dbx-slides/prepare.mjs",
          "dbx-slides/.runtime-ready.json",
          "dbx-slides/node_modules",
        ],
      },
      skipVersionCheck: true,
    });
    expect(options!.destination!.root).toContain(
      `${version}-${process.platform}-${process.arch}-bun-${process.versions.bun}`,
    );
    expect(spawn).toHaveBeenCalledTimes(1);
    const [, args, preparation] = spawn.mock.calls[0]!;
    expect(args).toEqual([join(installed.cwd, "prepare.mjs")]);
    expect(preparation).toMatchObject({ cwd: installed.cwd, stdout: "ignore", stderr: "ignore" });
    expect(installed).toEqual({
      cwd: installed.cwd,
      task: join(installed.cwd, "apps/server/run.mjs"),
      deck: join(installed.cwd, "decks/dbx-tools"),
    });
    expect(JSON.parse(await readFile(join(installed.cwd, ".runtime-ready.json"), "utf8"))).toEqual({
      signature: digest,
    });
  });

  it("reuses an accepted prepared cache without downloads or preparation", async () => {
    preparedCache = true;
    const requests = mockReleaseRequests();
    await provisionSlidesRelease();
    expect(requests).not.toContain(checksumUrl);
    expect(spawn).not.toHaveBeenCalled();
  });

  it("uses the native manifest for a different published seed", async () => {
    defaultDeck = "decks/another";
    manifestDeck = defaultDeck;
    mockReleaseRequests();
    const installed = await provisionSlidesRelease();
    expect(installed.deck).toBe(join(installed.cwd, defaultDeck));
  });

  it.each(["../outside", "/absolute", "."])(
    "rejects escaping or root seed %s before preparation",
    async (path) => {
      manifestDeck = path;
      mockReleaseRequests();
      await expect(provisionSlidesRelease()).rejects.toThrow("release path must be inside");
      expect(spawn).not.toHaveBeenCalled();
    },
  );

  it.each(["version", "revision"])(
    "rejects a mismatched manifest %s before preparation",
    async (field) => {
      if (field === "version") manifestVersion = "9.9.9";
      else manifestRevision = "c".repeat(40);
      mockReleaseRequests();
      await expect(provisionSlidesRelease()).rejects.toThrow(
        "does not match its published release",
      );
      expect(spawn).not.toHaveBeenCalled();
    },
  );

  it("rejects a seed symlink outside its installed package", async () => {
    manifestDeck = "linked";
    linkedDeck = true;
    mockReleaseRequests();
    await expect(provisionSlidesRelease()).rejects.toThrow("release path must be inside");
  });

  it("rejects a preparation symlink outside the package before executing it", async () => {
    linkedPrepare = true;
    mockReleaseRequests();
    await expect(provisionSlidesRelease()).rejects.toThrow("release path must be inside");
    expect(spawn).not.toHaveBeenCalled();
  });

  it("requires a real default deck manifest", async () => {
    missingDeck = true;
    mockReleaseRequests();
    await expect(provisionSlidesRelease()).rejects.toThrow("ENOENT");
    expect(spawn).not.toHaveBeenCalled();
  });

  it.each(["", undefined, 7])("rejects an invalid default deck field %s", async (path) => {
    manifestDeck = path;
    mockReleaseRequests();
    await expect(provisionSlidesRelease()).rejects.toThrow();
  });

  it("sanitizes preparation failures and permits a clean retry", async () => {
    prepareFailure = true;
    mockReleaseRequests();
    await expect(provisionSlidesRelease()).rejects.toThrow("runtime dependency preparation failed");
    prepareFailure = false;
    expect((await provisionSlidesRelease()).task).toEndWith("apps/server/run.mjs");
  });

  it("rejects preparation that did not produce native readiness", async () => {
    missingReady = true;
    mockReleaseRequests();
    await expect(provisionSlidesRelease()).rejects.toThrow("ENOENT");
  });

  it("forwards cancellation before release lookup", async () => {
    const controller = new AbortController();
    controller.abort(new Error("stopped"));
    await expect(provisionSlidesRelease(controller.signal)).rejects.toThrow("stopped");
    expect(ensure).not.toHaveBeenCalled();
  });

  it("cancels and tears down an active native preparation", async () => {
    const controller = new AbortController();
    abortDuringPrepare = controller;
    mockReleaseRequests();
    await expect(provisionSlidesRelease(controller.signal)).rejects.toThrow(
      "stopped during preparation",
    );
    expect(spawn).toHaveBeenCalledTimes(1);
  });
});

function mockReleaseRequests(): string[] {
  const requests: string[] = [];
  const fetchMock = mock(async (input: string | URL | Request) => {
    const url = String(input);
    requests.push(url);
    if (url.includes("/commits/")) return Response.json({ sha: revision });
    if (url.includes("api.github.com")) return Response.json(release());
    if (url === checksumUrl) return new Response(`${digest}  ${filename}\n`);
    throw new Error(`Unexpected request: ${url}`);
  });
  globalThis.fetch = Object.assign(fetchMock, { preconnect: originalFetch.preconnect });
  return requests;
}
