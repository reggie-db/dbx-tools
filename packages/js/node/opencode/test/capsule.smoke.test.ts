import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { it } from "node:test";
import { pathToFileURL } from "node:url";

import { AI_DECIDE_PACKAGE, MODEL_PROVIDER_PACKAGE } from "../src/config.ts";
import { resolveOpenCodePluginReferences } from "../src/runtime.ts";

it("loads the actual plugin dependency graph from a generated capsule", async () => {
  const root = mkdtempSync(join(tmpdir(), "dbx-opencode-capsule-smoke-"));
  const installedRoot = join(root, "node_modules", "@dbx-tools");
  const packageSources = {
    [MODEL_PROVIDER_PACKAGE]: join(import.meta.dirname, "..", "..", "opencode-model-provider"),
    [AI_DECIDE_PACKAGE]: join(import.meta.dirname, "..", "..", "opencode-ai-decide"),
  };
  const installed = {
    [MODEL_PROVIDER_PACKAGE]: join(installedRoot, "opencode-model-provider"),
    [AI_DECIDE_PACKAGE]: join(installedRoot, "opencode-ai-decide"),
  };
  for (const name of [MODEL_PROVIDER_PACKAGE, AI_DECIDE_PACKAGE]) {
    const source = packageSources[name];
    const destination = installed[name];
    mkdirSync(destination, { recursive: true });
    cpSync(source, destination, {
      recursive: true,
      filter: (path) => !["node_modules", ".bun-tag"].includes(basename(path)),
    });
    symlinkSync(join(source, "node_modules"), join(destination, "node_modules"), "dir");
  }

  const references = await resolveOpenCodePluginReferences({
    cacheDirectory: join(root, "cache"),
    immutablePackage: (directory) => directory,
    installedPackage: (name) => installed[name]!,
  });
  const entrypoints = Object.values(references).map(
    (directory) => pathToFileURL(join(directory, "lib", "src", "plugin.js")).href,
  );
  const result = spawnSync(
    process.execPath,
    [
      "--eval",
      `for (const entrypoint of ${JSON.stringify(entrypoints)}) {
        const plugin = await import(entrypoint);
        if (!plugin.default) throw new Error("Missing plugin default export: " + entrypoint);
      }`,
    ],
    { cwd: root, encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stderr);
});
