import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import {
  generatePythonNodeBindings,
  resolvePythonNodeBindingModule,
} from "../src/python-node-bindings.ts";

const temporaryDirectories: string[] = [];

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("generatePythonNodeBindings", () => {
  it("cleans only stale bindings beneath recorded Python package modules", () => {
    const root = mkdtempSync(join(tmpdir(), "python-node-binding-check-"));
    temporaryDirectories.push(root);
    const packageDirectory = join(root, "python/pkg");
    mkdirSync(packageDirectory, { recursive: true });
    writeFileSync(
      join(packageDirectory, "pyproject.toml"),
      ["[tool.uv.build-backend]", 'module-name = "fixture"', 'module-root = "src"', ""].join("\n"),
    );
    const stale = join(packageDirectory, "src/fixture/_generated/node");
    mkdirSync(stale, { recursive: true });
    writeFileSync(join(stale, "stale.py"), "stale = True\n");
    const agentOwned = join(root, ".claude/worktrees/x/python/pkg/src/fixture/_generated/node");
    mkdirSync(agentOwned, { recursive: true });
    writeFileSync(join(agentOwned, "keep.py"), "keep = True\n");

    assert.throws(
      () => generatePythonNodeBindings(root, { check: true }),
      (error: Error) => {
        assert.match(error.message, /Generated Node binding directories are stale/);
        assert.match(error.message, /python\/pkg\/src\/fixture\/_generated\/node/);
        assert.doesNotMatch(error.message, /\.claude/);
        return true;
      },
    );
    generatePythonNodeBindings(root);
    assert.equal(existsSync(stale), false);
    assert.equal(existsSync(join(agentOwned, "keep.py")), true);
  });
});

describe("resolvePythonNodeBindingModule", () => {
  it("resolves the namespace source relative to the package entrypoint", () => {
    const root = mkdtempSync(join(tmpdir(), "python-node-binding-module-"));
    temporaryDirectories.push(root);
    const nested = join(root, "src", "nested");
    mkdirSync(nested, { recursive: true });
    const entrypoint = join(root, "src", "index.ts");
    const module = join(nested, "functions.ts");
    writeFileSync(module, "export function run() {}\n");
    writeFileSync(
      entrypoint,
      "export /* comment */ * as functions\n  from './nested/functions.ts';\n",
    );

    assert.equal(
      realpathSync(resolvePythonNodeBindingModule(entrypoint, "functions")),
      realpathSync(module),
    );
  });

  it("rejects missing namespace exports", () => {
    const root = mkdtempSync(join(tmpdir(), "python-node-binding-module-"));
    temporaryDirectories.push(root);
    const entrypoint = join(root, "index.ts");
    writeFileSync(entrypoint, "export const value = 1;\n");

    assert.throws(
      () => resolvePythonNodeBindingModule(entrypoint, "missing"),
      /does not export namespace missing/,
    );
  });
});
