import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildProgram } from "../src/dev/cli.ts";

describe("dev CLI", () => {
  it("shows command help without failing when no command is supplied", async () => {
    const output: string[] = [];
    const program = buildProgram("dbx dev").configureOutput({
      writeOut: (value) => output.push(value),
    });

    await program.parseAsync([], { from: "user" });

    assert.match(output.join(""), /Commands:\s+packages/);
  });

  it("accepts unified link and watch options before the actual command", () => {
    const program = buildProgram("dbx dev");

    assert.doesNotThrow(() =>
      program.parseOptions([
        "--link",
        "--watch",
        "--link-root",
        "/projects/dbx-tools",
        "--watch-service",
        "./services.ts",
        "--",
        "bun",
        "app.ts",
      ]),
    );
  });
});
