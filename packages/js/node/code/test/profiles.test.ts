import { describe, it } from "bun:test";
import assert from "node:assert/strict";

import type { AuthClient } from "@dbx-tools/auth";

import { createCodeProfilePool } from "../src/profiles.ts";

const MODEL = "system.ai.gpt-test";
const PATH = "/ai-gateway/mlflow/v1/responses";
const BODY = '{"model":"system.ai.gpt-test"}';

describe("OpenCode profile fallback pool", () => {
  it("stays out of the request path without fallback profiles", async () => {
    let created = 0;
    const primary = authClient("PRIMARY", "https://primary.example");
    const deps = dependencies(upstream({}), () => created++);

    assert.equal(await createCodeProfilePool({ primary }, deps), undefined);
    assert.equal(
      await createCodeProfilePool({ primary, fallbackProfiles: ["PRIMARY"] }, deps),
      undefined,
    );
    assert.equal(created, 0);
  });

  it("replays the same model request on the next profile after a 429", async () => {
    const calls = upstream({
      "primary.example": [rateLimit(30)],
      "second.example": [new Response("ok", { status: 200 })],
    });
    const pool = await createPool(calls);
    const statuses: number[] = [];

    const response = await pool.send(nativeRequest(), MODEL, (attempt) =>
      statuses.push(attempt.status),
    );

    assert.equal(response.status, 200);
    assert.equal(await response.text(), "ok");
    assert.deepEqual(calls.requests, [
      { host: "primary.example", authorization: "Bearer PRIMARY", body: BODY, path: PATH },
      { host: "second.example", authorization: "Bearer SECOND", body: BODY, path: PATH },
    ]);
    assert.deepEqual(statuses, [429, 200]);
  });

  it("cycles every configured profile in order", async () => {
    const calls = upstream({
      "primary.example": [rateLimit(30)],
      "second.example": [rateLimit(30)],
      "third.example": [new Response("third", { status: 200 })],
    });
    const pool = await createPool(calls, ["SECOND", "THIRD"]);

    const response = await pool.send(nativeRequest(), MODEL);

    assert.equal(await response.text(), "third");
    assert.deepEqual(
      calls.requests.map(({ host }) => host),
      ["primary.example", "second.example", "third.example"],
    );
  });

  it("skips a cooling profile on later requests", async () => {
    const calls = upstream({
      "primary.example": [rateLimit(30)],
      "second.example": [new Response("one"), new Response("two")],
    });
    const pool = await createPool(calls);

    await pool.send(nativeRequest(), MODEL);
    await pool.send(nativeRequest(), MODEL);

    assert.deepEqual(
      calls.requests.map(({ host }) => host),
      ["primary.example", "second.example", "second.example"],
    );
  });

  it("returns a real 429 with the earliest recovery when every profile is limited", async () => {
    const calls = upstream({
      "primary.example": [rateLimit(30)],
      "second.example": [rateLimit(12)],
    });
    const pool = await createPool(calls);

    const exhausted = await pool.send(nativeRequest(), MODEL);

    assert.equal(exhausted.status, 429);
    assert.equal(exhausted.headers.get("retry-after"), "12");
    assert.equal(calls.requests.length, 2);

    const cooling = await pool.send(nativeRequest(), MODEL);

    assert.equal(cooling.status, 429);
    assert.ok(Number(cooling.headers.get("retry-after")) >= 1);
    assert.equal(calls.requests.length, 2);
  });

  it("does not move other errors to another profile", async () => {
    const calls = upstream({
      "primary.example": [new Response("bad request", { status: 400 })],
      "second.example": [new Response("ok")],
    });
    const pool = await createPool(calls);

    const response = await pool.send(nativeRequest(), MODEL);

    assert.equal(response.status, 400);
    assert.deepEqual(
      calls.requests.map(({ host }) => host),
      ["primary.example"],
    );
  });

  it("aborts before sending and leaves every profile available", async () => {
    const calls = upstream({ "primary.example": [new Response("ok")] });
    const pool = await createPool(calls);
    const controller = new AbortController();
    controller.abort(new Error("cancelled"));

    await assert.rejects(pool.send(nativeRequest(controller.signal), MODEL), /cancelled/);
    assert.equal(calls.requests.length, 0);
    assert.equal((await pool.send(nativeRequest(), MODEL)).status, 200);
  });
});

async function createPool(calls: ReturnType<typeof upstream>, fallbackProfiles = ["SECOND"]) {
  const pool = await createCodeProfilePool(
    { primary: authClient("PRIMARY", "https://primary.example"), fallbackProfiles },
    dependencies(calls, () => {}),
  );
  if (!pool) throw new Error("Expected a profile pool.");
  return pool;
}

function dependencies(calls: ReturnType<typeof upstream>, onCreate: () => void) {
  return {
    createAuthClient: (async ({ profile }: { profile?: string }) => {
      onCreate();
      return authClient(profile!, `https://${profile!.toLowerCase()}.example`);
    }) as never,
    fetch: calls.fetch,
  };
}

function authClient(profile: string, host: string): AuthClient {
  return {
    profile,
    host,
    headers: async () => ({ authorization: `Bearer ${profile}` }),
  } as unknown as AuthClient;
}

function nativeRequest(signal?: AbortSignal): Request {
  return new Request(`https://primary.example${PATH}`, {
    method: "POST",
    headers: { authorization: "Bearer PRIMARY", "content-type": "application/json" },
    body: JSON.stringify({ model: MODEL }),
    ...(signal ? { signal } : {}),
  });
}

function rateLimit(seconds: number): Response {
  return new Response(JSON.stringify({ error: { message: "limited" } }), {
    status: 429,
    headers: { "retry-after": String(seconds) },
  });
}

function upstream(responses: Record<string, Response[]>) {
  const requests: Array<{
    host: string;
    authorization: string | null;
    body: string;
    path: string;
  }> = [];
  const queues = new Map(Object.entries(responses).map(([host, list]) => [host, [...list]]));
  return {
    requests,
    fetch: (async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      requests.push({
        host: url.host,
        authorization: new Headers(init?.headers).get("authorization"),
        body: new TextDecoder().decode(init?.body as ArrayBuffer),
        path: url.pathname,
      });
      const next = queues.get(url.host)?.shift();
      if (!next) throw new Error(`Unexpected request to ${url.host}`);
      return next;
    }) as typeof globalThis.fetch,
  };
}
