import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  MODEL_GATEWAY_EVENT_VERSION,
  ModelGatewayEventSchema,
  type ModelGatewayEvent,
} from "../index.ts";

const envelope = {
  version: MODEL_GATEWAY_EVENT_VERSION,
  instanceId: "11111111-1111-4111-8111-111111111111",
  sequence: 1,
  timestamp: "2026-12-07T00:00:00.000Z",
} as const;

describe("model-gateway events", () => {
  it("exports the schema and inferred event union from the package root", () => {
    const event: ModelGatewayEvent = ModelGatewayEventSchema.parse({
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
      ModelGatewayEventSchema.parse({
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
        ModelGatewayEventSchema.parse({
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
      assert.doesNotThrow(() => ModelGatewayEventSchema.parse(event));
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
      ModelGatewayEventSchema.parse({
        ...common,
        type: "rate-limit.activated",
        effectiveRetryAfterMs: 60_000,
        retryAfterSource: "header",
      }).type,
      "rate-limit.activated",
    );
    assert.equal(
      ModelGatewayEventSchema.parse({
        ...common,
        type: "rate-limit.recovered",
        status: 200,
      }).type,
      "rate-limit.recovered",
    );
    assert.throws(() =>
      ModelGatewayEventSchema.parse({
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
    const parsed = ModelGatewayEventSchema.parse({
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
      assert.throws(() => ModelGatewayEventSchema.parse({ ...base, usage }));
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
      ModelGatewayEventSchema.parse({ ...event, finishReasons: ["private upstream reason"] }),
    );
    assert.throws(() => ModelGatewayEventSchema.parse({ ...event, content: "private" }));
    assert.throws(() =>
      ModelGatewayEventSchema.parse({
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
    assert.equal(ModelGatewayEventSchema.parse(terminal).type, "request.terminal");
    assert.throws(() => ModelGatewayEventSchema.parse({ ...terminal, durationMs: -1 }));
    assert.throws(() => ModelGatewayEventSchema.parse({ ...terminal, response: "private" }));
    assert.throws(() => ModelGatewayEventSchema.parse({ ...terminal, outcome: "success" }));
  });
});
