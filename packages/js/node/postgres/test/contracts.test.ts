import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  TopicMessageSchema,
  TopicPointerNotificationSchema,
  POINTER_VERSION,
} from "../src/contracts.ts";

describe("topic wire contracts", () => {
  const envelope = {
    id: "id",
    topic: "topic",
    type: "type",
    metadata: {},
    body: null,
    publishedAt: "publisher-time",
  };

  it("strips unknown envelope keys but preserves arbitrary serializable payloads", () => {
    const body = { nested: [null, "value", 1, true, { arbitrary: "field" }] };
    assert.deepEqual(TopicMessageSchema.parse({ ...envelope, body, extra: true }), {
      ...envelope,
      body,
    });
  });

  it("preserves the shared-core JSON round-trip rules", () => {
    for (const body of [
      undefined,
      new Date(),
      new Map(),
      Number.NaN,
      Number.POSITIVE_INFINITY,
      1n,
    ]) {
      assert.equal(TopicMessageSchema.safeParse({ ...envelope, body }).success, false);
    }
    assert.equal(TopicMessageSchema.safeParse({ ...envelope, metadata: [] }).success, false);
    const { body: _body, ...missing } = envelope;
    assert.equal(TopicMessageSchema.safeParse(missing).success, false);
  });

  it("validates versioned pointer routing with the same scope owner", () => {
    const pointer = {
      v: POINTER_VERSION,
      id: envelope.id,
      topic: envelope.topic,
      scope: "open",
      sequence: "1",
    };
    assert.equal(TopicPointerNotificationSchema.safeParse(pointer).success, true);
    assert.equal(
      TopicPointerNotificationSchema.safeParse({ ...pointer, v: POINTER_VERSION + 1 }).success,
      false,
    );
    assert.equal(
      TopicPointerNotificationSchema.safeParse({ ...pointer, sequence: 1 }).success,
      false,
    );
  });
});
