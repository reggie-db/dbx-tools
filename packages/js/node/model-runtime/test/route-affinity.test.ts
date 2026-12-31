import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { z } from "zod";

import {
  RouteRecordCache,
  type GatewayIdentity,
  routingSession,
  type RouteStore,
} from "../src/route-affinity.ts";

const ValueSchema = z.object({ name: z.string() }).strict();
function caller(identity: string, host = "https://workspace.example.com"): GatewayIdentity {
  return {
    client: {
      getHost: () => host,
      authenticate: () => assert.fail("Cache identity must not read a token"),
    },
    identity,
  };
}
const client = caller("owner");

function cache(options: {
  now: () => number;
  ttlMs?: number;
  maxEntries?: number;
  shared?: boolean;
  store?: RouteStore;
}) {
  return new RouteRecordCache({
    namespace: "test-route",
    version: 1,
    schema: ValueSchema,
    ttlMs: options.ttlMs ?? 1_000,
    shared: options.shared ?? false,
    now: options.now,
    ...(options.maxEntries !== undefined ? { maxEntries: options.maxEntries } : {}),
    ...(options.store ? { store: options.store } : {}),
  });
}

describe("RouteRecordCache", () => {
  it("expires idle records unless a rewrite renews them", async () => {
    let now = 0;
    const records = cache({ now: () => now });
    await records.set("renewed", client, { name: "a" }, 1_000);
    await records.set("idle", client, { name: "b" }, 1_000);
    now = 800;
    await records.set("renewed", client, { name: "a" }, 1_000);
    now = 1_500;
    assert.deepEqual(await records.get("renewed", client), { name: "a" });
    assert.equal(await records.get("idle", client), undefined);
    records.dispose();
  });

  it("evicts least recently used records beyond maxEntries", async () => {
    const records = cache({ now: () => 0, ttlMs: 60_000, maxEntries: 2 });
    await records.set("a", client, { name: "a" }, 60_000);
    await records.set("b", client, { name: "b" }, 60_000);
    assert.deepEqual(await records.get("a", client), { name: "a" });
    await records.set("c", client, { name: "c" }, 60_000);
    assert.equal(await records.get("b", client), undefined);
    assert.deepEqual(await records.get("a", client), { name: "a" });
    records.dispose();
  });

  it("writes through only when the record type allows the shared level", async () => {
    const writes: string[] = [];
    const store: RouteStore = {
      get: () => Promise.resolve(undefined),
      set: (key) => {
        writes.push(key);
        return Promise.resolve();
      },
    };
    const memoryOnly = cache({ now: () => 0, shared: false, store });
    await memoryOnly.set("decision", client, { name: "d" }, 1_000);
    assert.deepEqual(writes, []);
    const shared = cache({ now: () => 0, shared: true, store });
    await shared.set("session", client, { name: "s" }, 1_000);
    assert.equal(writes.length, 1);
    memoryOnly.dispose();
    shared.dispose();
  });

  it("keys both stores by trusted workspace identity, never by the bearer token", async () => {
    const values = new Map<string, unknown>();
    const store: RouteStore = {
      get: async (key) => values.get(key),
      set: async (key, value) => {
        values.set(key, value);
      },
    };
    const first = cache({ now: () => 0, shared: true, store });
    const second = cache({ now: () => 0, shared: true, store });
    await first.set("session", client, { name: "owner" }, 1_000);
    for (const records of [first, second]) {
      assert.deepEqual(await records.get("session", caller("owner")), { name: "owner" });
      assert.equal(await records.get("session", caller("other")), undefined);
      assert.equal(
        await records.get("session", caller("owner", "https://other.example.com")),
        undefined,
      );
      await assert.rejects(records.get("session", caller(" ")), /identity/);
      records.dispose();
    }
  });
});

describe("routingSession", () => {
  const messages = { messages: [{ role: "user", content: "Plan the migration." }] };

  it("prefers the dbx-tools session header over other client identifiers", async () => {
    const session = await routingSession(
      "openai-chat",
      messages,
      new Headers({
        "x-dbx-tools-session-id": "explicit",
        "x-claude-code-session-id": "claude",
        "x-mastra-thread-id": "thread",
      }),
    );
    assert.equal(session.key, "explicit");
    assert.equal(session.addressable, true);
  });

  it("reads Codex turn metadata, then Mastra threads, then body identifiers", async () => {
    const codex = await routingSession(
      "openai-chat",
      messages,
      new Headers({ "x-codex-turn-metadata": JSON.stringify({ session_id: "codex-1" }) }),
    );
    assert.equal(codex.key, "codex-1");
    const mastra = await routingSession(
      "openai-chat",
      messages,
      new Headers({ "x-mastra-thread-id": "thread-1" }),
    );
    assert.equal(mastra.key, "thread-1");
    const responses = await routingSession(
      "openai-responses",
      { input: messages.messages, prompt_cache_key: "cache-1" },
      new Headers(),
    );
    assert.equal(responses.key, "cache-1");
    const anthropic = await routingSession(
      "anthropic-messages",
      { messages: messages.messages, metadata: { user_id: "user-1" } },
      new Headers({ "x-claude-code-agent-id": "agent-1" }),
    );
    assert.equal(anthropic.key, "user-1");
    assert.equal(anthropic.agent, "agent-1");
  });

  it("treats a thread id equal to the session id as the lead", async () => {
    const lead = await routingSession(
      "openai-chat",
      messages,
      new Headers({ "session-id": "s1", "thread-id": "s1" }),
    );
    assert.equal(lead.key, "s1");
    assert.equal(lead.agent, undefined);
    const subagent = await routingSession(
      "openai-chat",
      messages,
      new Headers({ "session-id": "s1", "thread-id": " t2 " }),
    );
    assert.equal(subagent.agent, "t2");
  });

  it("reads a Codex guardian review as a subagent of the lead session", async () => {
    // Headers sent by Codex 0.175.0 auto-review: the lead's session, a thread of its own.
    const review = await routingSession(
      "openai-chat",
      messages,
      new Headers({
        "session-id": "lead",
        "thread-id": "review",
        "x-openai-subagent": "guardian",
        "x-codex-parent-thread-id": "lead",
      }),
    );
    assert.equal(review.key, "lead");
    assert.equal(review.agent, "review");
  });

  it("falls back to a non-addressable prompt hash that never contains prompt text", async () => {
    const session = await routingSession("openai-chat", messages, new Headers());
    assert.equal(session.addressable, false);
    assert.match(session.key, /^hash:[0-9a-f]{64}$/);
    assert.equal(session.key.includes("Plan the migration"), false);
  });

  it("derives a stable turn hash that changes with the latest user message", async () => {
    const first = await routingSession("openai-chat", messages, new Headers());
    const again = await routingSession("openai-chat", messages, new Headers());
    const next = await routingSession(
      "openai-chat",
      { messages: [...messages.messages, { role: "user", content: "Now implement it." }] },
      new Headers(),
    );
    assert.equal(first.turn, again.turn);
    assert.notEqual(first.turn, next.turn);
    assert.equal(first.turn.includes("Plan the migration"), false);
  });
});
