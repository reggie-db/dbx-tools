import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import {
  generatePythonNodeBindings,
  pythonNodeBindingInputFingerprint,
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

describe("pythonNodeBindingInputFingerprint", () => {
  const clean = {
    lockfileVersion: 3,
    packages: {
      "@fixture/local": ["@fixture/local@workspace:packages/local"],
      external: ["external@1.0.0", "", { dependencies: { nested: "^1.0.0" } }, "sha512-first"],
    },
  };

  function fingerprint(lockfile: string): string {
    const root = mkdtempSync(join(tmpdir(), "python-node-binding-fingerprint-"));
    temporaryDirectories.push(root);
    writeFileSync(join(root, "bun.lock"), lockfile);
    return pythonNodeBindingInputFingerprint(root, []);
  }

  function withExternal(entry: readonly unknown[]): string {
    return JSON.stringify({ ...clean, packages: { ...clean.packages, external: entry } });
  }

  const [id, , metadata, integrity] = clean.packages.external;

  it("ignores registry URLs and formatting in bun.lock", () => {
    const expected = fingerprint(JSON.stringify(clean));
    const url = "http://127.0.0.1:4874/npm/external/-/external-1.0.0.tgz";
    assert.equal(fingerprint(withExternal([id, url, metadata, integrity])), expected);
    assert.equal(fingerprint(JSON.stringify(clean, null, 2).replace(/\n}$/, ",\n}\n")), expected);
  });

  it("changes with locked versions, metadata, integrity hashes, and package sources", () => {
    const expected = fingerprint(JSON.stringify(clean));
    for (const entry of [
      ["external@1.0.1", "", metadata, integrity],
      [id, "", { dependencies: { nested: "^2.0.0" } }, integrity],
      [id, "", metadata, "sha512-second"],
      ["external@https://example.test/external.tgz", metadata, integrity],
    ]) {
      assert.notEqual(fingerprint(withExternal(entry)), expected);
    }
  });

  it("uses raw contents when bun.lock does not parse", () => {
    assert.notEqual(fingerprint("<<<<<<< ours\n"), fingerprint("<<<<<<< theirs\n"));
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
