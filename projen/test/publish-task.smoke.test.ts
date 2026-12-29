import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { spawnSync } from "@dbx-tools/core";
import { assertPackagingOutput } from "../src/_packaging-output.ts";
import { clearCompiledPublishOutput } from "../src/_workspace-compile.ts";
import { COMPILED_DIR } from "../src/publish.ts";
import { main as retryLocalPublication } from "../tasks/local-publish.ts";
import { compiledPublishTargetExists, main } from "../tasks/publish.ts";

let outdir: string;

before(() => {
  outdir = mkdtempSync(join(tmpdir(), "publish-target-"));
  mkdirSync(join(outdir, "lib/src/nested/deeper"), { recursive: true });
  mkdirSync(join(outdir, ".tmp"), { recursive: true });
  writeFileSync(join(outdir, "lib/index.js"), "");
  writeFileSync(join(outdir, "lib/src/nested/deeper/index.js"), "");
  writeFileSync(join(outdir, ".tmp/project.tsbuildinfo"), "{}");
  writeFileSync(
    join(outdir, "tsconfig.json"),
    '// generated\n{ "compilerOptions": { "tsBuildInfoFile": ".tmp/project.tsbuildinfo" } }\n',
  );
});

after(() => {
  rmSync(outdir, { recursive: true, force: true });
});

describe("compiled publish target validation", () => {
  it("checks exact compiled targets", () => {
    assert.equal(compiledPublishTargetExists(outdir, "./lib/index.js"), true);
    assert.equal(compiledPublishTargetExists(outdir, "./lib/index.d.ts"), false);
  });

  it("validates the compiled root for optional export wildcards", () => {
    assert.equal(compiledPublishTargetExists(outdir, "./lib/src/*/index.js"), true);
    assert.equal(compiledPublishTargetExists(outdir, "./missing/*/index.js"), false);
  });

  it("clears stale compiled output before rebuilding", () => {
    clearCompiledPublishOutput(outdir, [outdir], COMPILED_DIR);

    assert.equal(compiledPublishTargetExists(outdir, "./lib/index.js"), false);
    assert.equal(compiledPublishTargetExists(outdir, "./lib/src/*/index.js"), false);
    assert.equal(compiledPublishTargetExists(outdir, "./.tmp/project.tsbuildinfo"), false);
  });
});

describe("packaging output safety", () => {
  it("rejects package overlaps, Git metadata, and symbolic links", () => {
    const root = mkdtempSync(join(tmpdir(), "publish-output-"));
    try {
      const source = join(root, "packages/core");
      mkdirSync(source, { recursive: true });
      symlinkSync(source, join(root, "alias"));
      for (const output of [
        source,
        join(source, "dist"),
        join(root, "packages"),
        join(root, ".git"),
      ]) {
        assert.throws(() => assertPackagingOutput(root, output, [source]), /overlaps source/);
      }
      assert.throws(
        () => assertPackagingOutput(root, join(root, "alias/dist"), [source]),
        /symbolic link/,
      );
      assert.doesNotThrow(() => assertPackagingOutput(root, join(root, "dist"), [source]));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("rejects tracked and non-ignored source outside packages but allows ignored output", () => {
    const root = mkdtempSync(join(tmpdir(), "publish-output-"));
    try {
      assert.equal(spawnSync("git", ["init", "--quiet", root]).exitCode, 0);
      mkdirSync(join(root, "docs"));
      writeFileSync(join(root, "docs/guide.md"), "source");
      writeFileSync(join(root, ".gitignore"), "dist/\n");
      assert.throws(() => assertPackagingOutput(root, join(root, "docs"), []), /workspace source/);
      assert.equal(spawnSync("git", ["add", "docs"], { cwd: root }).exitCode, 0);
      assert.throws(() => assertPackagingOutput(root, join(root, "docs"), []), /workspace source/);
      mkdirSync(join(root, "dist"));
      writeFileSync(join(root, "dist/previous.tgz"), "artifact");
      assert.doesNotThrow(() => assertPackagingOutput(root, join(root, "dist"), []));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("rejects reuse of compiled output outside a fresh CI archive build", async () => {
    const previous = process.env.GITHUB_ACTIONS;
    try {
      delete process.env.GITHUB_ACTIONS;
      await assert.rejects(main(["1.2.3", "--skip-compile", "--output", "dist"]), /reserved for/);
      process.env.GITHUB_ACTIONS = "true";
      await assert.rejects(main(["1.2.3", "--skip-compile"]), /reserved for/);
    } finally {
      if (previous === undefined) delete process.env.GITHUB_ACTIONS;
      else process.env.GITHUB_ACTIONS = previous;
    }
  });

  it("rejects npm package output before compilation or deletion", async () => {
    const root = mkdtempSync(join(tmpdir(), "publish-output-"));
    try {
      const source = join(root, "packages/core");
      mkdirSync(source, { recursive: true });
      writeFileSync(join(root, "package.json"), '{"name":"fixture","version":"1.2.3"}\n');
      writeFileSync(join(root, "pnpm-workspace.yaml"), 'packages:\n  - "packages/core"\n');
      const manifest = join(source, "package.json");
      writeFileSync(manifest, '{"name":"fixture-core","version":"1.2.3"}\n');
      await assert.rejects(main(["1.2.3", "--root", root, "--output", source]), /overlaps source/);
      assert.equal(existsSync(manifest), true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

it("requires the tagged commit when retrying local publication", async () => {
  const root = mkdtempSync(join(tmpdir(), "local-retry-"));
  const git = (...args: string[]) =>
    assert.equal(
      spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], {
        cwd: root,
      }).exitCode,
      0,
    );
  const retry = (registry: string) =>
    retryLocalPublication(["--root", root, "--local-registry", registry, "--local-pypi", "false"]);
  try {
    git("init", "--quiet");
    writeFileSync(join(root, "VERSION"), "1.2.3\n");
    git("add", "VERSION");
    git("commit", "--quiet", "-m", "release");
    await assert.rejects(retry("false"), /commit tagged v1\.2\.3/);
    git("tag", "-a", "v1.2.3", "-m", "v1.2.3");
    await retry("false");
    writeFileSync(join(root, "changed"), "dirty");
    await assert.rejects(retry("http://127.0.0.1:1/"), /requires a clean checkout/);
    rmSync(join(root, "changed"));
    git("commit", "--quiet", "--allow-empty", "-m", "later");
    await assert.rejects(retry("false"), /commit tagged v1\.2\.3/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
