import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";

import type { installPackage } from "@antfu/install-pkg";

import { ensurePackages } from "../src/_install.ts";
import { FEATURE_PACKAGES } from "../src/features/features.ts";

type Install = typeof installPackage;
type InstallCall = readonly [names: string | string[], options: Parameters<Install>[1]];

const roots: string[] = [];

after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

function fakePackage(parent: string, name: string, version: string, entry = true): void {
  const directory = join(parent, "node_modules", ...name.split("/"));
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, "package.json"), JSON.stringify({ name, version }));
  if (entry) writeFileSync(join(directory, "index.js"), "module.exports = {};\n");
}

function fakeCli(
  peers: Record<string, string>,
  installed: Record<string, string> = {},
  { installedPackage = true } = {},
): string {
  const temporary = mkdtempSync(join(tmpdir(), "dbx-cli-features-"));
  roots.push(temporary);
  const root = installedPackage ? join(temporary, "node_modules", "fake-cli") : temporary;
  mkdirSync(root, { recursive: true });
  writeFileSync(
    join(root, "package.json"),
    JSON.stringify({
      name: "fake-cli",
      version: "1.0.0",
      devDependencies: { typescript: "^5.9.3", "@dbx-tools/tunnel": "0.11.84" },
      peerDependencies: peers,
    }),
  );
  for (const [name, version] of Object.entries(installed)) fakePackage(root, name, version);
  return root;
}

function recorder(onInstall?: (root: string) => void): { install: Install; calls: InstallCall[] } {
  const calls: InstallCall[] = [];
  const install: Install = async (names, options) => {
    calls.push([names, options]);
    onInstall?.(options?.cwd ?? "");
    return {} as Awaited<ReturnType<Install>>;
  };
  return { install, calls };
}

