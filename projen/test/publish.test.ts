/**
 * The compiled publish surface.
 *
 * Packages resolve each other from SOURCE in the workspace, but a published
 * tarball has to hand Node real JavaScript - so `publishConfig` carries a second
 * entry-point map that pnpm substitutes at pack time. These assert the mapping
 * itself, plus the two ways it is easy to get wrong: clobbering the `access`
 * projen renders into the same field, and compiling a UI package whose exports
 * include assets that `tsc` neither emits nor rewrites.
 *
 * `applyCompiledPublish` reads the FINAL exports map, so these synthesize.
 */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, afterEach, before, describe, it } from "node:test";
import {
  clearCompiledPublishOutput,
  compiledPublishDirectories,
  compiledPublishTargets,
  compilePublishOutput,
  releaseCompileGroups,
  WORKSPACE_COMPILER,
} from "../src/_workspace-compile.ts";
import { applyExports, DBXToolsNodeProject, DBXToolsTypeScriptProject } from "../src/project-js.ts";
import { COMPILED_DIR } from "../src/publish.ts";
import { WORKSPACE_PREPACK_COMPILED_ENV } from "../src/workspace-prepack.ts";

let outdir: string;

/** The synthesized manifest of a package, by its outdir. */
const manifest = (dir: string): Record<string, any> =>
  JSON.parse(readFileSync(join(outdir, dir, "package.json"), "utf8"));

/**
 * A package's synthesized tsconfig. projen prefixes it with a generated-file
 * banner, so it is JSONC rather than JSON.
 */
const tsconfig = (dir: string): Record<string, any> =>
  JSON.parse(readFileSync(join(outdir, dir, "tsconfig.json"), "utf8").replace(/^\s*\/\/.*$/gm, ""));

/** A package's `compile` task steps. */
const compiled = (dir: string): { exec?: string }[] =>
  JSON.parse(readFileSync(join(outdir, dir, ".projen/tasks.json"), "utf8")).tasks.compile.steps;

/** A package's synthesized task definition. */
const task = (dir: string, name: string): { steps: { exec?: string; spawn?: string }[] } =>
  JSON.parse(readFileSync(join(outdir, dir, ".projen/tasks.json"), "utf8")).tasks[name];

before(() => {
  process.env.PROJEN_DISABLE_POST = "1"; // no install/barrels during synth
  outdir = mkdtempSync(join(tmpdir(), "publish-"));

  const root = new DBXToolsNodeProject({
    name: "publish-fixture",
    scope: "fixture",
    outdir,
    defaultTagMixins: false,
  });

  // A node package carrying subpaths and a non-TypeScript entry, to pin both
  // the positional `src/` mapping and the pass-through.
  const node = new DBXToolsTypeScriptProject({
    parent: root,
    outdir: "packages/node/thing",
    name: "@fixture/thing",
  });
  node.dbxToolsConfig.tags.push("node");
  applyExports(node, {
    ".": "./index.ts",
    "./nested": "./index.nested.ts",
    "./package.json": "./package.json",
  });

  // A UI package: excluded, because its consumer is always a bundler and its
  // exports include a stylesheet tsc would neither emit nor rewrite.
  const ui = new DBXToolsTypeScriptProject({
    parent: root,
    outdir: "packages/ui/app",
    name: "@fixture/ui-app",
  });
  ui.dbxToolsConfig.tags.push("ui");
  applyExports(ui, {
    ".": "./index.ts",
    "./react": "./index.react.ts",
    "./styles.css": "./src/styles.css",
  });

  // A CLI, whose `bin` is the one entry point living outside `src/`.
  const cli = new DBXToolsTypeScriptProject({
    parent: root,
    outdir: "packages/cli/tool",
    name: "@fixture/tool",
  });
  cli.dbxToolsConfig.tags.push("cli");
  cli.package.addBin({ tool: "./bin/tool.ts" });

  new DBXToolsTypeScriptProject({
    parent: root,
    outdir: "packages/app/private",
    name: "@fixture/private-app",
    publishable: false,
  });

  root.synth();
});

after(() => {
  rmSync(outdir, { recursive: true, force: true });
});

