import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  MODEL_GATEWAY_DEFAULTS,
  resolveRateLimitCooldownPolicy,
  type ModelTarget,
} from "@dbx-tools/shared-model-gateway";

import {
  FailoverExecutor,
  FailoverExhaustedError,
  finishRouteResponse,
  type FailoverObserver,
  type FailoverSettings,
  type RoutePlan,
} from "../src/failover.ts";
import { ProfileFallback, type ModelGatewayProfile } from "../src/profile-fallback.ts";
import { createNativeLanguageModel } from "../src/native-execution.ts";
import { requestedFeatures } from "../src/router.ts";
import { decodeGatewayRequest } from "@dbx-tools/model-transport";
import { scriptedUpstream, upstreamResponse } from "./fixtures/upstream.ts";

const WORKSPACE = "https://failover.example.com";

/** Scripted upstream: each model answers with its queued responses, then 200. */
let script: Map<string, Array<() => Response>>;
let sent: string[];
let originalFetch: typeof globalThis.fetch;

beforeEach(() => {
  script = new Map();
  sent = [];
  originalFetch = globalThis.fetch;
  globalThis.fetch = Object.assign(async (_input: string | URL | Request, init?: RequestInit) => {
    const { model } = JSON.parse(String(init?.body)) as { model: string };
    sent.push(model);
    return script.get(model)?.shift()?.() ?? Response.json({ id: "ok", object: "response" });
  }, originalFetch);
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("FailoverExecutor", () => {
  it("uses the concrete native provider directly and retries a rate limit before stream handoff", async () => {
    const profiles = [testProfile()];
    const { executor, profileFallback, waits } = setup({}, profiles);
    const chat = target("custom-chat");
    const model = await createNativeLanguageModel({
      plan: {
        strategy: "explicit",
        candidates: [
          { target: { ...chat, capabilities: { ...chat.capabilities, responses: false } } },
        ],
      },
      profiles,
      executor,
      profileFallback,
    });
    assert.equal(model.modelId, "custom-chat");
    queue("custom-chat", () => limited(2));
    queue("custom-chat", () => upstreamResponse("chat", { text: "hello" }));
    const { stream } = await model.doStream({
      prompt: [{ role: "user", content: [{ type: "text", text: "Hello" }] }],
    });
    const parts = await Array.fromAsync(stream);
    assert.ok(parts.some((part) => part.type === "text-delta" && part.delta === "hello"));
    assert.deepEqual(sent, ["custom-chat", "custom-chat"]);
    assert.deepEqual(waits, [2_000]);
  });

  it("runs native attempts under the bounded policy and preserves a handed-off stream", async () => {
    const { executor, request } = setup();
    let attempts = 0;
    const streamFailure = new Error("stream failed after handoff");
    const stream = new ReadableStream<unknown>({
      start(controller) {
        controller.error(streamFailure);
      },
    });
    const result = await executor.executeNative(plan("ai-decide", "model-1"), request(), {
      attempt: async () => {
        attempts += 1;
        return { value: { stream } };
      },
    });
    assert.equal(result.candidate.target.id, "model-1");
    await assert.rejects(new Response(result.value.stream).body!.getReader().read(), streamFailure);
    assert.equal(attempts, 1, "the executor does not observe or replay a handed-off stream");
  });

  it("keeps native provider errors intact when no route can recover", async () => {
    const { executor, request } = setup({ failoverModels: false });
    const failure = new Error("native provider failure");
    await assert.rejects(
      executor.executeNative(plan("explicit", "model-1"), request(), {
        attempt: async () => ({ error: failure, failure: "unavailable" }),
      }),
      (error: unknown) => error === failure,
    );
  });

  it("returns a successful explicit response", async () => {
    const { executor, request } = setup();
    const result = await executor.execute(plan("explicit", "model-1"), request());
    assert.equal(result.response.status, 200);
    assert.deepEqual(sent, ["model-1"]);
  });

  it("waits out a short rate limit on the same model to keep the prompt cache", async () => {
    const { executor, request, waits } = setup();
    queue("model-1", () => limited(2));
    const result = await executor.execute(plan("chain", "model-1", "model-2"), request());
    assert.equal(result.candidate.target.id, "model-1");
    assert.deepEqual(sent, ["model-1", "model-1"]);
    assert.deepEqual(waits, [2_000]);
  });

  it("returns an explicit server failure as-is without cooling the model", async () => {
    const { executor, request } = setup();
    queue("model-1", () => new Response("down", { status: 503 }));
    const first = await executor.execute(plan("explicit", "model-1"), request());
    assert.equal(first.response.status, 503);
    const second = await executor.execute(plan("explicit", "model-1"), request());
    assert.equal(second.response.status, 200);
    assert.deepEqual(sent, ["model-1", "model-1"]);
  });

  it("moves a routed request to the next candidate and cools the failed model", async () => {
    const { executor, request } = setup();
    const moves: string[] = [];
    queue("model-1", () => new Response("down", { status: 503 }));
    const observer: FailoverObserver = {
      moved: ({ fromTarget, toTarget, reason }) =>
        moves.push(`${fromTarget.id}->${toTarget.id}:${reason}`),
    };
    const result = await executor.execute(
      plan("chain", "model-1", "model-2"),
      request({ observer }),
    );
    assert.equal(result.candidate.target.id, "model-2");
    assert.deepEqual(moves, ["model-1->model-2:unavailable"]);
    sent.length = 0;
    await executor.execute(plan("chain", "model-1", "model-2"), request());
    assert.deepEqual(sent, ["model-2"], "the cooling model is skipped by routed requests");
  });

  it("asks the strategy for one fresh plan that excludes failed models", async () => {
    const { executor, request } = setup();
    queue("model-1", () => new Response("down", { status: 502 }));
    const excluded: string[][] = [];
    const routed: RoutePlan = {
      ...plan("ai-decide", "model-1"),
      replan: async (failed) => {
        excluded.push([...failed]);
        return plan("ai-decide", "model-2");
      },
    };
    const result = await executor.execute(routed, request());
    assert.equal(result.candidate.target.id, "model-2");
    assert.deepEqual(excluded, [["model-1"]]);
  });

  it("stops after the retry limit and returns the last upstream failure", async () => {
    const { executor, request } = setup({ retryMax: 2 });
    for (const model of ["model-1", "model-2", "model-3", "model-4"]) {
      queue(model, () => new Response(model, { status: 503 }));
    }
    const result = await executor.execute(
      plan("chain", "model-1", "model-2", "model-3", "model-4"),
      request(),
    );
    assert.equal(result.response.status, 503);
    assert.equal(await result.response.text(), "model-3");
    assert.deepEqual(sent, ["model-1", "model-2", "model-3"]);
  });

  it("waits once for the earliest cooling candidate when every candidate is limited", async () => {
    const { executor, request, waits } = setup();
    queue("model-1", () => limited(20));
    queue("model-2", () => limited(25));
    const result = await executor.execute(plan("chain", "model-1", "model-2"), request());
    assert.equal(result.response.status, 200);
    assert.deepEqual(waits, [20_000]);
    assert.deepEqual(sent, ["model-1", "model-2", "model-1"]);
  });

  it("surfaces a long rate limit instead of waiting past the budget", async () => {
    const { executor, request, waits } = setup();
    queue("model-1", () => limited(120));
    const result = await executor.execute(plan("explicit", "model-1"), request());
    assert.equal(result.response.status, 429);
    assert.deepEqual(waits, []);
    await assert.rejects(
      executor.execute(plan("explicit", "model-1"), request()),
      (error: unknown) =>
        error instanceof FailoverExhaustedError &&
        error.status === 429 &&
        (error.retryAfterMs ?? 0) > 60_000,
    );
  });

  it("fails over on a request-scoped schema rejection without cooling the model", async () => {
    const { executor, request } = setup();
    queue(
      "model-1",
      () =>
        new Response(
          JSON.stringify({ message: "input_schema does not support anyOf at the top level" }),
          { status: 400 },
        ),
    );
    const result = await executor.execute(plan("chain", "model-1", "model-2"), request());
    assert.equal(result.candidate.target.id, "model-2");
    sent.length = 0;
    await executor.execute(plan("chain", "model-1", "model-2"), request());
    assert.deepEqual(sent, ["model-1"]);
  });

  it("returns an unclassified client error without failing over", async () => {
    const { executor, request } = setup();
    queue("model-1", () => new Response("bad request", { status: 400 }));
    const result = await executor.execute(plan("chain", "model-1", "model-2"), request());
    assert.equal(result.response.status, 400);
    assert.deepEqual(sent, ["model-1"]);
  });

  it("stops when the request is aborted", async () => {
    const { executor, request } = setup();
    const controller = new AbortController();
    controller.abort(new Error("cancelled"));
    await assert.rejects(
      executor.execute(plan("chain", "model-1"), request({ signal: controller.signal })),
      /cancelled/,
    );
    assert.deepEqual(sent, []);
  });

  it("skips a chain member whose forced_tool_choice is false for a forced request", async () => {
    const { executor, request } = setup();
    const body = forcedBody("required");
    const result = await executor.execute(
      chainOf(forcedTarget("model-1", false), forcedTarget("model-2", true)),
      request({ body, features: requestedFeatures(body) }),
    );
    assert.equal(result.response.status, 200);
    assert.equal(result.candidate.target.id, "model-2");
    assert.deepEqual(sent, ["model-2"]);
  });

  it("fails a forced request when every chain member rejects a forced tool choice", async () => {
    const { executor, request } = setup();
    const body = forcedBody({ type: "function", name: "lookup" });
    await assert.rejects(
      executor.execute(
        chainOf(forcedTarget("model-1", false), forcedTarget("model-2", false)),
        request({ body, features: requestedFeatures(body) }),
      ),
      (error: unknown) =>
        error instanceof FailoverExhaustedError &&
        error.status === 400 &&
        error.code === "no_compatible_model" &&
        /tool_choice/.test(error.message),
    );
    assert.deepEqual(sent, []);
  });

  it("keeps the first chain member for an auto tool choice", async () => {
    const { executor, request } = setup();
    const body = forcedBody("auto");
    const result = await executor.execute(
      chainOf(forcedTarget("model-1", false), forcedTarget("model-2", true)),
      request({ body, features: requestedFeatures(body) }),
    );
    assert.equal(result.candidate.target.id, "model-1");
    assert.deepEqual(sent, ["model-1"]);
  });

  it("flattens namespaces for a direct non-GPT model and restores its calls", async () => {
    const flat = "mcp__model_upgrade__request_model_upgrade";
    const call = { type: "function_call", call_id: "call_1", name: flat, arguments: "{}" };
    for (const stream of [true, false]) {
      const bodies: Array<Record<string, unknown>> = [];
      globalThis.fetch = Object.assign(
        async (_input: string | URL | Request, init?: RequestInit) => {
          bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
          return stream
            ? new Response(
                `data: ${JSON.stringify({ type: "response.output_item.done", item: call })}\n\n`,
                {
                  headers: { "content-type": "text/event-stream" },
                },
              )
            : Response.json({ id: "resp_1", object: "response", output: [call] });
        },
        originalFetch,
      );
      const { executor, request } = setup();
      const body = namespacedBody();
      const result = await executor.execute(
        { strategy: "explicit", candidates: [{ target: target("databricks-gemini-test") }] },
        request({ body, features: requestedFeatures(body) }),
      );
      const text = await result.response.text();
      assert.equal(result.route.upstreamProtocol, "databricks-responses");
      assert.deepEqual(
        (bodies[0]!.tools as Array<Record<string, unknown>>).map((tool) => tool.name),
        ["exec_command", flat],
      );
      const replayed = (bodies[0]!.input as Array<Record<string, unknown>>)[1]!;
      assert.equal(replayed.name, flat);
      assert.equal(replayed.namespace, undefined);
      assert.deepEqual(bodies[0]!.tool_choice, { type: "function", name: flat });
      assert.doesNotMatch(text, new RegExp(flat), `stream=${stream}`);
      assert.match(text, /"namespace":"mcp__model_upgrade"/);
    }
  });

  it("relaxes recursive tool schemas on a direct Gemini route only", async () => {
    const recursive = {
      type: "object",
      properties: { filter: { $ref: "#/$defs/f" } },
      $defs: {
        f: { type: "object", properties: { not: { $ref: "#/$defs/f" } }, required: ["not"] },
      },
    };
    const body = {
      input: "hi",
      tools: [{ type: "function", name: "search", parameters: recursive }],
    };
    for (const [model, relaxed] of [
      ["databricks-gemini-test", true],
      ["databricks-gpt-6-1-sol", false],
    ] as const) {
      const bodies: Array<Record<string, unknown>> = [];
      globalThis.fetch = Object.assign(
        async (_input: string | URL | Request, init?: RequestInit) => {
          bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
          return Response.json({ id: "resp_1", object: "response", output: [] });
        },
        originalFetch,
      );
      const { executor, request } = setup();
      await executor.execute(
        { strategy: "explicit", candidates: [{ target: target(model) }] },
        request({ body, features: requestedFeatures(body) }),
      );
      const sent = JSON.stringify(bodies[0]!.tools);
      assert.equal(!sent.includes('"required":["not"]'), relaxed, model);
    }
    assert.match(
      JSON.stringify(body.tools),
      /"required":\["not"\]/,
      "the client body is not mutated",
    );
  });

  it("leaves namespaces on a direct GPT model unchanged", async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const call = {
      type: "function_call",
      call_id: "call_1",
      namespace: "mcp__model_upgrade",
      name: "request_model_upgrade",
      arguments: "{}",
    };
    globalThis.fetch = Object.assign(async (_input: string | URL | Request, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return Response.json({ id: "resp_1", object: "response", output: [call] });
    }, originalFetch);
    const { executor, request } = setup();
    const body = namespacedBody();
    const result = await executor.execute(
      { strategy: "explicit", candidates: [{ target: target("databricks-gpt-6-1-sol") }] },
      request({ body, features: requestedFeatures(body) }),
    );
    assert.deepEqual(bodies[0]!.tools, body.tools);
    assert.deepEqual(bodies[0]!.input, body.input);
    assert.deepEqual(bodies[0]!.tool_choice, body.tool_choice);
    assert.deepEqual(((await result.response.json()) as { output: unknown[] }).output, [call]);
  });

  it("skips chain members that cannot read encrypted agent messages", async () => {
    const { executor, request } = setup();
    const body = encryptedAgentBody();
    const readable: ModelTarget = {
      ...target("model-2"),
      capabilities: {
        ...target("model-2").capabilities,
        encryptedAgentMessages: ["databricks-responses"],
      },
    };
    const result = await executor.execute(
      chainOf(target("model-1"), readable),
      request({ body, features: requestedFeatures(body) }),
    );
    assert.equal(result.candidate.target.id, "model-2");
    assert.equal(result.route.upstreamProtocol, "databricks-responses");
    assert.deepEqual(sent, ["model-2"]);
  });

  it("fails with no_compatible_model when no chain member can read encrypted agent messages", async () => {
    const { executor, request } = setup();
    const body = encryptedAgentBody();
    await assert.rejects(
      executor.execute(
        chainOf(target("model-1"), target("model-2")),
        request({ body, features: requestedFeatures(body) }),
      ),
      (error: unknown) =>
        error instanceof FailoverExhaustedError &&
        error.status === 400 &&
        error.code === "no_compatible_model" &&
        /encrypted_agent_message/.test(error.message),
    );
    assert.deepEqual(sent, []);
  });

  it("sends a forced request to an AI Decide model whose forced_tool_choice is true unchanged", async () => {
    const bodies: Array<Record<string, unknown>> = [];
    globalThis.fetch = Object.assign(async (input: string | URL | Request, init?: RequestInit) => {
      const upstream = input instanceof Request ? input : new Request(String(input), init);
      bodies.push((await upstream.json()) as Record<string, unknown>);
      return Response.json({ id: "ok", object: "response" });
    }, originalFetch);
    const { executor, request } = setup();
    const body = forcedBody("required");
    // AI Decide decodes the conversation before choosing; that decode is cached.
    decodeGatewayRequest("openai-responses", body);
    await executor.execute(
      { strategy: "ai-decide", candidates: [{ target: forcedTarget("model-1", true) }] },
      request({ body, features: requestedFeatures(body) }),
    );
    assert.equal(bodies.length, 1);
    assert.equal(bodies[0]!.tool_choice, "required");
  });
});

describe("FailoverExecutor with a translated route", () => {
  // The scripted models have no Anthropic Messages API, so these requests are translated.
  const body = { max_tokens: 64, messages: [{ role: "user", content: "Hello" }] };
  const translated = { protocol: "anthropic-messages", body } as const;

  it("tries the next profile when a connection fails", async () => {
    const upstream = scriptedUpstream(({ host, wire }) => {
      if (host === "second.example.com") return upstreamResponse(wire, { text: "ok" });
      throw new TypeError("fetch failed", {
        cause: Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" }),
      });
    });
    globalThis.fetch = upstream.fetch;
    for (const stream of [false, true]) {
      upstream.sent.length = 0;
      const { executor, request } = setup({}, [
        testProfile(),
        testProfile("https://second.example.com", "SECOND"),
      ]);
      const result = await executor.execute(
        plan("explicit", "model-1"),
        request({ ...translated, body: { ...body, stream } }),
      );
      assert.equal(result.route.upstreamProtocol, "ai-sdk");
      assert.equal(result.response.status, 200, `stream=${stream}`);
      assert.deepEqual(
        upstream.sent.map(({ host }) => host),
        ["failover.example.com", "second.example.com"],
        `stream=${stream}`,
      );
    }
  });

  it("moves to the next model on an upstream failure", async () => {
    const upstream = scriptedUpstream(({ body: sentBody, wire }) =>
      sentBody.model === "model-1"
        ? new Response("down", { status: 503 })
        : upstreamResponse(wire, { text: "ok" }),
    );
    globalThis.fetch = upstream.fetch;
    const { executor, request } = setup();
    const result = await executor.execute(plan("chain", "model-1", "model-2"), request(translated));
    assert.equal(result.candidate.target.id, "model-2");
    assert.equal(result.response.status, 200);
  });

  it("drops the length and encoding headers of an upstream error it returns", async () => {
    // Fetch has already decoded the body, so these headers no longer describe it.
    const headers = {
      "content-encoding": "gzip",
      "content-length": "999",
      "x-request-id": "request-1",
    };
    globalThis.fetch = scriptedUpstream(
      () => new Response("bad request", { status: 400, headers }),
    ).fetch;
    const { executor, request } = setup();
    const result = await executor.execute(plan("explicit", "model-1"), request(translated));
    const response = await finishRouteResponse(result, {});
    assert.equal(response.status, 400);
    assert.equal(response.headers.get("x-request-id"), "request-1");
    assert.equal(response.headers.get("content-encoding"), null);
    assert.equal(response.headers.get("content-length"), null);
    assert.equal(await response.text(), "bad request");
  });
});

/** Responses body with one function tool and `toolChoice`. */
function forcedBody(toolChoice: unknown): Record<string, unknown> {
  return {
    input: "Hello",
    tools: [{ type: "function", name: "lookup", parameters: { type: "object", properties: {} } }],
    tool_choice: toolChoice,
  };
}

/** Responses body with a top-level function, a namespace, a replayed namespaced call and a namespaced tool_choice. */
function namespacedBody(): Record<string, unknown> {
  return {
    input: [
      { type: "message", role: "user", content: "upgrade" },
      {
        type: "function_call",
        call_id: "call_0",
        namespace: "mcp__model_upgrade",
        name: "request_model_upgrade",
        arguments: "{}",
      },
      { type: "function_call_output", call_id: "call_0", output: "409" },
    ],
    tools: [
      { type: "function", name: "exec_command", parameters: { type: "object", properties: {} } },
      {
        type: "namespace",
        name: "mcp__model_upgrade",
        tools: [
          {
            type: "function",
            name: "request_model_upgrade",
            parameters: { type: "object", properties: { reason: { type: "string" } } },
          },
        ],
      },
    ],
    tool_choice: {
      type: "function",
      namespace: "mcp__model_upgrade",
      name: "request_model_upgrade",
    },
  };
}

/** Responses body whose only input is an agent message with synthetic ciphertext. */
function encryptedAgentBody(): Record<string, unknown> {
  return {
    input: [
      {
        type: "agent_message",
        author: "/root",
        recipient: "/root/worker",
        content: [{ type: "encrypted_content", encrypted_content: "gAAAAAsynthetic-not-real==" }],
      },
    ],
  };
}

/** Target whose catalog `forced_tool_choice` is `value`. */
function forcedTarget(id: string, value: boolean): ModelTarget {
  return { ...target(id), capabilities: { ...target(id).capabilities, forcedToolChoice: value } };
}

function chainOf(...targets: ModelTarget[]): RoutePlan {
  return { strategy: "chain", candidates: targets.map((value) => ({ target: value })) };
}

function setup(
  overrides: Partial<FailoverSettings> = {},
  profiles: readonly ModelGatewayProfile[] = [testProfile()],
) {
  let now = 1_000_000;
  const waits: number[] = [];
  const clock = () => now;
  const sleep = async (ms: number) => {
    waits.push(ms);
    now += ms;
  };
  const settings: FailoverSettings = { ...MODEL_GATEWAY_DEFAULTS, ...overrides };
  const profileFallback = new ProfileFallback<ModelGatewayProfile>(profiles, {
    now: clock,
    sleep,
    monotonicNow: clock,
  });
  const executor = new FailoverExecutor(settings, profileFallback, {
    now: clock,
    sleep,
    cooldownPolicy: (model, memberQuery, selected) =>
      resolveRateLimitCooldownPolicy(MODEL_GATEWAY_DEFAULTS, model, memberQuery, selected.profile),
  });
  const request = (
    extra: Partial<Parameters<FailoverExecutor["execute"]>[1]> = {},
  ): Parameters<FailoverExecutor["execute"]>[1] => ({
    protocol: "openai-responses",
    body: { input: "Hello" },
    headers: new Headers(),
    signal: new AbortController().signal,
    features: requestedFeatures({ input: "Hello" }),
    profiles,
    ...extra,
  });
  return { executor, profileFallback, request, waits };
}

function plan(strategy: RoutePlan["strategy"], ...models: string[]): RoutePlan {
  return { strategy, candidates: models.map((id) => ({ target: target(id) })) };
}

function queue(model: string, response: () => Response): void {
  script.set(model, [...(script.get(model) ?? []), response]);
}

function limited(seconds: number): Response {
  return new Response(JSON.stringify({ error: { message: "rate limited" } }), {
    status: 429,
    headers: { "retry-after": String(seconds) },
  });
}

function testProfile(workspace = WORKSPACE, profile = "PRIMARY"): ModelGatewayProfile {
  return {
    workspace,
    profile,
    identity: profile,
    client: {
      getHost: async () => workspace,
      authenticate: async (headers: Headers) => {
        headers.set("authorization", "Bearer token");
      },
    },
  };
}

function target(id: string): ModelTarget {
  return {
    id,
    aliases: [id],
    displayName: id,
    endpoint: { name: id, task: "llm/v1/chat", modelSource: "foundation" },
    capabilities: {
      responses: true,
      openResponses: true,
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
