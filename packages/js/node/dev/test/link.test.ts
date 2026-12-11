/** Bun subprocess coverage for exact development package mappings and preload gates. */
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, describe, it } from "node:test";
import { DEV_LINK_OPTIONS_ENV } from "../src/link/options.ts";

const PRELOAD = resolve(import.meta.dirname, "../index.register.ts");
const CLI = resolve(import.meta.dirname, "../../../cli/dbx-tools/bin/dbx-tools.ts");
const temporary: string[] = [];

function temp(prefix: string): string {
  const path = mkdtempSync(join(tmpdir(), prefix));
  temporary.push(path);
  return path;
}

function write(path: string, contents: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, contents);
}

function fixture(): { root: string; script: string } {
  const root = temp("dev-link-");
  write(
    join(root, "local/package.json"),
    `${JSON.stringify({
      name: "@fixture/dev-link",
      exports: {
        ".": {
          types: "./src/root.d.ts",
          bun: "./src/root.ts",
          default: "./dist/root.js",
        },
        "./feature": {
          development: "./src/feature.ts",
          import: "./dist/feature.js",
        },
        "./wild/*": "./src/*.ts",
      },
    })}\n`,
  );
  write(join(root, "local/src/root.ts"), 'export const rootCondition = "bun";\n');
  write(join(root, "local/src/feature.ts"), 'export const featureCondition = "development";\n');
  const script = join(root, "consumer.ts");
  write(
    script,
    [
      'import { rootCondition } from "@fixture/dev-link";',
      'import { featureCondition } from "@fixture/dev-link/feature";',
      "console.log(JSON.stringify({ rootCondition, featureCondition }));",
      "",
    ].join("\n"),
  );
  return { root, script };
}

function preloadEnv(root: string): NodeJS.ProcessEnv {
  return {
    ...process.env,
    NODE_ENV: "development",
    [DEV_LINK_OPTIONS_ENV]: JSON.stringify({
      root: [root],
      cache: false,
      link: true,
    }),
  };
}

afterEach(() => {
  for (const path of temporary.splice(0)) {
    rmSync(path, { recursive: true, force: true });
  }
});

