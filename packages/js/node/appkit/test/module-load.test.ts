import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { describe, it } from "node:test";

const MARKER = "DBX_MODULE_LOADS:";

describe("AppKit auto-configuration entrypoint", () => {
  it("does not load native AppKit", () => {
    const script = `
const hits = [];
Bun.plugin({
  name: "record-native-appkit-loads",
  setup(build) {
    build.onResolve({ filter: /^@databricks\\/appkit(?:\\/|$)/ }, (args) => {
      hits.push(args.path);
    });
  },
});
await import("@dbx-tools/appkit/auto-configure");
console.log(${JSON.stringify(MARKER)} + JSON.stringify(hits));
`;
    const result = spawnSync(process.execPath, ["-e", script], {
      cwd: resolve(import.meta.dirname, "../../../../.."),
      encoding: "utf8",
      env: { ...process.env, NODE_ENV: "test" },
    });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const output = result.stdout.split("\n").find((line) => line.startsWith(MARKER));
    assert.ok(output, result.stdout);
    assert.deepEqual(JSON.parse(output.slice(MARKER.length)), []);
  });
});
