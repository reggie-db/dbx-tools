import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ModelGatewayEventSchema, type ModelGatewayEvent } from "../index.ts";

const envelope = {
  version: 2,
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
});
