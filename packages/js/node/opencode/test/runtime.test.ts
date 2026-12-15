import assert from "node:assert/strict";
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { pathToFileURL } from "node:url";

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
  it("builds a version-specific plugin capsule with resolvable dependencies", async () => {
    const root = mkdtempSync(join(tmpdir(), "dbx-opencode-capsule-"));
    const installedRoot = join(root, "node_modules", "@dbx-tools");
    const cacheDirectory = join(root, "cache");
    const bunCache = join(root, "bun-cache");
    const installed = {
      [MODEL_PROVIDER_PACKAGE]: join(installedRoot, "opencode-model-provider"),
      [AI_DECIDE_PACKAGE]: join(installedRoot, "opencode-ai-decide"),
    };
    const auth = join(installedRoot, "auth");
    writePluginPackage(auth, "@dbx-tools/auth", "export const marker = 'dependency';\n");
    for (const name of [MODEL_PROVIDER_PACKAGE, AI_DECIDE_PACKAGE]) {
      writePluginPackage(
        installed[name]!,
        name,
        "import { marker } from '@dbx-tools/auth'; export const source = marker;\n",
        { peerDependencies: { "@dbx-tools/auth": "1.0.0" } },
      );
    }
    for (const name of [MODEL_PROVIDER_PACKAGE, AI_DECIDE_PACKAGE]) {
      writePluginPackage(
        cachedPackage(bunCache, name),
        name,
        "import { marker } from '@dbx-tools/auth'; export const source = marker;\n",
        { peerDependencies: { "@dbx-tools/auth": "1.0.0" } },
      );
    }
    writePluginPackage(
      cachedPackage(bunCache, "@dbx-tools/auth"),
      "@dbx-tools/auth",
      "export const marker = 'stale-cache';\n",
    );
    const calls: string[][] = [];
    const execute = (async (_executable: string, args: readonly string[]) => {
      calls.push([...args]);
      return { exitCode: 0, stdout: `${bunCache}\n`, stderr: "" };
    }) as unknown as typeof spawn;

    const references = await resolveOpenCodePluginReferences({
      bun: "/usr/bin/bun",
      cacheDirectory,
      execute,
      installedPackage: (name) => installed[name]!,
    });
    assert.ok(references.modelProvider.startsWith(cacheDirectory));
    assert.ok(references.aiDecide.startsWith(cacheDirectory));
    assert.notEqual(references.modelProvider, installed[MODEL_PROVIDER_PACKAGE]);
    assert.notEqual(references.aiDecide, installed[AI_DECIDE_PACKAGE]);
    for (const reference of Object.values(references)) {
      assert.equal(lstatSync(join(reference, "package.json")).isSymbolicLink(), false);
      assert.equal(lstatSync(join(reference, "lib")).isSymbolicLink(), false);
    }
    const providerModule = await import(
      pathToFileURL(join(references.modelProvider, "lib", "src", "plugin.js")).href
    );
    const decideModule = await import(
      pathToFileURL(join(references.aiDecide, "lib", "src", "plugin.js")).href
    );
    assert.equal(providerModule.source, "dependency");
    assert.equal(decideModule.source, "dependency");
    assert.deepEqual(
      await resolveOpenCodePluginReferences({
        bun: "/usr/bin/bun",
        cacheDirectory,
        execute,
        installedPackage: (name) => installed[name]!,
      }),
      references,
    );
    assert.deepEqual(calls, [["pm", "cache"]]);

    rmSync(join(references.aiDecide, "lib"), { recursive: true });
    mkdirSync(join(references.aiDecide, "lib", "src"), { recursive: true });
    writeFileSync(
      join(references.aiDecide, "lib", "src", "plugin.js"),
      "export const source = 'different';\n",
    );
    await assert.rejects(
      resolveOpenCodePluginReferences({
        bun: "/usr/bin/bun",
        cacheDirectory,
        execute,
        installedPackage: (name) => installed[name]!,
      }),
      /does not match the installed package/,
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

function cachedPackage(cacheDirectory: string, name: string): string {
  const [scope, packageName] = name.startsWith("@") ? name.split("/") : ["", name];
  return join(
    scope ? join(cacheDirectory, scope) : cacheDirectory,
    `${packageName}@1.0.0@@test@@@1`,
  );
}

function writePluginPackage(
  directory: string,
  name: string,
  pluginSource: string,
  manifest?: {
    readonly dependencies?: Readonly<Record<string, string>>;
    readonly peerDependencies?: Readonly<Record<string, string>>;
  },
): void {
  mkdirSync(join(directory, "lib", "src"), { recursive: true });
  writeFileSync(
    join(directory, "package.json"),
    JSON.stringify({
      name,
      version: "1.0.0",
      type: "module",
      main: "./lib/src/plugin.js",
      exports: {
        ".": "./lib/src/plugin.js",
      },
      ...manifest,
    }),
  );
  writeFileSync(join(directory, "lib", "index.js"), "export const api = true;\n");
  writeFileSync(join(directory, "lib", "src", "plugin.js"), pluginSource);
}