describe("lazy command package installation", () => {
  it("installs nothing when every package is present at its declared version", async () => {
    const root = fakeCli(
      { "@dbx-tools/tunnel": "0.11.84", pg: "^8.22.0" },
      { "@dbx-tools/tunnel": "0.11.84", pg: "8.22.1" },
    );
    const { install, calls } = recorder();

    const installed = await ensurePackages(["@dbx-tools/tunnel", "pg"], {
      root,
      install,
    });

    assert.equal(installed, false);
    assert.deepEqual(calls, []);
  });

  it("installs only the missing or mismatched packages at the manifest versions", async () => {
    const root = fakeCli(
      {
        "@dbx-tools/tunnel": "0.11.84",
        "@dbx-tools/email": "0.11.84",
        pg: "^8.22.0",
        yaml: "^2.9.0",
      },
      { "@dbx-tools/tunnel": "0.11.83", pg: "8.22.1" },
    );
    const { install, calls } = recorder();

    const installed = await ensurePackages(["@dbx-tools/tunnel", "@dbx-tools/email", "pg"], {
      root,
      install,
    });
    assert.equal(installed, true);

    assert.equal(calls.length, 1);
    const [names, options] = calls[0]!;
    assert.deepEqual(names, ["@dbx-tools/tunnel@0.11.84", "@dbx-tools/email@0.11.84"]);
    assert.equal(options?.cwd, root);
    assert.equal(options?.dev, true);
    assert.ok(typeof options?.packageManager === "string");
    assert.ok(Array.isArray(options?.additionalArgs));
    assert.ok(!options.additionalArgs.includes("--force"));
    const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as Record<
      string,
      unknown
    >;
    assert.deepEqual(manifest.devDependencies, {});
    assert.equal(manifest.dbxToolsLazyPackages, true);
    assert.deepEqual(manifest.peerDependencies, {
      "@dbx-tools/tunnel": "0.11.84",
      "@dbx-tools/email": "0.11.84",
      pg: "^8.22.0",
      yaml: "^2.9.0",
    });
  });

  it("does nothing for a command without packages", async () => {
    const { install, calls } = recorder();

    const root = fakeCli({});
    await ensurePackages(FEATURE_PACKAGES.update, { root, install });

    assert.deepEqual(calls, []);
  });

  it("installs once for concurrent callers", async () => {
    const root = fakeCli({ "@dbx-tools/auth": "0.11.84" });
    const { install, calls } = recorder((cwd) => fakePackage(cwd, "@dbx-tools/auth", "0.11.84"));

    const results = await Promise.all(
      Array.from({ length: 6 }, () => ensurePackages(["@dbx-tools/auth"], { root, install })),
    );

    assert.equal(calls.length, 1);
    assert.deepEqual(
      results,
      Array.from({ length: 6 }, () => true),
    );
  });

  it("trusts its own installation when a later caller does not wait for the lock", async () => {
    const root = fakeCli({ "@dbx-tools/auth": "0.11.84" });
    const { install, calls } = recorder((cwd) => fakePackage(cwd, "@dbx-tools/auth", "0.11.84"));

    assert.equal(await ensurePackages(["@dbx-tools/auth"], { root, install }), true);
    assert.equal(await ensurePackages(["@dbx-tools/auth"], { root, install }), true);

    assert.equal(calls.length, 1);
  });

  it("asks for a workspace install instead of resolving workspace protocols", async () => {
    const root = fakeCli({ "@dbx-tools/auth": "workspace:*" });
    const { install, calls } = recorder();

    await assert.rejects(
      ensurePackages(["@dbx-tools/auth"], { root, install }),
      /must be installed by the workspace/,
    );
    assert.deepEqual(calls, []);
  });

  it("rejects a package the manifest does not declare", async () => {
    const root = fakeCli({});
    const { install } = recorder();

    await assert.rejects(
      ensurePackages(["@dbx-tools/auth"], { root, install }),
      /not declared as a peer dependency/,
    );
  });

  it("propagates installer failures", async () => {
    const root = fakeCli({ "@dbx-tools/auth": "0.11.84" });
    const failure = new Error("registry unavailable");

    await assert.rejects(
      ensurePackages(["@dbx-tools/auth"], {
        root,
        install: async () => {
          throw failure;
        },
      }),
      (error) => error === failure,
    );
  });

  it("treats a package whose entry point does not resolve as missing", async () => {
    const root = fakeCli({ "@dbx-tools/auth": "0.11.84" });
    fakePackage(root, "@dbx-tools/auth", "0.11.84", false);
    const { install, calls } = recorder();

    assert.equal(await ensurePackages(["@dbx-tools/auth"], { root, install }), true);
    assert.deepEqual(calls[0]?.[0], ["@dbx-tools/auth@0.11.84"]);
    const additionalArgs = calls[0]?.[1]?.additionalArgs;
    assert.ok(Array.isArray(additionalArgs) && additionalArgs.includes("--force"));
  });

  it("reads the version of the copy the entry point resolves to", async () => {
    const root = fakeCli({ "@dbx-tools/auth": "0.11.84" });
    fakePackage(dirname(dirname(root)), "@dbx-tools/auth", "0.11.84");
    const { install, calls } = recorder();

    assert.equal(await ensurePackages(["@dbx-tools/auth"], { root, install }), false);
    assert.deepEqual(calls, []);
  });

  it("leaves a source checkout manifest unchanged", async () => {
    const root = fakeCli({ "@dbx-tools/auth": "0.11.84" }, {}, { installedPackage: false });
    const before = readFileSync(join(root, "package.json"), "utf8");
    const { install, calls } = recorder();

    await assert.rejects(
      ensurePackages(["@dbx-tools/auth"], { root, install }),
      /must be installed by the project/,
    );
    assert.deepEqual(calls, []);
    assert.equal(readFileSync(join(root, "package.json"), "utf8"), before);
  });

  it("resolves every command package entry point from the workspace CLI", () => {
    const require = createRequire(new URL("../package.json", import.meta.url));
    for (const name of new Set(Object.values(FEATURE_PACKAGES).flat())) {
      assert.doesNotThrow(() => require.resolve(name), name);
    }
  });
});
