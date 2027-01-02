import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { publishReleaseAssets, type GhRunner } from "../src/github-release.ts";

const REGISTRY = "https://npm.invalid/npm";
const ARCHIVE = "fixture-core-1.2.3.tgz";

const digest = (algorithm: "sha256" | "sha512", bytes: Uint8Array, encoding: "hex" | "base64") =>
  createHash(algorithm).update(bytes).digest(encoding);

describe("GitHub release npm assets", () => {
  const originalFetch = globalThis.fetch;
  let root: string;
  let npmDirectory: string;
  let published: Buffer;
  let uploads: Map<string, string>;
  let commands: (readonly string[])[];

  const pack = (manifest: Record<string, unknown>, name = ARCHIVE): string => {
    writeFileSync(join(root, "package", "package.json"), JSON.stringify(manifest));
    const path = join(npmDirectory, name);
    execFileSync("tar", ["-czf", path, "-C", root, "package"]);
    return path;
  };

  const gh: GhRunner = async (args) => {
    commands.push(args);
    if (args[1] === "upload") {
      for (const path of args.slice(3)) {
        uploads.set(basename(path), digest("sha256", readFileSync(path), "hex"));
      }
    }
    if (args[1] === "view" && !uploads.size) {
      return { exitCode: 1, stdout: "", stderr: "release not found" };
    }
    const assets = [...uploads].map(([name, value]) => ({
      name,
      digest: `sha256:${value}`,
      state: "uploaded",
    }));
    return { exitCode: 0, stdout: JSON.stringify({ isDraft: true, assets }), stderr: "" };
  };

  const publish = () =>
    publishReleaseAssets({
      version: "1.2.3",
      tag: "v1.2.3",
      npmDirectory,
      npmRegistry: REGISTRY,
      pypiIndex: "https://index.invalid/simple",
      gh,
    });

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "release-assets-npm-"));
    npmDirectory = join(root, "npm");
    mkdirSync(npmDirectory);
    mkdirSync(join(root, "package"));
    writeFileSync(join(npmDirectory, "publish-npm.mjs"), "ignored");
    uploads = new Map();
    commands = [];
    globalThis.fetch = Object.assign(
      async (input: Parameters<typeof globalThis.fetch>[0]) => {
        const url = String(input);
        if (url === `${REGISTRY}/${encodeURIComponent("@fixture/core")}`) {
          return Response.json({
            versions: {
              "1.2.3": {
                dist: {
                  integrity: `sha512-${digest("sha512", published, "base64")}`,
                  tarball: `${REGISTRY}/tarballs/${ARCHIVE}`,
                },
              },
            },
          });
        }
        return new Response(new Uint8Array(published));
      },
      { preconnect: originalFetch.preconnect },
    );
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    rmSync(root, { recursive: true, force: true });
  });

  it("uploads the local archive when it equals the published one", async () => {
    published = readFileSync(pack({ name: "@fixture/core", version: "1.2.3" }));

    await publish();

    assert.deepEqual(uploads, new Map([[ARCHIVE, digest("sha256", published, "hex")]]));
    assert.equal(commands.at(-1)![1], "edit");
  });

  it("uploads the registry archive when a rebuilt one differs", async () => {
    const manifest = { name: "@fixture/core", version: "1.2.3" };
    published = readFileSync(pack(manifest));
    pack({ ...manifest, description: "rebuilt" });

    await publish();

    assert.deepEqual(uploads, new Map([[ARCHIVE, digest("sha256", published, "hex")]]));
  });

  it("rejects private, mismatched and misnamed archives before calling gh", async () => {
    const manifest = { name: "@fixture/core", version: "1.2.3" };
    for (const [overrides, name, expected] of [
      [{ private: true }, ARCHIVE, /holds the private package/],
      [{ version: "1.2.4" }, ARCHIVE, /carries 1\.2\.4, expected 1\.2\.3/],
      [{}, "fixture-core.tgz", /is named fixture-core\.tgz, expected/],
    ] as const) {
      const path = pack({ ...manifest, ...overrides }, name);

      await assert.rejects(publish(), expected);

      rmSync(path);
    }
    assert.deepEqual(commands, []);
  });
});
