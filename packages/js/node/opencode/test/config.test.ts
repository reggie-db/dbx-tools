import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { parse } from "jsonc-parser";

import { AI_DECIDE_PACKAGE, MODEL_PROVIDER_PACKAGE, upsertOpenCodeConfig } from "../src/config.ts";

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
      {
        package: "/plugins/provider",
        options: { includeSelectors: true, profiles: ["PRIMARY", "SECONDARY"] },
      },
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

  it("retains separate plugin options on bare launches and overrides only explicit fields", () => {
    const root = mkdtempSync(join(tmpdir(), "dbx-opencode-preserve-"));
    const path = join(root, "opencode.jsonc");
    const providerOptions = {
      includeSelectors: false,
      profiles: ["PRIMARY", "SECONDARY"],
      configFile: "/custom/databrickscfg",
      allowedModels: ["configured-model"],
    };
    const managedProviderOptions = { ...providerOptions, includeSelectors: true };
    const decideOptions = {
      profiles: ["ROUTER"],
      configFile: "/custom/routercfg",
      routingMode: "turn",
      maxCandidates: 30,
      failureCooldownMs: 90_000,
    };
    writeFileSync(
      path,
      JSON.stringify({
        plugins: [
          { package: `${MODEL_PROVIDER_PACKAGE}@old`, options: providerOptions },
          { package: `${AI_DECIDE_PACKAGE}@old`, options: decideOptions },
        ],
      }),
    );
    const references = { modelProvider: "/plugins/provider", aiDecide: "/plugins/decide" };
    upsertOpenCodeConfig({ path, references });
    assert.deepEqual((parse(readFileSync(path, "utf8")) as Record<string, unknown>).plugins, [
      { package: references.modelProvider, options: managedProviderOptions },
      { package: references.aiDecide, options: decideOptions },
    ]);
    upsertOpenCodeConfig({ path, references, profiles: ["NEW"] });
    assert.deepEqual((parse(readFileSync(path, "utf8")) as Record<string, unknown>).plugins, [
      {
        package: references.modelProvider,
        options: { ...managedProviderOptions, profiles: ["NEW"] },
      },
      { package: references.aiDecide, options: { ...decideOptions, profiles: ["NEW"] } },
    ]);
    upsertOpenCodeConfig({ path, references, configFile: "/new/databrickscfg" });
    const plugins = (parse(readFileSync(path, "utf8")) as Record<string, unknown>).plugins;
    assert.deepEqual(plugins, [
      {
        package: references.modelProvider,
        options: {
          ...managedProviderOptions,
          profiles: ["NEW"],
          configFile: "/new/databrickscfg",
        },
      },
      {
        package: references.aiDecide,
        options: { ...decideOptions, profiles: ["NEW"], configFile: "/new/databrickscfg" },
      },
    ]);
  });
});
