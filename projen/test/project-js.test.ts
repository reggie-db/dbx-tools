import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

  it("requires relative imports within each package", () => {
    process.env.PROJEN_DISABLE_POST = "1";
    const directory = mkdtempSync(join(tmpdir(), "dbx-tools-project-js-eslint-"));
    temporaryDirectories.push(directory);
    const root = new DBXToolsNodeProject({
      name: "eslint-fixture",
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

    const config = JSON.parse(
      readFileSync(join(directory, ".eslintrc.json"), "utf8").replace(/^\s*\/\/.*$/gm, ""),
    ) as {
      overrides: Array<{
        files: string[];
        rules: Record<string, unknown>;
      }>;
    };
    const override = config.overrides.find((candidate) =>
      candidate.files.includes("packages/core/**/*.{ts,tsx}"),
    );
    assert.deepEqual(override?.rules["no-restricted-imports"], [
      "error",
      {
        patterns: [
          {
            group: ["@fixture/core", "@fixture/core/**"],
            message: "Use relative imports within this package.",
          },
        ],
      },
    ]);
  });

  it("uses a content cache without delegating formatting to ESLint", () => {
    process.env.PROJEN_DISABLE_POST = "1";
    const directory = mkdtempSync(join(tmpdir(), "dbx-tools-project-js-eslint-cache-"));
    temporaryDirectories.push(directory);
    const root = new DBXToolsNodeProject({
      name: "eslint-cache-fixture",
      scope: "fixture",
      outdir: directory,
      defaultTagMixins: false,
    });
    root.synth();

    const tasks = JSON.parse(readFileSync(join(directory, ".projen/tasks.json"), "utf8")) as {
      tasks: Record<string, { steps?: Array<{ execArgs?: string[] }> }>;
    };
    const eslintArgs = tasks.tasks.eslint?.steps?.[0]?.execArgs ?? [];
    assert.deepEqual(eslintArgs.slice(0, 10), [
      "eslint",
      "--ext",
      ".ts,.tsx",
      "--cache",
      "--cache-strategy",
      "content",
      "--cache-location",
      ".tmp/eslint/",
      "--ignore-pattern",
      "!/.projenrc.ts",
    ]);
    assert.equal(eslintArgs.at(-1), "packages");
    const config = JSON.parse(
      readFileSync(join(directory, ".eslintrc.json"), "utf8").replace(/^\s*\/\/.*$/gm, ""),
    ) as { extends?: string[] };
    assert.equal(config.extends?.includes("plugin:prettier/recommended"), false);
  });
});
