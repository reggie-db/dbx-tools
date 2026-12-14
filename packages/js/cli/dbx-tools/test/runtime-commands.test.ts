import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { PACKAGE_VERSION } from "../index.ts";
import { buildProgram, loadOptionalFeatureCommand } from "../src/cli.ts";

describe("runtime commands", () => {
  it("registers lazy proxy commands without executing them", () => {
    const help = buildProgram().helpInformation();

    assert.match(help, /\bopencode\b/);
    assert.match(help, /genie/);
    assert.match(help, /model-gateway/);
    assert.match(help, /lakebase-proxy/);
  });

  it("reports one matching full-CLI install for a missing optional package", async () => {
    const missing = Object.assign(
      new Error("Cannot find package '@dbx-tools/tunnel' imported from /workspace/cli.js"),
      { code: "ERR_MODULE_NOT_FOUND" },
    );
    await assert.rejects(
      loadOptionalFeatureCommand(
        "tunnel",
        "Run a public portr tunnel with an email-OTP gate",
        ["@dbx-tools/tunnel", "@dbx-tools/auth-gate"],
        async () => {
          throw missing;
        },
      ),
      (error) => {
        assert.ok(error instanceof Error);
        assert.equal(
          error.message,
          "Run a public portr tunnel with an email-OTP gate\n" +
            "The tunnel command requires @dbx-tools/tunnel. " +
            `Install the matching full CLI with: bun add -D @dbx-tools/cli-full@${PACKAGE_VERSION}`,
        );
        assert.equal(error.cause, missing);
        return true;
      },
    );
  });

  it("preserves unrelated missing-module errors", async () => {
    const missing = Object.assign(
      new Error("Cannot find package 'unrelated-runtime' imported from /workspace/feature.js"),
      { code: "ERR_MODULE_NOT_FOUND" },
    );
    await assert.rejects(
      loadOptionalFeatureCommand("brand", "Brand command", ["@dbx-tools/appkit-generator"], () =>
        Promise.reject(missing),
      ),
      (error) => error === missing,
    );
  });

  it("preserves feature initialization errors", async () => {
    const initialization = new Error("feature configuration is invalid");
    await assert.rejects(
      loadOptionalFeatureCommand("brand", "Brand command", ["@dbx-tools/appkit-generator"], () =>
        Promise.reject(initialization),
      ),
      (error) => error === initialization,
    );
  });
});
