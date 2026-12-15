import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { AiDecideActivityTracker } from "../src/ai-decide-activity.ts";

describe("AiDecideActivityTracker", () => {
  it("counts calls, failures, and HTTP statuses in the rolling window", () => {
    let now = 120_000;
    const tracker = new AiDecideActivityTracker(5 * 60_000, () => now);

    tracker.record("model-a", 200);
    tracker.record("model-a", 429);
    tracker.record("model-a", 503);
    tracker.record("model-b", 200);

    assert.deepEqual(tracker.snapshot("model-a"), {
      windowSeconds: 300,
      calls: 3,
      failures: 2,
      httpStatusCounts: { "200": 1, "429": 1, "503": 1 },
      lastFailureAt: "1970-01-01T00:02:00.000Z",
      lastFailureSecondsAgo: 0,
      lastRateLimitAt: "1970-01-01T00:02:00.000Z",
      lastRateLimitSecondsAgo: 0,
    });
    assert.deepEqual(tracker.snapshot("model-b"), {
      windowSeconds: 300,
      calls: 1,
      failures: 0,
      httpStatusCounts: { "200": 1 },
    });

    now += 6 * 60_000;
    assert.equal(tracker.snapshot("model-a"), undefined);
    assert.equal(tracker.snapshot("model-b"), undefined);
  });

  it("combines profile copies once while preserving the newest failure timestamps", () => {
    const tracker = new AiDecideActivityTracker(60_000, () => 10_000);
    tracker.record("primary/a", 429, 1_000);
    tracker.record("secondary/a", 503, 3_000);
    tracker.record("secondary/a", 200, 4_000);
    const snapshot = tracker.snapshot(["primary/a", "secondary/a", "primary/a", "unknown"]);
    assert.deepEqual(snapshot, {
      windowSeconds: 60,
      calls: 3,
      failures: 2,
      httpStatusCounts: { "200": 1, "429": 1, "503": 1 },
      lastFailureAt: new Date(3_000).toISOString(),
      lastFailureSecondsAgo: 7,
      lastRateLimitAt: new Date(1_000).toISOString(),
      lastRateLimitSecondsAgo: 9,
    });
    assert.equal(tracker.snapshot([]), undefined);
  });

  it("rejects malformed model and status observations", () => {
    const tracker = new AiDecideActivityTracker();
    assert.throws(() => tracker.record("", 200), /model identifier/);
    assert.throws(() => tracker.record("model-a", 99), /HTTP status/);
    assert.throws(() => tracker.markUnavailable("", 100), /model identifier/);
    assert.throws(() => tracker.markUnavailable("model-a", 0), /positive finite/);
    assert.throws(() => tracker.markUnavailable("model-a", Infinity), /positive finite/);
  });

  it("expires exact-model cooldowns and clears them on a successful response", () => {
    let now = 1_000;
    const tracker = new AiDecideActivityTracker(60_000, () => now);
    tracker.markUnavailable("primary/model-a", 500);
    assert.equal(tracker.retryAfterMs("primary/model-a"), 500);
    assert.equal(tracker.retryAfterMs("secondary/model-a"), 0);
    assert.equal(tracker.retryAfterMs("primary/model-b"), 0);
    now += 200;
    tracker.markUnavailable("primary/model-a", 100);
    assert.equal(tracker.retryAfterMs("primary/model-a"), 300);
    now += 300;
    assert.equal(tracker.retryAfterMs("primary/model-a"), 0);
    tracker.markUnavailable("primary/model-a", 500);
    tracker.record("primary/model-a", 503);
    assert.equal(tracker.retryAfterMs("primary/model-a"), 500);
    tracker.record("primary/model-a", 200);
    assert.equal(tracker.retryAfterMs("primary/model-a"), 0);
  });

  it("replaces a long cooldown only when an upstream retry hint is applied explicitly", () => {
    const tracker = new AiDecideActivityTracker(60_000, () => 1_000);
    tracker.markUnavailable("primary/model-a", 5_000);
    tracker.markUnavailable("primary/model-a", 1_000);
    assert.equal(tracker.retryAfterMs("primary/model-a"), 5_000);
    tracker.markUnavailable("primary/model-a", 1_000, { replace: true });
    assert.equal(tracker.retryAfterMs("primary/model-a"), 1_000);
  });
});
