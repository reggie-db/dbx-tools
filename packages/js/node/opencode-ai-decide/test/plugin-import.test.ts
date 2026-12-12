import assert from "node:assert/strict";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { Host } from "@opencode/plugin/host";

it("publishes a separate native OpenCode plugin", async () => {
  const entrypoints = Host.resolve({ directory: fileURLToPath(new URL("../", import.meta.url)) });
  assert.ok(entrypoints.server);
  const { default: plugin } = (await Host.load(
    entrypoints.server,
  )) as typeof import("../src/plugin.ts");
  assert.equal(plugin.id, "dbx-tools.opencode-ai-decide");
  assert.equal(typeof plugin.setup, "function");
});
