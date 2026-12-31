import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { forcedToolChoice } from "../src/forced-tool-choice.ts";

describe("forced tool choice detection", () => {
  it("decodes what each protocol's forced choice requires", () => {
    assert.deepEqual(forcedToolChoice("required"), {});
    assert.deepEqual(forcedToolChoice({ type: "any" }), {});
    assert.deepEqual(forcedToolChoice({ type: "tool", name: "lookup" }), { tool: "lookup" });
    assert.deepEqual(forcedToolChoice({ type: "function", name: "lookup" }), { tool: "lookup" });
    assert.deepEqual(forcedToolChoice({ type: "function", function: { name: "lookup" } }), {
      tool: "lookup",
    });
    assert.deepEqual(
      forcedToolChoice({
        type: "allowed_tools",
        mode: "required",
        tools: [{ type: "function", name: "a" }],
      }),
      { allowed: ["a"] },
    );
    assert.deepEqual(
      forcedToolChoice({
        type: "allowed_tools",
        allowed_tools: { mode: "required", tools: [{ type: "function", function: { name: "b" } }] },
      }),
      { allowed: ["b"] },
    );
    for (const choice of [
      "auto",
      "none",
      { type: "auto" },
      { type: "allowed_tools", mode: "auto" },
    ]) {
      assert.equal(forcedToolChoice(choice), undefined);
    }
  });
});
