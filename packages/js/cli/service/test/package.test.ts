import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  compiledServicePackageDefine,
  resolveServicePackage,
} from "../src/_package.ts";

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
