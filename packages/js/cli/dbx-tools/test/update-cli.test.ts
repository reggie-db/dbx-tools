import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import type { ExecOptions, spawn } from "@dbx-tools/core";

import { PACKAGE_IDENTIFIER } from "../index.ts";
import { buildDocumentationProgram, buildProgram as buildRootProgram } from "../src/cli.ts";
import { buildProgram, runUpdate } from "../src/update/cli.ts";
import { UpdateOptionsSchema } from "../src/update/options.ts";

const REGISTRY = "https://registry.company.invalid/";

describe("dbx update", () => {
  it("registers update in runtime and documentation trees", async () => {
    for (const program of [buildRootProgram(), await buildDocumentationProgram()]) {
      assert.ok(program.commands.some((command) => command.name() === "update"));
    }
    const help = buildProgram().helpInformation();
    assert.match(help, /--version <value>/);
    assert.match(help, /UPDATE_VERSION/);
  });

  it("does not import the OpenCode runtime", () => {
    const source = readFileSync(new URL("../src/update/cli.ts", import.meta.url), "utf8");
    assert.doesNotMatch(source, /@dbx-tools\/opencode/);
  });

  it("uses a strict schema for a version or dist-tag, defaulting to latest", () => {
    assert.deepEqual(UpdateOptionsSchema.parse({}), { version: "latest" });
    assert.deepEqual(UpdateOptionsSchema.parse({ version: " 0.11.83-beta.1 " }), {
      version: "0.11.83-beta.1",
    });
    for (const version of [" ", "file:../pkg", "https://registry.npmjs.org/pkg", "npm:other"]) {
      assert.equal(UpdateOptionsSchema.safeParse({ version }).success, false);
    }
    assert.equal(UpdateOptionsSchema.safeParse({ unknown: true }).success, false);
  });

  it("resolves only the update-specific environment version", async () => {
    const keys = ["DBX_TOOLS_VERSION", "DBX_TOOLS_UPDATE_VERSION"] as const;
    const saved = keys.map((key) => process.env[key]);
    const calls: unknown[] = [];
    try {
      process.env.DBX_TOOLS_VERSION = "99.0.0";
      process.env.DBX_TOOLS_UPDATE_VERSION = "0.11.83";
      await buildProgram("dbx update", {
        async run(options) {
          calls.push(options);
          return 0;
        },
        setExitCode() {},
      }).parseAsync([], { from: "user" });
      assert.deepEqual(calls, [{ version: "0.11.83" }]);
    } finally {
      keys.forEach((key, index) => {
        if (saved[index] === undefined) delete process.env[key];
        else process.env[key] = saved[index];
      });
    }
  });

  it("passes a requested version through the CLI parser and propagates errors", async () => {
    const calls: unknown[] = [];
    const exitCodes: number[] = [];
    await buildProgram("dbx update", {
      async run(options) {
        calls.push(options);
        return 19;
      },
      setExitCode(code) {
        exitCodes.push(code);
      },
    }).parseAsync(["--version", "0.11.83"], { from: "user" });
    assert.deepEqual(calls, [{ version: "0.11.83" }]);
    assert.deepEqual(exitCodes, [19]);
  });

  it("only installs the requested version globally from the configured registry", async () => {
    const calls: Array<{ executable: string; args: readonly string[] }> = [];
    const lines: string[] = [];
    const spawnMock = (async (
      executable: string,
      args: readonly string[],
      options: ExecOptions,
    ) => {
      calls.push({ executable, args });
      assert.equal(options.env?.npm_config_registry, REGISTRY);
      assert.equal(options.env?.NPM_CONFIG_REGISTRY, REGISTRY);
      return { exitCode: 0, stdout: "", stderr: "" };
    }) as unknown as typeof spawn;
    assert.equal(
      await runUpdate(
        { version: "0.11.83" },
        {
          bun: () => "/usr/bin/bun",
          registry: () => REGISTRY,
          spawn: spawnMock,
          writeLine: (line) => lines.push(line),
        },
      ),
      0,
    );
    assert.deepEqual(calls, [
      {
        executable: "/usr/bin/bun",
        args: ["add", "--global", "--registry", REGISTRY, `${PACKAGE_IDENTIFIER}@0.11.83`],
      },
    ]);
    assert.deepEqual(lines, [
      `Installed ${PACKAGE_IDENTIFIER}@0.11.83 globally. The next dbx opencode launch applies the new OpenCode plugins.`,
    ]);
  });

  it("returns the install failure, selects latest by default, and prints no success line", async () => {
    const calls: string[][] = [];
    const lines: string[] = [];
    const spawnMock = (async (_executable: string, args: readonly string[]) => {
      calls.push([...args]);
      return { exitCode: 29, stdout: "", stderr: "" };
    }) as unknown as typeof spawn;
    assert.equal(
      await runUpdate(UpdateOptionsSchema.parse({}), {
        bun: () => "/usr/bin/bun",
        registry: () => REGISTRY,
        spawn: spawnMock,
        writeLine: (line) => lines.push(line),
      }),
      29,
    );
    assert.deepEqual(calls, [
      ["add", "--global", "--registry", REGISTRY, `${PACKAGE_IDENTIFIER}@latest`],
    ]);
    assert.deepEqual(lines, []);
  });

  it("rejects missing, public, or non-HTTP registries before running a subprocess", async () => {
    for (const registry of [
      undefined,
      " ",
      "https://registry.npmjs.org/",
      "https://registry.npmjs.org./",
      "file:///registry",
      "not a url",
    ]) {
      await assert.rejects(
        runUpdate(
          { version: "latest" },
          {
            registry: () => registry,
            spawn: (() =>
              assert.fail("must not spawn without a corporate registry")) as typeof spawn,
          },
        ),
        /configured corporate npm registry/,
      );
    }
  });
});
