import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { codeEnvironment, OPENCODE_CONFIG_CONTENT } from "../src/code/config.ts";

describe("dbx code OpenCode configuration", () => {
  it("preserves inline JSONC fields and non-dbx plugins while replacing old dbx entries", () => {
    const environment = codeEnvironment({
      environment: {
        OPENCODE_CONFIG_CONTENT: `{
          // Existing OpenCode configuration remains authoritative.
          "instructions": ["AGENTS.md"],
          "plugins": [
            "existing-plugin",
            "/old/node_modules/@dbx-tools/code/lib/src/plugin.js",
            {
              "package": "@dbx-tools/code",
              "options": { "accessToken": "must-not-survive" }
            },
          ],
        }`,
        DATABRICKS_HOST: "https://workspace.invalid",
        DATABRICKS_TOKEN: "secret",
      },
      pluginReference: "/workspace/packages/js/node/code",
      profile: "PROFILE",
      configFile: "/home/user/.databrickscfg",
    });

    assert.deepEqual(JSON.parse(environment[OPENCODE_CONFIG_CONTENT]!), {
      instructions: ["AGENTS.md"],
      model: "databricks/auto",
      plugins: [
        "existing-plugin",
        {
          package: "/workspace/packages/js/node/code",
          options: {
            profile: "PROFILE",
            configFile: "/home/user/.databrickscfg",
          },
        },
      ],
    });
    assert.equal(environment.DATABRICKS_TOKEN, "secret");
    assert.equal(environment.OPENCODE_DISABLE_FREE_MODELS, "1");
  });

  it("writes ordered fallback profiles beside the primary profile", () => {
    const environment = codeEnvironment({
      environment: {},
      pluginReference: "/workspace/packages/js/node/code",
      profile: "PRIMARY",
      fallbackProfiles: ["SECOND", "THIRD"],
    });

    assert.deepEqual(JSON.parse(environment[OPENCODE_CONFIG_CONTENT]!).plugins, [
      {
        package: "/workspace/packages/js/node/code",
        options: { profile: "PRIMARY", fallbackProfiles: ["SECOND", "THIRD"] },
      },
    ]);
  });

  it("uses the installed plugin as a string when authentication comes from the environment", () => {
    const environment = codeEnvironment({
      environment: {
        DATABRICKS_HOST: "https://workspace.invalid",
        DATABRICKS_TOKEN: "secret",
      },
      pluginReference: "@dbx-tools/code@0.11.59",
    });

    assert.deepEqual(JSON.parse(environment[OPENCODE_CONFIG_CONTENT]!), {
      model: "databricks/auto",
      plugins: ["@dbx-tools/code@0.11.59"],
    });
    assert.equal(environment.OPENCODE_DISABLE_FREE_MODELS, "1");
  });

  it("preserves an explicit inline model selection", () => {
    const environment = codeEnvironment({
      environment: {
        OPENCODE_CONFIG_CONTENT: '{"model":"databricks/prophet"}',
      },
      pluginReference: "/workspace/packages/js/node/code",
    });

    assert.equal(JSON.parse(environment[OPENCODE_CONFIG_CONTENT]!).model, "databricks/prophet");
  });
});
