import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AI_DECIDE_ACTIVITY_WINDOW_MS, DEFAULT_AI_DECIDE_MAX_CANDIDATES } from "@dbx-tools/model";

import { resolveOpenCodeAiDecideConfig } from "../src/config.ts";

describe("OpenCode AI Decide profile configuration", () => {
  it("routes once per user turn by default", () => {
    assert.equal(resolveOpenCodeAiDecideConfig({}).routingMode, "turn");
    assert.equal(resolveOpenCodeAiDecideConfig({}).maxCandidates, DEFAULT_AI_DECIDE_MAX_CANDIDATES);
    assert.equal(resolveOpenCodeAiDecideConfig({ maxCandidates: 40 }).maxCandidates, 40);
    assert.throws(() => resolveOpenCodeAiDecideConfig({ maxCandidates: 0 }));
    assert.equal(resolveOpenCodeAiDecideConfig({}).failureCooldownMs, AI_DECIDE_ACTIVITY_WINDOW_MS);
    assert.equal(
      resolveOpenCodeAiDecideConfig({ failureCooldownMs: 2500 }).failureCooldownMs,
      2500,
    );
    assert.throws(() => resolveOpenCodeAiDecideConfig({ failureCooldownMs: 0 }));
  });

  it("does not promote ambient host and token to explicit profile overrides", () => {
    const host = process.env.DATABRICKS_HOST;
    const token = process.env.DATABRICKS_TOKEN;
    process.env.DATABRICKS_HOST = "https://unrelated.invalid";
    process.env.DATABRICKS_TOKEN = "ambient-token";
    try {
      const configured = resolveOpenCodeAiDecideConfig({ profiles: ["E2", "FEVM"] });
      assert.equal(configured.host, undefined);
      assert.equal(configured.accessToken, undefined);
      assert.equal(
        resolveOpenCodeAiDecideConfig({
          profiles: ["E2"],
          host: "https://explicit.invalid",
        }).host,
        "https://explicit.invalid",
      );
    } finally {
      if (host === undefined) delete process.env.DATABRICKS_HOST;
      else process.env.DATABRICKS_HOST = host;
      if (token === undefined) delete process.env.DATABRICKS_TOKEN;
      else process.env.DATABRICKS_TOKEN = token;
    }
  });
});
