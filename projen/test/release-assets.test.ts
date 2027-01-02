import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { MAX_RELEASE_ASSETS, publishReleaseAssets, type GhRunner } from "../src/github-release.ts";

const VERSION = "1.2.3";
const TAG = `v${VERSION}`;
const INDEX = "https://index.invalid/simple";
const WHEEL = `fixture_pkg-${VERSION}-py3-none-any.whl`;
const SDIST = `fixture_pkg-${VERSION}.tar.gz`;

const sha256 = (bytes: string | Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex");

interface FakeRelease {
  isDraft: boolean;
  assets: Map<string, { digest?: string; state: string }>;
}

/** In-memory `gh` that keeps one release and records every command. */
function fakeGh(release?: FakeRelease, uploadDigest = sha256) {
  const state = { release, commands: [] as (readonly string[])[] };
  const run: GhRunner = async (args) => {
    state.commands.push(args);
    const done = { exitCode: 0, stdout: "", stderr: "" };
    const [, command, , ...rest] = args;
    if (command === "view") {
      if (!state.release) return { ...done, exitCode: 1, stderr: "release not found" };
      const { isDraft, assets } = state.release;
      return {
        ...done,
        stdout: JSON.stringify({
          isDraft,
          assets: [...assets].map(([name, asset]) => ({ name, ...asset })),
        }),
      };
    }
    if (command === "create") state.release = { isDraft: true, assets: new Map() };
    if (command === "edit") state.release!.isDraft = false;
    if (command === "upload") {
      for (const path of rest.filter((arg) => arg !== "--clobber")) {
        const name = basename(path);
        if (state.release!.assets.has(name) && !rest.includes("--clobber")) {
          return { ...done, exitCode: 1, stderr: `asset ${name} already exists` };
        }
        state.release!.assets.set(name, {
          digest: `sha256:${uploadDigest(readFileSync(path))}`,
          state: "uploaded",
        });
      }
    }
    return done;
  };
  return { state, run };
}

function asset(content: string, state = "uploaded") {
  return { digest: `sha256:${sha256(content)}`, state };
}

const commandNames = (commands: readonly (readonly string[])[]): string[] =>
  commands.map((args) => args[1]!);

describe("GitHub release assets", () => {
  const originalFetch = globalThis.fetch;
  let root: string;
  let pypiDirectory: string;
  let registry: Map<string, string>;
  let downloads: Map<string, string>;
  let requested: string[];

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "release-assets-"));
    pypiDirectory = join(root, "python");
    mkdirSync(join(pypiDirectory, "fixture"), { recursive: true });
    writeFileSync(join(pypiDirectory, "fixture", WHEEL), "wheel");
    writeFileSync(join(pypiDirectory, "fixture", SDIST), "sdist");
    writeFileSync(join(pypiDirectory, "fixture", "notes.txt"), "ignored");
    registry = new Map([
      [WHEEL, "wheel"],
      [SDIST, "sdist"],
    ]);
    downloads = new Map();
    requested = [];
    globalThis.fetch = Object.assign(
      async (input: Parameters<typeof globalThis.fetch>[0]) => {
        const url = String(input);
        requested.push(url);
        if (url === `${INDEX}/fixture-pkg/`) {
          return Response.json({
            files: [...registry].map(([filename, content]) => ({
              filename,
              url: `../../files/${filename}#sha256=${sha256(content)}`,
              hashes: { sha256: sha256(content) },
            })),
          });
        }
        const filename = basename(new URL(url).pathname);
        const content = downloads.get(filename) ?? registry.get(filename);
        return content === undefined ? new Response(null, { status: 404 }) : new Response(content);
      },
      { preconnect: originalFetch.preconnect },
    );
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    rmSync(root, { recursive: true, force: true });
  });

  const publish = (gh: GhRunner, overrides: { allowUnserved?: boolean; dryRun?: boolean } = {}) =>
    publishReleaseAssets({
      version: VERSION,
      tag: TAG,
      pypiDirectory,
      npmRegistry: "https://npm.invalid",
      pypiIndex: INDEX,
      gh,
      ...overrides,
    });

  it("creates a draft, uploads, verifies and then publishes", async () => {
    const { state, run } = fakeGh();

    await publish(run);

    assert.deepEqual(commandNames(state.commands), ["view", "create", "upload", "view", "edit"]);
    const [, create, upload, , edit] = state.commands;
    assert.ok(create!.includes("--draft") && create!.includes("--verify-tag"));
    assert.ok(!upload!.includes("--clobber"));
    assert.deepEqual(edit, ["release", "edit", TAG, "--draft=false", "--verify-tag"]);
    assert.equal(state.release!.isDraft, false);
    assert.deepEqual([...state.release!.assets.keys()].sort(), [WHEEL, SDIST].sort());
    assert.deepEqual(requested, [`${INDEX}/fixture-pkg/`]);
  });

  it("attaches the verified registry file when the local file differs", async () => {
    writeFileSync(join(pypiDirectory, "fixture", WHEEL), "rebuilt");
    const { state, run } = fakeGh();

    await publish(run);

    assert.deepEqual(state.release!.assets.get(WHEEL), asset("wheel"));
    assert.ok(requested.includes(`https://index.invalid/files/${WHEEL}#sha256=${sha256("wheel")}`));
  });

  it("fails without waiting when a registry does not serve a file", async () => {
    registry.delete(SDIST);
    const { state, run } = fakeGh();

    await assert.rejects(publish(run), new RegExp(`not served by their registry yet: ${SDIST}`));

    assert.deepEqual(state.commands, []);
    assert.equal(requested.length, 1);
  });

  it("attaches just published files that a registry does not serve yet", async () => {
    registry.delete(SDIST);
    writeFileSync(join(pypiDirectory, "fixture", WHEEL), "rebuilt");
    const { state, run } = fakeGh();

    await publish(run, { allowUnserved: true });

    assert.deepEqual(state.release!.assets.get(SDIST), asset("sdist"));
    assert.deepEqual(state.release!.assets.get(WHEEL), asset("wheel"));
    assert.equal(requested.filter((url) => url.endsWith("/fixture-pkg/")).length, 1);
  });

  it("writes nothing when the registry download fails verification", async () => {
    writeFileSync(join(pypiDirectory, "fixture", WHEEL), "rebuilt");
    downloads.set(WHEEL, "corrupt");
    const { state, run } = fakeGh();

    await assert.rejects(publish(run), /does not match its published digest/);

    assert.deepEqual(state.commands, []);
  });

  it("completes a draft, replacing only differing or unfinished assets", async () => {
    const { state, run } = fakeGh({
      isDraft: true,
      assets: new Map([[WHEEL, asset("wheel", "starter")]]),
    });

    await publish(run);

    assert.deepEqual(commandNames(state.commands), ["view", "upload", "upload", "view", "edit"]);
    const [, missing, replaced] = state.commands;
    assert.ok(missing!.some((arg) => arg.endsWith(SDIST)) && !missing!.includes("--clobber"));
    assert.ok(replaced!.some((arg) => arg.endsWith(WHEEL)) && replaced!.includes("--clobber"));
    assert.equal(state.release!.isDraft, false);
  });

  it("writes nothing when a published release already matches", async () => {
    const { state, run } = fakeGh({
      isDraft: false,
      assets: new Map([
        [WHEEL, asset("wheel")],
        [SDIST, asset("sdist")],
      ]),
    });

    await publish(run);

    assert.deepEqual(commandNames(state.commands), ["view", "view"]);
  });

  it("adds a missing asset to a published release without replacing or publishing", async () => {
    const { state, run } = fakeGh({ isDraft: false, assets: new Map([[WHEEL, asset("wheel")]]) });

    await publish(run);

    assert.deepEqual(commandNames(state.commands), ["view", "upload", "view"]);
    assert.ok(!state.commands[1]!.includes("--clobber"));
  });

  it("fails before any write when a published asset differs", async () => {
    const { state, run } = fakeGh({ isDraft: false, assets: new Map([[WHEEL, asset("other")]]) });

    await assert.rejects(publish(run), /different files and is not changed/);

    assert.deepEqual(commandNames(state.commands), ["view"]);
  });

  it("fails before any write when a release holds an unexpected asset", async () => {
    for (const isDraft of [true, false]) {
      const { state, run } = fakeGh({ isDraft, assets: new Map([["extra.tgz", asset("x")]]) });

      await assert.rejects(publish(run), /unexpected assets: extra\.tgz/);

      assert.deepEqual(commandNames(state.commands), ["view"]);
    }
  });

  it("leaves the draft unpublished when the uploaded assets do not verify", async () => {
    for (const uploadDigest of [() => "0".repeat(64), () => undefined as unknown as string]) {
      const { state, run } = fakeGh(undefined, uploadDigest);

      await assert.rejects(publish(run), /does not hold the expected assets/);

      assert.ok(!commandNames(state.commands).includes("edit"));
      assert.equal(state.release!.isDraft, true);
    }
  });

  it("stops on a release lookup failure", async () => {
    await assert.rejects(
      publish(async () => ({ exitCode: 1, stdout: "", stderr: "HTTP 401" })),
      /gh release view v1\.2\.3 failed: HTTP 401/,
    );
  });

  it("rejects more files than one release holds", async () => {
    for (let index = 0; index < MAX_RELEASE_ASSETS - 1; index += 1) {
      writeFileSync(join(pypiDirectory, `extra${index}-${VERSION}.tar.gz`), "");
    }
    const { state, run } = fakeGh();

    await assert.rejects(publish(run), /at most 1000 assets, found 1001/);

    assert.deepEqual(state.commands, []);
    assert.deepEqual(requested, []);
  });

  it("rejects a selected directory without package files", async () => {
    rmSync(join(pypiDirectory, "fixture"), { recursive: true });

    await assert.rejects(publish(fakeGh().run), /No Python distributions found/);
  });

  it("reads the release but writes nothing in a dry run", async () => {
    const { state, run } = fakeGh();

    await publish(run, { dryRun: true });

    assert.deepEqual(commandNames(state.commands), ["view"]);
  });
});
