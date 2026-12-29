import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";

import { DBXToolsNodeProject } from "../src/project-js.ts";

const temporaryDirectories: string[] = [];

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

function project(outdir: string): DBXToolsNodeProject {
  process.env.PROJEN_DISABLE_POST = "1";
  return new DBXToolsNodeProject({
    name: "vscode-fixture",
    outdir,
    defaultTagMixins: false,
  });
}

describe("VS Code settings", () => {
  it("starts focused sync watch when the folder opens", () => {
    const outdir = mkdtempSync(join(tmpdir(), "dbx-tools-vscode-"));
    temporaryDirectories.push(outdir);
    project(outdir).synth();

    const tasks = JSON.parse(readFileSync(join(outdir, ".vscode/tasks.json"), "utf8")) as {
      tasks: Array<{
        label: string;
        command: string;
        isBackground?: boolean;
        runOptions?: { runOn?: string };
      }>;
    };
    assert.deepEqual(
      tasks.tasks.find(({ label }) => label === "sync"),
      {
        label: "sync",
        detail: "focused sync watch - update generated sources and resynthesize when required",
        type: "shell",
        command: "bun run sync -- --watch --no-initial-synthesis",
        isBackground: true,
        problemMatcher: [],
        runOptions: { runOn: "folderOpen" },
        presentation: {
          reveal: "always",
          panel: "dedicated",
          group: "projen",
        },
      },
    );
  });

  it("fully generates read-only settings", () => {
    const outdir = mkdtempSync(join(tmpdir(), "dbx-tools-vscode-"));
    temporaryDirectories.push(outdir);
    const root = project(outdir);

    assert.equal(root.vscode?.settings.file.readonly, true);
    root.synth();

    if (process.platform !== "win32") {
      assert.equal(statSync(join(outdir, ".vscode/settings.json")).mode & 0o200, 0);
    }
  });

  it("replaces local settings edits from the generated definition", () => {
    const outdir = mkdtempSync(join(tmpdir(), "dbx-tools-vscode-"));
    temporaryDirectories.push(outdir);
    project(outdir).synth();

    const settingsPath = join(outdir, ".vscode/settings.json");
    chmodSync(settingsPath, 0o644);
    writeFileSync(
      settingsPath,
      `{
  // Local settings remain authoritative across synthesis.
  "editor.formatOnSave": false,
  "files.trimTrailingWhitespace": true,
}
`,
    );

    project(outdir).synth();

    const settings = JSON.parse(readFileSync(settingsPath, "utf8")) as Record<string, unknown>;
    assert.equal(settings["editor.formatOnSave"], true);
    assert.equal(settings["files.trimTrailingWhitespace"], undefined);
    assert.equal(settings["typescript.tsdk"], "node_modules/typescript/lib");
    assert.equal(
      (settings["search.exclude"] as Record<string, boolean>)["**/.eslintrc.json"],
      true,
    );
  });
});
