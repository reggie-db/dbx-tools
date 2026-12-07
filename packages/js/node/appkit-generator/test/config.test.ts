import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveGeneratorConfig } from "../src/config.ts";

describe("generator config", () => {
  it("requires explicit font embedding opt-in", () => {
    assert.equal(resolveGeneratorConfig().embedFonts, false);
    assert.equal(resolveGeneratorConfig({ embedFonts: true }).embedFonts, true);
  });
});
