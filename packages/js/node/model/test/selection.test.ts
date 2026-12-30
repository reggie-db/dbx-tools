import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { upgradeAllows, upgradeTarget, type CapabilityRung } from "../src/selection.ts";

describe("upgrade floors", () => {
  const rungs: CapabilityRung[] = [
    { name: "low", level: 1 },
    { name: "mid", level: 2 },
    { name: "top", level: 4 },
    { name: "unmeasured" },
  ];

  it("targets the next strictly higher measured level, excluding the current model", () => {
    assert.equal(upgradeTarget(rungs[0]!, rungs), 2);
    assert.equal(upgradeTarget(rungs[1]!, rungs), 4);
    assert.equal(upgradeTarget(rungs[2]!, rungs), undefined);
    assert.equal(upgradeTarget({ name: "unmeasured" }, rungs), undefined);
  });

  it("allows only other measured models at or above the floor", () => {
    const floor = { fromModel: "low", minimumLevel: 2 };
    assert.equal(upgradeAllows(floor, rungs[0]!), false);
    assert.equal(upgradeAllows(floor, rungs[1]!), true);
    assert.equal(upgradeAllows(floor, rungs[3]!), false);
  });
});