describe("Bun development linking", () => {
  it("resolves exact bare and subpath imports using runtime export conditions", () => {
    const { root, script } = fixture();
    const result = Bun.spawnSync({
      cmd: [process.execPath, "--preload", PRELOAD, script],
      cwd: root,
      env: preloadEnv(root),
      stdout: "pipe",
      stderr: "pipe",
    });
    assert.equal(result.exitCode, 0, result.stderr.toString());
    assert.deepEqual(JSON.parse(result.stdout.toString()), {
      rootCondition: "bun",
      featureCondition: "development",
    });
  });

  it("does not register wildcard exports as exact mappings", () => {
    const { root } = fixture();
    const script = join(root, "wildcard.ts");
    write(script, 'import "@fixture/dev-link/wild/example";\n');
    const result = Bun.spawnSync({
      cmd: [process.execPath, "--preload", PRELOAD, script],
      cwd: root,
      env: preloadEnv(root),
      stdout: "pipe",
      stderr: "pipe",
    });
    assert.notEqual(result.exitCode, 0);
    assert.match(result.stderr.toString(), /Cannot find package|Cannot find module/);
  });

  it("keeps the preload inactive outside NODE_ENV=development", () => {
    const { root, script } = fixture();
    const env = preloadEnv(root);
    delete env.NODE_ENV;
    const result = Bun.spawnSync({
      cmd: [process.execPath, "--preload", PRELOAD, script],
      cwd: root,
      env,
      stdout: "pipe",
      stderr: "pipe",
    });
    assert.notEqual(result.exitCode, 0);
    assert.match(result.stderr.toString(), /Cannot find package|Cannot find module/);
  });

  it("runs Bun through the unified dbx dev command with the absolute preload", () => {
    const { root, script } = fixture();
    const result = Bun.spawnSync({
      cmd: [
        process.execPath,
        CLI,
        "dev",
        "--link",
        "--no-link-cache",
        "--link-root",
        root,
        "--",
        process.execPath,
        script,
      ],
      cwd: root,
      env: { ...process.env, NODE_ENV: "development" },
      stdout: "pipe",
      stderr: "pipe",
    });

    assert.equal(result.exitCode, 0, result.stderr.toString());
    assert.deepEqual(JSON.parse(result.stdout.toString()), {
      rootCondition: "bun",
      featureCondition: "development",
    });
  });

  it("links backend imports from multiple project roots", () => {
    const toolsRoot = temp("dev-link-tools-");
    const slidesRoot = temp("dev-link-slides-");
    write(
      join(toolsRoot, "core/package.json"),
      '{"name":"@fixture/tools-core","exports":"./src/index.ts"}\n',
    );
    write(join(toolsRoot, "core/src/index.ts"), 'export const tools = "tools";\n');
    write(
      join(slidesRoot, "slides/package.json"),
      '{"name":"@fixture/slides","exports":{"./server":"./src/server.ts"}}\n',
    );
    write(join(slidesRoot, "slides/src/server.ts"), 'export const slides = "slides";\n');
    const script = join(temp("dev-link-consumer-"), "server.ts");
    write(
      script,
      [
        'import { tools } from "@fixture/tools-core";',
        'import { slides } from "@fixture/slides/server";',
        "console.log(`${tools}:${slides}`);",
        "",
      ].join("\n"),
    );
    const result = Bun.spawnSync({
      cmd: [
        process.execPath,
        CLI,
        "dev",
        "--link",
        "--no-link-cache",
        "--link-root",
        toolsRoot,
        "--link-root",
        slidesRoot,
        "--",
        process.execPath,
        script,
      ],
      env: { ...process.env, NODE_ENV: "development" },
      stdout: "pipe",
      stderr: "pipe",
    });
    assert.equal(result.exitCode, 0, result.stderr.toString());
    assert.equal(result.stdout.toString().trim(), "tools:slides");
  });

  it("resolves configured singleton packages from the consuming application", () => {
    const linkedRoot = temp("dev-link-singleton-source-");
    const consumerRoot = temp("dev-link-singleton-consumer-");
    write(
      join(linkedRoot, "local/package.json"),
      '{"name":"@fixture/uses-shared","exports":"./index.ts"}\n',
    );
    write(
      join(linkedRoot, "local/index.ts"),
      'import { identity } from "@fixture/shared"; export const linkedIdentity = identity;\n',
    );
    write(
      join(linkedRoot, "local/node_modules/@fixture/shared/package.json"),
      '{"name":"@fixture/shared","exports":{".":"./index.ts","./package.json":"./package.json"}}\n',
    );
    write(
      join(linkedRoot, "local/node_modules/@fixture/shared/index.ts"),
      'export const identity = "linked-copy";\n',
    );
    write(
      join(consumerRoot, "node_modules/@fixture/shared/package.json"),
      '{"name":"@fixture/shared","exports":{".":"./index.ts","./package.json":"./package.json"}}\n',
    );
    write(
      join(consumerRoot, "node_modules/@fixture/shared/index.ts"),
      'export const identity = "consumer-copy";\n',
    );
    const script = join(consumerRoot, "consumer.ts");
    write(
      script,
      [
        'import { identity } from "@fixture/shared";',
        'import { linkedIdentity } from "@fixture/uses-shared";',
        "console.log(JSON.stringify({ identity, linkedIdentity }));",
        "",
      ].join("\n"),
    );
    const env = preloadEnv(linkedRoot);
    env[DEV_LINK_OPTIONS_ENV] = JSON.stringify({
      root: [linkedRoot],
      cache: false,
      link: true,
      consumerPackages: ["@fixture/shared"],
    });
    const result = Bun.spawnSync({
      cmd: [process.execPath, "--preload", PRELOAD, script],
      cwd: consumerRoot,
      env,
      stdout: "pipe",
      stderr: "pipe",
    });
    assert.equal(result.exitCode, 0, result.stderr.toString());
    assert.deepEqual(JSON.parse(result.stdout.toString()), {
      identity: "consumer-copy",
      linkedIdentity: "consumer-copy",
    });
  });

  it("selects duplicate packages deterministically and supports an error policy", () => {
    const root = temp("dev-link-duplicates-");
    for (const [directory, selected] of [
      ["a", true],
      ["longer/duplicate", false],
    ] as const) {
      write(
        join(root, directory, "package.json"),
        `${JSON.stringify({
          name: "@fixture/dev-link-duplicate",
          exports: "./index.ts",
        })}\n`,
      );
      write(join(root, directory, "index.ts"), `export const selected = ${selected};\n`);
    }
    const script = join(root, "consumer.ts");
    write(
      script,
      'import { selected } from "@fixture/dev-link-duplicate"; console.log(selected);\n',
    );

    const warned = Bun.spawnSync({
      cmd: [process.execPath, "--preload", PRELOAD, script],
      cwd: root,
      env: preloadEnv(root),
      stdout: "pipe",
      stderr: "pipe",
    });
    assert.equal(warned.exitCode, 0, warned.stderr.toString());
    assert.equal(warned.stdout.toString().trim(), "true");
    assert.match(warned.stderr.toString(), /Duplicate local package/);

    const env = preloadEnv(root);
    env[DEV_LINK_OPTIONS_ENV] = JSON.stringify({
      root: [root],
      cache: false,
      link: true,
      duplicatePolicy: "error",
    });
    const rejected = Bun.spawnSync({
      cmd: [process.execPath, "--preload", PRELOAD, script],
      cwd: root,
      env,
      stdout: "pipe",
      stderr: "pipe",
    });
    assert.notEqual(rejected.exitCode, 0);
    assert.match(rejected.stderr.toString(), /Duplicate local package/);
  });

  it("refuses dbx dev --link before launching a child outside development mode", () => {
    const root = temp("dev-link-cli-");
    const marker = join(root, "launched");
    const script = join(root, "child.ts");
    write(script, `await Bun.write(${JSON.stringify(marker)}, "launched");\n`);
    const env = { ...process.env };
    delete env.NODE_ENV;
    const result = Bun.spawnSync({
      cmd: [process.execPath, CLI, "dev", "--link", "--", process.execPath, script],
      cwd: root,
      env,
      stdout: "pipe",
      stderr: "pipe",
    });
    assert.notEqual(result.exitCode, 0);
    assert.equal(existsSync(marker), false);
    assert.match(result.stderr.toString(), /requires NODE_ENV=development/);
  });
});
