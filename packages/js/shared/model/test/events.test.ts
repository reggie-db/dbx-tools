import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { MODEL_EVENT_VERSION, ModelEventSchema, type ModelEvent } from "../index.ts";

const envelope = {
  version: MODEL_EVENT_VERSION,
  instanceId: "11111111-1111-4111-8111-111111111111",
  sequence: 1,
  timestamp: "2026-12-07T00:00:00.000Z",
} as const;

describe("model-gateway events", () => {
  it("exports the schema and inferred event union from the package root", () => {
    const event: ModelEvent = ModelEventSchema.parse({
      ...envelope,
      type: "request.started",
      requestId: "22222222-2222-4222-8222-222222222222",
      requestedModel: "gpt-sol",
      selectionSource: "explicit",
    });

    assert.equal(event.type, "request.started");
  });

  it("accepts allowlisted events and rejects content or identity fields", () => {
    assert.equal(
      ModelEventSchema.parse({
        ...envelope,
        type: "attempt.completed",
        requestId: "22222222-2222-4222-8222-222222222222",
        requestedModel: "gpt-sol",
        actualModel: "databricks-gpt-6-1-sol",
        profileIndex: 1,
        status: 429,
        attempt: 2,
        durationMs: 12,
      }).type,
      "attempt.completed",
    );
    for (const forbidden of ["prompt", "response", "profile", "workspace", "headers", "token"]) {
      assert.throws(() =>
        ModelEventSchema.parse({
          ...envelope,
          type: "snapshot",
          requests: 0,
          attempts: 0,
          statuses: {},
          [forbidden]: "private",
        }),
      );
    }
  });

  it("accepts sparse generation, attempt timing, cooldown wait, and bounded failure events", () => {
    const request = {
      ...envelope,
      requestId: "22222222-2222-4222-8222-222222222222",
      requestedModel: "gpt-sol",
    };
    for (const event of [
      {
        ...request,
        type: "request.first-output",
        selectionSource: "explicit",
        actualModel: "model-1",
        durationMs: 12,
        kind: "reasoning",
      },
      {
        ...request,
        type: "request.first-text",
        selectionSource: "explicit",
        actualModel: "model-1",
        durationMs: 18,
      },
      {
        ...request,
        type: "generation.finished",
        selectionSource: "explicit",
        actualModel: "model-1",
        durationMs: 40,
        finishReasons: ["tool-calls"],
      },
      { ...request, type: "attempt.started", actualModel: "model-1", profileIndex: 0, attempt: 1 },
      {
        ...request,
        type: "attempt.completed",
        actualModel: "model-1",
        profileIndex: 0,
        attempt: 1,
        durationMs: 7,
        errorCategory: "transport",
        failureStage: "upstream-headers",
      },
      {
        ...request,
        type: "cooldown.wait.started",
        actualModel: "model-1",
        profileIndex: 0,
        plannedWaitMs: 500,
      },
      {
        ...request,
        type: "cooldown.wait.ended",
        actualModel: "model-1",
        profileIndex: 0,
        plannedWaitMs: 500,
        durationMs: 501,
        outcome: "completed",
      },
    ] as const) {
      assert.doesNotThrow(() => ModelEventSchema.parse(event));
    }
  });

  it("separates rate-limit activation timing from observed recovery", () => {
    const common = {
      ...envelope,
      requestId: "22222222-2222-4222-8222-222222222222",
      requestedModel: "gpt-sol",
      actualModel: "databricks-gpt-6-1-sol",
      profileIndex: 0,
    };
    assert.equal(
      ModelEventSchema.parse({
        ...common,
        type: "rate-limit.activated",
        effectiveRetryAfterMs: 60_000,
        retryAfterSource: "header",
      }).type,
      "rate-limit.activated",
    );
    assert.equal(
      ModelEventSchema.parse({
        ...common,
        type: "rate-limit.recovered",
        status: 200,
      }).type,
      "rate-limit.recovered",
    );
    assert.throws(() =>
      ModelEventSchema.parse({
        ...common,
        type: "rate-limit.recovered",
        status: 200,
        effectiveRetryAfterMs: 0,
      }),
    );
  });

  it("accepts usage without content, treats missing counts as unknown, and rejects invalid counts", () => {
    const base = {
      ...envelope,
      type: "request.usage",
      requestId: "22222222-2222-4222-8222-222222222222",
      selectionSource: "explicit",
      requestedModel: "gpt-sol",
      actualModel: "databricks-gpt-6-1-sol",
      state: "partial",
      source: "upstream",
      reason: "aborted",
    };
    const parsed = ModelEventSchema.parse({
      ...base,
      usage: { inputTokens: 5 },
    });
    assert.equal(parsed.type, "request.usage");
    if (parsed.type === "request.usage") assert.deepEqual(parsed.usage, { inputTokens: 5 });
    for (const usage of [
      { inputTokens: -1 },
      { outputTokens: 0.5 },
      { cacheReadTokens: -1 },
      { reasoningTokens: "3" },
      { prompt: "private" },
    ]) {
      assert.throws(() => ModelEventSchema.parse({ ...base, usage }));
    }
  });

  it("rejects raw finish reasons, unknown failure categories, and content on sparse events", () => {
    const event = {
      ...envelope,
      type: "generation.finished",
      requestId: "22222222-2222-4222-8222-222222222222",
      selectionSource: "explicit",
      durationMs: 1,
      finishReasons: ["stop"],
    };
    assert.throws(() =>
      ModelEventSchema.parse({ ...event, finishReasons: ["private upstream reason"] }),
    );
    assert.throws(() => ModelEventSchema.parse({ ...event, content: "private" }));
    assert.throws(() =>
      ModelEventSchema.parse({
        ...envelope,
        type: "request.terminal",
        requestId: event.requestId,
        selectionSource: "explicit",
        durationMs: 1,
        outcome: "error",
        status: 500,
        errorCategory: "PrivateCustomError",
      }),
    );
  });

  it("accepts terminal HTTP latency with an explicit outcome and rejects content or negative timing", () => {
    const terminal = {
      ...envelope,
      type: "request.terminal",
      requestId: "22222222-2222-4222-8222-222222222222",
      selectionSource: "automatic",
      durationMs: 12.5,
      outcome: "completed",
      status: 200,
    };
    assert.equal(ModelEventSchema.parse(terminal).type, "request.terminal");
    assert.throws(() => ModelEventSchema.parse({ ...terminal, durationMs: -1 }));
    assert.throws(() => ModelEventSchema.parse({ ...terminal, response: "private" }));
    assert.throws(() => ModelEventSchema.parse({ ...terminal, outcome: "success" }));
  });
});
