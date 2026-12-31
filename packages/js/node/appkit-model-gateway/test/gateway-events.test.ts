import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import type { WorkspaceClient } from "@databricks/appkit";
import {
  AI_DECIDE_AUTO_TIER,
  AiDecideObservationSchema,
  MODEL_EVENT_VERSION,
  ModelEventSchema,
  ModelRequestTerminalSchema,
  sessionIdSha256,
  type ClientProtocol,
  type ModelEvent,
} from "@dbx-tools/shared-model";
import { type ModelTarget } from "@dbx-tools/shared-model-gateway";

// oxlint-disable-next-line dbx-tools/no-relative-packages -- Reuse the model package's deterministic catalog fixture.
import { fixtureCatalogRecord } from "../../model/test/fixtures/model-catalog/record.ts";

import { AiDecideRouterService } from "../src/ai-decide.ts";
import { ModelGateway, type ModelGatewayOptions } from "../src/gateway.ts";
import { ProfileFallback, type ModelGatewayProfile } from "../src/profile-fallback.ts";
import type { ModelRegistry } from "../src/registry.ts";
import { SmartRouterService, type SmartRouterHttpResponse } from "../src/smart-router.ts";

const SIGNAL = new AbortController().signal;
const PROMPT = "private prompt sentinel";
/** Retry-After of zero keeps a 429 from scheduling a same-model wait in these tests. */
const NO_WAIT = { "content-type": "application/json", "retry-after": "0" };

