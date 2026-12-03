import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "bun:test";
import { parseArgv } from "@dbx-tools/cli-args";
import { parse } from "yaml";
import { DEMO_AGENT_STORAGE_SCHEMAS, DemoDeployOptionsSchema } from "./demo-deploy.ts";

describe("demo deploy options", () => {
  it("validates by default", () => {
    assert.equal(parseArgv(DemoDeployOptionsSchema, []).validation, true);
  });

  it("accepts the common no-validation switch", () => {
    assert.equal(parseArgv(DemoDeployOptionsSchema, ["--no-validation"]).validation, false);
  });

  it("derives Lakebase schemas from the registered demo agent ids", () => {
    assert.deepEqual(DEMO_AGENT_STORAGE_SCHEMAS, ["mastra_support", "mastra_models"]);
  });

  it("requests the OBO scope required by the AI Decide router", () => {
    const config = parse(readFileSync("packages/demo/databricks.yml", "utf8")) as {
      resources?: { apps?: { demo_app?: { user_api_scopes?: string[] } } };
    };
    assert.ok(config.resources?.apps?.demo_app?.user_api_scopes?.includes("ai-functions"));
  });
});
