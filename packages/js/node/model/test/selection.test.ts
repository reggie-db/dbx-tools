import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  lookupModels,
  resolveModel,
  upgradeAllows,
  upgradeTarget,
  type CapabilityRung,
} from "../src/selection.ts";
import { fixtureCatalogRecord } from "./fixtures/model-catalog/record.ts";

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

describe("image input requirement", () => {
  const endpoint = (name: string, input: ("text" | "image")[]) => ({
    name,
    task: "llm/v1/chat",
    modelSource: "foundation" as const,
    catalog: fixtureCatalogRecord(name, { modalities: { input, output: ["text"] } }),
  });
  const text = endpoint("databricks-text-only", ["text"]);
  const vision = endpoint("databricks-vision", ["text", "image"]);
  const requiresImageInput = true;

  it("keeps only endpoints whose published record accepts images", () => {
    assert.deepEqual(
      lookupModels([text, vision], { requiresImageInput }).map((ranked) => ranked.endpoint.name),
      [vision.name],
    );
    assert.equal(resolveModel([text, vision], { requiresImageInput }).modelId, vision.name);
    assert.equal(
      resolveModel([text, vision], { requiresImageInput, fallbacks: [text.name] }).modelId,
      vision.name,
    );
  });

  it("fails instead of returning an ineligible model", () => {
    for (const fuzzy of [true, false]) {
      assert.throws(
        () => resolveModel([text], { explicit: text.name, fuzzy, requiresImageInput }),
        /image/,
      );
    }
    assert.throws(() => resolveModel([text], { requiresImageInput }), /image-capable model/);
  });
});
