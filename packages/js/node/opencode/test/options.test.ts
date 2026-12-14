import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DatabricksOptionsSchema } from "@dbx-tools/shared-core";

import { OpenCodeOptionsSchema } from "../index.options.ts";

describe("OpenCode launcher options", () => {
  it("defaults standalone mode without requiring credentials at parse time", () => {
    assert.deepEqual(OpenCodeOptionsSchema.parse({}), { standalone: true });
  });

  it("reuses Databricks text validation and preserves profile order", () => {
    assert.deepEqual(
      OpenCodeOptionsSchema.parse({
        profile: [" PRIMARY ", "SECOND"],
        configFile: " /config/databrickscfg ",
        standalone: false,
      }),
      {
        profile: ["PRIMARY", "SECOND"],
        configFile: "/config/databrickscfg",
        standalone: false,
      },
    );
    for (const input of [
      { profile: "PRIMARY" },
      { profile: [" "] },
      { configFile: " " },
      { standalone: "false" },
      { unknown: true },
    ]) {
      assert.equal(OpenCodeOptionsSchema.safeParse(input).success, false);
    }
  });

  it("owns CLI flag metadata while reusing Databricks environment names", () => {
    for (const field of ["profile", "configFile"] as const) {
      assert.equal(OpenCodeOptionsSchema.shape[field].meta()?.flag, true);
      assert.equal(
        OpenCodeOptionsSchema.shape[field].meta()?.env,
        DatabricksOptionsSchema.shape[field].meta()?.env,
      );
    }
  });
});
