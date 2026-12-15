import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AI_DECIDE_ACTIVITY_WINDOW_MS, DEFAULT_AI_DECIDE_MAX_CANDIDATES } from "@dbx-tools/model";

import { resolveOpenCodeAiDecideConfig } from "../src/config.ts";

describe("OpenCode AI Decide profile configuration", () => {
  it("keeps the routed model for the session by default and honors explicit modes", () => {
    const previous = process.env.DATABRICKS_ROUTING_MODE;
    delete process.env.DATABRICKS_ROUTING_MODE;
    try {
      assert.equal(resolveOpenCodeAiDecideConfig({}).routingMode, "session");
      assert.equal(resolveOpenCodeAiDecideConfig({ routingMode: "turn" }).routingMode, "turn");
    } finally {
      if (previous !== undefined) process.env.DATABRICKS_ROUTING_MODE = previous;
    }
    assert.equal(resolveOpenCodeAiDecideConfig({}).retryWaitMs, 15_000);
    assert.equal(resolveOpenCodeAiDecideConfig({ retryWaitMs: 0 }).retryWaitMs, 0);
    assert.throws(() => resolveOpenCodeAiDecideConfig({ retryWaitMs: -1 }));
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

  it("resolves uncertainty thresholds from schema defaults, explicit options and environment", () => {
    const margin = process.env.AI_DECIDE_UNCERTAINTY_MARGIN;
    const confidence = process.env.AI_DECIDE_UNCERTAINTY_CONFIDENCE_THRESHOLD;
    try {
      delete process.env.AI_DECIDE_UNCERTAINTY_MARGIN;
      delete process.env.AI_DECIDE_UNCERTAINTY_CONFIDENCE_THRESHOLD;
      assert.equal(resolveOpenCodeAiDecideConfig({}).probabilityMargin, 0.1);
      assert.equal(resolveOpenCodeAiDecideConfig({}).confidenceThreshold, 0.6);
      process.env.AI_DECIDE_UNCERTAINTY_MARGIN = "0.2";
      process.env.AI_DECIDE_UNCERTAINTY_CONFIDENCE_THRESHOLD = "0.7";
      assert.equal(resolveOpenCodeAiDecideConfig({}).probabilityMargin, 0.2);
      assert.equal(resolveOpenCodeAiDecideConfig({}).confidenceThreshold, 0.7);
      assert.equal(resolveOpenCodeAiDecideConfig({ probabilityMargin: 0 }).probabilityMargin, 0);
      assert.throws(() => resolveOpenCodeAiDecideConfig({ probabilityMargin: 1.1 }));
      assert.throws(() => resolveOpenCodeAiDecideConfig({ confidenceThreshold: -1 }));
    } finally {
      if (margin === undefined) delete process.env.AI_DECIDE_UNCERTAINTY_MARGIN;
      else process.env.AI_DECIDE_UNCERTAINTY_MARGIN = margin;
      if (confidence === undefined) delete process.env.AI_DECIDE_UNCERTAINTY_CONFIDENCE_THRESHOLD;
      else process.env.AI_DECIDE_UNCERTAINTY_CONFIDENCE_THRESHOLD = confidence;
    }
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