describe("compiled publish surface", () => {
  it("keeps the WORKSPACE exports pointed at source", () => {
    // The whole point of the split: in-repo, a cross-package import still
    // resolves to `.ts` so packages type-check with no build step.
    assert.deepEqual(manifest("packages/node/thing").exports, {
      ".": "./index.ts",
      "./nested": "./index.nested.ts",
      "./package.json": "./package.json",
    });
  });

  it("maps every TypeScript entry onto its emitted twin, positionally", () => {
    // `rootDir: "."` makes the emitted tree mirror the package layout, so the
    // mapping is a path prefix - not a flattening.
    assert.deepEqual(manifest("packages/node/thing").publishConfig.exports, {
      ".": { types: "./lib/index.d.ts", default: "./lib/index.js" },
      "./nested": {
        types: "./lib/index.nested.d.ts",
        default: "./lib/index.nested.js",
      },
      "./package.json": "./package.json",
    });
  });

  it("advertises the compiled root through the legacy fields too", () => {
    const { publishConfig } = manifest("packages/node/thing");
    assert.equal(publishConfig.main, "./lib/index.js");
    assert.equal(publishConfig.types, "./lib/index.d.ts");
  });

  it("preserves the access projen renders into the same field", () => {
    // Setting `publishConfig` REPLACES it wholesale, and projen puts `access`
    // there from `npmAccess`. Losing it publishes a scoped package restricted.
    assert.equal(manifest("packages/node/thing").publishConfig.access, "public");
  });

  it("ships the emitted output alongside the source", () => {
    const { files } = manifest("packages/node/thing");
    assert.ok(files.includes("lib"), "lib must be in the tarball allowlist");
    assert.ok(files.includes("index*.ts"), "source barrels still ship");
  });

  it("leaves UI packages publishing source", () => {
    const ui = manifest("packages/ui/app");
    assert.equal(ui.publishConfig?.main, undefined, "no compiled entry point");
    assert.deepEqual(ui.exports, {
      ".": "./index.ts",
      "./react": "./index.react.ts",
      "./styles.css": "./src/styles.css",
    });
    assert.ok(!(ui.files ?? []).includes("lib"), "nothing compiled to ship");
  });

  it("does not add publication machinery to private packages", () => {
    const packageManifest = manifest("packages/app/private");
    assert.equal(packageManifest.private, true);
    assert.equal(packageManifest.publishConfig, undefined);
    assert.ok(!packageManifest.files.includes("lib"));
  });

  it("compiles the package-root barrel, which projen's default rootDir excludes", () => {
    // Without this the emitted tree has no `index.js` at all and every `.`
    // export in publishConfig points at a file that was never written.
    assert.equal(tsconfig("packages/node/thing").compilerOptions.rootDir, ".");
    assert.ok(tsconfig("packages/node/thing").include.includes("index*.ts"));
  });

  it("reuses a completed root compile from generated prepack tasks", () => {
    const prepack = task("packages/node/thing", "prepack");
    assert.equal(prepack.steps.length, 1);
    assert.equal(
      prepack.steps[0]?.exec,
      `[ "\${${WORKSPACE_PREPACK_COMPILED_ENV}:-0}" = "1" ] || bun run compile`,
    );
    assert.equal(prepack.steps[0]?.spawn, undefined);
  });

  it("lets tsc rewrite the emitted specifiers, with no post-processing step", () => {
    // Sources import `./x.ts`; Node's ESM resolver needs `./x.js`. These two
    // flags are what make `tsc` do that rewrite on emit - the alternative was a
    // script that walked `lib/` and patched every specifier after the fact.
    const { compilerOptions } = tsconfig("packages/node/thing");
    assert.equal(compilerOptions.allowImportingTsExtensions, true);
    assert.equal(compilerOptions.rewriteRelativeImportExtensions, true);
    assert.ok(
      !compiled("packages/node/thing").some((step) => /emit/.test(step.exec ?? "")),
      "compile must be plain tsc, with no specifier-fixup step appended",
    );
  });

  it("applies the rewrite to UI packages too, which publish source", () => {
    // A `ui` package is excluded from the COMPILED surface, but the `.ts`
    // specifier style is a property of the source, so it still has to compile.
    const { compilerOptions } = tsconfig("packages/ui/app");
    assert.equal(compilerOptions.allowImportingTsExtensions, true);
    assert.equal(compilerOptions.rewriteRelativeImportExtensions, true);
  });

  it("points a CLI's published bin at the emitted JavaScript", () => {
    // The in-repo `bin` stays a `.ts` entry (Node type-strips it outside
    // node_modules); the tarball's points at `lib/`, which is what lets an
    // installed CLI run with no tsx loader present.
    const cli = manifest("packages/cli/tool");
    assert.deepEqual(cli.bin, { tool: "./bin/tool.ts" });
    assert.deepEqual(cli.publishConfig.bin, { tool: "./lib/bin/tool.js" });
  });
});

const fixtures: string[] = [];
afterEach(() => {
  for (const root of fixtures.splice(0)) rmSync(root, { recursive: true, force: true });
});

const MEMBERS = ["a", "b", "c"];

function write(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, typeof value === "string" ? value : JSON.stringify(value));
}

interface Overrides {
  readonly scripts?: Record<string, string>;
  readonly task?: Record<string, unknown>;
  readonly manifest?: Record<string, unknown>;
  readonly config?: Record<string, unknown>;
}

