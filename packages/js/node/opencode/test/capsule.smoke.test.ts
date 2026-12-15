import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { cpSync, lstatSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { createInterface } from "node:readline";
import { it } from "node:test";
import { pathToFileURL } from "node:url";

import { AI_DECIDE_PACKAGE, MODEL_PROVIDER_PACKAGE } from "../src/config.ts";
import { resolveOpenCodePluginReferences } from "../src/runtime.ts";

it(
  "loads the actual plugin dependency graph from a generated capsule",
  { timeout: 60_000 },
  async () => {
    const root = mkdtempSync(join(tmpdir(), "dbx-opencode-capsule-smoke-"));
    const installedRoot = join(root, "node_modules", "@dbx-tools");
    const packageSources = {
      [MODEL_PROVIDER_PACKAGE]: join(import.meta.dirname, "..", "..", "opencode-model-provider"),
      [AI_DECIDE_PACKAGE]: join(import.meta.dirname, "..", "..", "opencode-ai-decide"),
    };
    const installed = {
      [MODEL_PROVIDER_PACKAGE]: join(installedRoot, "opencode-model-provider"),
      [AI_DECIDE_PACKAGE]: join(installedRoot, "opencode-ai-decide"),
    };
    for (const name of [MODEL_PROVIDER_PACKAGE, AI_DECIDE_PACKAGE]) {
      const source = packageSources[name];
      const destination = installed[name];
      mkdirSync(destination, { recursive: true });
      cpSync(source, destination, {
        recursive: true,
        filter: (path) => !["node_modules", ".bun-tag"].includes(basename(path)),
      });
      symlinkSync(join(source, "node_modules"), join(destination, "node_modules"), "dir");
    }

    const references = await resolveOpenCodePluginReferences({
      cacheDirectory: join(root, "cache"),
      immutablePackage: (directory) => directory,
      installedPackage: (name) => installed[name]!,
    });
    const entrypoints = Object.values(references).map(
      (directory) => pathToFileURL(join(directory, "lib", "src", "plugin.js")).href,
    );
    for (const directory of Object.values(references)) {
      assert.equal(lstatSync(join(directory, "package.json")).isSymbolicLink(), false);
      assert.equal(lstatSync(join(directory, "lib")).isSymbolicLink(), false);
    }
    const result = spawnSync(
      process.execPath,
      [
        "--eval",
        `for (const entrypoint of ${JSON.stringify(entrypoints)}) {
        const plugin = await import(entrypoint);
        if (!plugin.default) throw new Error("Missing plugin default export: " + entrypoint);
      }`,
      ],
      { cwd: root, encoding: "utf8" },
    );
    assert.equal(result.status, 0, result.stderr);
  },
);

it("publishes Auto when OpenCode loads both plugins from a generated capsule", async () => {
  const root = mkdtempSync(join(tmpdir(), "dbx-opencode-capsule-server-smoke-"));
  const installedRoot = join(root, "node_modules", "@dbx-tools");
  const auth = join(installedRoot, "auth");
  const installed = {
    [MODEL_PROVIDER_PACKAGE]: join(installedRoot, "opencode-model-provider"),
    [AI_DECIDE_PACKAGE]: join(installedRoot, "opencode-ai-decide"),
  };
  writePackage(auth, "@dbx-tools/auth", "export const marker = 'capsule';\n");
  writePackage(
    installed[MODEL_PROVIDER_PACKAGE],
    MODEL_PROVIDER_PACKAGE,
    `import { marker } from "@dbx-tools/auth";
import { Model, Plugin } from "@opencode/plugin";
export default Plugin.define({
  id: "dbx-tools.capsule-provider-smoke",
  async setup(ctx) {
    if (marker !== "capsule") throw new Error("Wrong capsule dependency.");
    const registration = await ctx.provider.transform((editor) => {
      const record = editor.get("databricks");
      if (!record) throw new Error("Missing Databricks provider template.");
      const template = [...record.models.values()][0];
      if (!template) throw new Error("Missing Databricks model template.");
      editor.update("databricks", (provider) => {
        provider.activation = "enabled";
      });
      editor.models.set("databricks", [{
        ...template,
        id: Model.ID.make("real"),
        modelID: Model.ID.make("real"),
        name: "Real",
      }]);
    });
    return () => registration.dispose();
  },
});
`,
    { "@dbx-tools/auth": "1.0.0" },
  );
  writePackage(
    installed[AI_DECIDE_PACKAGE],
    AI_DECIDE_PACKAGE,
    `import { marker } from "@dbx-tools/auth";
import { Model, Plugin } from "@opencode/plugin";
export default Plugin.define({
  id: "dbx-tools.capsule-ai-decide-smoke",
  async setup(ctx) {
    if (marker !== "capsule") throw new Error("Wrong capsule dependency.");
    const registration = await ctx.provider.transform((editor) => {
      const record = editor.get("databricks");
      if (!record) throw new Error("Missing Databricks provider.");
      const registered = [...record.models.values()];
      const template = registered[0];
      if (!template) throw new Error("Missing Databricks model.");
      editor.models.set("databricks", [{
        ...template,
        id: Model.ID.make("auto"),
        modelID: Model.ID.make("auto"),
        name: "AI Decide - Auto",
      }, ...registered]);
    });
    return () => registration.dispose();
  },
});
`,
    { "@dbx-tools/auth": "1.0.0" },
  );

  const references = await resolveOpenCodePluginReferences({
    cacheDirectory: join(root, "capsules"),
    immutablePackage: (directory) => directory,
    installedPackage: (name) => installed[name]!,
  });
  const configDirectory = join(root, "config", "opencode");
  const workspace = join(root, "workspace");
  mkdirSync(configDirectory, { recursive: true });
  mkdirSync(workspace, { recursive: true });
  writeFileSync(
    join(configDirectory, "opencode.json"),
    `${JSON.stringify(
      {
        plugins: Object.values(references).map((packageName) => ({
          package: packageName,
          options: {},
        })),
        model: "databricks/auto",
      },
      null,
      2,
    )}\n`,
  );

  const child = spawn(
    process.env.OPENCODE_EXECUTABLE ?? "opencode",
    ["serve", "--hostname", "127.0.0.1", "--port", "0"],
    {
      cwd: workspace,
      env: {
        ...process.env,
        HOME: join(root, "home"),
        OPENCODE_CONFIG_DIR: configDirectory,
        OPENCODE_DISABLE_FREE_MODELS: "1",
        XDG_CACHE_HOME: join(root, "cache"),
        XDG_CONFIG_HOME: join(root, "config"),
        XDG_DATA_HOME: join(root, "data"),
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  const output: string[] = [];
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk: string) => output.push(chunk));
  try {
    const { baseURL, password } = await serverAddress(child, output);
    const headers = {
      authorization: `Basic ${Buffer.from(`opencode:${password}`).toString("base64")}`,
    };
    await waitForModel(baseURL, headers, "auto", output);
    assert.equal(child.exitCode, null);
  } finally {
    if (child.exitCode === null) child.kill("SIGTERM");
    await new Promise<void>((resolve) => {
      if (child.exitCode !== null) resolve();
      else child.once("exit", () => resolve());
    });
  }
});

async function serverAddress(
  child: ReturnType<typeof spawn>,
  output: string[],
): Promise<{ baseURL: string; password: string }> {
  const lines = createInterface({ input: child.stdout });
  return new Promise((resolve, reject) => {
    let baseURL: string | undefined;
    let password: string | undefined;
    const timeout = setTimeout(() => {
      reject(new Error(`OpenCode did not start:\n${output.join("")}`));
    }, 10_000);
    const complete = (): void => {
      if (!baseURL || !password) return;
      clearTimeout(timeout);
      lines.close();
      resolve({ baseURL, password });
    };
    lines.on("line", (line) => {
      output.push(`${line}\n`);
      baseURL ??= line.match(/server listening on (http:\/\/\S+)/)?.[1];
      password ??= line.match(/server password (\S+)/)?.[1];
      complete();
    });
    child.once("exit", (code) => {
      clearTimeout(timeout);
      reject(new Error(`OpenCode exited with ${code}:\n${output.join("")}`));
    });
  });
}

async function waitForModel(
  baseURL: string,
  headers: Readonly<Record<string, string>>,
  id: string,
  output: readonly string[],
): Promise<void> {
  const deadline = Date.now() + 10_000;
  let latest = "";
  while (Date.now() < deadline) {
    const response = await fetch(`${baseURL}/api/model`, { headers });
    latest = await response.text();
    if (response.ok) {
      const value = JSON.parse(latest) as {
        data?: Array<{ id?: unknown; providerID?: unknown }>;
      };
      if (value.data?.some((model) => model.providerID === "databricks" && model.id === id)) {
        return;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.fail(
    `OpenCode did not publish databricks/${id}: ${latest || "no model response"}\n${output.join("")}`,
  );
}

function writePackage(
  directory: string,
  name: string,
  source: string,
  dependencies: Readonly<Record<string, string>> = {},
): void {
  mkdirSync(join(directory, "lib", "src"), { recursive: true });
  writeFileSync(
    join(directory, "package.json"),
    `${JSON.stringify({
      name,
      version: "1.0.0",
      type: "module",
      main: "./lib/src/plugin.js",
      exports: { ".": { default: "./lib/src/plugin.js" } },
      dependencies,
    })}\n`,
  );
  writeFileSync(join(directory, "lib", "src", "plugin.js"), source);
}
