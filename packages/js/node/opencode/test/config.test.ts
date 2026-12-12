import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { parse } from "jsonc-parser";

import { upsertOpenCodeConfig } from "../src/config.ts";

describe("global OpenCode config upsert", () => {
  it("does not overwrite invalid configuration or plugin lists", () => {
    const root = mkdtempSync(join(tmpdir(), "dbx-opencode-invalid-"));
    const path = join(root, "opencode.jsonc");
    for (const content of ["{", "[]", '{"plugins":"other"}']) {
      writeFileSync(path, content);
      assert.throws(() =>
        upsertOpenCodeConfig({
          path,
          references: { modelProvider: "/plugins/provider", aiDecide: "/plugins/decide" },
        }),
      );
      assert.equal(readFileSync(path, "utf8"), content);
    }
  });

  it("preserves unrelated JSONC settings and replaces owned plugins in order", () => {
    const root = mkdtempSync(join(tmpdir(), "dbx-opencode-"));
    const path = join(root, "opencode.jsonc");
    writeFileSync(
      path,
      `{
  // keep this comment
  "theme": "dbx",
  "plugins": ["other", "@dbx-tools/code@old"]
}\n`,
    );

    upsertOpenCodeConfig({
      path,
      references: { modelProvider: "/plugins/provider", aiDecide: "/plugins/decide" },
      profiles: ["PRIMARY", "SECONDARY"],
    });
    const content = readFileSync(path, "utf8");
    const config = parse(content) as Record<string, unknown>;
    assert.match(content, /keep this comment/);
    assert.equal(config.theme, "dbx");
    assert.equal(config.model, "databricks/auto");
    assert.deepEqual(config.plugins, [
      "other",
      { package: "/plugins/provider", options: { profiles: ["PRIMARY", "SECONDARY"] } },
      { package: "/plugins/decide", options: { profiles: ["PRIMARY", "SECONDARY"] } },
    ]);

    upsertOpenCodeConfig({
      path,
      references: { modelProvider: "/plugins/provider", aiDecide: "/plugins/decide" },
      profiles: ["PRIMARY", "SECONDARY"],
    });
    assert.deepEqual(
      (parse(readFileSync(path, "utf8")) as Record<string, unknown>).plugins,
      config.plugins,
    );
  });
});
