import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { profileModelPrefixes, profileSlug } from "../src/config.ts";

describe("Databricks OpenCode provider identities", () => {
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
});
