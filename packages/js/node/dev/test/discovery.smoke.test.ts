/** Deterministic coverage for package discovery, ignore groups, and caching. */
import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, describe, it } from "node:test";
import { discoverPackages, packageDiscoveryCachePath } from "../src/packages/discovery.ts";
import { PACKAGE_DISCOVERY_REFRESH_INTERVAL_MS } from "../src/packages/options.ts";

const temporary: string[] = [];

function temp(prefix: string): string {
  const path = mkdtempSync(join(tmpdir(), prefix));
  temporary.push(path);
  return path;
}

function manifest(root: string, path: string, value: unknown): string {
  const file = join(root, path, "package.json");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(value)}\n`);
  return file;
}

function names(snapshot: Awaited<ReturnType<typeof discoverPackages>>): string[] {
  return snapshot.packages.map((pkg) => pkg.name).sort();
}

afterEach(() => {
  for (const path of temporary.splice(0)) {
    if (existsSync(path)) {
      chmodSync(path, 0o700);
    }
    rmSync(path, { recursive: true, force: true });
  }
});

describe("package discovery", () => {
  it("keeps the snapshot and its locks under one expanded home directory", () => {
    const home = temp("dev-package-home-");
    const root = temp("dev-packages-");
    manifest(root, "package", { name: "package" });
    const module = resolve(import.meta.dirname, "../src/packages/discovery.ts");
    // Bun reads HOME once at startup, so isolate it in a child process.
    const child = Bun.spawnSync({
      cmd: [
        process.execPath,
        "-e",
        `import { discoverPackages } from ${JSON.stringify(module)};
         await discoverPackages({ root: ["."], cacheDirectory: "~/cache" });`,
      ],
      cwd: root,
      env: { ...process.env, HOME: home },
      stderr: "pipe",
    });
    assert.equal(child.exitCode, 0, child.stderr.toString());
    assert.equal(existsSync(join(root, "~")), false);
    assert.equal(existsSync(join(home, "cache/.locks")), true);
  });

  it("uses a ten-second cache freshness default", () => {
    assert.equal(PACKAGE_DISCOVERY_REFRESH_INTERVAL_MS, 10_000);
  });

  it("keeps source-oriented paths while pruning enabled default groups", async () => {
    const root = temp("dev-packages-");
    manifest(root, "node_modules/dependency", { name: "dependency" });
    manifest(root, "dist/generated", { name: "generated" });
    manifest(root, "Library/application", { name: "system" });
    manifest(root, ".hidden/package", { name: "hidden" });
    manifest(root, "tmp/package", { name: "temporary" });
    manifest(root, "tests/package", { name: "tests" });
    manifest(root, "lib/package", { name: "library" });
    manifest(root, "examples/package", { name: "example" });
    manifest(root, "scratch/package", { name: "scratch" });

    const snapshot = await discoverPackages({ root: [root], cache: false });
    assert.deepEqual(names(snapshot), ["example", "library", "scratch", "temporary", "tests"]);
  });

  it("supports every group override and disabling the complete profile", async () => {
    const root = temp("dev-package-groups-");
    manifest(root, "node_modules/dependency", { name: "dependency" });
    manifest(root, "dist/generated", { name: "generated" });
    manifest(root, "Library/application", { name: "system" });
    manifest(root, ".hidden/package", { name: "hidden" });
    manifest(root, "tmp/package", { name: "temporary" });
    manifest(root, "tests/package", { name: "tests" });

    const all = await discoverPackages({
      root: [root],
      cache: false,
      defaultIgnores: false,
    });
    assert.deepEqual(names(all), [
      "dependency",
      "generated",
      "hidden",
      "system",
      "temporary",
      "tests",
    ]);

    const selected = await discoverPackages({
      root: [root],
      cache: false,
      defaultIgnores: false,
      ignoreDependencies: true,
      ignoreBuildOutputs: true,
      ignoreSystemData: true,
      ignoreHiddenPaths: true,
      ignoreTemporaryPaths: true,
      ignoreTests: true,
    });
    assert.deepEqual(names(selected), []);
  });

  it("applies includes after ignored traversal and supports explicit exclusions", async () => {
    const root = temp("dev-package-filter-");
    manifest(root, "node_modules/dependency", { name: "dependency" });
    manifest(root, "apps/keep", { name: "keep" });
    manifest(root, "apps/drop", { name: "drop" });

    const ignoredInclude = await discoverPackages({
      root: [root],
      cache: false,
      include: ["node_modules/**"],
    });
    assert.deepEqual(names(ignoredInclude), []);

    const included = await discoverPackages({
      root: [root],
      cache: false,
      include: ["apps/**"],
      exclude: ["**/drop/**"],
    });
    assert.deepEqual(names(included), ["keep"]);
  });

  it("preserves duplicate locations across multiple roots and never follows directory symlinks", async () => {
    const first = temp("dev-package-root-a-");
    const second = temp("dev-package-root-b-");
    const external = temp("dev-package-external-");
    manifest(first, "one", { name: "@fixture/duplicate" });
    manifest(second, "two", { name: "@fixture/duplicate" });
    manifest(external, "linked", { name: "@fixture/linked" });
    symlinkSync(join(external, "linked"), join(first, "linked"), "dir");

    const snapshot = await discoverPackages({
      root: [first, second],
      cache: false,
    });
    assert.equal(snapshot.packages.length, 2);
    assert.deepEqual(
      snapshot.duplicates["@fixture/duplicate"],
      [join(first, "one"), join(second, "two")].sort(
        (a, b) => a.length - b.length || a.localeCompare(b),
      ),
    );
    assert.equal(
      snapshot.packages.some((pkg) => pkg.name === "@fixture/linked"),
      false,
    );
  });

  it("reports malformed and unnamed manifests while retaining exact export targets", async () => {
    const root = temp("dev-package-manifests-");
    const invalid = manifest(root, "invalid", { name: "placeholder" });
    writeFileSync(invalid, "{");
    manifest(root, "unnamed", { private: true });
    manifest(root, "valid", {
      name: "@fixture/valid",
      exports: {
        ".": {
          types: "./index.d.ts",
          bun: "./src/bun.ts",
          default: "./src/default.js",
        },
        "./feature": { development: "./src/feature.ts", default: "./dist/feature.js" },
        "./wild/*": "./src/*.ts",
      },
    });

    const snapshot = await discoverPackages({ root: [root], cache: false });
    assert.deepEqual(snapshot.issues.map((issue) => issue.kind).sort(), ["invalid", "unnamed"]);
    assert.deepEqual(
      snapshot.packages[0]?.exports.map(({ specifier, condition, target }) => ({
        specifier,
        condition,
        target: target.slice(root.length),
      })),
      [
        { specifier: "@fixture/valid", condition: "bun", target: "/valid/src/bun.ts" },
        {
          specifier: "@fixture/valid/feature",
          condition: "development",
          target: "/valid/src/feature.ts",
        },
      ],
    );
    assert.deepEqual(snapshot.packages[0]?.unsupportedExports, ["@fixture/valid/wild/*"]);
  });
});

describe("package discovery cache", () => {
  it("hashes only result settings and serves a fresh cache without touching the root", async () => {
    const root = temp("dev-package-cache-root-");
    const cacheDirectory = temp("dev-package-cache-store-");
    manifest(root, "package", { name: "cached" });
    const options = { root: [root], cacheDirectory };
    const path = packageDiscoveryCachePath(options);
    assert.equal(
      path,
      packageDiscoveryCachePath({
        ...options,
        jobs: 1,
        threads: 1,
        refreshIntervalMs: 1,
        scanTimeoutMs: 1,
        lockTimeoutMs: 1,
      }),
    );
    assert.notEqual(path, packageDiscoveryCachePath({ ...options, include: ["apps/**"] }));

    const first = await discoverPackages(options);
    const moved = `${root}-moved`;
    temporary.push(moved);
    Bun.spawnSync(["mv", root, moved]);
    const second = await discoverPackages(options);
    assert.deepEqual(second, first);
  });

  it("rechecks stats without rebuilding and rereads changed manifests", async () => {
    const root = temp("dev-package-refresh-root-");
    const cacheDirectory = temp("dev-package-refresh-cache-");
    const file = manifest(root, "package", { name: "before" });
    const first = await discoverPackages({ root: [root], cacheDirectory });
    const unchanged = await discoverPackages({
      root: [root],
      cacheDirectory,
      forceRefresh: true,
    });
    assert.equal(unchanged.scannedAt, first.scannedAt);
    assert.ok(unchanged.checkedAt >= first.checkedAt);

    writeFileSync(file, '{"name":"after","main":"index.ts"}\n');
    const changed = await discoverPackages({
      root: [root],
      cacheDirectory,
      forceRefresh: true,
    });
    assert.deepEqual(names(changed), ["after"]);
    assert.ok(changed.scannedAt >= unchanged.checkedAt);
  });

  it("recovers from a corrupted cache and publishes atomically", async () => {
    const root = temp("dev-package-corrupt-root-");
    const cacheDirectory = temp("dev-package-corrupt-cache-");
    manifest(root, "package", { name: "valid" });
    const options = { root: [root], cacheDirectory };
    const cachePath = packageDiscoveryCachePath(options);
    mkdirSync(dirname(cachePath), { recursive: true });
    writeFileSync(cachePath, "{");

    const snapshot = await discoverPackages(options);
    assert.deepEqual(names(snapshot), ["valid"]);
    assert.doesNotThrow(() => JSON.parse(readFileSync(cachePath, "utf8")));
    assert.deepEqual(
      readdirSync(dirname(cachePath)).filter((name) => name.includes(".tmp")),
      [],
    );
  });

  it("leaves the prior snapshot untouched when a forced scan fails", async () => {
    const root = temp("dev-package-failure-root-");
    const cacheDirectory = temp("dev-package-failure-cache-");
    manifest(root, "package", { name: "stable" });
    const options = { root: [root], cacheDirectory };
    await discoverPackages(options);
    const cachePath = packageDiscoveryCachePath(options);
    const before = readFileSync(cachePath, "utf8");
    rmSync(root, { recursive: true, force: true });
    assert.equal(existsSync(root), false);

    await assert.rejects(discoverPackages({ ...options, forceRefresh: true }));
    assert.equal(readFileSync(cachePath, "utf8"), before);
  });

  it("coalesces concurrent refreshes from processes in different working directories", async () => {
    const root = temp("dev-package-lock-root-");
    const cacheDirectory = temp("dev-package-lock-cache-");
    const bin = temp("dev-package-lock-bin-");
    const count = join(bin, "count");
    const realRg = Bun.which("rg");
    assert.ok(realRg, "ripgrep is available");
    manifest(root, "package", { name: "locked" });
    const wrapper = join(bin, "rg");
    writeFileSync(
      wrapper,
      [
        "#!/bin/sh",
        'printf x >> "$DBX_TOOLS_TEST_RG_COUNT"',
        // Hold the scan open long enough for the other process to reach the lock.
        "sleep 1",
        `exec ${JSON.stringify(realRg)} "$@"`,
        "",
      ].join("\n"),
    );
    chmodSync(wrapper, 0o755);
    const runner = join(root, "discover.ts");
    writeFileSync(
      runner,
      [
        `import { discoverPackages } from ${JSON.stringify(
          resolve(import.meta.dirname, "../src/packages/discovery.ts"),
        )};`,
        "await discoverPackages(JSON.parse(process.argv[2]!));",
        "",
      ].join("\n"),
    );
    const options = JSON.stringify({ root: [root], cacheDirectory });
    const env = {
      ...process.env,
      PATH: `${bin}:${process.env.PATH ?? ""}`,
      DBX_TOOLS_TEST_RG_COUNT: count,
    };
    const children = [root, temp("dev-package-lock-cwd-")].map((cwd) =>
      Bun.spawn([process.execPath, runner, options], {
        cwd,
        env,
        stdout: "pipe",
        stderr: "pipe",
      }),
    );
    const results = await Promise.all(
      children.map(async (child) => ({
        exitCode: await child.exited,
        stderr: await new Response(child.stderr).text(),
      })),
    );
    assert.deepEqual(
      results.map(({ exitCode }) => exitCode),
      [0, 0],
      results.map(({ stderr }) => stderr).join("\n"),
    );
    assert.equal(readFileSync(count, "utf8"), "x");
  });
});
