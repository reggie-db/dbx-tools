import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { WorkspaceClient } from "@databricks/appkit";
import {
  ModelGatewayEventSchema,
  type ClientProtocol,
  type ModelGatewayEvent,
  type ModelTarget,
} from "@dbx-tools/shared-model-gateway";

import { ModelGateway } from "../src/gateway.ts";
import {
  ProfileFallback,
  type ModelGatewayProfile,
  type ProfileAvailableOptions,
} from "../src/profile-fallback.ts";
import type { ModelRegistry } from "../src/registry.ts";

const SIGNAL = new AbortController().signal;

describe("ModelGateway gateway-wide events", () => {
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

  it("represents configured, class, and automatic selection without fabricating a model", async () => {
    const target = chatTarget("databricks-gpt-selected");
    const cases = [
      {
        options: { model: target.id, smartRouter: "false" as const },
        source: "configured-default",
        requestedModel: target.id,
        requestedModelClass: undefined,
        headers: new Headers(),
      },
      {
        options: { smartRouter: "false" as const },
        source: "model-class",
        requestedModel: undefined,
        requestedModelClass: "chat-balanced",
        headers: new Headers({ "x-dbx-tools-model-class": "chat-balanced" }),
      },
      {
        options: { smartRouter: "false" as const },
        source: "automatic",
        requestedModel: undefined,
        requestedModelClass: undefined,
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
      assert.equal(started?.requestedModelClass, expected.requestedModelClass);
      assert.equal(completed?.actualModel, target.id);
      observed.unsubscribe();
      await gateway.close();
    }
  });

  it("emits concrete profile fallback attempts and cooldown before one completion", async () => {
    const originalFetch = globalThis.fetch;
    const calls: string[] = [];
    globalThis.fetch = async (input) => {
      const host = new URL(String(input)).host;
      calls.push(host);
      return host.startsWith("primary")
        ? Response.json({ message: "limited", retry_after: 1 }, { status: 429 })
        : Response.json({ ok: true }, { status: 200 });
    };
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
        "attempt.completed",
        "rate-limit.activated",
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
        version: 2,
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
    globalThis.fetch = async (input) => {
      const primary = new URL(String(input)).host.startsWith("primary");
      return primary && primaryLimited
        ? Response.json({ message: "limited", retry_after: 1 }, { status: 429 })
        : Response.json({ ok: true }, { status: 200 });
    };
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
            observation: { selectedModel: string; strategy: "balanced" };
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
          observation: { selectedModel: target.id, strategy: "balanced" },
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
  readonly completed: Promise<ModelGatewayEvent[]>;
  readonly unsubscribe: () => void;
} {
  const events: ModelGatewayEvent[] = [];
  let resolveCompleted: ((events: ModelGatewayEvent[]) => void) | undefined;
  const completed = new Promise<ModelGatewayEvent[]>((resolve) => {
    resolveCompleted = resolve;
  });
  const unsubscribe = gateway.subscribe((event) => {
    ModelGatewayEventSchema.parse(event);
    events.push(event);
    if (event.type === "request.completed") resolveCompleted?.(events);
  });
  return { completed, unsubscribe };
}

function requestTypes(events: readonly ModelGatewayEvent[]): string[] {
  return events.filter((event) => event.type !== "snapshot").map((event) => event.type);
}

function firstSnapshot(
  gateway: ModelGateway,
): Promise<Extract<ModelGatewayEvent, { readonly type: "snapshot" }>> {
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
      class: "chat-balanced",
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
      class: "embedding",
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
