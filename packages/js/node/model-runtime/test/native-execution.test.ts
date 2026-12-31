import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  MODEL_GATEWAY_DEFAULTS,
  resolveRateLimitCooldownPolicy,
  type ModelTarget,
} from "@dbx-tools/shared-model-gateway";

import {
  FailoverExecutor,
  type FailoverObserver,
  type FailoverSettings,
  type RoutePlan,
} from "../src/failover.ts";
import {
  createNativeImageModels,
  NativeRoute,
  type NativeRouteOptions,
} from "../src/native-execution.ts";
import { ProfileFallback, type ModelGatewayProfile } from "../src/profile-fallback.ts";
import { upstreamResponse } from "./fixtures/upstream.ts";

const WORKSPACE = "https://native.example.com";
const PROMPT = {
  prompt: [{ role: "user" as const, content: [{ type: "text" as const, text: "Hello" }] }],
};

/** Each model answers with its queued responses, then with a normal reply. */
let script: Map<string, Array<() => Response>>;
let sent: string[];
let originalFetch: typeof globalThis.fetch;

beforeEach(() => {
  script = new Map();
  sent = [];
  originalFetch = globalThis.fetch;
  globalThis.fetch = Object.assign(async (input: string | URL | Request, init?: RequestInit) => {
    const call = new Request(input as string, init);
    const body = (await call.json()) as { model?: string };
    const image = /models\/([^:]+):generateContent/.exec(call.url)?.[1];
    const model = body.model ?? decodeURIComponent(image ?? "");
    sent.push(model);
    const queued = script.get(model)?.shift();
    if (queued) return queued();
    return image
      ? Response.json({
          candidates: [
            { content: { parts: [{ inlineData: { mimeType: "image/png", data: "AA==" } }] } },
          ],
        })
      : upstreamResponse("chat", { text: "hello" });
  }, originalFetch);
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("NativeRoute", () => {
  it("waits out a short limit on a single named model before the stream is handed off", async () => {
    const { create, waits } = setup();
    const route = await create(plan("explicit", "a"));
    assert.equal(route.current.model.modelId, "a");
    queue("a", () => limited(2));
    assert.equal(await ask(route), "hello");
    assert.deepEqual(sent, ["a", "a"]);
    assert.deepEqual(waits, [2_000]);
  });

  it("never advances past a single named model", async () => {
    const { create } = setup();
    const route = await create(plan("explicit", "a"));
    queue("a", () => down());
    await assert.rejects(ask(route), { statusCode: 503 });
    assert.equal(await route.advance(), false);
    assert.equal((await route.prepare()).model.modelId, "a");
  });

  it("moves on at once when a limit has no hint and another model is free", async () => {
    const { create, waits } = setup();
    const route = await create(plan("chain", "a", "b"));
    queue("a", () => limited());
    await assert.rejects(ask(route), { statusCode: 429 });
    assert.equal(await route.advance(), true);
    assert.equal(route.current.model.modelId, "b");
    assert.equal(await ask(route), "hello");
    assert.deepEqual(sent, ["a", "b"]);
    assert.deepEqual(waits, []);
  });

  it("leaves a cooling model at the start of a later step, and starts new runs elsewhere", async () => {
    const { create } = setup();
    const first = await create(plan("chain", "a", "b"));
    const other = await create(plan("chain", "a", "b"));
    assert.equal(other.current.model.modelId, "a");
    queue("a", () => limited(120));
    await assert.rejects(ask(first));
    // Another run already chose "a"; its next step sees the shared cooldown.
    assert.equal((await other.prepare()).model.modelId, "b");
    assert.equal((await create(plan("chain", "a", "b"))).current.model.modelId, "b");
    assert.deepEqual(sent, ["a"]);
  });

  it("shares availability cooldowns between runs and stays put once they end", async () => {
    const { create, advanceClock } = setup();
    const route = await create(plan("chain", "a", "b"));
    queue("a", () => down());
    await assert.rejects(ask(route));
    assert.equal((await create(plan("chain", "a", "b"))).current.model.modelId, "b");
    assert.equal(await route.advance(), true);
    assert.equal(await ask(route), "hello");
    advanceClock(MODEL_GATEWAY_DEFAULTS.failureCooldownMs);
    // Returning to "a" would discard the prompt cache built on "b".
    assert.equal((await route.prepare()).model.modelId, "b");
    assert.equal((await create(plan("chain", "a", "b"))).current.model.modelId, "a");
  });

  it("does not move after a stream was handed off", async () => {
    const { create } = setup();
    const route = await create(plan("chain", "a", "b"));
    const { stream } = await route.current.model.doStream(PROMPT);
    await stream.cancel();
    assert.equal(await route.advance(), false);
    assert.equal(route.current.model.modelId, "a");
  });

  it("leaves credential failures to the caller", async () => {
    const { create } = setup();
    const route = await create(plan("chain", "a", "b"));
    queue("a", () => new Response("Invalid Token", { status: 403 }));
    await assert.rejects(ask(route), { statusCode: 403 });
    assert.equal(await route.advance(), false);
    assert.deepEqual(sent, ["a"]);
  });

  it("asks AI Decide for another model when its choices are used up", async () => {
    const { create } = setup();
    const excluded: string[][] = [];
    const route = await create({
      ...plan("ai-decide", "a"),
      replan: async (failed) => {
        excluded.push([...failed]);
        return plan("ai-decide", "b");
      },
    });
    queue("a", () => down());
    await assert.rejects(ask(route));
    assert.equal(await route.advance(), true);
    assert.equal(route.current.model.modelId, "b");
    assert.deepEqual(excluded, [["a"]]);
  });

  it("stops moving at the retry limit and after every model failed", async () => {
    const limitedMoves = setup({ retryMax: 1 });
    const route = await limitedMoves.create(plan("chain", "a", "b", "c"));
    for (const id of ["a", "b", "c"]) queue(id, () => down());
    await assert.rejects(ask(route));
    assert.equal(await route.advance(), true);
    await assert.rejects(ask(route));
    assert.equal(await route.advance(), false);
    assert.deepEqual(sent, ["a", "b"]);
  });

  it("starts a continued run on the model it already uses", async () => {
    const { create } = setup();
    const route = await create(plan("chain", "a", "b"), { startWith: "b" });
    assert.equal(route.current.model.modelId, "b");
    assert.equal(route.current.index, 1);
  });

  it("reports upstream outcomes and the settled candidate", async () => {
    const outcomes: string[] = [];
    const settled: string[] = [];
    const observer: FailoverObserver = {
      outcome: ({ id }, status) => outcomes.push(`${id}:${status}`),
    };
    const { create } = setup();
    const route = await create(
      {
        ...plan("chain", "a", "b"),
        settled: ({ target: { id } }, index) => void settled.push(`${id}:${index}`),
      },
      { observer },
    );
    queue("a", () => down());
    await assert.rejects(ask(route));
    await route.advance();
    await ask(route);
    assert.deepEqual(outcomes, ["a:503", "b:200"]);
    assert.deepEqual(settled, ["b:1"]);
  });

  it("fails over inside one call for a fresh single-turn request", async () => {
    const { create, waits } = setup();
    const model = (await create(plan("chain", "a", "b"))).callModel();
    queue("a", () => limited());
    const { stream } = await model.doStream(PROMPT);
    await Array.fromAsync(stream);
    assert.deepEqual(sent, ["a", "b"]);
    assert.deepEqual(waits, []);
    assert.deepEqual(await model.supportedUrls, {});
  });
});

describe("createNativeImageModels", () => {
  it("sends the workspace credential only to the workspace", async () => {
    const authorized: Array<[string, string | null]> = [];
    const reply = globalThis.fetch;
    globalThis.fetch = Object.assign(async (input: string | URL | Request, init?: RequestInit) => {
      const call = new Request(input as string, init);
      authorized.push([new URL(call.url).origin, call.headers.get("authorization")]);
      return call.method === "GET"
        ? new Response(new Uint8Array([137, 80, 78, 71]), {
            headers: { "content-type": "image/png" },
          })
        : reply(call);
    }, originalFetch);
    const { shared } = setup();
    const [model] = await createNativeImageModels({ ...shared, targets: [target("image-a")] });
    await model!.doGenerate({
      ...IMAGE,
      files: [{ type: "url", url: "https://images.example.com/logo.png" }],
    });
    for (const [origin, authorization] of authorized) {
      assert.equal(authorization, origin === WORKSPACE ? "Bearer token" : null, origin);
    }
    assert.ok(authorized.some(([origin]) => origin === WORKSPACE));
  });

  it("shares cooldowns and offers cooling models last", async () => {
    const { shared } = setup();
    const targets = [target("image-a"), target("image-b")];
    const [first] = await createNativeImageModels({ ...shared, targets });
    queue("image-a", () => limited());
    await assert.rejects(async () => first!.doGenerate(IMAGE), { statusCode: 429 });
    const ordered = await createNativeImageModels({ ...shared, targets });
    assert.deepEqual(
      ordered.map(({ modelId }) => modelId),
      ["image-b", "image-a"],
    );
    assert.deepEqual((await ordered[0]!.doGenerate(IMAGE)).images, ["AA=="]);
    assert.deepEqual(sent, ["image-a", "image-b"]);
  });
});

const IMAGE = {
  prompt: "A cat",
  n: 1,
  size: undefined,
  aspectRatio: undefined,
  seed: undefined,
  files: undefined,
  mask: undefined,
  providerOptions: {},
} as const;

async function ask(route: NativeRoute): Promise<string> {
  const { model } = await route.prepare();
  const { stream } = await model.doStream(PROMPT);
  const parts = await Array.fromAsync(stream);
  return parts.map((part) => (part.type === "text-delta" ? part.delta : "")).join("");
}

function setup(overrides: Partial<FailoverSettings> = {}) {
  let now = 1_000_000;
  const waits: number[] = [];
  const clock = () => now;
  const sleep = async (ms: number) => {
    waits.push(ms);
    now += ms;
  };
  const settings = { ...MODEL_GATEWAY_DEFAULTS, ...overrides };
  const profiles: ModelGatewayProfile[] = [
    {
      workspace: WORKSPACE,
      profile: "PRIMARY",
      identity: "caller",
      client: {
        getHost: async () => WORKSPACE,
        authenticate: async (headers: Headers) => {
          headers.set("authorization", "Bearer token");
        },
      },
    },
  ];
  const profileFallback = new ProfileFallback<ModelGatewayProfile>(profiles, {
    now: clock,
    sleep,
    monotonicNow: clock,
  });
  const executor = new FailoverExecutor(settings, profileFallback, {
    now: clock,
    sleep,
    cooldownPolicy: (model, query, { profile }) =>
      resolveRateLimitCooldownPolicy(MODEL_GATEWAY_DEFAULTS, model, query, profile),
  });
  const shared = { profiles, executor, profileFallback };
  return {
    shared,
    waits,
    advanceClock: (ms: number) => {
      now += ms;
    },
    create: (routePlan: RoutePlan, extra: Partial<NativeRouteOptions> = {}) =>
      NativeRoute.create({ ...shared, settings, plan: routePlan, ...extra }),
  };
}

function plan(strategy: RoutePlan["strategy"], ...ids: string[]): RoutePlan {
  return { strategy, candidates: ids.map((id) => ({ target: target(id) })) };
}

function queue(model: string, response: () => Response): void {
  script.set(model, [...(script.get(model) ?? []), response]);
}

function limited(seconds?: number): Response {
  return Response.json(
    { message: "rate limited" },
    { status: 429, ...(seconds ? { headers: { "retry-after": String(seconds) } } : {}) },
  );
}

const down = () => new Response("down", { status: 503 });

function target(id: string): ModelTarget {
  return {
    id,
    aliases: [id],
    displayName: id,
    endpoint: { name: id, task: "llm/v1/chat", modelSource: "foundation" },
    capabilities: {
      responses: false,
      openResponses: false,
      chat: true,
      anthropic: false,
      embeddings: false,
      aiGatewayCodex: false,
      tools: true,
      reasoning: false,
      streaming: true,
      parallelTools: true,
      customTools: false,
      structuredOutput: true,
      webSearch: false,
      imageInput: false,
      applyPatch: false,
    },
    reasoningEfforts: [],
  };
}
