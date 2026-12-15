import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { it } from "node:test";

it("reloads a version-specific plugin path in one long-lived OpenCode server", async () => {
  const root = mkdtempSync(join(tmpdir(), "dbx-opencode-cache-upgrade-"));
  const configDirectory = join(root, "config", "opencode");
  const workspace = join(root, "workspace");
  const first = join(root, "plugin-v1");
  const second = join(root, "plugin-v2");
  for (const directory of [configDirectory, workspace]) {
    mkdirSync(directory, { recursive: true });
  }
  writeModelPlugin(first, "smoke.plugin.v1", "old", "Old");
  writeModelPlugin(second, "smoke.plugin.v2", "auto", "AI Decide - Auto");
  const configPath = join(configDirectory, "opencode.json");
  writeConfig(configPath, first, "databricks/old");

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
    await waitForModel(baseURL, headers, "old");
    assert.equal(child.exitCode, null);
    const pid = child.pid;

    writeConfig(configPath, second, "databricks/auto");
    const reload = await fetch(`${baseURL}/api/location/reload`, {
      method: "POST",
      headers,
    });
    assert.equal(reload.status, 204, await reload.text());
    await waitForModel(baseURL, headers, "auto");
    assert.equal(child.pid, pid);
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
  assert.fail(`OpenCode did not publish databricks/${id}: ${latest}`);
}

function writeConfig(path: string, plugin: string, model: string): void {
  writeFileSync(
    path,
    `${JSON.stringify({ plugins: [{ package: plugin, options: {} }], model }, null, 2)}\n`,
  );
}

function writeModelPlugin(directory: string, id: string, model: string, name: string): void {
  mkdirSync(directory, { recursive: true });
  writeFileSync(
    join(directory, "package.json"),
    `${JSON.stringify({
      name: id,
      version: "1.0.0",
      type: "module",
      main: "./plugin.js",
      exports: { ".": { default: "./plugin.js" } },
    })}\n`,
  );
  writeFileSync(
    join(directory, "plugin.js"),
    `import { Model, Plugin } from "@opencode/plugin";
export default Plugin.define({
  id: ${JSON.stringify(id)},
  async setup(ctx) {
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
        id: Model.ID.make(${JSON.stringify(model)}),
        modelID: Model.ID.make(${JSON.stringify(model)}),
        name: ${JSON.stringify(name)},
      }]);
    });
    return () => registration.dispose();
  },
});
`,
  );
}
