import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

interface PackageManifest {
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly devDependencies?: Readonly<Record<string, string>>;
  readonly optionalDependencies?: Readonly<Record<string, string>>;
  readonly peerDependencies?: Readonly<Record<string, string>>;
  readonly peerDependenciesMeta?: Readonly<Record<string, { readonly optional?: boolean }>>;
}

describe("appkit-mastra package", () => {
  it("installs the required Mastra Express server adapter", () => {
    const manifest = JSON.parse(
      readFileSync(new URL("../package.json", import.meta.url), "utf8"),
    ) as PackageManifest;

    assert.equal(manifest.dependencies?.["@mastra/express"], "catalog:");
    assert.equal(manifest.peerDependencies?.["@mastra/express"], undefined);
    assert.equal(manifest.peerDependenciesMeta?.["@mastra/express"], undefined);
  });

  it("keeps optional feature runtimes out of hard dependencies", () => {
    const manifest = JSON.parse(
      readFileSync(new URL("../package.json", import.meta.url), "utf8"),
    ) as PackageManifest;

    for (const dependency of [
      "@mastra/fastembed",
      "@mastra/isolated-vm",
      "@mastra/quickjs",
      "@mlflow/core",
      "@pydantic/monty",
    ]) {
      assert.equal(manifest.dependencies?.[dependency], undefined);
      assert.equal(manifest.optionalDependencies?.[dependency], undefined);
      assert.equal(manifest.peerDependencies?.[dependency], "catalog:");
      assert.equal(manifest.peerDependenciesMeta?.[dependency]?.optional, true);
      assert.equal(manifest.devDependencies?.[dependency], "catalog:");
    }
  });
});
