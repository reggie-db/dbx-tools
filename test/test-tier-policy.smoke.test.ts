import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { it } from "node:test";

const root = resolve(import.meta.dirname, "..");

/** Lint `files` (name -> source) with the generated root config; returns files with errors. */
function lintSources(files: Record<string, string>): Set<string> {
  mkdirSync(join(root, ".tmp"), { recursive: true });
  const directory = mkdtempSync(join(root, ".tmp", "lint-policy-"));
  try {
    for (const [name, source] of Object.entries(files)) {
      mkdirSync(join(directory, "test"), { recursive: true });
      writeFileSync(join(directory, "test", name), source);
    }
    const result = spawnSync(
      join(root, "node_modules/.bin/oxlint"),
      ["--no-ignore", "--format", "json", relative(root, directory)],
      { cwd: root, encoding: "utf8" },
    );
    const report = JSON.parse(String(result.stdout)) as {
      diagnostics: Array<{ filename: string; severity: string; code: string }>;
    };
    return new Set(
      report.diagnostics
        .filter(
          (diagnostic) =>
            diagnostic.severity === "error" &&
            /no-restricted-(imports|syntax)/.test(diagnostic.code),
        )
        .map((diagnostic) => diagnostic.filename.split("/").at(-1)!),
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

it("rejects direct live boundaries in correctness tests but permits smoke and fake clocks", () => {
  const cases = [
    'import { spawn as launch } from "node:child_process"; launch("bun");',
    'import { spawn } from "@dbx-tools/core"; spawn("bun");',
    'import { createServer } from "node:http"; createServer();',
    "Bun.serve({}); Bun.sleep(10);",
    "setTimeout(() => {}, 10);",
    "globalThis.setInterval(() => {}, 10);",
  ];
  const files: Record<string, string> = {
    "fake-clock.test.ts":
      'import { setSystemTime } from "bun:test"; import type { spawn } from "@dbx-tools/core"; setSystemTime(new Date(0)); await Promise.resolve();\nexport type Spawn = typeof spawn;\n',
  };
  for (const [index, code] of cases.entries()) {
    files[`boundary-${index}.test.ts`] = `${code}\n`;
    files[`boundary-${index}.smoke.test.ts`] = `${code}\n`;
  }
  const failing = lintSources(files);
  for (const index of cases.keys()) {
    assert.ok(failing.has(`boundary-${index}.test.ts`), cases[index]);
    assert.equal(failing.has(`boundary-${index}.smoke.test.ts`), false, cases[index]);
  }
  assert.equal(failing.has("fake-clock.test.ts"), false);
});
