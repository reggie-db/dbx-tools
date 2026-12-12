import assert from "node:assert/strict";

import { describe, it } from "node:test";
import plugin from "../src/plugin.ts";

describe("published OpenCode plugin", () => {
  it("exports a native Plugin.define registration", () => {
    assert.equal(plugin.id, "dbx-tools.code");
    assert.equal(typeof plugin.setup, "function");
  });
});