describe("ModelGateway gateway-wide events", () => {
  it("correlates first output, visible text, finish reason, and usage without reading ahead", async () => {
    const target = chatTarget("databricks-gpt-output");
    const gateway = gatewayFor({ smartRouter: "false" }, registry(target));
    stubForward(
      gateway,
      () =>
        new Response(
          'data: {"choices":[{"delta":{"reasoning_content":"private reasoning"}}]}\n\n' +
            'data: {"choices":[{"delta":{"content":"private output"},"finish_reason":"stop"}],"usage":{"prompt_tokens":2,"completion_tokens":4}}\n\n' +
            "data: [DONE]\n\n",
          { headers: { "content-type": "text/event-stream" } },
        ),
    );
    const observed = observeRequest(gateway);
    const response = await gateway.inference(
      "openai-chat",
      { model: target.id, stream: true, messages: [] },
      new Headers(),
      SIGNAL,
    );
    const events = await observed.completed;
    assert.equal(
      events.some(({ type }) => type === "request.first-output"),
      false,
    );
    await response.text();
    await observed.usage;
    const started = events.find((event) => event.type === "request.started")!;
    const generation = events.filter(
      (event) =>
        event.type === "request.first-output" ||
        event.type === "request.first-text" ||
        event.type === "generation.finished",
    );
    assert.deepEqual(
      generation.map(({ type }) => type),
      ["request.first-output", "request.first-text", "generation.finished"],
    );
    for (const event of generation) {
      assert.equal(event.requestId, started.requestId);
      assert.equal(event.actualModel, target.id);
      assert.ok(event.durationMs >= 0);
    }
    assert.doesNotMatch(JSON.stringify(events), /private reasoning|private output/);
    observed.unsubscribe();
    await gateway.close();
  });

  it("classifies an in-band provider error once even when HTTP delivery finishes with 200", async () => {
    const target = chatTarget("databricks-gpt-error");
    const gateway = gatewayFor({ smartRouter: "false" }, registry(target));
    stubForward(
      gateway,
      () =>
        new Response(
          'data: {"type":"response.failed","response":{"status":"failed"},"error":{"message":"private detail"}}\n\n',
          { headers: { "content-type": "text/event-stream" } },
        ),
    );
    const observed = observeRequest(gateway);
    let publish!: Parameters<NonNullable<Parameters<ModelGateway["inference"]>[4]>>[0];
    const response = await gateway.inference(
      "openai-responses",
      { model: target.id, stream: true, input: "private input" },
      new Headers(),
      SIGNAL,
      (callback) => {
        publish = callback;
      },
    );
    const events = await observed.completed;
    await response.text();
    await observed.usage;
    publish({ durationMs: 30, outcome: "completed", status: 200 });
    publish({ durationMs: 31, outcome: "completed", status: 200 });
    const terminal = await observed.terminal;
    assert.equal(terminal.outcome, "error");
    assert.equal(terminal.errorCategory, "generation");
    assert.equal(terminal.failureStage, "upstream-body");
    assert.equal(terminal.status, 200);
    assert.equal(events.filter(({ type }) => type === "request.terminal").length, 1);
    assert.doesNotMatch(JSON.stringify(events), /private/);
    observed.unsubscribe();
    await gateway.close();
  });

  it("correlates terminal HTTP timing with the existing request without exposing caller identities", async () => {
    const target = chatTarget("databricks-gpt-terminal");
    const gateway = gatewayFor({ smartRouter: "false" }, registry(target));
    stubForward(gateway, () => Response.json({ choices: [] }));
    const observed = observeRequest(gateway);
    let publish!: Parameters<NonNullable<Parameters<ModelGateway["inference"]>[4]>>[0];
    const response = await gateway.inference(
      "openai-chat",
      { model: target.id, messages: [] },
      new Headers(),
      SIGNAL,
      (callback) => {
        publish = callback;
      },
    );
    const events = await observed.completed;
    await response.body?.cancel();
    publish(
      ModelRequestTerminalSchema.parse({
        durationMs: 42.25,
        outcome: "completed",
        status: 200,
      }),
    );
    const terminal = await observed.terminal;
    assert.equal(
      terminal.requestId,
      events.find((event) => event.type === "request.started")?.requestId,
    );
    assert.equal(terminal.actualModel, target.id);
    assert.equal(terminal.durationMs, 42.25);
    assert.equal(terminal.outcome, "completed");
    observed.unsubscribe();
    await gateway.close();
  });

  it("uses SDK usage rather than the translated Anthropic stream's initial zeros", async () => {
    const originalFetch = globalThis.fetch;
    const target = chatTarget("databricks-gpt-sdk-usage");
    const upstream = {
      id: "resp_usage",
      object: "response",
      created_at: 1,
      status: "completed",
      model: target.id,
      output: [],
      usage: {
        input_tokens: 8,
        output_tokens: 3,
        total_tokens: 11,
        input_tokens_details: { cached_tokens: 2 },
        output_tokens_details: { reasoning_tokens: 1 },
      },
    };
    globalThis.fetch = Object.assign(
      async () =>
        new Response(
          `data: ${JSON.stringify({ type: "response.created", response: upstream })}\n\n` +
            `data: ${JSON.stringify({ type: "response.completed", response: upstream })}\n\n`,
          { headers: { "content-type": "text/event-stream" } },
        ),
      { preconnect: originalFetch.preconnect },
    );
    const gateway = new ModelGateway(
      {
        events: true,
        profiles: [profile("PRIMARY", "https://primary.example")],
        smartRouter: "false",
      },
      registry(target),
    );
    const observed = observeRequest(gateway);
    try {
      const response = await gateway.inference(
        "anthropic-messages",
        {
          model: target.id,
          messages: [{ role: "user", content: [{ type: "text", text: "Hello" }] }],
          max_tokens: 16,
          stream: true,
        },
        new Headers(),
        SIGNAL,
      );
      assert.match(await response.text(), /"input_tokens":0/);
      const report = await observed.usage;
      assert.equal(report.source, "ai-sdk");
      assert.equal(report.state, "complete");
      assert.deepEqual(report.usage, {
        inputTokens: 8,
        outputTokens: 3,
        totalTokens: 11,
        cacheReadTokens: 2,
        reasoningTokens: 1,
      });
    } finally {
      globalThis.fetch = originalFetch;
      observed.unsubscribe();
      await gateway.close();
    }
  });

  it("emits usage after dispatch and body consumption without reading the body itself", async () => {
    const target = chatTarget("databricks-gpt-usage");
    const gateway = gatewayFor({ smartRouter: "false" }, registry(target));
    stubForward(gateway, () =>
      Response.json({
        choices: [{ message: { role: "assistant", content: "hello" } }],
        usage: { prompt_tokens: 12, completion_tokens: 4, total_tokens: 16 },
      }),
    );
    const observed = observeRequest(gateway);
    const response = await gateway.inference(
      "openai-chat",
      { model: target.id, messages: [] },
      new Headers(),
      SIGNAL,
    );
    const beforeRead = await observed.completed;
    assert.equal(
      beforeRead.some((event) => event.type === "request.usage"),
      false,
    );
    await response.text();
    const usage = await observed.usage;
    assert.equal(
      usage?.requestId,
      beforeRead.find((event) => event.type === "request.completed")?.requestId,
    );
    assert.equal(usage?.actualModel, target.id);
    assert.deepEqual(usage?.usage, { inputTokens: 12, outputTokens: 4, totalTokens: 16 });
    assert.equal(usage?.state, "complete");
    observed.unsubscribe();
    await gateway.close();
  });

  it("reports only the returned member's counts for a rate-limit chain", async () => {
    const first = chatTarget("model-1");
    const second = chatTarget("model-2");
    const gateway = gatewayFor(
      {
        fallbackChain: ["gpt-sol:model-1,model-2"],
        smartRouter: "false",
      },
      registry(first, second),
    );
    let attempts = 0;
    stubForward(gateway, () => {
      attempts += 1;
      return attempts === 1
        ? new Response(JSON.stringify({ message: "limited" }), { status: 429, headers: NO_WAIT })
        : Response.json({ usage: { prompt_tokens: 6, completion_tokens: 2 } });
    });
    const observed = observeRequest(gateway);
    const response = await gateway.inference(
      "openai-chat",
      { model: "gpt-sol", messages: [] },
      new Headers(),
      SIGNAL,
    );
    await response.text();
    const usage = await observed.usage;
    assert.equal(attempts, 2);
    assert.equal(usage?.requestedModel, "gpt-sol");
    assert.equal(usage?.actualModel, "model-2");
    assert.deepEqual(usage?.usage, { inputTokens: 6, outputTokens: 2, totalTokens: 8 });
    observed.unsubscribe();
    await gateway.close();
  });

  it("emits one lifecycle and attempt for every concrete protocol without consuming the body", async () => {
    for (const [protocol, target, body] of concreteCases()) {
      const gateway = gatewayFor({ smartRouter: "false" }, registry(target));
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode("stream-body"));
          controller.close();
        },
      });
      stubForward(gateway, () => new Response(stream, { status: 200 }));

      const observed = observeRequest(gateway);
      const response = await gateway.inference(protocol, body, new Headers(), SIGNAL);
      const events = await observed.completed;

      assert.equal(response.body?.locked, false, protocol);
      assert.deepEqual(requestTypes(events), [
        "request.started",
        "attempt.started",
        "attempt.completed",
        "request.completed",
      ]);
      const attempt = events.find((event) => event.type === "attempt.completed");
      assert.equal(attempt?.requestedModel, body.model);
      assert.equal(attempt?.actualModel, target.id);
      assert.equal(events.filter(({ type }) => type === "request.started").length, 1);
      assert.equal(events.filter(({ type }) => type === "request.completed").length, 1);
      observed.unsubscribe();
      await response.body?.cancel();
      await gateway.close();
    }
  });

  it("represents configured, catalog-tier, and automatic selection without fabricating a model", async () => {
    const target = chatTarget("databricks-gpt-selected");
    const cases = [
      {
        options: { model: target.id, smartRouter: "false" as const },
        source: "configured-default",
        requestedModel: target.id,
        requestedModelTier: undefined,
        headers: new Headers(),
      },
      {
        options: { smartRouter: "false" as const },
        source: "model-tier",
        requestedModel: undefined,
        requestedModelTier: "advanced",
        headers: new Headers({ "x-dbx-tools-model-tier": "advanced" }),
      },
      {
        options: { smartRouter: "false" as const },
        source: "automatic",
        requestedModel: undefined,
        requestedModelTier: undefined,
        headers: new Headers(),
      },
    ] as const;

    for (const expected of cases) {
      const gateway = gatewayFor(expected.options, registry(target));
      stubForward(gateway, () => Response.json({ ok: true }));
      const observed = observeRequest(gateway);

      await gateway.inference("openai-chat", { messages: [] }, expected.headers, SIGNAL);
      const events = await observed.completed;
      const started = events.find((event) => event.type === "request.started");
      const completed = events.find((event) => event.type === "request.completed");

      assert.equal(started?.selectionSource, expected.source);
      assert.equal(started?.requestedModel, expected.requestedModel);
      assert.equal(started?.requestedModelTier, expected.requestedModelTier);
      assert.equal(completed?.actualModel, target.id);
      observed.unsubscribe();
      await gateway.close();
    }
  });

  it("emits concrete profile fallback attempts and cooldown before one completion", async () => {
    const originalFetch = globalThis.fetch;
    const calls: string[] = [];
    globalThis.fetch = Object.assign(
      async (input: Parameters<typeof fetch>[0]) => {
        const host = new URL(String(input)).host;
        calls.push(host);
        return host.startsWith("primary")
          ? Response.json({ message: "limited", retry_after: 1 }, { status: 429 })
          : Response.json({ ok: true }, { status: 200 });
      },
      { preconnect: originalFetch.preconnect },
    );
    try {
      const target = chatTarget("databricks-gpt-test");
      const gateway = new ModelGateway(
        {
          events: true,
          profiles: [
            profile("PRIMARY", "https://primary.example"),
            profile("SECONDARY", "https://secondary.example"),
          ],
          smartRouter: "false",
        },
        registry(target),
      );
      const observed = observeRequest(gateway);

      const response = await gateway.inference(
        "openai-chat",
        { model: target.id, messages: [{ role: "user", content: "hello" }] },
        new Headers(),
        SIGNAL,
      );
      const events = await observed.completed;

      assert.equal(response.status, 200);
      assert.deepEqual(calls, ["primary.example", "secondary.example"]);
      assert.deepEqual(requestTypes(events), [
        "request.started",
        "attempt.started",
        "attempt.completed",
        "rate-limit.activated",
        "attempt.started",
        "attempt.completed",
        "request.completed",
      ]);
      assert.deepEqual(
        events
          .filter((event) => event.type === "attempt.completed")
          .map(({ profileIndex, status, attempt }) => ({ profileIndex, status, attempt })),
        [
          { profileIndex: 0, status: 429, attempt: 1 },
          { profileIndex: 1, status: 200, attempt: 2 },
        ],
      );
      const limited = events.find((event) => event.type === "rate-limit.activated");
      assert.deepEqual(limited, {
        type: "rate-limit.activated",
        version: MODEL_EVENT_VERSION,
        instanceId: limited?.instanceId,
        sequence: limited?.sequence,
        timestamp: limited?.timestamp,
        requestId: limited?.requestId,
        requestedModel: target.id,
        actualModel: target.id,
        profileIndex: 0,
        effectiveRetryAfterMs: 1_000,
        retryAfterSource: "body",
      });
      observed.unsubscribe();
      await gateway.close();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("emits recovery only after a successful probe of a previously limited target", async () => {
    const originalFetch = globalThis.fetch;
    let now = 0;
    let primaryLimited = true;
    const profiles = [
      profile("PRIMARY", "https://primary.example"),
      profile("SECONDARY", "https://secondary.example"),
    ];
    globalThis.fetch = Object.assign(
      async (input: Parameters<typeof fetch>[0]) => {
        const primary = new URL(String(input)).host.startsWith("primary");
        return primary && primaryLimited
          ? Response.json({ message: "limited", retry_after: 1 }, { status: 429 })
          : Response.json({ ok: true }, { status: 200 });
      },
      { preconnect: originalFetch.preconnect },
    );
    try {
      const target = chatTarget("databricks-gpt-recovery");
      const gateway = new ModelGateway(
        { events: true, profiles, smartRouter: "false" },
        registry(target),
      );
      // The executor holds its own profile fallback, so the injected clock must reach both.
      const fallback = new ProfileFallback(profiles as readonly ModelGatewayProfile[], {
        now: () => now,
      });
      const internals = gateway as unknown as {
        profileFallback: ProfileFallback;
        executor: { profileFallback: ProfileFallback };
      };
      internals.profileFallback = fallback;
      internals.executor.profileFallback = fallback;

      const first = observeRequest(gateway);
      await gateway.inference(
        "openai-chat",
        { model: target.id, messages: [] },
        new Headers(),
        SIGNAL,
      );
      assert.ok((await first.completed).some((event) => event.type === "rate-limit.activated"));
      first.unsubscribe();

      now = 1_000;
      primaryLimited = false;
      const second = observeRequest(gateway);
      await gateway.inference(
        "openai-chat",
        { model: target.id, messages: [] },
        new Headers(),
        SIGNAL,
      );
      const recovered = (await second.completed).find(
        (event) => event.type === "rate-limit.recovered",
      );

      assert.equal(recovered?.requestedModel, target.id);
      assert.equal(recovered?.actualModel, target.id);
      assert.equal(recovered?.profileIndex, 0);
      assert.equal(recovered?.status, 200);
      second.unsubscribe();
      await gateway.close();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("covers Smart Router and AI Decide with the same lifecycle", async () => {
    for (const virtual of ["smart-router", "ai-decide-auto"] as const) {
      const target = chatTarget(`databricks-${virtual}-selected`);
      const gateway = gatewayFor({}, registry(target));
      const internals = gateway as unknown as {
        smartRouter?: {
          resolve(input: unknown): Promise<{
            target: ModelTarget;
            body: Readonly<Record<string, unknown>>;
            observation: {
              selectedModel: string;
              routeModel: string;
              harness: "codex";
              routerName: string;
              source: "router";
            };
          }>;
        };
        aiDecide: {
          route(input: unknown): Promise<{
            ranked: {
              endpoint: NonNullable<ModelTarget["endpoint"]>;
              route: { id: string; description: string };
            }[];
            observation: ReturnType<typeof aiDecideObservation>;
          }>;
        };
      };
      if (virtual === "smart-router") {
        internals.smartRouter!.resolve = async (input) => ({
          target,
          body: (input as { body: Readonly<Record<string, unknown>> }).body,
          observation: {
            selectedModel: target.id,
            routeModel: target.id,
            harness: "codex",
            routerName: "task_v3",
            source: "router",
          },
        });
      } else {
        internals.aiDecide.route = async () => ({
          ranked: [
            {
              endpoint: target.endpoint!,
              route: { id: "databricks-chat", description: "Direct Databricks Chat transport." },
            },
          ],
          observation: aiDecideObservation(target.id),
        });
      }
      stubForward(gateway, () => Response.json({ ok: true }));
      const observed = observeRequest(gateway);

      await gateway.inference(
        "openai-chat",
        { model: virtual, messages: [{ role: "user", content: "route this" }] },
        new Headers(),
        SIGNAL,
      );
      const events = await observed.completed;

      // The router calls are stubbed here, so only the selection and attempt lifecycle publish.
      assert.deepEqual(requestTypes(events), [
        "request.started",
        "route.selected",
        "attempt.started",
        "attempt.completed",
        "request.completed",
      ]);
      assert.equal(
        events.find((event) => event.type === "route.selected")?.strategy,
        virtual === "smart-router" ? "smart-router" : "ai-decide",
      );
      const started = events.find((event) => event.type === "request.started");
      assert.equal(started?.requestedModel, virtual);
      const completed = events.find((event) => event.type === "request.completed");
      assert.equal(completed?.requestedModel, virtual);
      assert.equal(completed?.actualModel, target.id);
      observed.unsubscribe();
      await gateway.close();
    }
  });

  it("forwards the original AI Decide request body on a direct route", async () => {
    const target = chatTarget("databricks-ai-decide-selected");
    const aiDecide = aiDecideService();
    const gateway = gatewayFor(
      { aiDecideService: aiDecide, smartRouter: "false" },
      registry(target),
    );
    const body = {
      model: "ai-decide-auto",
      messages: [{ role: "user", content: "route this" }],
      metadata: { retained: true },
    };
    const before = structuredClone(body);
    let forwarded: Readonly<Record<string, unknown>> | undefined;
    executorOf(gateway).forward = async (_route, value) => {
      forwarded = value as Readonly<Record<string, unknown>>;
      return Response.json({ ok: true });
    };

    const response = await gateway.inference("openai-chat", body, new Headers(), SIGNAL);
    await response.text();

    assert.equal(response.headers.get("x-dbx-tools-route-strategy"), "ai-decide");
    assert.deepEqual(body, before);
    assert.deepEqual(forwarded, before);
    aiDecide.dispose();
    await gateway.close();
  });

  it("keeps a named chain to one logical lifecycle", async () => {
    const first = chatTarget("model-1");
    const second = chatTarget("model-2");
    const gateway = gatewayFor(
      {
        fallbackChain: ["gpt-sol:model-1,model-2"],
        smartRouter: "false",
      },
      registry(first, second),
    );
    let attempts = 0;
    stubForward(gateway, () => {
      attempts += 1;
      return new Response(null, { status: attempts === 1 ? 429 : 200, headers: NO_WAIT });
    });
    const observed = observeRequest(gateway);

    const response = await gateway.inference(
      "openai-chat",
      { model: "databricks/gpt-sol", messages: [{ role: "user", content: PROMPT }] },
      new Headers(),
      SIGNAL,
    );
    await response.text();
    await observed.usage.catch(() => undefined);
    const events = observed.events;

    const started = events.find((event) => event.type === "request.started");
    const completed = events.find((event) => event.type === "request.completed");
    assert.equal(started?.requestedModel, "databricks/gpt-sol");
    assert.equal(completed?.requestedModel, "databricks/gpt-sol");
    assert.equal(events.filter(({ type }) => type === "request.started").length, 1);
    assert.equal(events.filter(({ type }) => type === "request.completed").length, 1);
    assert.equal(events.filter(({ type }) => type === "attempt.completed").length, 2);
    assert.equal(events.filter(({ type }) => type === "route.moved").length, 1);
    assert.deepEqual(
      events
        .filter((event) => event.type === "attempt.completed")
        .map(({ requestedModel, actualModel }) => ({ requestedModel, actualModel })),
      [
        { requestedModel: "databricks/gpt-sol", actualModel: "model-1" },
        { requestedModel: "databricks/gpt-sol", actualModel: "model-2" },
      ],
    );
    observed.unsubscribe();
    await gateway.close();
  });

  it("emits one aborted terminal lifecycle when routing is cancelled", async () => {
    const target = chatTarget("databricks-gpt-abort");
    const gateway = gatewayFor({ smartRouter: "false" }, registry(target));
    const controller = new AbortController();
    executorOf(gateway).forward = async () => {
      controller.abort(new Error("client disconnected"));
      throw controller.signal.reason;
    };
    const observed = observeRequest(gateway);

    await assert.rejects(() =>
      gateway.inference(
        "openai-chat",
        { model: target.id, messages: [{ role: "user", content: "hello" }] },
        new Headers(),
        controller.signal,
      ),
    );
    const events = await observed.completed;
    const completed = events.find((event) => event.type === "request.completed");

    assert.equal(completed?.outcome, "aborted");
    assert.equal(completed?.status, 499);
    assert.equal(events.filter(({ type }) => type === "request.completed").length, 1);
    observed.unsubscribe();
    await gateway.close();
  });

  it("emits a privacy-safe terminal lifecycle for validation errors", async () => {
    const gateway = gatewayFor({ smartRouter: "false" }, registry());
    const observed = observeRequest(gateway);

    await assert.rejects(() =>
      gateway.inference(
        "openai-chat",
        { model: "private-customer-endpoint", temperature: "invalid" },
        new Headers(),
        SIGNAL,
      ),
    );
    const events = await observed.completed;
    const started = events.find((event) => event.type === "request.started");
    const completed = events.find((event) => event.type === "request.completed");

    assert.match(started?.requestedModel ?? "", /^requested-[a-f0-9]{8}$/);
    assert.equal(completed?.actualModel, undefined);
    assert.equal(JSON.stringify(events).includes("private-customer-endpoint"), false);
    assert.equal(completed?.outcome, "error");
    assert.equal(completed?.status, 400);
    observed.unsubscribe();
    await gateway.close();
  });

  it("keeps disabled and enabled-without-subscriber paths allocation-light", async () => {
    const target = chatTarget("databricks-gpt-counters");
    for (const enabled of [false, true]) {
      const gateway = gatewayFor({ events: enabled, smartRouter: "false" }, registry(target));
      stubForward(gateway, () => Response.json({ ok: true }));

      await gateway.inference(
        "openai-chat",
        { model: target.id, messages: [] },
        new Headers(),
        SIGNAL,
      );

      assert.equal(gateway.eventsEnabled, enabled);
      if (enabled) {
        const snapshot = await firstSnapshot(gateway);
        assert.equal(snapshot.requests, 1);
        assert.equal(snapshot.attempts, 1);
        assert.deepEqual(snapshot.statuses, { "200": 1 });
      }
      await gateway.close();
    }
  });
  describe("one lifecycle per routing strategy", () => {
    it("explicit model: start, attempt, completion, then usage after the body is read", async () => {
      const target = chatTarget("databricks-gpt-explicit");
      const gateway = gatewayFor({ smartRouter: "false" }, registry(target));
      stubForward(gateway, () =>
        Response.json({ choices: [], usage: { prompt_tokens: 3, completion_tokens: 1 } }),
      );
      const observed = observeRequest(gateway);

      const response = await gateway.inference(
        "openai-chat",
        { model: target.id, messages: [{ role: "user", content: PROMPT }] },
        new Headers(),
        SIGNAL,
      );
      await response.text();
      await observed.usage;

      assert.deepEqual(requestTypes(observed.events), [
        "request.started",
        "attempt.started",
        "attempt.completed",
        "request.completed",
        "request.usage",
      ]);
      assertStrategyEvents(observed.events);
      assert.equal(
        observed.events.find((event) => event.type === "request.started")?.selectionSource,
        "explicit",
      );
      observed.unsubscribe();
      await gateway.close();
    });

    it("chain with a failover: the rate-limited member moves the route to the next member", async () => {
      const gateway = gatewayFor(
        { fallbackChain: ["gpt-strategy:model-1,model-2"], smartRouter: "false" },
        registry(chatTarget("model-1"), chatTarget("model-2")),
      );
      let attempts = 0;
      stubForward(gateway, () => {
        attempts += 1;
        return attempts === 1
          ? new Response(JSON.stringify({ message: "limited" }), { status: 429, headers: NO_WAIT })
          : Response.json({ choices: [] });
      });
      const observed = observeRequest(gateway);

      const response = await gateway.inference(
        "openai-chat",
        { model: "gpt-strategy", messages: [{ role: "user", content: PROMPT }] },
        new Headers(),
        SIGNAL,
      );
      await response.text();
      await observed.usage;

      assert.equal(response.headers.get("x-dbx-tools-route-strategy"), "chain");
      assert.deepEqual(requestTypes(observed.events), [
        "request.started",
        "attempt.started",
        "attempt.completed",
        "rate-limit.activated",
        "route.moved",
        "attempt.started",
        "attempt.completed",
        "request.completed",
        "request.usage",
      ]);
      assertStrategyEvents(observed.events);
      const moved = observed.events.find((event) => event.type === "route.moved");
      assert.equal(moved?.type === "route.moved" && moved.fromModel, "model-1");
      assert.equal(moved?.type === "route.moved" && moved.toModel, "model-2");
      observed.unsubscribe();
      await gateway.close();
    });

    it("ai-decide-auto: the router call selects one route before the attempt", async () => {
      const target = chatTarget("databricks-ai-decide-strategy");
      const aiDecide = aiDecideService();
      const gateway = gatewayFor(
        { aiDecideService: aiDecide, smartRouter: "false" },
        registry(target),
      );
      stubForward(gateway, () => Response.json({ choices: [] }));
      const observed = observeRequest(gateway);

      const response = await gateway.inference(
        "openai-chat",
        {
          model: "ai-decide-auto",
          messages: [{ role: "user", content: PROMPT }],
        },
        new Headers({ "x-dbx-tools-session-id": "strategy-session" }),
        SIGNAL,
      );
      await response.text();
      await observed.usage;

      assert.deepEqual(requestTypes(observed.events), [
        "request.started",
        "router.started",
        "router.completed",
        "route.selected",
        "attempt.started",
        "attempt.completed",
        "request.completed",
        "request.usage",
      ]);
      assertStrategyEvents(observed.events);
      const selected = observed.events.find((event) => event.type === "route.selected");
      assert.equal(selected?.type === "route.selected" && selected.strategy, "ai-decide");
      assert.equal(selected?.type === "route.selected" && selected.tier, "auto");
      assert.equal(selected?.type === "route.selected" && selected.actualModel, target.id);
      assert.equal(selected?.type === "route.selected" && selected.source, "router");
      aiDecide.dispose();
      observed.unsubscribe();
      await gateway.close();
    });

    it("smart-router: the Smart Router call selects one route before the attempt", async () => {
      const target = {
        ...chatTarget("databricks-smart-strategy"),
        modelServiceName: "system.ai.smart-strategy",
      };
      const smartRouter = smartRouterService("system.ai.smart-strategy");
      const gateway = gatewayFor(
        { smartRouterService: smartRouter, smartRouterStore: memoryStore },
        registry(target),
      );
      stubForward(gateway, () => Response.json({ choices: [] }));
      const observed = observeRequest(gateway);

      const response = await gateway.inference(
        "openai-chat",
        { model: "smart-router", messages: [{ role: "user", content: PROMPT }] },
        new Headers(),
        SIGNAL,
      );
      await response.text();
      await observed.usage;

      assert.deepEqual(requestTypes(observed.events), [
        "request.started",
        "router.started",
        "router.completed",
        "route.selected",
        "attempt.started",
        "attempt.completed",
        "request.completed",
        "request.usage",
      ]);
      assertStrategyEvents(observed.events);
      const selected = observed.events.find((event) => event.type === "route.selected");
      assert.equal(selected?.type === "route.selected" && selected.strategy, "smart-router");
      assert.equal(selected?.type === "route.selected" && selected.actualModel, target.id);
      smartRouter.dispose();
      observed.unsubscribe();
      await gateway.close();
    });
  });
});

describe("ModelGateway session references and change events", () => {
  const SESSION = "events-session-7f3a";

  it("hashes the client session into every request event and moves name the switch", async () => {
    const gateway = gatewayFor(
      { fallbackChain: ["gpt-strategy:model-1,model-2"], smartRouter: "false" },
      registry(chatTarget("model-1"), chatTarget("model-2")),
    );
    let attempts = 0;
    stubForward(gateway, () => {
      attempts += 1;
      return attempts === 1
        ? new Response(JSON.stringify({ message: "limited" }), { status: 429, headers: NO_WAIT })
        : Response.json({ choices: [] });
    });
    const observed = observeRequest(gateway);

    const response = await gateway.inference(
      "openai-chat",
      { model: "gpt-strategy", messages: [{ role: "user", content: PROMPT }] },
      new Headers({ session_id: ` ${SESSION} ` }),
      SIGNAL,
    );
    await response.text();
    await observed.usage;

    const idSha256 = await sessionIdSha256(SESSION);
    assert.equal(idSha256, createHash("sha256").update(SESSION).digest("hex"));
    const scoped = observed.events.filter((event) => "requestId" in event);
    assert.ok(scoped.some((event) => event.type === "rate-limit.activated"));
    assert.ok(scoped.some((event) => event.type === "route.moved"));
    for (const event of scoped) {
      assert.deepEqual(
        "session" in event && event.session,
        { idSha256, client: "codex" },
        event.type,
      );
    }
    for (const event of observed.events.filter((event) => !("requestId" in event))) {
      assert.equal("session" in event, false, event.type);
    }
    assert.doesNotMatch(JSON.stringify(observed.events), new RegExp(SESSION));
    const started = observed.events.filter((event) => event.type === "attempt.started");
    assert.deepEqual(
      started.map((event) => event.previous),
      [undefined, { model: "model-1", profileIndex: 0 }],
    );
    assertStrategyEvents(observed.events);
    observed.unsubscribe();
    await gateway.close();
  });

  it("omits the session for a prompt-hash session and hashes a subagent id", async () => {
    const target = chatTarget("databricks-gpt-session");
    const gateway = gatewayFor({ smartRouter: "false" }, registry(target));
    stubForward(gateway, () => Response.json({ choices: [] }));
    const body = { model: target.id, messages: [{ role: "user", content: PROMPT }] };

    const anonymous = observeRequest(gateway);
    await (await gateway.inference("openai-chat", body, new Headers(), SIGNAL)).text();
    await anonymous.usage;
    anonymous.unsubscribe();
    assert.ok(anonymous.events.length > 0);
    assert.equal(
      anonymous.events.some((event) => "session" in event),
      false,
    );

    const agent = observeRequest(gateway);
    const headers = new Headers({
      "x-claude-code-session-id": SESSION,
      "x-claude-code-agent-id": "subagent-2",
    });
    await (await gateway.inference("openai-chat", body, headers, SIGNAL)).text();
    await agent.usage;
    agent.unsubscribe();
    const expected = {
      idSha256: await sessionIdSha256(SESSION),
      client: "claude-code",
      agentIdSha256: await sessionIdSha256("subagent-2"),
    };
    for (const event of agent.events.filter((event) => "requestId" in event)) {
      assert.deepEqual("session" in event && event.session, expected, event.type);
    }
    assert.doesNotMatch(JSON.stringify(agent.events), /subagent-2/);
    await gateway.close();
  });

  it("names a profile switch on the attempt that makes it", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = Object.assign(
      async (input: Parameters<typeof fetch>[0]) =>
        new URL(String(input)).host.startsWith("primary")
          ? Response.json({ message: "limited", retry_after: 1 }, { status: 429 })
          : Response.json({ ok: true }, { status: 200 }),
      { preconnect: originalFetch.preconnect },
    );
    try {
      const target = chatTarget("databricks-gpt-profiles");
      const gateway = new ModelGateway(
        {
          events: true,
          profiles: [
            profile("PRIMARY", "https://primary.example"),
            profile("SECONDARY", "https://secondary.example"),
          ],
          smartRouter: "false",
        },
        registry(target),
      );
      const observed = observeRequest(gateway);
      await gateway.inference(
        "openai-chat",
        { model: target.id, messages: [{ role: "user", content: "hello" }] },
        new Headers({ "x-dbx-tools-session-id": SESSION }),
        SIGNAL,
      );
      const events = await observed.completed;
      assert.deepEqual(
        events
          .filter((event) => event.type === "attempt.started")
          .map(({ profileIndex, previous }) => ({ profileIndex, previous })),
        [
          { profileIndex: 0, previous: undefined },
          { profileIndex: 1, previous: { model: target.id, profileIndex: 0 } },
        ],
      );
      const limited = events.find((event) => event.type === "rate-limit.activated");
      assert.equal(limited?.session?.client, "dbx-tools");
      observed.unsubscribe();
      await gateway.close();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("reports the previous Smart Router selection only when the session's model changes", async () => {
    const targets = ["alpha", "beta"].map((name) => ({
      ...chatTarget(`databricks-${name}`),
      modelServiceName: `system.ai.${name}`,
    }));
    const picks = ["system.ai.alpha", "system.ai.beta", "system.ai.beta"];
    let call = 0;
    const smartRouter = new SmartRouterService({}, async (): Promise<SmartRouterHttpResponse> => ({
      status: 200,
      headers: new Headers(),
      body: { route_selection: [{ route_option: { model: picks[call++] } }] },
    }));
    const gateway = gatewayFor(
      { smartRouterService: smartRouter, smartRouterStore: memoryStore },
      registry(...targets),
    );
    stubForward(gateway, () => Response.json({ choices: [] }));
    const selections: Array<Extract<ModelEvent, { type: "route.selected" }>> = [];
    for (const [index] of picks.entries()) {
      const observed = observeRequest(gateway);
      const response = await gateway.inference(
        "openai-chat",
        { model: "smart-router", messages: [{ role: "user", content: `turn ${index}` }] },
        new Headers({ "x-dbx-tools-session-id": SESSION }),
        SIGNAL,
      );
      await response.text();
      await observed.usage;
      observed.unsubscribe();
      selections.push(
        ...observed.events.filter(
          (event): event is Extract<ModelEvent, { type: "route.selected" }> =>
            event.type === "route.selected",
        ),
      );
    }

    assert.deepEqual(
      selections.map(({ actualModel, previous }) => ({ actualModel, previous })),
      [
        { actualModel: "databricks-alpha", previous: undefined },
        { actualModel: "databricks-beta", previous: { model: "databricks-alpha" } },
        { actualModel: "databricks-beta", previous: undefined },
      ],
    );
    smartRouter.dispose();
    await gateway.close();
  });

  it("emits every AI Decide selection, without previous on affinity reuse", async () => {
    const target = chatTarget("databricks-ai-decide-session");
    const aiDecide = aiDecideService();
    const gateway = gatewayFor(
      { aiDecideService: aiDecide, smartRouter: "false" },
      registry(target),
    );
    stubForward(gateway, () => Response.json({ choices: [] }));
    const selections: Array<Extract<ModelEvent, { type: "route.selected" }>> = [];
    for (let turn = 0; turn < 2; turn += 1) {
      const observed = observeRequest(gateway);
      const response = await gateway.inference(
        "openai-chat",
        { model: "ai-decide-auto", messages: [{ role: "user", content: PROMPT }] },
        new Headers({ "x-dbx-tools-session-id": SESSION }),
        SIGNAL,
      );
      await response.text();
      await observed.usage;
      observed.unsubscribe();
      selections.push(
        ...observed.events.filter(
          (event): event is Extract<ModelEvent, { type: "route.selected" }> =>
            event.type === "route.selected",
        ),
      );
    }

    assert.deepEqual(
      selections.map(({ source, actualModel, previous }) => ({ source, actualModel, previous })),
      [
        { source: "router", actualModel: target.id, previous: undefined },
        { source: "affinity", actualModel: target.id, previous: undefined },
      ],
    );
    assert.equal(
      selections.every((event) => event.session?.idSha256 && event.decisionId),
      true,
    );
    aiDecide.dispose();
    await gateway.close();
  });
});

describe("ModelGateway prompt caching and output limits", () => {
  const SERVICE = "system.ai.gpt-6-3-astra";

  function gatewayOnlyTarget(name = "databricks-gpt-6-3-astra", service = SERVICE): ModelTarget {
    const base = chatTarget(name);
    return {
      ...base,
      modelServiceName: service,
      endpoint: {
        ...base.endpoint!,
        unityGatewayOnly: true,
        modelServiceName: service,
        catalog: fixtureCatalogRecord(name, {
          limits: { context: 1_000_000, output: 128_000 },
        }),
      },
    };
  }

  async function upstreamBodies(
    protocol: ClientProtocol,
    body: Readonly<Record<string, unknown>>,
    headers: Headers,
    target = gatewayOnlyTarget(),
  ): Promise<Array<{ path: string; body: Record<string, unknown> }>> {
    return (await upstreamExchange(protocol, body, headers, target)).sent;
  }

  /** Send one request; return the upstream bodies with the client status and text. */
  async function upstreamExchange(
    protocol: ClientProtocol,
    body: Readonly<Record<string, unknown>>,
    headers: Headers,
    target = gatewayOnlyTarget(),
  ): Promise<{
    sent: Array<{ path: string; body: Record<string, unknown> }>;
    status: number;
    text: string;
  }> {
    const originalFetch = globalThis.fetch;
    const sent: Array<{ path: string; body: Record<string, unknown> }> = [];
    globalThis.fetch = Object.assign(
      async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
        const request = input instanceof Request ? input : new Request(String(input), init);
        sent.push({
          path: new URL(request.url).pathname,
          body: JSON.parse(await request.text()) as Record<string, unknown>,
        });
        if (request.url.endsWith("/anthropic/v1/messages")) {
          const events = [
            {
              type: "message_start",
              message: {
                id: "msg_1",
                type: "message",
                role: "assistant",
                model: target.modelServiceName,
                content: [],
                stop_reason: null,
                usage: { input_tokens: 1, output_tokens: 0 },
              },
            },
            { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
            { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "ok" } },
            { type: "content_block_stop", index: 0 },
            {
              type: "message_delta",
              delta: { stop_reason: "end_turn" },
              usage: { output_tokens: 1 },
            },
            { type: "message_stop" },
          ];
          return new Response(
            events
              .map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
              .join(""),
            { headers: { "content-type": "text/event-stream" } },
          );
        }
        return Response.json({
          id: "resp_1",
          object: "response",
          created_at: 1,
          status: "completed",
          model: SERVICE,
          output: [
            {
              id: "msg_1",
              type: "message",
              status: "completed",
              role: "assistant",
              content: [{ type: "output_text", text: "ok", annotations: [] }],
            },
          ],
          usage: {
            input_tokens: 1,
            input_tokens_details: { cached_tokens: 0 },
            output_tokens: 1,
            output_tokens_details: { reasoning_tokens: 0 },
            total_tokens: 2,
          },
        });
      },
      { preconnect: originalFetch.preconnect },
    );
    const gateway = new ModelGateway(
      { profiles: [profile("PRIMARY", "https://primary.example")], smartRouter: "false" },
      registry(target),
    );
    try {
      try {
        const response = await gateway.inference(protocol, body, headers, SIGNAL);
        const text = await response.text();
        return { sent, status: response.status, text };
      } catch (error) {
        // The HTTP layer answers a thrown gateway error with its status and message.
        const status: unknown = error instanceof Error ? Reflect.get(error, "status") : undefined;
        if (error instanceof Error && typeof status === "number") {
          return { sent, status, text: error.message };
        }
        throw error;
      }
    } finally {
      globalThis.fetch = originalFetch;
      await gateway.close();
    }
  }

  it("sends the catalog output limit and the client session as cache key on a direct route", async () => {
    const sent = await upstreamBodies(
      "openai-responses",
      { model: "databricks-gpt-6-3-astra", input: "hi" },
      new Headers({ session_id: "codex-session" }),
    );
    assert.equal(sent.length, 1);
    assert.equal(sent[0]!.path, "/ai-gateway/mlflow/v1/responses");
    assert.equal(sent[0]!.body.model, SERVICE);
    assert.equal(sent[0]!.body.max_output_tokens, 128_000);
    assert.equal(sent[0]!.body.prompt_cache_key, "codex-session");
  });

  it("keeps a client's own cache key and output limit", async () => {
    const sent = await upstreamBodies(
      "openai-responses",
      {
        model: "databricks-gpt-6-3-astra",
        input: "hi",
        prompt_cache_key: "client-key",
        max_output_tokens: 2_000,
      },
      new Headers({ session_id: "codex-session" }),
    );
    assert.equal(sent[0]!.body.prompt_cache_key, "client-key");
    assert.equal(sent[0]!.body.max_output_tokens, 2_000);
  });

  it("re-applies the cache key and output limit after translation", async () => {
    const sent = await upstreamBodies(
      "openai-chat",
      { model: "databricks-gpt-6-3-astra", messages: [{ role: "user", content: "hi" }] },
      new Headers({ "x-mastra-thread-id": "thread-7" }),
    );
    assert.equal(sent.length, 1);
    assert.equal(sent[0]!.path, "/ai-gateway/mlflow/v1/responses");
    assert.equal(sent[0]!.body.model, SERVICE);
    assert.equal(sent[0]!.body.max_output_tokens, 128_000);
    assert.equal(sent[0]!.body.prompt_cache_key, "thread-7");
  });

  it("translates Codex requests for a gateway-only Claude onto Anthropic Messages", async () => {
    const claude = gatewayOnlyTarget("databricks-claude-opus-5-6", "system.ai.claude-opus-5-6");
    const sent = await upstreamBodies(
      "openai-responses",
      { model: "databricks-claude-opus-5-6", input: "hi" },
      new Headers({ session_id: "codex-session" }),
      {
        ...claude,
        endpoint: {
          ...claude.endpoint!,
          family: "claude",
          unityGatewayApis: ["anthropic/v1/messages", "mlflow/v1/responses"],
        },
      },
    );
    assert.equal(sent.length, 1);
    assert.equal(sent[0]!.path, "/ai-gateway/anthropic/v1/messages");
    assert.equal(sent[0]!.body.model, "system.ai.claude-opus-5-6");
    assert.equal(sent[0]!.body.max_tokens, 128_000);
    assert.deepEqual(sent[0]!.body.cache_control, { type: "ephemeral" });
  });

  /** Gateway-only Claude whose catalog record documents adaptive thinking only. */
  function adaptiveClaude(): ModelTarget {
    const claude = gatewayOnlyTarget("databricks-claude-opus-5-6", "system.ai.claude-opus-5-6");
    return {
      ...claude,
      capabilities: { ...claude.capabilities, forcedToolChoice: false },
      endpoint: {
        ...claude.endpoint!,
        family: "claude",
        unityGatewayApis: ["anthropic/v1/messages", "mlflow/v1/responses"],
        catalog: fixtureCatalogRecord("databricks-claude-opus-5-6", {
          limits: { context: 1_000_000, output: 128_000 },
          capabilities: {
            ...claude.endpoint!.catalog!.capabilities,
            forced_tool_choice: false,
            reasoning: {
              supported: true,
              mode: "adaptive",
              effort: ["low", "medium", "high", "xhigh", "max"],
            },
          },
        }),
      },
    };
  }

  it("sends a translated Claude its documented adaptive thinking and effort", async () => {
    const sent = await upstreamBodies(
      "openai-responses",
      { model: "databricks-claude-opus-5-6", input: "hi", reasoning: { effort: "high" } },
      new Headers({ session_id: "codex-session" }),
      adaptiveClaude(),
    );
    assert.equal(sent[0]!.path, "/ai-gateway/anthropic/v1/messages");
    assert.deepEqual(sent[0]!.body.thinking, { type: "adaptive", display: "summarized" });
    assert.deepEqual(sent[0]!.body.output_config, { effort: "high" });
  });

  const LOOKUP_FUNCTION = {
    type: "function",
    name: "lookup",
    parameters: { type: "object", properties: {} },
  };

  /** Assert a 400 naming tool_choice and the model, with nothing sent upstream. */
  function assertForcedRejected(result: Awaited<ReturnType<typeof upstreamExchange>>): void {
    assert.equal(result.status, 400, result.text);
    assert.equal(result.sent.length, 0);
    assert.match(result.text, /tool_choice/);
    assert.match(result.text, /databricks-claude-opus-5-6/);
    assert.match(result.text, /tool_choice: \\?"auto\\?"/);
  }

  it("rejects a required tool_choice to a model whose forced_tool_choice is false", async () => {
    assertForcedRejected(
      await upstreamExchange(
        "openai-responses",
        {
          model: "databricks-claude-opus-5-6",
          input: "hi",
          tools: [LOOKUP_FUNCTION],
          tool_choice: "required",
        },
        new Headers({ session_id: "codex-session" }),
        adaptiveClaude(),
      ),
    );
  });

  it("rejects a named tool_choice to a model whose forced_tool_choice is false", async () => {
    assertForcedRejected(
      await upstreamExchange(
        "openai-responses",
        {
          model: "databricks-claude-opus-5-6",
          input: "hi",
          tools: [LOOKUP_FUNCTION],
          tool_choice: { type: "function", name: "lookup" },
        },
        new Headers({ session_id: "codex-session" }),
        adaptiveClaude(),
      ),
    );
  });

  it("rejects an Anthropic any tool_choice to a model whose forced_tool_choice is false", async () => {
    assertForcedRejected(
      await upstreamExchange(
        "anthropic-messages",
        {
          model: "databricks-claude-opus-5-6",
          max_tokens: 1024,
          tools: [{ name: "lookup", input_schema: { type: "object", properties: {} } }],
          tool_choice: { type: "any" },
          messages: [{ role: "user", content: "hi" }],
        },
        new Headers({ "x-claude-code-session-id": "claude-session" }),
        adaptiveClaude(),
      ),
    );
  });

  it("passes an auto tool_choice to a model whose forced_tool_choice is false unchanged", async () => {
    const result = await upstreamExchange(
      "anthropic-messages",
      {
        model: "databricks-claude-opus-5-6",
        max_tokens: 1024,
        tools: [{ name: "lookup", input_schema: { type: "object", properties: {} } }],
        tool_choice: { type: "auto" },
        messages: [{ role: "user", content: "hi" }],
      },
      new Headers({ "x-claude-code-session-id": "claude-session" }),
      adaptiveClaude(),
    );
    assert.equal(result.status, 200, result.text);
    assert.equal(result.sent.length, 1);
    assert.deepEqual(result.sent[0]!.body.tool_choice, { type: "auto" });
    assert.deepEqual(result.sent[0]!.body.messages, [{ role: "user", content: "hi" }]);
  });

  it("rewrites budgeted thinking to adaptive on a direct gateway Claude and keeps caching", async () => {
    const sent = await upstreamBodies(
      "anthropic-messages",
      {
        model: "databricks-claude-opus-5-6",
        max_tokens: 1024,
        thinking: { type: "enabled", budget_tokens: 512 },
        messages: [{ role: "user", content: "hi" }],
      },
      new Headers({ "x-claude-code-session-id": "claude-session" }),
      adaptiveClaude(),
    );
    assert.equal(sent.length, 1);
    assert.equal(sent[0]!.path, "/ai-gateway/anthropic/v1/messages");
    assert.deepEqual(sent[0]!.body.thinking, { type: "adaptive" });
    assert.deepEqual(sent[0]!.body.cache_control, { type: "ephemeral" });
  });
});

/** Every published event parses against the wire schema and none carries prompt text. */
function assertStrategyEvents(events: readonly ModelEvent[]): void {
  for (const event of events) ModelEventSchema.parse(event);
  assert.doesNotMatch(JSON.stringify(events), new RegExp(PROMPT));
}

/** Gateway with events on and one PRIMARY profile, so routed requests never reach the ambient context. */
function gatewayFor(options: Partial<ModelGatewayOptions>, registry: ModelRegistry): ModelGateway {
  return new ModelGateway(
    {
      events: true,
      profiles: [profile("PRIMARY", "https://primary.example")],
      ...options,
    },
    registry,
  );
}

/** Executor that performs every upstream attempt; tests replace its forward step. */
function executorOf(gateway: ModelGateway): {
  forward: (...args: readonly unknown[]) => Promise<Response>;
} {
  return (
    gateway as unknown as {
      executor: { forward: (...args: readonly unknown[]) => Promise<Response> };
    }
  ).executor;
}

function observeRequest(gateway: ModelGateway): {
  readonly events: ModelEvent[];
  readonly completed: Promise<ModelEvent[]>;
  readonly usage: Promise<Extract<ModelEvent, { readonly type: "request.usage" }>>;
  readonly terminal: Promise<Extract<ModelEvent, { readonly type: "request.terminal" }>>;
  readonly unsubscribe: () => void;
} {
  const events: ModelEvent[] = [];
  let resolveCompleted: ((events: ModelEvent[]) => void) | undefined;
  const completed = new Promise<ModelEvent[]>((resolve) => {
    resolveCompleted = resolve;
  });
  let resolveUsage!: (usage: Extract<ModelEvent, { readonly type: "request.usage" }>) => void;
  const usage = new Promise<Extract<ModelEvent, { readonly type: "request.usage" }>>((resolve) => {
    resolveUsage = resolve;
  });
  let resolveTerminal!: (
    terminal: Extract<ModelEvent, { readonly type: "request.terminal" }>,
  ) => void;
  const terminal = new Promise<Extract<ModelEvent, { readonly type: "request.terminal" }>>(
    (resolve) => {
      resolveTerminal = resolve;
    },
  );
  const unsubscribe = gateway.subscribe((event) => {
    ModelEventSchema.parse(event);
    events.push(event);
    if (event.type === "request.completed") resolveCompleted?.(events);
    if (event.type === "request.usage") resolveUsage(event);
    if (event.type === "request.terminal") resolveTerminal(event);
  });
  return { events, completed, usage, terminal, unsubscribe };
}

function requestTypes(events: readonly ModelEvent[]): string[] {
  return events.filter((event) => event.type !== "snapshot").map((event) => event.type);
}

function firstSnapshot(
  gateway: ModelGateway,
): Promise<Extract<ModelEvent, { readonly type: "snapshot" }>> {
  return new Promise((resolve) => {
    const unsubscribe = gateway.subscribe((event) => {
      if (event.type !== "snapshot") return;
      unsubscribe();
      resolve(event);
    });
  });
}

/** Replace the upstream send; the profile fallback still observes each attempt. */
function stubForward(gateway: ModelGateway, response: () => Response): void {
  executorOf(gateway).forward = async () => response();
}

/** AI Decide service whose router always chooses the first offered candidate. */
function aiDecideService(): AiDecideRouterService {
  return new AiDecideRouterService(
    {},
    { invoke: () => Promise.resolve(routerResponse("choice_1")) },
  );
}

function routerResponse(choice: string) {
  return {
    response: { answers: { selection: { type: "choice", choice, confidence: 1 } } },
    metadata: { version: "2.0" },
    error_message: null,
  };
}

/** Observation the stubbed AI Decide router returns, with the fields the route reports. */
function aiDecideObservation(selectedModel: string) {
  return AiDecideObservationSchema.parse({
    selectedModel,
    tier: AI_DECIDE_AUTO_TIER,
    route: "databricks-chat",
    source: "router",
    decisionId: crypto.randomUUID(),
    preparationMs: 1,
    routerMs: 1,
  });
}

/** Smart Router invoker that selects one system model on the first call. */
function smartRouterService(model: string): SmartRouterService {
  const invoke = async (): Promise<SmartRouterHttpResponse> => ({
    status: 200,
    headers: new Headers(),
    body: { route_selection: [{ route_option: { model } }] },
  });
  return new SmartRouterService({}, invoke);
}

const memoryStore = {
  async get(): Promise<unknown> {
    return undefined;
  },
  async set(): Promise<void> {},
};

function concreteCases(): Array<
  readonly [ClientProtocol, ModelTarget, Readonly<Record<string, unknown>>]
> {
  const chat = chatTarget("databricks-gpt-chat");
  const anthropic = {
    ...chatTarget("databricks-claude-sonnet"),
    capabilities: {
      ...chatTarget("databricks-claude-sonnet").capabilities,
      responses: false,
      openResponses: false,
      anthropic: true,
    },
  };
  return [
    ["openai-chat", chat, { model: chat.id, messages: [] }],
    ["openai-responses", chat, { model: chat.id, input: "hello" }],
    ["anthropic-messages", anthropic, { model: anthropic.id, messages: [], max_tokens: 16 }],
    ["openai-embeddings", embeddingTarget(), { model: "databricks-gte-large-en", input: "hello" }],
  ];
}

function registry(...targets: ModelTarget[]): ModelRegistry {
  return {
    async list() {
      return targets;
    },
    async search() {
      return targets;
    },
    async resolve(query) {
      return query ? targets.find((target) => target.id === query) : targets[0];
    },
    async refresh() {},
  };
}

function profile(
  name: string,
  workspace: string,
): {
  readonly profile: string;
  readonly workspace: string;
  readonly client: WorkspaceClient;
} {
  return {
    profile: name,
    workspace,
    client: {
      async getHost() {
        return workspace;
      },
      async authenticate(headers: Headers) {
        headers.set("authorization", "Bearer test");
      },
    } as unknown as WorkspaceClient,
  };
}

function chatTarget(id: string): ModelTarget {
  return {
    id,
    aliases: [id],
    displayName: id,
    endpoint: {
      name: id,
      task: "llm/v1/chat",
      modelSource: "foundation",
    },
    capabilities: {
      responses: true,
      openResponses: true,
      chat: true,
      anthropic: false,
      embeddings: false,
      aiGatewayCodex: true,
      tools: true,
      reasoning: true,
      streaming: true,
      parallelTools: true,
      customTools: true,
      structuredOutput: true,
      webSearch: false,
      imageInput: false,
      applyPatch: true,
    },
    reasoningEfforts: ["low", "medium", "high"],
  };
}

function embeddingTarget(): ModelTarget {
  return {
    ...chatTarget("databricks-gte-large-en"),
    endpoint: {
      name: "databricks-gte-large-en",
      task: "llm/v1/embeddings",
      modelSource: "foundation",
    },
    capabilities: {
      ...chatTarget("databricks-gte-large-en").capabilities,
      responses: false,
      openResponses: false,
      chat: false,
      embeddings: true,
      tools: false,
      reasoning: false,
      streaming: false,
      parallelTools: false,
      customTools: false,
      structuredOutput: false,
      applyPatch: false,
    },
    reasoningEfforts: [],
  };
}

describe("ModelGateway encrypted agent messages", () => {
  /** Synthetic Fernet-shaped ciphertext; never a real token. */
  const CIPHERTEXT = "gAAAAAsynthetic-test-ciphertext-not-real==";
  const encryptedBody = (model: string) => ({
    model,
    input: [
      {
        type: "agent_message",
        author: "/root",
        recipient: "/root/worker",
        content: [
          { type: "input_text", text: "Message Type: NEW_TASK\nPayload:\n" },
          { type: "encrypted_content", encrypted_content: CIPHERTEXT },
        ],
      },
    ],
  });
  /** A target that a probe showed reads encrypted agent messages on direct Responses. */
  const readable = (id: string): ModelTarget => ({
    ...chatTarget(id),
    capabilities: {
      ...chatTarget(id).capabilities,
      encryptedAgentMessages: ["databricks-responses"],
    },
  });
  const okResponse = () =>
    Response.json({ id: "resp_1", object: "response", status: "completed", output: [] });
  /** Record each attempted route; answer every attempt with a completed response. */
  function recordRoutes(gateway: ModelGateway): Array<{ model: string; protocol: string }> {
    const routes: Array<{ model: string; protocol: string }> = [];
    executorOf(gateway).forward = async (...args: readonly unknown[]) => {
      const route = args[0] as { target: ModelTarget; upstreamProtocol: string };
      routes.push({ model: route.target.id, protocol: route.upstreamProtocol });
      return okResponse();
    };
    return routes;
  }
  /** AI Decide service that picks the first offered choice and records each menu. */
  function recordingAiDecide(menus: string[][]): AiDecideRouterService {
    return new AiDecideRouterService(
      { aiDecideAffinity: "session" },
      {
        invoke: (_client, request) => {
          const state = request.state[0]?.type === "json" ? request.state[0].data : undefined;
          const candidates = (state as { candidates?: Array<{ id: string }> } | undefined)
            ?.candidates;
          menus.push((candidates ?? []).map(({ id }) => id));
          return Promise.resolve(routerResponse("choice_1"));
        },
      },
    );
  }
  const rejected = async (promise: Promise<Response>) => {
    try {
      const response = await promise;
      return { status: response.status, text: await response.text() };
    } catch (error) {
      const status: unknown = error instanceof Error ? Reflect.get(error, "status") : undefined;
      return { status: typeof status === "number" ? status : 0, text: String(error) };
    }
  };

  it("rejects an explicit model that cannot read them with a 400 and sends nothing", async () => {
    const gateway = gatewayFor({ smartRouter: "false" }, registry(chatTarget("model-plain")));
    const routes = recordRoutes(gateway);
    const result = await rejected(
      gateway.inference("openai-responses", encryptedBody("model-plain"), new Headers(), SIGNAL),
    );
    assert.equal(result.status, 400);
    assert.match(result.text, /encrypted_agent_message/);
    assert.match(result.text, /model-plain/);
    assert.deepEqual(routes, []);
    await gateway.close();
  });

  it("offers AI Decide only models that read them and routes over the probed route", async () => {
    const menus: string[][] = [];
    const aiDecide = recordingAiDecide(menus);
    const gateway = gatewayFor(
      { aiDecideService: aiDecide, smartRouter: "false" },
      registry(chatTarget("model-plain"), readable("model-readable")),
    );
    const routes = recordRoutes(gateway);
    const response = await gateway.inference(
      "openai-responses",
      encryptedBody("ai-decide-auto"),
      new Headers({ "x-dbx-tools-session-id": "encrypted-menu" }),
      SIGNAL,
    );
    await response.text();
    assert.deepEqual(menus, [["model-readable"]]);
    assert.deepEqual(routes, [{ model: "model-readable", protocol: "databricks-responses" }]);
    aiDecide.dispose();
    await gateway.close();
  });

  it("reroutes a session pinned to a model that cannot read them", async () => {
    const menus: string[][] = [];
    const aiDecide = recordingAiDecide(menus);
    const gateway = gatewayFor(
      { aiDecideService: aiDecide, smartRouter: "false" },
      registry(chatTarget("model-plain"), readable("model-readable")),
    );
    const routes = recordRoutes(gateway);
    const headers = new Headers({ "x-dbx-tools-session-id": "encrypted-affinity" });
    const plain = await gateway.inference(
      "openai-responses",
      { model: "ai-decide-auto", input: "Compute 2 + 2." },
      headers,
      SIGNAL,
    );
    await plain.text();
    const encrypted = await gateway.inference(
      "openai-responses",
      encryptedBody("ai-decide-auto"),
      headers,
      SIGNAL,
    );
    await encrypted.text();
    assert.equal(routes[0]?.model, "model-plain");
    assert.equal(routes[1]?.model, "model-readable");
    assert.deepEqual(menus.at(-1), ["model-readable"]);
    aiDecide.dispose();
    await gateway.close();
  });

  it("answers 400 naming the feature when no AI Decide candidate can read them", async () => {
    const aiDecide = recordingAiDecide([]);
    const gateway = gatewayFor(
      { aiDecideService: aiDecide, smartRouter: "false" },
      registry(chatTarget("model-plain")),
    );
    const routes = recordRoutes(gateway);
    const result = await rejected(
      gateway.inference("openai-responses", encryptedBody("ai-decide-auto"), new Headers(), SIGNAL),
    );
    assert.equal(result.status, 400);
    assert.match(result.text, /encrypted_agent_message/);
    assert.deepEqual(routes, []);
    aiDecide.dispose();
    await gateway.close();
  });

  it("sends a readable task to any model as text, with inherited calls answered", async () => {
    const gateway = gatewayFor({ smartRouter: "false" }, registry(chatTarget("model-plain")));
    const bodies: Readonly<Record<string, unknown>>[] = [];
    executorOf(gateway).forward = async (...args: readonly unknown[]) => {
      bodies.push(args[1] as Readonly<Record<string, unknown>>);
      return okResponse();
    };
    const response = await gateway.inference(
      "openai-responses",
      {
        model: "model-plain",
        input: [
          { type: "function_call", call_id: "spawn", name: "spawn_agent", arguments: "{}" },
          {
            type: "agent_message",
            author: "/root",
            recipient: "/root/worker",
            content: [{ type: "encrypted_content", encrypted_content: "Compute 2 + 2." }],
          },
        ],
      },
      new Headers(),
      SIGNAL,
    );
    assert.equal(response.status, 200);
    await response.text();
    assert.equal(bodies.length, 1);
    assert.deepEqual(bodies[0]?.input, [
      { type: "function_call", call_id: "spawn", name: "spawn_agent", arguments: "{}" },
      {
        type: "function_call_output",
        call_id: "spawn",
        output: "No result was recorded for this tool call.",
      },
      {
        type: "agent_message",
        author: "/root",
        recipient: "/root/worker",
        content: [{ type: "input_text", text: "Compute 2 + 2." }],
      },
    ]);
    await gateway.close();
  });

  it("moves the default model to one that reads them and leaves plain requests alone", async () => {
    const gateway = gatewayFor(
      { smartRouter: "false" },
      registry(chatTarget("model-plain"), readable("model-readable")),
    );
    const routes = recordRoutes(gateway);
    const { model: _model, ...defaultBody } = encryptedBody("unused");
    await (await gateway.inference("openai-responses", defaultBody, new Headers(), SIGNAL)).text();
    await (
      await gateway.inference(
        "openai-responses",
        { input: "Compute 2 + 2." },
        new Headers(),
        SIGNAL,
      )
    ).text();
    assert.deepEqual(
      routes.map(({ model }) => model),
      ["model-readable", "model-plain"],
    );
    await gateway.close();
  });
});
