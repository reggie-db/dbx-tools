import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { databricksEnvironmentNames } from "@dbx-tools/shared-core";

import { buildProgram as buildRootProgram, buildDocumentationProgram } from "../src/cli/program.ts";
import { buildProgram } from "../src/opencode/cli.ts";

describe("dbx opencode CLI", () => {
  it("documents the command without acquiring or launching OpenCode", () => {
    const help = buildRootProgram().helpInformation();

    assert.match(help, /\bopencode\b/);
    assert.match(help, /native OpenCode/);
    assert.equal(buildProgram().name(), "dbx opencode");
  });

  it("registers opencode without a code alias in runtime and documentation trees", async () => {
    for (const program of [buildRootProgram(), await buildDocumentationProgram()]) {
      const commands = program.commands.map((command) => command.name());
      assert.ok(commands.includes("opencode"));
      assert.ok(!commands.includes("code"));
    }
  });

  it("installs the launcher owner lazily without CLI-local JSONC or OpenCode runtimes", async () => {
    const manifest = JSON.parse(
      await readFile(new URL("../package.json", import.meta.url), "utf8"),
    ) as {
      dependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
      exports?: Record<string, string>;
    };

    assert.equal(manifest.peerDependencies?.["@dbx-tools/opencode"], "workspace:*");
    assert.equal(manifest.dependencies?.["@opencode/cli"], undefined);
    assert.equal(manifest.dependencies?.["jsonc-parser"], undefined);
    assert.ok(manifest.exports?.["./opencode"]);
    assert.equal(manifest.exports?.["./code"], undefined);
  });

  it("reuses shared profile and config-file options and forwards OpenCode arguments", async () => {
    const calls: unknown[] = [];
    const exitCodes: number[] = [];
    const program = buildProgram("dbx opencode", {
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
    await buildProgram("dbx opencode", {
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

  it("reads the owning Databricks environment bindings when flags are absent", async () => {
    const { profile, configFile } = databricksEnvironmentNames;
    const previousProfile = process.env[profile];
    const previousConfigFile = process.env[configFile];
    const calls: Array<{ options: unknown }> = [];
    try {
      process.env[profile] = "ENVIRONMENT";
      process.env[configFile] = "/config/environment";
      await buildProgram("dbx opencode", {
        async run(input) {
          calls.push(input);
          return 0;
        },
        setExitCode() {},
      }).parseAsync(["--", "models"], { from: "user" });
      assert.deepEqual(calls[0]?.options, {
        profile: ["ENVIRONMENT"],
        configFile: "/config/environment",
        standalone: true,
      });
    } finally {
      if (previousProfile === undefined) delete process.env[profile];
      else process.env[profile] = previousProfile;
      if (previousConfigFile === undefined) delete process.env[configFile];
      else process.env[configFile] = previousConfigFile;
    }
  });

  it("treats blank profiles like absent options, including configured defaults", async () => {
    const { profile } = databricksEnvironmentNames;
    const previous = process.env[profile];
    const calls: Array<{ options: unknown }> = [];
    try {
      process.env[profile] = "CONFIGURED";
      for (const args of [
        ["--profile", " ", "--", "models"],
        ["--", "models"],
      ]) {
        await buildProgram("dbx opencode", {
          async run(input) {
            calls.push(input);
            return 0;
          },
          setExitCode() {},
        }).parseAsync(args, { from: "user" });
      }
      assert.deepEqual(calls[0]?.options, calls[1]?.options);
      assert.deepEqual((calls[0]?.options as { profile?: string[] }).profile, ["CONFIGURED"]);
    } finally {
      if (previous === undefined) delete process.env[profile];
      else process.env[profile] = previous;
    }
  });

  it("forwards unknown native flags and preserves a nonzero exit status", async () => {
    const calls: unknown[] = [];
    const exitCodes: number[] = [];
    await buildProgram("dbx opencode", {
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
    await buildProgram("dbx opencode", {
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
