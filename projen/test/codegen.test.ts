import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { generateCodegen } from "../src/codegen.ts";

it("skips ts-to-zod and preserves output mtimes when codegen inputs are unchanged", async () => {
  const root = mkdtempSync(join(tmpdir(), "codegen-fingerprint-"));
  const pkg = join(root, "packages/generated");
  const input = join(root, "input/model.d.ts");
  mkdirSync(join(pkg, "src"), { recursive: true });
  mkdirSync(join(root, "input"), { recursive: true });
  writeFileSync(join(root, "pnpm-workspace.yaml"), 'packages:\n  - "packages/generated"\n');
  writeFileSync(
    join(pkg, "package.json"),
    JSON.stringify({
      name: "@fixture/generated",
      version: "1.0.0",
      dbxToolsConfig: { codegenInputs: ["input/model.d.ts=sample"] },
    }),
  );
  writeFileSync(input, "export interface Sample { value: string }\n");

  assert.deepEqual(generateCodegen(root), [pkg]);
  const output = join(pkg, "src/sample.ts");
  const firstMtime = statSync(output).mtimeMs;
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(generateCodegen(root), []);
  assert.equal(statSync(output).mtimeMs, firstMtime);
  assert.match(readFileSync(output, "utf8"), /Codegen fingerprint: [a-f0-9]{64}/);
});
