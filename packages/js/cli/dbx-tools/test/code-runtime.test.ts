import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { spawn } from "@dbx-tools/core";

import { OPENCODE_CONFIG_CONTENT } from "../src/code/config.ts";
import { runCode } from "../src/code/runtime.ts";

describe("dbx code runtime", () => {
  it("uses native package caches and forwards cwd, arguments, terminal streams, signals, and exit status", async () => {
    const spawns: unknown[] = [];
    const spawnMock = (async (executable: string, args: readonly string[], options: unknown) => {
      spawns.push({ executable, args, options });
      return { exitCode: 23 };
    }) as unknown as typeof spawn;

    const exitCode = await runCode({
      cwd: "/workspace",
      codeArgs: ["run", "--model", "databricks/auto"],
      environment: {
        OPENCODE_CONFIG_CONTENT: '{"theme":"system"}',
        DATABRICKS_HOST: "https://workspace.invalid",
        DATABRICKS_TOKEN: "secret",
      },
      options: {
        profile: ["PROFILE", "SECOND", "THIRD"],
        configFile: "/tmp/databrickscfg",
        standalone: true,
      },
      dependencies: {
        bun: () => "/usr/bin/bun",
        pluginReference: () => "/workspace/packages/js/node/code",
        registry: () => "https://registry.company.invalid/",
        spawn: spawnMock,
      },
    });

    assert.equal(exitCode, 23);
    assert.equal(spawns.length, 1);
    const call = spawns[0] as {
      executable: string;
      args: string[];
      options: {
        cwd: string;
        env: NodeJS.ProcessEnv;
        stdin: string;
        stdout: string;
        stderr: string;
        forwardTerminationSignals?: boolean;
      };
    };
    assert.equal(call.executable, "/usr/bin/bun");
    assert.deepEqual(call.args, [
      "x",
      "--trust",
      "--registry",
      "https://registry.company.invalid/",
      "--package",
      "@opencode/cli@2.4.5",
      "opencode",
      "--standalone",
      "run",
      "--model",
      "databricks/auto",
    ]);
    assert.equal(call.options.cwd, "/workspace");
    assert.equal(call.options.stdin, "inherit");
    assert.equal(call.options.stdout, "inherit");
    assert.equal(call.options.stderr, "inherit");
    assert.equal(call.options.forwardTerminationSignals, undefined);
    assert.deepEqual(JSON.parse(call.options.env[OPENCODE_CONFIG_CONTENT]!), {
      theme: "system",
      model: "databricks/auto",
      plugins: [
        {
          package: "/workspace/packages/js/node/code",
          options: {
            profile: "PROFILE",
            fallbackProfiles: ["SECOND", "THIRD"],
            configFile: "/tmp/databrickscfg",
          },
        },
      ],
    });
    assert.equal(call.options.env.DATABRICKS_TOKEN, "secret");
    assert.equal(call.options.env.NPM_CONFIG_REGISTRY, "https://registry.company.invalid/");
    assert.equal(call.options.env.npm_config_registry, "https://registry.company.invalid/");
  });

  it("omits OpenCode standalone mode when explicitly disabled", async () => {
    const spawns: Array<{ args: readonly string[] }> = [];
    const spawnMock = (async (_executable: string, args: readonly string[]) => {
      spawns.push({ args });
      return { exitCode: 0 };
    }) as unknown as typeof spawn;

    await runCode({
      codeArgs: ["models"],
      options: { standalone: false },
      dependencies: {
        bun: () => "/usr/bin/bun",
        pluginReference: () => "/workspace/packages/js/node/code",
        registry: () => "https://registry.company.invalid/",
        spawn: spawnMock,
      },
    });

    assert.deepEqual(spawns[0]?.args.slice(-2), ["opencode", "models"]);
  });
});
