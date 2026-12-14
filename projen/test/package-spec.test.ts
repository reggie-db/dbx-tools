import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";

import type { PackageSpec } from "../../projenrc/package-spec.ts";
import { DBXToolsNodeProject, DBXToolsTypeScriptProject } from "../src/project-js.ts";

it("keeps supported Vite peers separate from catalog-backed development aliases", async () => {
  const { applyPackageSpecs } = await import(
    new URL("../../projenrc/package-spec.ts", import.meta.url).href
  );
  const { NODE_PACKAGE_SPECS } = await import(
    new URL("../../projenrc/packages/node.ts", import.meta.url).href
  );
  const specs = (NODE_PACKAGE_SPECS as readonly PackageSpec[]).filter((spec) =>
    ["dev", "appkit", "appkit-tunnel"].includes(spec.identifier),
  );
  assert.equal(specs.length, 3);
  process.env.PROJEN_DISABLE_POST = "1";
  const outdir = mkdtempSync(join(tmpdir(), "vite-peer-"));
  try {
    const root = new DBXToolsNodeProject({
      name: "@fixture/root",
      scope: "fixture",
      outdir,
      defaultTagMixins: false,
    });
    for (const spec of specs) {
      new DBXToolsTypeScriptProject({
        parent: root,
        outdir: `packages/${spec.identifier}`,
        name: `@fixture/${spec.identifier}`,
        tags: ["node"],
      });
    }
    applyPackageSpecs(
      root,
      specs.map((spec) => ({
        identifier: spec.identifier,
        optionalPeers: spec.optionalPeers,
        devCatalogDeps: spec.devCatalogDeps?.filter((name) => name === "vite"),
      })),
    );
    root.synth();
    for (const spec of specs) {
      const manifest = JSON.parse(
        readFileSync(join(outdir, "packages", spec.identifier, "package.json"), "utf8"),
      );
      assert.equal(manifest.peerDependencies.vite, "^7.0.0 || ^8.0.0");
      assert.equal(manifest.peerDependenciesMeta.vite.optional, true);
      assert.equal(manifest.devDependencies.vite, "catalog:");
      assert.equal(manifest.dependencies?.vite, undefined);
    }
  } finally {
    rmSync(outdir, { recursive: true, force: true });
  }
});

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
