import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { OpenCodeStoredMessage } from "../src/messages.ts";
import {
  CodeUpgradeSchema,
  upgradeAllows,
  upgradeBoundaryReady,
  upgradeTarget,
} from "../src/upgrade.ts";

const upgrade = CodeUpgradeSchema.parse({
  reason: "Requires deeper planning",
  turn: "u1",
  selector: "auto",
  source: "tool",
  fromModel: "model-a",
  minimumLevel: 1,
  boundaryMessageID: "a1",
  status: "pending",
});

function assistant(id: string, extra: Record<string, unknown> = {}) {
  return { type: "assistant", id, content: [], ...extra } as unknown as OpenCodeStoredMessage;
}

describe("safe model upgrade boundaries", () => {
  it("retains proven completion across compaction without accepting unproven or failed steps", () => {
    const compacted = [
      { type: "compaction", id: "c1", status: "completed", reason: "auto", summary: "Continue." },
    ] as OpenCodeStoredMessage[];
    assert.equal(upgradeBoundaryReady(upgrade, compacted), false);
    assert.equal(upgradeBoundaryReady({ ...upgrade, boundaryCompleted: true }, compacted), true);
    assert.equal(
      upgradeBoundaryReady({ ...upgrade, boundaryCompleted: true }, [
        ...compacted,
        assistant("a2", { finish: "error" }),
      ]),
      false,
    );
  });
  it("requires the requesting step to finish successfully and the latest step to be clean", () => {
    assert.equal(upgradeBoundaryReady(upgrade, []), false);
    assert.equal(upgradeBoundaryReady(upgrade, [assistant("a1")]), false);
    for (const finish of ["error", "content-filter", "unknown", "length"]) {
      assert.equal(upgradeBoundaryReady(upgrade, [assistant("a1", { finish })]), false);
    }
    assert.equal(upgradeBoundaryReady(upgrade, [assistant("a1", { finish: "tool-calls" })]), true);
    assert.equal(
      upgradeBoundaryReady(upgrade, [
        assistant("a1", {
          finish: "tool-calls",
          error: { type: "provider.transport", message: "Partial failure" },
        }),
      ]),
      false,
    );
    assert.equal(
      upgradeBoundaryReady(upgrade, [
        assistant("a1", { finish: "tool-calls" }),
        assistant("retry", { finish: "error" }),
      ]),
      false,
    );
    assert.equal(
      upgradeBoundaryReady(upgrade, [
        assistant("a1", { finish: "error" }),
        assistant("retry", { finish: "tool-calls" }),
      ]),
      false,
    );
    assert.equal(
      upgradeBoundaryReady(upgrade, [
        assistant("a1", {
          finish: "tool-calls",
          content: [{ type: "tool", state: { status: "running" } }],
        }),
      ]),
      false,
    );
  });
});

describe("measured capability", () => {
  const endpoint = (name: string, level?: number, usable = true) =>
    ({
      name,
      catalog: {
        tiers: [
          { tier: "frontier", basis: "fallback" },
          { tier: "fast", basis: "stale" },
          { tier: "economy", basis: "measured" },
        ],
        evidence: [
          {
            dataset: "artificial-analysis",
            name: "intelligence_index",
            score: 50,
            usable,
            metadata: { capability_revision: 1, capability_level: level },
          },
        ],
      },
    }) as unknown as import("@dbx-tools/shared-model").ServingEndpointSummary;

  it("ignores membership, unknowns, ties and duplicate services; floors survive sparse inventories", () => {
    const base = endpoint("base", 0),
      tied = endpoint("tied", 0),
      top = endpoint("top", 3),
      unknown = endpoint("unknown"),
      stale = endpoint("expired", 4, false);
    const pool = [unknown, top, stale, tied, base, endpoint("base", 1)];
    assert.equal(upgradeTarget(pool, base), 3);
    assert.equal(upgradeTarget(pool.reverse(), base), 3);
    assert.equal(upgradeTarget(pool, unknown), undefined);
    assert.equal(upgradeTarget(pool, top), undefined);
    assert.equal(upgradeAllows(upgrade, unknown), false);
    assert.equal(upgradeAllows(upgrade, stale), false);
    assert.equal(upgradeAllows(upgrade, top), true);
    assert.equal(upgradeAllows({ ...upgrade, minimumLevel: 3 }, endpoint("other", 2)), false);
  });
});