function fixture(overrides: Overrides = {}) {
  const root = mkdtempSync(join(tmpdir(), "workspace-compile-"));
  fixtures.push(root);
  write(join(root, "package.json"), {
    scripts: { compile: "projen compile", ...overrides.scripts },
  });
  write(join(root, ".projen/tasks.json"), {
    ...overrides.manifest,
    tasks: {
      compile: {
        name: "compile",
        description: "Only compile",
        steps: [
          {
            execArgs: [
              ...WORKSPACE_COMPILER,
              "tsconfig.json",
              "app/tsconfig.json",
              ...MEMBERS.map((member) => `${member}/tsconfig.json`),
            ],
          },
        ],
        ...overrides.task,
      },
    },
  });
  for (const member of MEMBERS) {
    write(join(root, member, "tsconfig.json"), {
      compilerOptions: { outDir: "lib", tsBuildInfoFile: `../.tmp/${member}.tsbuildinfo` },
      ...(member === "a" ? overrides.config : {}),
    });
  }
  return { root, directories: MEMBERS.map((member) => join(root, member)) };
}

describe("release compile groups", () => {
  it("covers each published project once and leaves private roots out", () => {
    const { root, directories } = fixture();
    assert.deepEqual(releaseCompileGroups(root, directories, COMPILED_DIR, 2), [
      ["a/tsconfig.json", "c/tsconfig.json"],
      ["b/tsconfig.json"],
    ]);
    assert.deepEqual(releaseCompileGroups(root, directories, COMPILED_DIR, 1), [
      MEMBERS.map((member) => `${member}/tsconfig.json`),
    ]);
  });

  for (const [name, overrides] of Object.entries<Overrides>({
    "a custom compile script": { scripts: { compile: "make" } },
    "a lifecycle script": { scripts: { precompile: "generate" } },
    "an extra task step": { task: { steps: [{ exec: "generate" }, { exec: "tsc" }] } },
    "a task condition": { task: { condition: "test -f ready" } },
    "task environment": { manifest: { env: { NODE_OPTIONS: "--x" } } },
    "a custom toolchain": { manifest: { env: { PATH: "/other/bin" } } },
    "project references": {
      config: {
        compilerOptions: { outDir: "lib", tsBuildInfoFile: "../.tmp/a.tsbuildinfo" },
        references: [{ path: "../b" }],
      },
    },
    "a shared build-info file": {
      config: { compilerOptions: { outDir: "lib", tsBuildInfoFile: "../.tmp/b.tsbuildinfo" } },
    },
    "another output directory": {
      config: { compilerOptions: { outDir: "dist", tsBuildInfoFile: "../.tmp/a.tsbuildinfo" } },
    },
  })) {
    it(`defers to the workspace compile task for ${name}`, () => {
      const { root, directories } = fixture(overrides);
      assert.equal(releaseCompileGroups(root, directories, COMPILED_DIR, 2), undefined);
    });
  }

  it("defers when a published project is missing from the task", () => {
    const { root, directories } = fixture();
    const groups = releaseCompileGroups(root, [...directories, join(root, "d")], COMPILED_DIR, 2);
    assert.equal(groups, undefined);
  });

  it("clears output with its build info and rejects paths outside the workspace", () => {
    const { root, directories } = fixture();
    write(join(root, "a/lib/deleted.js"), "stale");
    write(join(root, ".tmp/a.tsbuildinfo"), "{}");
    clearCompiledPublishOutput(root, directories, COMPILED_DIR);
    assert.equal(existsSync(join(root, "a/lib")), false);
    assert.equal(existsSync(join(root, ".tmp/a.tsbuildinfo")), false);

    write(join(root, "a/tsconfig.json"), {
      compilerOptions: { tsBuildInfoFile: "../../escape.tsbuildinfo" },
    });
    assert.throws(
      () => clearCompiledPublishOutput(root, directories, COMPILED_DIR),
      /Invalid workspace TypeScript build info/,
    );
  });
  for (const clean of [true, false]) {
    it(`${clean ? "clears" : "keeps"} output when the release compile cannot be grouped`, async () => {
      const { root, directories } = fixture({ scripts: { compile: "make" } });
      write(join(root, "a/lib/index.js"), "compiled");
      write(join(root, ".tmp/a.tsbuildinfo"), "{}");
      const ran = await compilePublishOutput({
        root,
        directories,
        outDir: COMPILED_DIR,
        clean,
        fallback: false,
      });
      assert.equal(ran, false);
      assert.equal(existsSync(join(root, "a/lib/index.js")), !clean);
      assert.equal(existsSync(join(root, ".tmp/a.tsbuildinfo")), !clean);
    });
  }

  it("selects public members whose publishConfig points at compiled output", () => {
    const { root } = fixture();
    write(join(root, "pnpm-workspace.yaml"), "packages:\n  - a\n  - b\n  - c\n");
    const publishConfig = { exports: { ".": { import: "./lib/index.js" } } };
    write(join(root, "a/package.json"), { name: "a", publishConfig });
    write(join(root, "b/package.json"), { name: "b", private: true, publishConfig });
    write(join(root, "c/package.json"), { name: "c", publishConfig: { access: "public" } });
    assert.deepEqual(compiledPublishDirectories(root, COMPILED_DIR), [join(root, "a")]);
    assert.deepEqual(compiledPublishTargets(publishConfig, COMPILED_DIR), ["./lib/index.js"]);
  });
});
