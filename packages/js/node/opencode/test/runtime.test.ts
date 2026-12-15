import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import type { ExecOptions, spawn } from "@dbx-tools/core";

import { AI_DECIDE_PACKAGE, MODEL_PROVIDER_PACKAGE } from "../src/config.ts";
import {
  openCodeServiceFingerprintPath,
  OPENCODE_PACKAGE_NAME,
  resolveOpenCodePluginReferences,
  runOpenCode,
} from "../src/runtime.ts";
import { OPENCODE_VERSION } from "../src/version.ts";

describe("managed OpenCode runtime", () => {
  it("resolves matching version-specific Bun cache paths for installed plugins", async () => {
    const root = mkdtempSync(join(tmpdir(), "dbx-opencode-cache-"));
    const installedRoot = join(root, "node_modules", "@dbx-tools");
    const cacheRoot = join(root, "cache");
    const installed = {
      [MODEL_PROVIDER_PACKAGE]: join(installedRoot, "opencode-model-provider"),
      [AI_DECIDE_PACKAGE]: join(installedRoot, "opencode-ai-decide"),
    };
    const cached = {
      [MODEL_PROVIDER_PACKAGE]: join(cacheRoot, "provider@1"),
      [AI_DECIDE_PACKAGE]: join(cacheRoot, "decide@1"),
    };
    for (const name of [MODEL_PROVIDER_PACKAGE, AI_DECIDE_PACKAGE]) {
      writePluginPackage(installed[name]!, name, "export const source = 'matching';\n");
      writePluginPackage(cached[name]!, name, "export const source = 'matching';\n");
    }
    const calls: Array<{ executable: string; args: readonly string[] }> = [];
    const execute = (async (executable: string, args: readonly string[]) => {
      calls.push({ executable, args });
      return calls.length === 1
        ? { exitCode: 0, stdout: `${cacheRoot}\n`, stderr: "" }
        : {
            exitCode: 0,
            stdout: JSON.stringify(
              Object.fromEntries(
                Object.entries(cached).map(([name, path]) => [name, join(path, "package.json")]),
              ),
            ),
            stderr: "",
          };
    }) as unknown as typeof spawn;

    assert.deepEqual(
      await resolveOpenCodePluginReferences({
        bun: "/usr/bin/bun",
        execute,
        installedPackage: (name) => installed[name]!,
      }),
      {
        modelProvider: realpathSync(cached[MODEL_PROVIDER_PACKAGE]),
        aiDecide: realpathSync(cached[AI_DECIDE_PACKAGE]),
      },
    );
    assert.deepEqual(calls[0], {
      executable: "/usr/bin/bun",
      args: ["pm", "cache"],
    });
    assert.equal(calls[1]?.executable, "/usr/bin/bun");
    assert.equal(calls[1]?.args[0], "-e");
    assert.match(calls[1]?.args[1] ?? "", /Bun\.resolveSync/);
    assert.equal(calls[1]?.args[2], cacheRoot);

    writeFileSync(
      join(cached[AI_DECIDE_PACKAGE], "lib", "src", "plugin.js"),
      "export const source = 'different';\n",
    );
    await assert.rejects(
      resolveOpenCodePluginReferences({
        bun: "/usr/bin/bun",
        execute,
        installedPackage: (name) => installed[name]!,
      }),
      /does not match the installed package contents/,
    );
  });

  it("installs globally, configures both plugins, and launches the supported CLI", async () => {
    const calls: Array<{ executable: string; args: readonly string[] }> = [];
    const configured: unknown[] = [];
    const spawnMock = (async (
      executable: string,
      args: readonly string[],
      options: ExecOptions,
    ) => {
      calls.push({ executable, args });
      assert.equal(options?.env?.OPENCODE_DISABLE_FREE_MODELS, "1");
      assert.equal(options?.env?.npm_config_registry, "https://registry.company.invalid/");
      if (calls.length === 1) return { exitCode: 127, stdout: "", stderr: "" };
      return { exitCode: calls.length === 2 ? 0 : 23, stdout: "", stderr: "" };
    }) as unknown as typeof spawn;

    const exitCode = await runOpenCode({
      cwd: "/workspace",
      codeArgs: ["run", "--model", "databricks/auto"],
      options: { profile: ["PRIMARY", "SECONDARY"], standalone: true },
      dependencies: {
        bun: () => "/usr/bin/bun",
        registry: () => "https://registry.company.invalid/",
        references: () => ({ modelProvider: "/plugins/provider", aiDecide: "/plugins/decide" }),
        configure: (input) => {
          configured.push(input);
          return "/config/opencode.json";
        },
        spawn: spawnMock,
      },
    });

    assert.equal(exitCode, 23);
    assert.deepEqual(calls, [
      { executable: "opencode", args: ["--version"] },
      {
        executable: "/usr/bin/bun",
        args: [
          "add",
          "--global",
          "--trust",
          "--registry",
          "https://registry.company.invalid/",
          `${OPENCODE_PACKAGE_NAME}@${OPENCODE_VERSION}`,
        ],
      },
      {
        executable: "opencode",
        args: ["--standalone", "run", "--model", "databricks/auto"],
      },
    ]);
    assert.deepEqual(configured, [
      {
        references: { modelProvider: "/plugins/provider", aiDecide: "/plugins/decide" },
        profiles: ["PRIMARY", "SECONDARY"],
      },
    ]);
  });

  it("does not reinstall the matching global OpenCode version", async () => {
    const calls: Array<{ executable: string; args: readonly string[] }> = [];
    const root = mkdtempSync(join(tmpdir(), "dbx-opencode-runtime-"));
    const configPath = join(root, "opencode.json");
    writeFileSync(openCodeServiceFingerprintPath(configPath), "current\n");
    const spawnMock = (async (executable: string, args: readonly string[]) => {
      calls.push({ executable, args });
      return calls.length === 1
        ? { exitCode: 0, stdout: `opencode v${OPENCODE_VERSION}`, stderr: "" }
        : { exitCode: 0, stdout: "", stderr: "" };
    }) as unknown as typeof spawn;
    await runOpenCode({
      codeArgs: ["models"],
      options: { standalone: false },
      dependencies: {
        bun: () => "/usr/bin/bun",
        fingerprint: () => "current",
        registry: () => "https://registry.company.invalid/",
        references: () => ({ modelProvider: "/plugins/provider", aiDecide: "/plugins/decide" }),
        configure: () => configPath,
        spawn: spawnMock,
      },
    });
    assert.deepEqual(calls, [
      { executable: "opencode", args: ["--version"] },
      { executable: "opencode", args: ["reload"] },
      { executable: "opencode", args: ["models"] },
    ]);
  });

  it("restarts the background service once when managed plugin versions change", async () => {
    const calls: Array<{ executable: string; args: readonly string[] }> = [];
    const root = mkdtempSync(join(tmpdir(), "dbx-opencode-upgrade-"));
    const configPath = join(root, "opencode.json");
    const spawnMock = (async (executable: string, args: readonly string[]) => {
      calls.push({ executable, args });
      return {
        exitCode: 0,
        stdout: calls.length === 1 ? `opencode v${OPENCODE_VERSION}` : "",
        stderr: "",
      };
    }) as unknown as typeof spawn;

    await runOpenCode({
      codeArgs: ["models"],
      options: { standalone: false },
      dependencies: {
        fingerprint: () => "provider@2\ndecide@2",
        registry: () => "https://registry.company.invalid/",
        references: () => ({ modelProvider: "/plugins/provider", aiDecide: "/plugins/decide" }),
        configure: () => configPath,
        spawn: spawnMock,
      },
    });

    assert.deepEqual(calls, [
      { executable: "opencode", args: ["--version"] },
      { executable: "opencode", args: ["service", "restart"] },
      { executable: "opencode", args: ["models"] },
    ]);
    assert.equal(
      readFileSync(openCodeServiceFingerprintPath(configPath), "utf8"),
      "provider@2\ndecide@2\n",
    );
  });

  it("stops before configuration and launch when installation fails", async () => {
    const calls: string[] = [];
    const spawnMock = (async (executable: string) => {
      calls.push(executable);
      return { exitCode: calls.length === 1 ? 127 : 19, stdout: "", stderr: "" };
    }) as unknown as typeof spawn;
    assert.equal(
      await runOpenCode({
        options: { standalone: true },
        dependencies: {
          bun: () => "/usr/bin/bun",
          registry: () => "https://registry.company.invalid/",
          configure: () => assert.fail("must not configure after a failed install"),
          spawn: spawnMock,
        },
      }),
      19,
    );
    assert.deepEqual(calls, ["opencode", "/usr/bin/bun"]);
  });

  it("rejects missing or public registries before running a subprocess", async () => {
    for (const registry of [undefined, "https://registry.npmjs.org/"]) {
      await assert.rejects(
        runOpenCode({
          options: { standalone: true },
          dependencies: {
            registry: () => registry,
            spawn: (() =>
              assert.fail("must not spawn without a corporate registry")) as typeof spawn,
          },
        }),
        /configured corporate npm registry/,
      );
    }
  });
});

function writePluginPackage(directory: string, name: string, pluginSource: string): void {
  mkdirSync(join(directory, "lib", "src"), { recursive: true });
  writeFileSync(join(directory, "package.json"), JSON.stringify({ name, version: "1.0.0" }));
  writeFileSync(join(directory, "lib", "index.js"), "export const api = true;\n");
  writeFileSync(join(directory, "lib", "src", "plugin.js"), pluginSource);
}
