import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";

import { DBXToolsTypeScriptProject } from "../src/project-js.ts";

it("pairs Vitest files with Bun test exclusions", () => {
  const outdir = mkdtempSync(join(tmpdir(), "vitest-files-"));
  try {
    const project = new DBXToolsTypeScriptProject({
      name: "fixture",
      outdir,
      defaultTagMixins: false,
      vitestFiles: ["test/browser.test.ts", "test/plugin.test.ts"],
    });
    assert.equal(project.testTask.envVars.NODE_ENV, "test");
    assert.deepEqual(project.testTask.steps.map((step) => step.exec).filter(Boolean), [
      "bun test --no-orphans --isolate --timeout=0 test --pass-with-no-tests --path-ignore-patterns=test/browser.test.ts --path-ignore-patterns=test/plugin.test.ts",
      "bunx vitest run --testTimeout=0 --hookTimeout=0 test/browser.test.ts test/plugin.test.ts",
    ]);
  } finally {
    rmSync(outdir, { recursive: true, force: true });
  }
});
