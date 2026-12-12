import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

import { buildProgram as buildRootProgram } from "../src/cli.ts";
import { buildProgram } from "../src/code/cli.ts";

describe("dbx code CLI", () => {
  it("documents the command without acquiring or launching OpenCode", () => {
    const help = buildRootProgram().helpInformation();

    assert.match(help, /\bcode\b/);
    assert.match(help, /native OpenCode/);
  });

  it("installs the plugin with the CLI while keeping OpenCode lazy", async () => {
    const manifest = JSON.parse(
      await readFile(new URL("../package.json", import.meta.url), "utf8"),
    ) as { dependencies?: Record<string, string> };

    assert.equal(manifest.dependencies?.["@dbx-tools/opencode"], "workspace:*");
    assert.equal(manifest.dependencies?.["@opencode/cli"], undefined);
  });

  it("reuses shared profile and config-file options and forwards OpenCode arguments", async () => {
    const calls: unknown[] = [];
    const exitCodes: number[] = [];
    const program = buildProgram("dbx code", {
      async run(input) {
        calls.push(input);
        return 0;
      },
      setExitCode(exitCode) {
        exitCodes.push(exitCode);
      },
    });
    const help = program.helpInformation();
    assert.match(help, /--profile <value>/);
    assert.match(help, /DATABRICKS_CONFIG_PROFILE/);
    assert.match(help, /--config-file <value>/);
    assert.match(help, /--no-standalone/);
    assert.doesNotMatch(help, /-s, --standalone/);

    await program.parseAsync(
      [
        "--profile",
        "PROFILE",
        "--config-file",
        "/tmp/databrickscfg",
        "--",
        "run",
        "--model",
        "databricks/auto",
      ],
      { from: "user" },
    );

    assert.deepEqual(calls, [
      {
        cwd: process.cwd(),
        codeArgs: ["run", "--model", "databricks/auto"],
        options: {
          profile: ["PROFILE"],
          configFile: "/tmp/databrickscfg",
          standalone: true,
        },
      },
    ]);
    assert.deepEqual(exitCodes, []);
  });

  it("collects repeated profiles in order for profile-scoped models", async () => {
    const calls: Array<{ options: unknown }> = [];
    await buildProgram("dbx code", {
      async run(input) {
        calls.push(input);
        return 0;
      },
      setExitCode() {},
    }).parseAsync(["--profile", "PRIMARY", "--profile", "SECOND", "--", "models"], {
      from: "user",
    });

    assert.deepEqual(calls[0]?.options, {
      profile: ["PRIMARY", "SECOND"],
      standalone: true,
    });
  });

  it("forwards unknown native flags and preserves a nonzero exit status", async () => {
    const calls: unknown[] = [];
    const exitCodes: number[] = [];
    await buildProgram("dbx code", {
      async run(input) {
        calls.push(input);
        return 17;
      },
      setExitCode(exitCode) {
        exitCodes.push(exitCode);
      },
    }).parseAsync(["--profile", "PROFILE", "run", "--continue", "session-1"], {
      from: "user",
    });

    assert.deepEqual(calls, [
      {
        cwd: process.cwd(),
        codeArgs: ["run", "--continue", "session-1"],
        options: {
          profile: ["PROFILE"],
          standalone: true,
        },
      },
    ]);
    assert.deepEqual(exitCodes, [17]);
  });

  it("can opt into OpenCode's background service without changing native arguments", async () => {
    const calls: unknown[] = [];
    await buildProgram("dbx code", {
      async run(input) {
        calls.push(input);
        return 0;
      },
      setExitCode() {},
    }).parseAsync(["--profile", "PROFILE", "--no-standalone", "--", "models"], {
      from: "user",
    });

    assert.deepEqual(calls, [
      {
        cwd: process.cwd(),
        codeArgs: ["models"],
        options: {
          profile: ["PROFILE"],
          standalone: false,
        },
      },
    ]);
  });
});
