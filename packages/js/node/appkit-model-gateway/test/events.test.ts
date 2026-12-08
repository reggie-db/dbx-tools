import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MODEL_GATEWAY_EVENT_VERSION,
  ModelGatewayEventSchema,
  type ModelGatewayEvent,
} from "@dbx-tools/shared-model-gateway";

import { ModelGatewayEvents } from "../src/events.ts";

const REQUEST_ID = "22222222-2222-4222-8222-222222222222";

describe("ModelGatewayEvents", () => {
  it("dispatches subscribers later and keeps counters without subscribers", () => {
    const jobs: (() => void)[] = [];
    const events = new ModelGatewayEvents(true, (job) => jobs.push(job));
    events.recordRequest();
    events.recordAttempt(429);
    events.publish({
      type: "request.started",
      requestId: REQUEST_ID,
      requestedModel: "not-allocated-for-a-listener",
      selectionSource: "explicit",
    });

    const received: ModelGatewayEvent[] = [];
    events.subscribe((event) => received.push(event));

    assert.deepEqual(received, []);
    assert.equal(jobs.length, 1);
    jobs.shift()?.();
    assert.deepEqual(received, [
      {
        type: "snapshot",
        version: MODEL_GATEWAY_EVENT_VERSION,
        instanceId: received[0]?.instanceId,
        sequence: 1,
        timestamp: received[0]?.timestamp,
        requests: 1,
        attempts: 1,
        statuses: { "429": 1 },
      },
    ]);
    assert.deepEqual(
      received.map((event) => ModelGatewayEventSchema.parse(event)),
      received,
    );
  });

  it("replaces a full subscriber queue with one gap and disconnects it", () => {
    const jobs: (() => void)[] = [];
    const received: ModelGatewayEvent[] = [];
    const events = new ModelGatewayEvents(true, (job) => jobs.push(job));
    events.subscribe((event) => received.push(event));
    jobs.shift()?.();

    for (let attempt = 1; attempt <= 33; attempt += 1) {
      events.publish({
        type: "attempt.completed",
        requestId: REQUEST_ID,
        requestedModel: "gpt-sol",
        actualModel: "databricks-gpt",
        profileIndex: 0,
        status: 429,
        attempt,
        durationMs: 1,
      });
    }

    assert.equal(jobs.length, 1);
    jobs.shift()?.();
    assert.equal(received.length, 2);
    assert.equal(received[1]?.type, "gap");
    if (received[1]?.type === "gap") assert.equal(received[1].dropped, 33);
    for (const event of received) ModelGatewayEventSchema.parse(event);

    events.publish({
      type: "request.completed",
      requestId: REQUEST_ID,
      requestedModel: "gpt-sol",
      actualModel: "databricks-gpt",
      selectionSource: "explicit",
      status: 429,
      outcome: "error",
      durationMs: 1,
    });
    assert.equal(jobs.length, 0);
  });

  it("isolates throwing listeners and clears queued delivery on close", () => {
    const jobs: (() => void)[] = [];
    const events = new ModelGatewayEvents(true, (job) => jobs.push(job));
    let calls = 0;
    events.subscribe(() => {
      calls += 1;
      throw new Error("subscriber failed");
    });
    jobs.shift()?.();

    events.publish({
      type: "request.started",
      requestId: REQUEST_ID,
      requestedModel: "gpt-sol",
      selectionSource: "explicit",
    });
    assert.equal(calls, 1);
    assert.equal(jobs.length, 0);

    events.subscribe(() => {
      calls += 1;
    });
    events.close();
    jobs.shift()?.();
    assert.equal(calls, 1);
  });

  it("allows only one in-flight promise per subscriber", async () => {
    const jobs: (() => void)[] = [];
    const events = new ModelGatewayEvents(true, (job) => jobs.push(job));
    let release: (() => void) | undefined;
    let calls = 0;
    events.subscribe(() => {
      calls += 1;
      if (calls === 1) {
        return new Promise<void>((resolve) => {
          release = resolve;
        });
      }
    });

    jobs.shift()?.();
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      events.publish({
        type: "attempt.completed",
        requestId: REQUEST_ID,
        requestedModel: "gpt-sol",
        actualModel: "databricks-gpt",
        profileIndex: 0,
        status: 429,
        attempt,
        durationMs: 1,
      });
    }

    assert.equal(calls, 1);
    assert.equal(jobs.length, 0);
    release?.();
    await Promise.resolve();
    assert.equal(jobs.length, 1);

    jobs.shift()?.();
    assert.equal(calls, 2);
    assert.equal(jobs.length, 1);
    jobs.shift()?.();
    assert.equal(calls, 3);
  });

  it("does no scheduling while disabled", () => {
    const jobs: (() => void)[] = [];
    const events = new ModelGatewayEvents(false, (job) => jobs.push(job));
    events.recordRequest();
    events.recordAttempt(429);
    events.subscribe(() => {
      throw new Error("disabled subscribers must not run");
    });
    events.publish({
      type: "request.started",
      requestId: REQUEST_ID,
      requestedModel: "gpt-sol",
      selectionSource: "explicit",
    });
    assert.equal(events.hasSubscribers, false);
    assert.deepEqual(jobs, []);
  });
});
