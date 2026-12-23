import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { WorkspaceClient } from "@databricks/appkit";
import {
  MODEL_EVENT_VERSION,
  ModelEventSchema,
  ModelRequestTerminalSchema,
  type ClientProtocol,
  type ModelEvent,
} from "@dbx-tools/shared-model";
import { type ModelTarget } from "@dbx-tools/shared-model-gateway";

import { ModelGateway } from "../src/gateway.ts";
import {
  ProfileFallback,
  type ModelGatewayProfile,
  type ProfileAvailableOptions,
} from "../src/profile-fallback.ts";
import type { ModelRegistry } from "../src/registry.ts";

const SIGNAL = new AbortController().signal;

describe("ModelGateway gateway-wide events", () => {
  it("correlates first output, visible text, finish reason, and usage without reading ahead", async () => {
    const target = chatTarget("databricks-gpt-output");
    const gateway = new ModelGateway({ events: true, smartRouter: "false" }, registry(target));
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
    const gateway = new ModelGateway({ events: true, smartRouter: "false" }, registry(target));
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
    const gateway = new ModelGateway({ events: true, smartRouter: "false" }, registry(target));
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
    const gateway = new ModelGateway({ events: true, smartRouter: "false" }, registry(target));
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
    const gateway = new ModelGateway(
      {
        events: true,
        rateLimitFallbackModel: ["gpt-sol:model-1,model-2"],
        smartRouter: "false",
      },
      registry(first, second),
    );
    let attempts = 0;
    (
      gateway as unknown as {
        forwardChainAttempt(...args: readonly unknown[]): Promise<Response>;
      }
    ).forwardChainAttempt = async () => {
      attempts += 1;
      return attempts === 1
        ? Response.json({ message: "limited" }, { status: 429 })
        : Response.json({ usage: { prompt_tokens: 6, completion_tokens: 2 } });
    };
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
      const gateway = new ModelGateway({ events: true, smartRouter: "false" }, registry(target));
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

  it("represents configured, catalog-group, and automatic selection without fabricating a model", async () => {
    const target = chatTarget("databricks-gpt-selected");
    const cases = [
      {
        options: { model: target.id, smartRouter: "false" as const },
        source: "configured-default",
        requestedModel: target.id,
        requestedModelGroup: undefined,
        headers: new Headers(),
      },
      {
        options: { smartRouter: "false" as const },
        source: "model-group",
        requestedModel: undefined,
        requestedModelGroup: "advanced",
        headers: new Headers({ "x-dbx-tools-model-group": "advanced" }),
      },
      {
        options: { smartRouter: "false" as const },
        source: "automatic",
        requestedModel: undefined,
        requestedModelGroup: undefined,
        headers: new Headers(),
      },
    ] as const;

    for (const expected of cases) {
      const gateway = new ModelGateway({ events: true, ...expected.options }, registry(target));
      stubForward(gateway, () => Response.json({ ok: true }));
      const observed = observeRequest(gateway);

      await gateway.inference("openai-chat", { messages: [] }, expected.headers, SIGNAL);
      const events = await observed.completed;
      const started = events.find((event) => event.type === "request.started");
      const completed = events.find((event) => event.type === "request.completed");

      assert.equal(started?.selectionSource, expected.source);
      assert.equal(started?.requestedModel, expected.requestedModel);
      assert.equal(started?.requestedModelGroup, expected.requestedModelGroup);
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
      (gateway as unknown as { profileFallback: ProfileFallback }).profileFallback =
        new ProfileFallback(profiles as readonly ModelGatewayProfile[], { now: () => now });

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
    for (const virtual of ["smart-router", "ai-decide"] as const) {
      const target = chatTarget(`databricks-${virtual}-selected`);
      const gateway = new ModelGateway({ events: true }, registry(target));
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
          select(): Promise<{
            endpoint: NonNullable<ModelTarget["endpoint"]>;
            route: { id: string; description: string };
            observation: {
              selectedModel: string;
              objective: "automatic";
              route: string;
              preparationMs: number;
              routerMs: number;
            };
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
        internals.aiDecide.select = async () => ({
          endpoint: target.endpoint!,
          route: { id: "databricks-chat", description: "Direct Databricks Chat transport." },
          observation: {
            selectedModel: target.id,
            objective: "automatic",
            route: "databricks-chat",
            preparationMs: 1,
            routerMs: 1,
          },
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

      assert.deepEqual(requestTypes(events), [
        "request.started",
        "attempt.completed",
        "request.completed",
      ]);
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
    const gateway = new ModelGateway({ events: true }, registry(target));
    const internals = gateway as unknown as {
      aiDecide: {
        select(input: unknown): Promise<{
          endpoint: NonNullable<ModelTarget["endpoint"]>;
          route: { id: string; description: string };
          observation: {
            selectedModel: string;
            objective: "automatic";
            route: string;
            preparationMs: number;
            routerMs: number;
          };
        }>;
      };
      forward(
        route: unknown,
        body: Readonly<Record<string, unknown>>,
        headers: Headers,
        signal: AbortSignal,
        observations?: ProfileAvailableOptions,
      ): Promise<Response>;
    };
    let selectionInput: unknown;
    internals.aiDecide.select = async (input) => {
      selectionInput = input;
      return {
        endpoint: target.endpoint!,
        route: { id: "databricks-chat", description: "Direct Databricks Chat transport." },
        observation: {
          selectedModel: target.id,
          objective: "automatic",
          route: "databricks-chat",
          preparationMs: 1,
          routerMs: 1,
        },
      };
    };
    const body = {
      model: "ai-decide",
      messages: [{ role: "user", content: "route this" }],
      metadata: { retained: true },
    };
    const before = structuredClone(body);
    let forwarded: Readonly<Record<string, unknown>> | undefined;
    internals.forward = async (_route, value, _headers, _signal, observations) => {
      forwarded = value;
      observations?.onAttempt?.({ model: target.id, profileIndex: 0, status: 200 });
      return Response.json({ ok: true });
    };

    await gateway.inference("openai-chat", body, new Headers(), SIGNAL);

    assert.deepEqual(body, before);
    assert.deepEqual(forwarded, before);
    assert.deepEqual(selectionInput, {
      source: "messages",
      messages: [{ role: "user", content: "route this" }],
    });
    await gateway.close();
  });

  it("keeps a named chain to one logical lifecycle", async () => {
    const first = chatTarget("model-1");
    const second = chatTarget("model-2");
    const gateway = new ModelGateway(
      {
        events: true,
        rateLimitFallbackModel: ["gpt-sol:model-1,model-2"],
        smartRouter: "false",
      },
      registry(first, second),
    );
    const mutable = gateway as unknown as {
      forwardChainAttempt(...input: readonly unknown[]): Promise<Response>;
    };
    let attempts = 0;
    mutable.forwardChainAttempt = async () => {
      attempts += 1;
      return new Response(null, { status: attempts === 1 ? 429 : 200 });
    };
    const observed = observeRequest(gateway);

    await gateway.inference(
      "openai-chat",
      { model: "databricks/gpt-sol", messages: [{ role: "user", content: "hello" }] },
      new Headers(),
      SIGNAL,
    );
    const events = await observed.completed;

    const started = events.find((event) => event.type === "request.started");
    const completed = events.find((event) => event.type === "request.completed");
    assert.equal(started?.requestedModel, "databricks/gpt-sol");
    assert.equal(completed?.requestedModel, "databricks/gpt-sol");
    assert.equal(events.filter(({ type }) => type === "request.started").length, 1);
    assert.equal(events.filter(({ type }) => type === "request.completed").length, 1);
    assert.equal(events.filter(({ type }) => type === "attempt.completed").length, 2);
    assert.equal(events.filter(({ type }) => type === "chain.moved").length, 1);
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
    const gateway = new ModelGateway({ events: true, smartRouter: "false" }, registry(target));
    const controller = new AbortController();
    const mutable = gateway as unknown as {
      forward(...input: readonly unknown[]): Promise<Response>;
    };
    mutable.forward = async () => {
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
    const gateway = new ModelGateway({ events: true, smartRouter: "false" }, registry());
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
      const gateway = new ModelGateway({ events: enabled, smartRouter: "false" }, registry(target));
      let receivedObservations: ProfileAvailableOptions | undefined;
      const mutable = gateway as unknown as {
        forward(
          route: unknown,
          body: unknown,
          headers: Headers,
          signal: AbortSignal,
          observations?: ProfileAvailableOptions,
        ): Promise<Response>;
      };
      mutable.forward = async (_route, _body, _headers, _signal, observations) => {
        receivedObservations = observations;
        observations?.onAttempt?.({ model: target.id, profileIndex: 0, status: 200 });
        return Response.json({ ok: true });
      };

      await gateway.inference(
        "openai-chat",
        { model: target.id, messages: [] },
        new Headers(),
        SIGNAL,
      );

      assert.equal(receivedObservations === undefined, !enabled);
      if (enabled) {
        const snapshot = await firstSnapshot(gateway);
        assert.equal(snapshot.requests, 1);
        assert.equal(snapshot.attempts, 1);
        assert.deepEqual(snapshot.statuses, { "200": 1 });
      }
      await gateway.close();
    }
  });
});

function observeRequest(gateway: ModelGateway): {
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
  return { completed, usage, terminal, unsubscribe };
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

function stubForward(gateway: ModelGateway, response: () => Response): void {
  const mutable = gateway as unknown as {
    forward(
      route: unknown,
      body: unknown,
      headers: Headers,
      signal: AbortSignal,
      observations?: ProfileAvailableOptions,
    ): Promise<Response>;
  };
  mutable.forward = async (_route, _body, _headers, _signal, observations) => {
    const value = response();
    observations?.onAttempt?.({ model: "model", profileIndex: 0, status: value.status });
    return value;
  };
}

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
