import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, it } from "node:test";
import { javascript } from "projen";
import { parse } from "yaml";

import { SlopConfig } from "../src/slop-config.ts";

let outdir: string;

before(() => {
  outdir = mkdtempSync(join(tmpdir(), "slop-config-"));
});

after(() => rmSync(outdir, { recursive: true, force: true }));

it("mirrors final in-memory gitignore patterns and repository overrides", () => {
  process.env.PROJEN_DISABLE_POST = "1";
  const project = new javascript.NodeProject({
    defaultReleaseBranch: "main",
    name: "fixture",
    outdir,
  });
  project.gitignore.addPatterns("before/", "!before/keep.txt", ".codex/", "/branding/*/");
  new SlopConfig(project, {
    ignore: ["generated/**"],
    phantomImportAllowlist: ["fixture"],
  });
  project.gitignore.addPatterns("after/");
  project.synth();

  const config = parse(readFileSync(join(outdir, ".slopconfig.yaml"), "utf8")) as {
    ignore: string[];
    phantom_import_allowlist: string[];
  };
  assert.ok(config.ignore.includes("**/before/**"));
  assert.ok(config.ignore.includes("**/after/**"));
  assert.ok(config.ignore.includes("**/.codex/**"));
  assert.ok(!config.ignore.includes(".codex/**"));
  assert.ok(config.ignore.includes("branding/*/**"));
  assert.ok(!config.ignore.includes("**/branding/*/**"));
  assert.ok(config.ignore.includes("generated/**"));
  assert.ok(!config.ignore.some((pattern) => pattern.startsWith("!")));
  assert.deepEqual(config.phantom_import_allowlist, ["fixture"]);
});
