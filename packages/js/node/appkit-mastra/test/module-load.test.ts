import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { describe, it } from "node:test";

const MARKER = "DBX_MODULE_LOADS:";

function importedPackages(entrypoint: string, watched: readonly string[]): string[] {
  const script = `
const watched = new Set(${JSON.stringify(watched)});
const hits = new Set();
const packageName = (specifier) => specifier.startsWith("@")
  ? specifier.split("/", 2).join("/")
  : specifier.split("/", 1)[0];
Bun.plugin({
  name: "record-package-loads",
  setup(build) {
    build.onResolve({ filter: /.*/ }, (args) => {
      const name = packageName(args.path);
      if (watched.has(name)) hits.add(name);
    });
  },
});
await import(${JSON.stringify(entrypoint)});
console.log(${JSON.stringify(MARKER)} + JSON.stringify([...hits].sort()));
`;
  const result = spawnSync(process.execPath, ["-e", script], {
    cwd: resolve(import.meta.dirname, "../../../../.."),
    encoding: "utf8",
    env: { ...process.env, NODE_ENV: "test" },
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const output = result.stdout.split("\n").find((line) => line.startsWith(MARKER));
  assert.ok(output, result.stdout);
  return JSON.parse(output.slice(MARKER.length)) as string[];
}

describe("appkit-mastra root module", () => {
  it("does not load optional server, embedding, MLflow, or ONNX runtimes", { timeout: 0 }, () => {
    assert.deepEqual(
      importedPackages("@dbx-tools/appkit-mastra", [
        "@mastra/express",
        "@mastra/fastembed",
        "@mlflow/core",
        "onnxruntime-node",
      ]),
      [],
    );
  });
});
