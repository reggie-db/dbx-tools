import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { channel } from "node:diagnostics_channel";
import { describe, it } from "node:test";
import { MODEL_EVENT_VERSION, ModelEventSchema, type ModelEvent } from "@dbx-tools/shared-model";
import type { SessionHttpRequest } from "@opencode/plugin/promise/session";
import { OpenCodeEvents } from "../src/_events.ts";

function request(kind: SessionHttpRequest["kind"] = "primary") {
  return {
    kind,
    sessionID: "private-session",
    request: new Request("https://private-workspace.invalid/responses", {
      method: "POST",
      headers: { authorization: "private-token" },
      body: "private-prompt",
    }),
  } as SessionHttpRequest;
}

function monitor(phase: "inference" | "routing", until: (event: ModelEvent) => boolean) {
  const received: ModelEvent[] = [];
  const previous: unknown[] = [];
  const finished = Promise.withResolvers<void>();
  const source = channel(`dbx-tools:opencode:${phase}:v${MODEL_EVENT_VERSION}`);
  const listener = (value: unknown) => {
    const record = value as { event: unknown; previous?: unknown };
    const parsed = ModelEventSchema.safeParse(record.event);
    if (!parsed.success) return finished.reject(parsed.error);
    received.push(parsed.data);
    if (record.previous) previous.push(record.previous);
    if (until(parsed.data)) finished.resolve();
  };
  source.subscribe(listener);
  return { received, previous, done: finished.promise, close: () => source.unsubscribe(listener) };
}

describe("native model telemetry", () => {
  it("observes retries and switches without counting local cooldowns or reader cleanup", async () => {
    const feed = monitor("inference", (event) => event.type === "request.terminal");
    const events = new OpenCodeEvents();
    try {
      const first = request();
      events.select(first.sessionID, "frontier");
      events.start(first, "a", 0);
      events.allow(first.sessionID, true);
      events.response({ ...first, response: new Response(null, { status: 429 }) });
      const skipped = request();
      events.start(skipped, "not-sent", 2);
      events.allow(skipped.sessionID, false);
      events.response({ ...skipped, response: new Response(null, { status: 429 }) });
      const retry = request();
      events.allow(retry.sessionID, true);
      events.start(retry, "b", 1);
      const raw =
        'data: {"type":"response.completed","response":{"usage":{"input_tokens":8,"output_tokens":2},"text":"private-answer"}}\n\n';
      const reply = {
        ...retry,
        response: new Response(raw, { headers: { "content-type": "text/event-stream" } }),
      };
      events.response(reply);
      const reader = reply.response.body!.getReader();
      assert.equal(new TextDecoder().decode((await reader.read()).value), raw);
      await reader.cancel();
      events.clear(first.sessionID);
      await feed.done;
      const attempts = feed.received.filter((e) => e.type === "attempt.completed");
      assert.deepEqual(
        attempts.map((e) => [e.requestedModel, e.actualModel, e.attempt, e.status]),
        [
          ["frontier", "a", 1, 429],
          ["frontier", "b", 2, 200],
        ],
      );
      assert.equal(attempts[0]!.requestId, attempts[1]!.requestId);
      assert.deepEqual(feed.previous, [{ actualModel: "a", profileIndex: 0 }]);
      assert.deepEqual(
        feed.received
          .filter((e) => e.type === "request.usage")
          .map((e) => [e.state, e.usage.totalTokens]),
        [["complete", 10]],
      );
      assert.deepEqual(
        feed.received.filter((e) => e.type === "request.terminal").map((e) => e.outcome),
        ["completed"],
      );
      assert.doesNotMatch(JSON.stringify(feed), /private-|not-sent/);
    } finally {
      events.close();
      feed.close();
    }
  });

  it("separates tool steps, ignores auxiliary calls for swaps, and ends interrupted requests", async () => {
    const feed = monitor(
      "inference",
      (event) => event.type === "request.terminal" && event.status === 499,
    );
    const events = new OpenCodeEvents();
    try {
      for (const [kind, model] of [
        ["primary", "a"],
        ["title", "other"],
        ["primary", "b"],
      ] as const) {
        const event = request(kind);
        events.start(event, model, 0);
        const reply = {
          ...event,
          response: Response.json({ usage: { input_tokens: 1, output_tokens: 2 } }),
        };
        events.response(reply);
        await reply.response.text();
      }
      const last = request();
      events.start(last, "b", 0);
      events.clear(last.sessionID, true);
      events.clear(last.sessionID, true);
      await feed.done;
      assert.deepEqual(feed.previous, [{ actualModel: "a", profileIndex: 0 }]);
      const completed = feed.received.filter((e) => e.type === "request.completed");
      assert.equal(new Set(completed.map((e) => e.requestId)).size, 4);
      assert.deepEqual(
        completed.map((e) => e.status),
        [200, 200, 200, 499],
      );
    } finally {
      events.close();
      feed.close();
    }
  });

  it("keeps routing failures out of inference and redacts transport details", async () => {
    const feed = monitor("routing", (e) => e.type === "attempt.completed" && e.attempt === 2);
    const events = new OpenCodeEvents();
    try {
      const id = randomUUID();
      events.decision(id, "frontier", 1, 0)?.(undefined, new Error("private-transport"));
      events.decision(id, "frontier", 2, 1)?.();
      await feed.done;
      assert.deepEqual(
        feed.received
          .filter((e) => e.type === "attempt.completed")
          .map((e) => [e.errorCategory, e.profileIndex]),
        [
          ["transport", 0],
          [undefined, 1],
        ],
      );
      assert.doesNotMatch(JSON.stringify(feed), /private-/);
    } finally {
      events.close();
      feed.close();
    }
  });
});
