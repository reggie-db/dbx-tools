import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "bun:test";
import { parseArgv } from "@dbx-tools/cli-args";
import { configUtils } from "@dbx-tools/core";
import { parse } from "yaml";
import {
  DEMO_AGENT_STORAGE_SCHEMAS,
  DemoDeployOptionsSchema,
  preDeployTask,
} from "./demo-deploy.ts";

describe("demo deploy options", () => {
  it("validates by default", () => {
    assert.equal(parseArgv(DemoDeployOptionsSchema, []).validation, true);
  });

  it("accepts the common no-validation switch", () => {
    assert.equal(parseArgv(DemoDeployOptionsSchema, ["--no-validation"]).validation, false);
  });

  it("still runs post-compile when validation is skipped", () => {
    assert.equal(preDeployTask(true), "check");
    assert.equal(preDeployTask(false), "post-compile");
  });

  it("declares browser authentication runtimes for isolated deployment installs", () => {
    const manifest = JSON.parse(readFileSync("packages/demo/package.json", "utf8")) as {
      dependencies?: Record<string, string>;
    };
    assert.deepEqual(
      Object.fromEntries(
        [
          "@better-auth/core",
          "@better-auth/passkey",
          "@better-auth/utils",
          "@better-fetch/fetch",
          "@simplewebauthn/browser",
          "better-auth",
          "better-call",
        ].map((dependency) => [dependency, manifest.dependencies?.[dependency]]),
      ),
      {
        "@better-auth/core": "catalog:",
        "@better-auth/passkey": "catalog:",
        "@better-auth/utils": "catalog:",
        "@better-fetch/fetch": "catalog:",
        "@simplewebauthn/browser": "catalog:",
        "better-auth": "catalog:",
        "better-call": "catalog:",
      },
    );
  });

  it("installs the Code Mode transport the deck builder writes slides with", () => {
    const manifest = JSON.parse(readFileSync("packages/demo/package.json", "utf8")) as {
      dependencies?: Record<string, string>;
    };
    assert.equal(manifest.dependencies?.["@mastra/quickjs"], "catalog:");
  });

  it("derives Lakebase schemas from the registered demo agent ids", () => {
    assert.deepEqual(DEMO_AGENT_STORAGE_SCHEMAS, [
      "mastra_support",
      "mastra_models",
      "mastra_deck_builder",
      "mastra_brand_generator",
    ]);
  });

  it("requests the OBO scope required by the AI Decide router", () => {
    const config = parse(readFileSync("packages/demo/databricks.yml", "utf8")) as {
      resources?: { apps?: { demo_app?: { user_api_scopes?: string[] } } };
    };
    assert.ok(config.resources?.apps?.demo_app?.user_api_scopes?.includes("ai-functions"));
  });

  it("keeps deployed passkeys and session signing outside the app container", () => {
    const config = parse(readFileSync("packages/demo/databricks.yml", "utf8")) as {
      resources: {
        apps: {
          demo_app: {
            config: { env: { name: string; value?: string; value_from?: string }[] };
            resources: { name: string; secret?: { key: string } }[];
          };
        };
      };
    };
    const app = config.resources.apps.demo_app;
    const env = app.config.env;
    assert.equal(env.find(({ name }) => name === "TUNNEL_AUTH_STORAGE")?.value, "auto");
    assert.ok(env.find(({ name }) => name === "TUNNEL_AUTH_SCHEMA")?.value);
    const secret = env.find(({ name }) => name === "TUNNEL_AUTH_JWT_SECRET")?.value_from;
    assert.ok(secret);
    assert.ok(app.resources.find(({ name }) => name === secret)?.secret?.key);
  });

  it("configures the tunnel JWT secret name through a bundle variable", () => {
    const config = parse(readFileSync("packages/demo/databricks.yml", "utf8"));
    assert.equal(
      configUtils.getBundlePath(config, "variables.tunnel_jwt_secret_name.default"),
      "MACHINE_SIGNING_KEY",
    );
    const env = configUtils.bundleEnvEntrySchema
      .array()
      .parse(config.resources.apps.demo_app.config.env);
    assert.equal(
      env.find(({ name }) => name === "TUNNEL_JWT_SECRET_NAME")?.value,
      "${var.tunnel_jwt_secret_name}",
    );
  });
});
