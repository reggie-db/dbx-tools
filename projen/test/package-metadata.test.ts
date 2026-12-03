import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { DBXToolsNodeProject, DBXToolsTypeScriptProject } from "../src/project-js.ts";

function fixture(description?: string) {
  const outdir = mkdtempSync(join(tmpdir(), "package-metadata-"));
  mkdirSync(join(outdir, "packages/demo/src"), { recursive: true });
  writeFileSync(join(outdir, "packages/demo/src/example.ts"), "export const value = 1;\n");
  const project = new DBXToolsNodeProject({
    name: "fixture",
    scope: "fixture",
    outdir,
    packageRoots: ["packages"],
    omitRelativePrefix: [],
    defaultTagMixins: false,
    github: false,
  });
  const example = project.subprojects[0] as DBXToolsTypeScriptProject;
  if (description) example.package.addField("description", description);
  example.addDeps("@fixture/shared-core@workspace:^");
  return { outdir, project };
}

describe("published package metadata", () => {
  it("generates descriptions and Apache licenses", () => {
    const { outdir, project } = fixture("Fixture package");
    const previousDisablePost = process.env.PROJEN_DISABLE_POST;
    process.env.PROJEN_DISABLE_POST = "1";
    try {
      project.synth();
      const manifest = JSON.parse(
        readFileSync(join(outdir, "packages/demo/package.json"), "utf8"),
      ) as {
        description?: string;
        license?: string;
        dependencies?: Record<string, string>;
      };
      assert.equal(manifest.description, "Fixture package");
      assert.equal(manifest.license, "Apache-2.0");
      assert.equal(manifest.dependencies?.["@fixture/shared-core"], "workspace:^");
      assert.equal(existsSync(join(outdir, "LICENSE")), true);
      assert.equal(existsSync(join(outdir, "packages/demo/LICENSE")), true);
    } finally {
      if (previousDisablePost === undefined) delete process.env.PROJEN_DISABLE_POST;
      else process.env.PROJEN_DISABLE_POST = previousDisablePost;
      rmSync(outdir, { recursive: true, force: true });
    }
  });
});
