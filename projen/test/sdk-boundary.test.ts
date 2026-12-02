/**
 * Direct imports of the legacy Databricks SDK stay confined to the few
 * compatibility boundaries that need APIs AppKit does not expose.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "node:test";
import { findFiles } from "@dbx-tools/path";

const ROOT = resolve(import.meta.dirname, "../..");
const ALLOWED = new Set([
  "packages/js/node/databricks/src/context.ts",
  "packages/js/node/databricks/src/fetch/workspace.ts",
  "packages/js/node/databricks/src/workspace-client.ts",
  "packages/js/node/search/src/client.ts",
]);
const SDK_IMPORT =
  /^\s*import(?:\s+type)?(?:\s+[\s\S]*?\s+from)?\s*["']@databricks\/sdk-experimental["'];?/m;

describe("Databricks SDK boundary", () => {
  it("rejects direct imports outside compatibility modules", async () => {
    const imports: string[] = [];
    for await (const file of findFiles("packages/js/**/*.ts", {
      cwd: ROOT,
      ignoreOptions: { test: false },
    })) {
      if (SDK_IMPORT.test(readFileSync(resolve(ROOT, file), "utf8"))) imports.push(file);
    }

    assert.deepEqual(imports.sort(), [...ALLOWED].sort());
  });
});
