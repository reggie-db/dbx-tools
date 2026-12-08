import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ModelGatewayEventSchema } from "../src/events.ts";

const envelope = {
  version: 1,
  instanceId: "11111111-1111-4111-8111-111111111111",
  sequence: 1,
  timestamp: "2026-12-07T00:00:00.000Z",
} as const;

describe("model-gateway events", () => {
  it("accepts allowlisted events and rejects content or identity fields", () => {
    assert.equal(
      ModelGatewayEventSchema.parse({
        ...envelope,
        type: "attempt.completed",
        requestId: "22222222-2222-4222-8222-222222222222",
        model: "databricks-gpt",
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
});
