import { afterEach, describe, expect, it, mock } from "bun:test";
import { join } from "node:path";
import * as core from "@dbx-tools/core";

const ensure = mock(
  async (
    _name: string,
    source: (context: { tempDir: string }) => Promise<unknown>,
    options: { destination: { root: string } },
  ) => {
    await source({ tempDir: "/tmp" });
    return options.destination;
  },
);
mock.module("@dbx-tools/core", () => ({ ...core, bin: { ...core.bin, ensure } }));

const { parseSlidesChecksum, provisionSlidesRelease, selectSlidesRelease } =
  await import("../src/_install.ts");
const originalFetch = globalThis.fetch;
const version = "1.2.3";
const filename = `dbx-slides-${version}-${process.platform}-${process.arch}.tar.gz`;
const releaseUrl = `https://github.com/reggie-db/dbx-slides/releases/download/v${version}/${filename}`;
const checksumUrl = `${releaseUrl}.sha256`;
const digest = "a".repeat(64);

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

afterEach(() => {
  globalThis.fetch = originalFetch;
  ensure.mockClear();
});

describe("dbx-slides release provisioning", () => {
  it("selects only the current platform archive and checksum", () => {
    expect(selectSlidesRelease(release())).toEqual({
      version,
      archive: releaseUrl,
      checksum: checksumUrl,
    });
    expect(() => selectSlidesRelease(release([filename]))).toThrow(
      `has no server package for ${process.platform}-${process.arch}`,
    );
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

  it("delegates locked package installation and returns the released server and deck", async () => {
    const requests: string[] = [];
    const fetchMock = mock(async (input: string | URL | Request) => {
      const url = String(input);
      requests.push(url);
      if (url.includes("api.github.com")) return Response.json(release());
      if (url === checksumUrl) return new Response(`${digest}  ${filename}\n`);
      throw new Error(`Unexpected request: ${url}`);
    });
    globalThis.fetch = Object.assign(fetchMock, { preconnect: originalFetch.preconnect });

    const installed = await provisionSlidesRelease();
    expect(requests).toEqual([
      "https://api.github.com/repos/reggie-db/dbx-slides/releases/latest",
      checksumUrl,
    ]);
    expect(ensure).toHaveBeenCalledTimes(1);
    const [name, , options] = ensure.mock.calls[0]!;
    expect(name).toBe("dbx-slides");
    expect(options).toMatchObject({
      package: {
        entrypoint: "dbx-slides/bin/dbx-slides-server",
        requiredPaths: ["dbx-slides/apps/server/src/main.ts", "dbx-slides/decks/gt-brand"],
      },
      skipVersionCheck: true,
    });
    const cwd = join(options.destination.root, "dbx-slides");
    expect(installed).toEqual({
      cwd,
      task: join(cwd, "apps/server/src/main.ts"),
      deck: join(cwd, "decks/gt-brand"),
    });
  });

  it("forwards cancellation before release lookup", async () => {
    const controller = new AbortController();
    controller.abort(new Error("stopped"));
    await expect(provisionSlidesRelease(controller.signal)).rejects.toThrow("stopped");
    expect(ensure).not.toHaveBeenCalled();
  });
});
