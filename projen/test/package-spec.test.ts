import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";

import { DBXToolsNodeProject, DBXToolsTypeScriptProject } from "../src/project-js.ts";

it("rejects an unknown workspace dependency before applying package specs", async () => {
  const { applyPackageSpecs } = await import(
    new URL("../../projenrc/package-spec.ts", import.meta.url).href
  );
  process.env.PROJEN_DISABLE_POST = "1";
  const outdir = mkdtempSync(join(tmpdir(), "package-spec-"));
  try {
    const root = new DBXToolsNodeProject({
      name: "@fixture/root",
      scope: "fixture",
      outdir,
      defaultTagMixins: false,
    });
    new DBXToolsTypeScriptProject({
      parent: root,
      outdir: "packages/known",
      name: "@fixture/known",
    });

    assert.throws(
      () =>
        applyPackageSpecs(root, [
          {
            identifier: "known",
            description: "Known package",
            workspaceDeps: ["missing"],
          },
        ]),
      /known.*unknown workspace identifier: missing/,
    );
  } finally {
    rmSync(outdir, { recursive: true, force: true });
  }
});
