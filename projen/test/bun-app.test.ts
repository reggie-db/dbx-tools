/** Regression coverage for the generated Bun browser-app scaffold. */
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { TomlFile } from "projen";
import { header } from "../src/generated.ts";
import { DBXToolsNodeProject, DBXToolsTypeScriptProject } from "../src/project-js.ts";
import { PACKAGE_TAG_MIXINS } from "../src/tags.ts";

let outdir: string;
let bunfig: string;
let dev: string;
let build: string;
let defaultRootBunfig: string;
let configuredRootBunfig: string;

before(() => {
  process.env.PROJEN_DISABLE_POST = "1";
  outdir = mkdtempSync(join(tmpdir(), "bun-app-"));

  const root = new DBXToolsNodeProject({
    name: "bun-app-fixture",
    scope: "fixture",
    outdir,
    defaultTagMixins: false,
  });
  new DBXToolsTypeScriptProject({
    parent: root,
    outdir: "packages/app/web",
    name: "@fixture/web",
    tags: ["app"],
  }).with(PACKAGE_TAG_MIXINS.app);
  root.synth();

  defaultRootBunfig = readFileSync(join(outdir, "bunfig.toml"), "utf8");
  const rootBunfig = root.tryFindObjectFile("bunfig.toml");
  assert.ok(rootBunfig instanceof TomlFile);
  rootBunfig.addOverride("install.linker", "isolated");
  rootBunfig.addOverride("install.globalStore", true);
  root.synth();
  configuredRootBunfig = readFileSync(join(outdir, "bunfig.toml"), "utf8");

  const packageDir = join(outdir, "packages/app/web");
  bunfig = readFileSync(join(packageDir, "bunfig.toml"), "utf8");
  dev = readFileSync(join(packageDir, "dev.ts"), "utf8");
  build = readFileSync(join(packageDir, "build.ts"), "utf8");
});

after(() => rmSync(outdir, { recursive: true, force: true }));

describe("root Bun install configuration", () => {
  it("preserves hoisted installs by default without enabling the global store", () => {
    assert.match(defaultRootBunfig, /\[install\]\nlinker = "hoisted"/);
    assert.doesNotMatch(defaultRootBunfig, /globalStore/);
  });

  it("supports isolated global-store installs through native TOML overrides", () => {
    assert.match(configuredRootBunfig, /\[install\]\nlinker = "isolated"/);
    assert.match(configuredRootBunfig, /globalStore = true/);
  });

  it("keeps child browser-app configuration independent of root install settings", () => {
    assert.match(bunfig, /\[serve\.static\]/);
    assert.doesNotMatch(bunfig, /\[install\]|linker|globalStore/);
  });
});

describe("generated Bun app", () => {
  it("stamps every generated app file", () => {
    assert.ok(bunfig.startsWith(header({ comment: "#", tool: "projen", source: ".projenrc.ts" })));
    assert.ok(dev.startsWith(header({ tool: "projen", source: ".projenrc.ts" })));
    assert.ok(build.startsWith(header({ tool: "projen", source: ".projenrc.ts" })));
  });

  it("loads TypeScript overrides only when they exist", () => {
    assert.match(dev, /bun-dev\.override\.ts/);
    assert.match(build, /bun-build\.override\.ts/);
    for (const source of [dev, build]) {
      assert.match(source, /existsSync\(overrideUrl\)/);
      assert.match(source, /await import\(overrideUrl\.href\)/);
    }
  });

  it("uses the Tailwind plugin in development and production", () => {
    assert.match(bunfig, /plugins = \["bun-plugin-tailwind"\]/);
    assert.match(build, /import tailwind from "bun-plugin-tailwind"/);
    assert.match(build, /plugins: \[tailwind, dedupeReact\]/);
  });

  it("uses Databricks-safe production defaults", () => {
    assert.match(build, /"process\.env\.NODE_ENV": JSON\.stringify\("production"\)/);
    assert.match(build, /splitting: true/);
    assert.match(build, /publicPath: "\/"/);
    assert.match(build, /external: \["\/fonts\/\*"\]/);
    assert.match(build, /sourcemap: "none"/);
  });

  it("cleans the output and stages public assets", () => {
    assert.match(build, /await rm\(outdir, \{ recursive: true, force: true \}\)/);
    assert.match(build, /if \(existsSync\(publicDir\)\)/);
    assert.match(build, /await cp\(publicDir, outdir, \{ recursive: true \}\)/);
  });

  it("fails a production build when Bun reports errors", () => {
    assert.match(build, /if \(!result\.success\)/);
    assert.match(build, /process\.exit\(1\)/);
  });
});

describe("Bun app eslint ignores", () => {
  it("ignores generated root scripts and unmanaged overrides", () => {
    const raw = readFileSync(join(outdir, ".eslintrc.json"), "utf8").replace(/^\s*\/\/.*$/gm, "");
    const patterns = JSON.parse(raw).ignorePatterns as string[];
    for (const pattern of [
      "**/dev.ts",
      "**/build.ts",
      "**/bun-dev.override.ts",
      "**/bun-build.override.ts",
    ]) {
      assert.ok(patterns.includes(pattern), `missing eslint ignore: ${pattern}`);
    }
  });
});
