import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildProgram, loadCommandProgram } from "../src/cli/program.ts";
import { FEATURE_PACKAGES } from "../src/features/features.ts";

describe("runtime commands", () => {
  it("registers every lazy command without installing or executing it", () => {
    const program = buildProgram();
    const help = program.helpInformation();

    assert.deepEqual(
      program.commands.map((command) => command.name()),
      ["projen", ...Object.keys(FEATURE_PACKAGES).filter((name) => name !== "projen")],
    );
    assert.match(help, /\bopencode\b/);
    assert.match(help, /genie/);
    assert.match(help, /model-gateway/);
    assert.match(help, /lakebase-proxy/);
  });

  it("loads a command program with its installed packages and requested name", async () => {
    const program = await loadCommandProgram("update", "dbx-update-test");

    assert.equal(program.name(), "dbx-update-test");
  });
});
