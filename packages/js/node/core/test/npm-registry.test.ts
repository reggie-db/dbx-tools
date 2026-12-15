import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { requireCorporateNpmRegistry } from "../src/project-utils.ts";

describe("requireCorporateNpmRegistry", () => {
  it("returns the normalized configured registry", () => {
    assert.equal(
      requireCorporateNpmRegistry(" https://registry.company.invalid/npm "),
      "https://registry.company.invalid/npm",
    );
  });

  it("rejects missing, public, malformed, and non-HTTP registries", () => {
    for (const value of [
      undefined,
      "",
      " ",
      "https://registry.npmjs.org/",
      "https://REGISTRY.npmjs.org./",
      "file:///registry",
      "not a url",
    ]) {
      assert.throws(
        () => requireCorporateNpmRegistry(value),
        /configured corporate npm registry is required/,
      );
    }
  });
});
