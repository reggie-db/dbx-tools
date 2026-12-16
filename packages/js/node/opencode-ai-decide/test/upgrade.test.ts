import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { OpenCodeStoredMessage } from "../src/messages.ts";
import {
  CodeUpgradeSchema,
  capabilityLadder,
  capabilityLevel,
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
  minimumGroup: "advanced",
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

describe("capability ladder", () => {
  const endpoint = (name: string, groups: string[]) =>
    ({
      name,
      catalog: {
        tiers: groups.map((tier) => ({ tier, reason: "test", evidence: [] })),
      },
    }) as unknown as import("@dbx-tools/shared-model").ServingEndpointSummary;

  it("stops where cumulative capability membership ends and accommodates a new top group", () => {
    const definitions = (["apex", "frontier", "advanced", "fast", "economy"] as const).map(
      (id) => ({
        id: id as import("@dbx-tools/dbx-model-catalog/browser").TierDefinition["id"],
        kind: "objective" as const,
        description: id,
        rule: id,
      }),
    );
    const apex = endpoint("apex", ["apex", "frontier", "advanced"]);
    const frontier = endpoint("frontier", ["frontier", "advanced"]);
    const advanced = endpoint("advanced", ["advanced", "fast"]);
    const economy = endpoint("economy", ["economy", "fast"]);
    const ladder = capabilityLadder(definitions, [apex, frontier, advanced, economy]);
    assert.deepEqual(ladder, ["apex", "frontier", "advanced"]);
    assert.equal(capabilityLevel(ladder, economy), 0);
    assert.equal(upgradeTarget(ladder, economy), "advanced");
    assert.equal(upgradeTarget(ladder, advanced), "frontier");
    assert.equal(upgradeTarget(ladder, frontier), "apex");
    assert.equal(upgradeTarget(ladder, apex), undefined);
    assert.equal(
      upgradeAllows({ ...upgrade, fromModel: "frontier", minimumGroup: "apex" }, apex),
      true,
    );
    assert.equal(
      upgradeAllows({ ...upgrade, fromModel: "frontier", minimumGroup: "apex" }, frontier),
      false,
    );
  });
});
