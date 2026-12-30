import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import type { TasksManifest } from "projen";

import {
  DBXToolsNodeProject,
  DBXToolsTypeScriptProject,
  srcFolderExports,
} from "../src/project-js.ts";

const temporaryDirectories: string[] = [];

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("srcFolderExports", () => {
  it("discovers folder barrels and public stylesheets without module subpaths", () => {
    const directory = mkdtempSync(join(tmpdir(), "dbx-tools-project-js-"));
    temporaryDirectories.push(directory);
    mkdirSync(join(directory, "src", "react"), { recursive: true });
    mkdirSync(join(directory, "src", "branding", "generated"), { recursive: true });
    mkdirSync(join(directory, "src", "_internal"), { recursive: true });
    writeFileSync(join(directory, "src", "client.ts"), "");
    writeFileSync(join(directory, "src", "styles.css"), "");
    writeFileSync(join(directory, "src", "view.tsx"), "");
    writeFileSync(join(directory, "src", "_private.ts"), "");
    writeFileSync(join(directory, "src", "types.d.ts"), "");
    writeFileSync(join(directory, "src", "react", "component.tsx"), "");
    writeFileSync(join(directory, "src", "branding", "generated", "assets.ts"), "");
    writeFileSync(join(directory, "src", "_internal", "value.ts"), "");

    assert.deepEqual(
      srcFolderExports({ outdir: directory } as Parameters<typeof srcFolderExports>[0]),
      {
        "./branding/generated": "./index.branding.generated.ts",
        "./react": "./index.react.ts",
        "./styles.css": "./src/styles.css",
      },
    );
  });
});

describe("standalone root", () => {
  it("keeps a working build lifecycle without workspace members", () => {
    process.env.PROJEN_DISABLE_POST = "1";
    const directory = mkdtempSync(join(tmpdir(), "dbx-tools-standalone-build-"));
    temporaryDirectories.push(directory);
    const project = new DBXToolsTypeScriptProject({
      name: "standalone",
      outdir: directory,
      defaultTagMixins: false,
      releaseMode: "disabled",
    });
    project.synth();
    const { tasks } = JSON.parse(
      readFileSync(join(directory, ".projen/tasks.json"), "utf8"),
    ) as TasksManifest;
    assert.deepEqual(
      tasks?.build?.steps?.map((step) => step.spawn),
      ["default", "pre-compile", "compile", "post-compile", "test", "package"],
    );
  });
});

describe("workspace package imports", () => {
  it("includes root and folder public barrels in the TypeScript program", () => {
    const directory = mkdtempSync(join(tmpdir(), "dbx-tools-public-barrels-"));
    temporaryDirectories.push(directory);
    const project = new DBXToolsTypeScriptProject({
      name: "public-barrels",
      outdir: directory,
      defaultTagMixins: false,
    });

    assert.ok(project.tsconfig?.include.includes("index.ts"));
    assert.ok(project.tsconfig?.include.includes("index.*.ts"));
    assert.ok(project.tsconfig?.include.includes("src/**/*.tsx"));
  });

  it("lints every package root in one type-aware Oxlint run with the engine plugin", () => {
    process.env.PROJEN_DISABLE_POST = "1";
    const directory = mkdtempSync(join(tmpdir(), "dbx-tools-project-js-lint-"));
    temporaryDirectories.push(directory);
    const root = new DBXToolsNodeProject({
      name: "lint-fixture",
      scope: "fixture",
      outdir: directory,
      defaultTagMixins: false,
    });
    new DBXToolsTypeScriptProject({
      parent: root,
      outdir: "packages/core",
      name: "@fixture/core",
    });
    root.synth();

    const tasks = JSON.parse(readFileSync(join(directory, ".projen/tasks.json"), "utf8")) as {
      tasks: Record<string, { steps?: Array<{ exec?: string; execArgs?: string[] }> }>;
    };
    assert.deepEqual(
      tasks.tasks.lint?.steps?.map((step) => step.execArgs),
      [["oxlint", "packages"]],
    );
    assert.equal(tasks.tasks["lint:fix"]?.steps?.[0]?.exec, "bun run lint -- --fix");
    assert.equal(tasks.tasks.eslint, undefined);
    assert.equal(existsSync(join(directory, ".eslintrc.json")), false);

    const config = JSON.parse(
      readFileSync(join(directory, ".oxlintrc.json"), "utf8").replace(/^\s*\/\/.*$/gm, ""),
    ) as {
      jsPlugins: string[];
      options: { typeAware?: boolean };
      rules: Record<string, unknown>;
    };
    assert.deepEqual(config.jsPlugins, ["@dbx-tools/projen/oxlint-plugin"]);
    assert.equal(config.options.typeAware, true);
    for (const rule of [
      "typescript/no-floating-promises",
      "dbx-tools/no-relative-packages",
      "dbx-tools/no-self-package-imports",
      "dbx-tools/no-extraneous-dependencies",
    ]) {
      assert.ok(config.rules[rule], rule);
    }
    const manifest = JSON.parse(readFileSync(join(directory, "package.json"), "utf8")) as {
      devDependencies: Record<string, string>;
    };
    assert.ok(manifest.devDependencies.oxlint);
    assert.ok(manifest.devDependencies["oxlint-tsgolint"]);
    assert.equal(
      Object.keys(manifest.devDependencies).some((name) => name.includes("eslint")),
      false,
    );
  });
});
