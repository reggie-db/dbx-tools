import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  profileModelPrefixes,
  profileSlug,
  resolveDatabricksProviderConfig,
} from "../src/config.ts";

describe("Databricks OpenCode provider identities", () => {
  it("does not expose AI Decide selectors unless explicitly enabled", () => {
    assert.equal(resolveDatabricksProviderConfig({}).includeSelectors, false);
    assert.equal(
      resolveDatabricksProviderConfig({ includeSelectors: true }).includeSelectors,
      true,
    );
  });

  it("requires the native profile to be explicitly included in profiles", () => {
    assert.equal(resolveDatabricksProviderConfig({}).nativeProfile, undefined);
    assert.equal(
      resolveDatabricksProviderConfig({
        profiles: ["PRIMARY", "SECONDARY"],
        nativeProfile: "SECONDARY",
      }).nativeProfile,
      "SECONDARY",
    );
    for (const options of [
      { nativeProfile: "PRIMARY" },
      { profiles: ["PRIMARY"], nativeProfile: "SECONDARY" },
    ]) {
      assert.throws(
        () => resolveDatabricksProviderConfig(options),
        /nativeProfile must name one of the configured profiles/,
      );
    }
  });

  it("uses no prefix for one profile and dash-cased model prefixes for several", () => {
    assert.equal(profileModelPrefixes(["E2-DOGFOOD"]).get("E2-DOGFOOD"), "");
    assert.deepEqual(
      [...profileModelPrefixes(["Team Primary", "E2_DOGFOOD"])],
      [
        ["Team Primary", "team-primary"],
        ["E2_DOGFOOD", "e2-dogfood"],
      ],
    );
    assert.equal(profileSlug("MyHTTP Profile"), "my-http-profile");
  });

  it("rejects profile names that collide after normalization", () => {
    assert.throws(
      () => profileModelPrefixes(["Team Primary", "team-primary"]),
      /both normalize to team-primary/,
    );
  });

  it("keeps ambient workspace identity out of explicitly selected profiles", () => {
    const previous = process.env.DATABRICKS_HOST;
    process.env.DATABRICKS_HOST = "https://unrelated.invalid";
    try {
      assert.equal(resolveDatabricksProviderConfig({ profiles: ["E2", "FEVM"] }).host, undefined);
      assert.equal(
        resolveDatabricksProviderConfig({
          profiles: ["E2"],
          host: "https://explicit.invalid",
        }).host,
        "https://explicit.invalid",
      );
    } finally {
      if (previous === undefined) delete process.env.DATABRICKS_HOST;
      else process.env.DATABRICKS_HOST = previous;
    }
  });
});
