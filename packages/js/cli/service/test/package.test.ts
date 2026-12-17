import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { compiledServicePackageDefine, resolveServicePackage } from "../src/_package.ts";

describe("CLI service package resolution", () => {
  it("resolves an installed package manifest and named bin", () => {
    const resolved = resolveServicePackage("bun");

    assert.match(resolved.version, /^\d+\.\d+\.\d+/);
    assert.match(resolved.bin("bun"), /bun[\\/]bin[\\/]bun\.exe$/);
  });

  it("reads dependency versions when package.json is not exported", () => {
    const resolved = resolveServicePackage(
      fileURLToPath(new URL("../package.json", import.meta.url)),
    );

    assert.match(resolved.dependencies().commander!, /^\d+\.\d+\.\d+/);
  });

  it("reaches third-party packages through bundled dbx-tools packages and records absent peers", async () => {
    const root = await mkdtemp(join(tmpdir(), "dbx-tools-service-graph-"));
    const write = async (path: string, manifest: Record<string, unknown>) => {
      await mkdir(join(root, path), { recursive: true });
      await writeFile(join(root, path, "package.json"), JSON.stringify(manifest));
    };
    await write(".", {
      name: "@dbx-tools/cli",
      version: "1.0.0",
      dependencies: { "@dbx-tools/feature": "1.0.0" },
      peerDependencies: { "@dbx-tools/missing-feature": "1.0.0" },
      peerDependenciesMeta: { "@dbx-tools/missing-feature": { optional: true } },
    });
    await write("node_modules/@dbx-tools/feature", {
      name: "@dbx-tools/feature",
      version: "1.0.0",
      dependencies: { "third-party": "^2.0.0", "@dbx-tools/inner": "1.0.0" },
      peerDependencies: { "optional-sdk": "^1.0.0" },
      peerDependenciesMeta: { "optional-sdk": { optional: true } },
    });
    await write("node_modules/@dbx-tools/inner", {
      name: "@dbx-tools/inner",
      version: "1.0.0",
      dependencies: { "deep-third-party": "^3.0.0" },
    });
    await write("node_modules/third-party", { name: "third-party", version: "2.1.0" });
    await write("node_modules/deep-third-party", { name: "deep-third-party", version: "3.4.0" });

    const resolved = resolveServicePackage(join(root, "package.json"));

    assert.deepEqual(resolved.dependencies(), {
      "@dbx-tools/feature": "1.0.0",
      "third-party": "2.1.0",
      "@dbx-tools/inner": "1.0.0",
      "deep-third-party": "3.4.0",
    });
    assert.deepEqual(resolved.absentOptionalPeers(), [
      "@dbx-tools/missing-feature",
      "optional-sdk",
    ]);
  });

  it("reads the manifest overrides a service runtime install applies", async () => {
    const root = await mkdtemp(join(tmpdir(), "dbx-tools-service-overrides-"));
    await writeFile(
      join(root, "package.json"),
      JSON.stringify({
        name: "@example/service",
        version: "1.0.0",
        overrides: { pinned: "1.2.3", nested: { child: "2.0.0" } },
      }),
    );

    assert.deepEqual(resolveServicePackage(join(root, "package.json")).overrides(), {
      pinned: "1.2.3",
    });
    await rm(root, { recursive: true, force: true });
  });

  it("falls back to an explicit monorepo workspace package", async () => {
    const root = await mkdtemp(join(tmpdir(), "dbx-tools-service-package-"));
    const member = join(root, "packages", "gateway");
    await mkdir(member, { recursive: true });
    await writeFile(
      join(root, "package.json"),
      JSON.stringify({
        name: "@example/root",
        version: "1.0.0",
        workspaces: ["packages/gateway"],
      }),
    );
    await writeFile(
      join(member, "package.json"),
      JSON.stringify({
        name: "@example/gateway",
        version: "2.3.4",
        bin: { gateway: "./bin/gateway.js" },
      }),
    );

    const resolved = resolveServicePackage("@example/gateway", root);

    assert.equal(resolved.version, "2.3.4");
    assert.equal(resolved.bin(), join(member, "bin", "gateway.js"));
  });

  it("resolves compiled-executable module URLs from embedded package metadata", () => {
    const embedded = { name: "@example/gateway", version: "2.3.4" };
    for (const reference of [
      "file:///$bunfs/root/dbx-model-gateway-command",
      "/$bunfs/root/dbx-model-gateway-command",
      "file:///B:/~BUN/root/dbx-model-gateway-command.exe",
      "B:\\~BUN\\root\\dbx-model-gateway-command.exe",
    ]) {
      const resolved = resolveServicePackage(reference, process.cwd(), embedded);
      assert.equal(resolved.name, "@example/gateway");
      assert.equal(resolved.version, "2.3.4");
      assert.throws(() => resolved.bin(), /unavailable inside compiled executable/);
    }
  });

  it("explains missing embedded metadata for compiled-executable references", () => {
    assert.throws(
      () => resolveServicePackage("file:///$bunfs/root/command", process.cwd(), undefined),
      /no embedded package metadata \(__DBX_TOOLS_SERVICE_PACKAGE__\)/,
    );
  });

  it("encodes embedded package metadata as a Bun define string literal", () => {
    const define = compiledServicePackageDefine({ name: "@example/gateway", version: "2.3.4" });

    assert.deepEqual(JSON.parse(JSON.parse(define.__DBX_TOOLS_SERVICE_PACKAGE__!)), {
      name: "@example/gateway",
      version: "2.3.4",
    });
  });
});
