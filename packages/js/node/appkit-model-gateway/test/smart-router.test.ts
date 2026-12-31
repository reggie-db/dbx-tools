import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { WorkspaceClient } from "@databricks/appkit";
import type { ReasoningEffort } from "@dbx-tools/shared-model";
import type {
  ModelCapabilities,
  ModelTarget,
  RequestedFeatures,
  SmartRouterObservation,
} from "@dbx-tools/shared-model-gateway";

import type { ProbeStore } from "../src/_probe-cache.ts";
import type { RouterAttempt } from "../src/_router-events.ts";
import {
  capInstruction,
  formatRationale,
  parseRoutingExplanation,
  SmartModelRouter,
  SmartRouterContextBuilder,
  SmartRouterService,
  smartRouterCandidates,
  type SmartRouterCandidate,
  type SmartRouterHttpResponse,
  type SmartRouterRuntime,
  type SmartRouterSettings,
  type SmartRouterStore,
} from "../src/smart-router.ts";

const FEATURES: RequestedFeatures = {
  background: false,
  customTools: false,
  parallelTools: false,
  previousResponse: false,
  reasoning: false,
  storage: false,
  structuredOutput: false,
  tools: true,
  unsupportedOpenResponsesTools: false,
  webSearch: false,
  imageInput: false,
  applyPatch: false,
};

const SETTINGS: Partial<SmartRouterSettings> = {
  routerProbeRefreshMs: 60_000,
  routerProbeTtlMs: 60_000,
  retryBackoffMaxMs: 5_000,
  retryBackoffMs: 1_000,
  smartRouterAcceptEffort: false,
  smartRouterContextTokenBudget: 4_096,
  smartRouterFailOpen: true,
  smartRouterInstructionMaxChars: 8_192,
  smartRouterMaxRouteOptions: 128,
  smartRouterMinAttemptMs: 5_000,
  smartRouterName: "stable",
  smartRouterPinTtlMs: 7_200_000,
  smartRouterRetries: 2,
  smartRouterRetryAfterMaxMs: 60_000,
  smartRouterTimeoutMs: 10_000,
};

/** Fake clock: sleeps advance time, jitter is fixed for deterministic delays. */
class FakeClock implements SmartRouterRuntime {
  private current = 1_000_000;
  readonly sleeps: number[] = [];
  jitter = 0;

  readonly now = (): number => this.current;

  readonly random = (): number => this.jitter;

  readonly sleep = (ms: number): Promise<void> => {
    this.sleeps.push(ms);
    this.current += ms;
    return Promise.resolve();
  };

  advance(ms: number): void {
    this.current += ms;
  }
}

interface RecordedCall {
  readonly path: string;
  readonly body: Record<string, unknown>;
  readonly headers: Headers;
  readonly timeoutMs: number;
}

/** Scripted invoker that records every call. */
function scripted(
  respond: (
    call: RecordedCall,
    index: number,
  ) => SmartRouterHttpResponse | Promise<SmartRouterHttpResponse>,
) {
  const calls: RecordedCall[] = [];
  const invoke = async (
    _client: WorkspaceClient,
    path: string,
    body: unknown,
    options: { headers: Headers; timeoutMs: number },
  ): Promise<SmartRouterHttpResponse> => {
    const call: RecordedCall = {
      path,
      body: body as Record<string, unknown>,
      headers: options.headers,
      timeoutMs: options.timeoutMs,
    };
    calls.push(call);
    return respond(call, calls.length);
  };
  return { calls, invoke };
}

function picked(
  model: string,
  params?: Record<string, unknown>,
  rationale?: string,
): SmartRouterHttpResponse {
  return {
    status: 200,
    headers: new Headers(),
    body: {
      route_selection: [{ route_option: { model }, ...(params ? { params } : {}) }],
      ...(rationale !== undefined ? { rationale } : {}),
    },
  };
}

function httpStatus(status: number, headers: Record<string, string> = {}): SmartRouterHttpResponse {
  return { status, headers: new Headers(headers) };
}

const MESSAGES = [
  { role: "user", content: "First assignment for the subagent." },
  { role: "assistant", content: "Working on it." },
  { role: "user", content: "Now refactor the authorization layer." },
];

describe("Smart Router request", () => {
  it("sends the route body and attribution headers without a policy version", async () => {
    const clock = new FakeClock();
    const inv = scripted(() => picked("system.ai.claude-balanced"));
    const service = new SmartRouterService(SETTINGS, inv.invoke, undefined, clock);
    const incoming = new Headers({
      "x-claude-code-session-id": "session-1",
      "x-claude-code-agent-id": "agent-1",
      "x-unrelated": "ignored",
    });

    const result = await service.select(MESSAGES, smartRouterCandidates(targets(), "claude"), {
      client: fakeClient(),
      headers: incoming,
    });

    const [call] = inv.calls;
    assert.equal(call?.path, "/ai-gateway/routing/v1/routes:select");
    assert.deepEqual(call?.body.route_selector, { router_name: "stable" });
    assert.deepEqual(
      (call?.body.task as { prompt: string }).prompt,
      "First assignment for the subagent.",
    );
    assert.equal(call?.headers.get("x-claude-code-session-id"), "session-1");
    assert.equal(call?.headers.get("x-claude-code-agent-id"), "agent-1");
    assert.equal(call?.headers.get("x-unrelated"), null);
    assert.match(call?.headers.get("user-agent") ?? "", /^@dbx-tools\/appkit-model-gateway\//);
    assert.equal(result.harness, "claude");
    service.dispose();
  });

  it("sends the capped latest instruction only when a policy version is set", async () => {
    const latest = `${"x".repeat(500)}tail`;
    const messages = [
      { role: "user", content: "Start" },
      { role: "user", content: latest },
    ];
    const withPolicy = scripted(() => picked("system.ai.gpt-fast"));
    const service = new SmartRouterService(
      { ...SETTINGS, smartRouterPolicyVersion: "2026-12-01", smartRouterInstructionMaxChars: 300 },
      withPolicy.invoke,
      undefined,
      new FakeClock(),
    );
    await service.select(messages, smartRouterCandidates(targets(), "codex"), {
      client: fakeClient(),
    });
    const config = withPolicy.calls[0]?.body.route_selector as {
      config: { smart_router: { policy_version: string; latest_user_instruction: string } };
    };
    assert.equal(config.config.smart_router.policy_version, "2026-12-01");
    assert.equal(config.config.smart_router.latest_user_instruction.length, 300);
    assert.ok(config.config.smart_router.latest_user_instruction.endsWith("tail"));
    service.dispose();

    const withoutPolicy = scripted(() => picked("system.ai.gpt-fast"));
    const plain = new SmartRouterService(
      SETTINGS,
      withoutPolicy.invoke,
      undefined,
      new FakeClock(),
    );
    await plain.select(messages, smartRouterCandidates(targets(), "codex"), {
      client: fakeClient(),
    });
    assert.equal(
      (withoutPolicy.calls[0]?.body.route_selector as Record<string, unknown>).config,
      undefined,
    );
    plain.dispose();
  });

  it("caps route options with the newest Claude family models first", async () => {
    const inv = scripted(() => picked("system.ai.claude-opus-4-7"));
    const service = new SmartRouterService(
      { ...SETTINGS, smartRouterMaxRouteOptions: 3 },
      inv.invoke,
      undefined,
      new FakeClock(),
    );
    const models = [
      "system.ai.claude-haiku-4-5",
      "system.ai.claude-sonnet-4-5",
      "system.ai.claude-sonnet-4-6",
      "system.ai.claude-opus-4-6",
      "system.ai.claude-opus-4-7",
      "system.ai.gpt-fast",
    ];
    await service.select(MESSAGES, claudeCandidates(models), { client: fakeClient() });
    const sent = (inv.calls[0]?.body.route_options as { model: string }[]).map(
      (option) => option.model,
    );
    assert.deepEqual(sent, [
      "system.ai.claude-opus-4-7",
      "system.ai.claude-sonnet-4-6",
      "system.ai.claude-haiku-4-5",
    ]);
    service.dispose();
  });

  it("dedupes route options by exact string", async () => {
    const inv = scripted(() => picked("system.ai.gpt-fast"));
    const service = new SmartRouterService(SETTINGS, inv.invoke, undefined, new FakeClock());
    await service.select(
      MESSAGES,
      claudeCandidates(["system.ai.gpt-fast", "system.ai.gpt-fast", "system.ai.GPT-FAST"]),
      { client: fakeClient() },
    );
    const sent = (inv.calls[0]?.body.route_options as { model: string }[]).map(
      (option) => option.model,
    );
    assert.deepEqual(sent, ["system.ai.gpt-fast", "system.ai.GPT-FAST"]);
    service.dispose();
  });

  it("uses the first user message as the bounded task prompt", async () => {
    const builder = new SmartRouterContextBuilder(1_024);
    const context = await builder.analyze(MESSAGES);
    assert.equal(context.prompt, "First assignment for the subagent.");
    assert.equal(context.latestUserInstruction, "Now refactor the authorization layer.");
  });

  it("caps instructions by characters and UTF-8 bytes", () => {
    assert.equal(capInstruction("abcdef", 4), "cdef");
    assert.equal(capInstruction("é".repeat(10), 6), "ééé");
    assert.equal(capInstruction("😀😀", 3), "");
  });
});

describe("Smart Router response", () => {
  it("requires the pick to equal an offered model string exactly", async () => {
    const inv = scripted(() => picked("SYSTEM.AI.GPT-FAST"));
    const service = new SmartRouterService(SETTINGS, inv.invoke, undefined, new FakeClock());
    await assert.rejects(
      service.select(MESSAGES, claudeCandidates(["system.ai.gpt-fast"]), { client: fakeClient() }),
      { message: "router selected a model it was not offered" },
    );
    service.dispose();
  });

  it("maps an exact pick back to its candidate value", async () => {
    const inv = scripted(() => picked("system.ai.gpt-fast", undefined, "Routine work."));
    const service = new SmartRouterService(SETTINGS, inv.invoke, undefined, new FakeClock());
    const result = await service.select(MESSAGES, claudeCandidates(["system.ai.gpt-fast"]), {
      client: fakeClient(),
    });
    assert.equal(result.routeModel, "system.ai.gpt-fast");
    assert.equal(result.rationale, "Routine work.");
    service.dispose();
  });

  it("reports a missing selection as a fixed failure", async () => {
    const inv = scripted(() => ({ status: 200, headers: new Headers(), body: {} }));
    const service = new SmartRouterService(SETTINGS, inv.invoke, undefined, new FakeClock());
    await assert.rejects(
      service.select(MESSAGES, claudeCandidates(["system.ai.gpt-fast"]), { client: fakeClient() }),
      { message: "router returned no model selection" },
    );
    service.dispose();
  });

  it("drops invalid explanation fields without failing the decision", async () => {
    const inv = scripted(() =>
      picked("system.ai.gpt-fast", {
        routing_explanation: { selected_model: "system.ai.other", summary: "x", models: [] },
        canonical_model: "x".repeat(200),
        router_version: "task_v3",
        task_tier: "High",
        served_tier: "High",
        extra_field: { kept: true },
      }),
    );
    const service = new SmartRouterService(SETTINGS, inv.invoke, undefined, new FakeClock());
    const result = await service.select(MESSAGES, claudeCandidates(["system.ai.gpt-fast"]), {
      client: fakeClient(),
    });
    assert.equal(result.explanation, undefined);
    assert.equal(result.canonicalModel?.length, 160);
    assert.deepEqual(result.params?.extra_field, { kept: true });
    service.dispose();
  });
});

describe("Smart Router retries and deadline", () => {
  it("retries 429 after Retry-After plus jitter", async () => {
    const clock = new FakeClock();
    clock.jitter = 0.5;
    const inv = scripted((_call, index) =>
      index === 1 ? httpStatus(429, { "retry-after": "2" }) : picked("system.ai.gpt-fast"),
    );
    const service = new SmartRouterService(SETTINGS, inv.invoke, undefined, clock);
    await service.select(MESSAGES, claudeCandidates(["system.ai.gpt-fast"]), {
      client: fakeClient(),
    });
    assert.equal(inv.calls.length, 2);
    assert.deepEqual(clock.sleeps, [2_125]);
    service.dispose();
  });

  it("caps Retry-After at smartRouterRetryAfterMaxMs", async () => {
    const clock = new FakeClock();
    const inv = scripted((_call, index) =>
      index === 1 ? httpStatus(429, { "retry-after": "120" }) : picked("system.ai.gpt-fast"),
    );
    const service = new SmartRouterService(
      { ...SETTINGS, smartRouterRetryAfterMaxMs: 1_000 },
      inv.invoke,
      undefined,
      clock,
    );
    await service.select(MESSAGES, claudeCandidates(["system.ai.gpt-fast"]), {
      client: fakeClient(),
    });
    assert.deepEqual(clock.sleeps, [1_000]);
    service.dispose();
  });

  it("retries 503 with capped exponential backoff when Retry-After is absent", async () => {
    const clock = new FakeClock();
    const inv = scripted((_call, index) =>
      index <= 2 ? httpStatus(503) : picked("system.ai.gpt-fast"),
    );
    const service = new SmartRouterService(SETTINGS, inv.invoke, undefined, clock);
    await service.select(MESSAGES, claudeCandidates(["system.ai.gpt-fast"]), {
      client: fakeClient(),
    });
    assert.equal(inv.calls.length, 3);
    assert.deepEqual(clock.sleeps, [1_000, 2_000]);
    service.dispose();
  });

  it("does not retry other HTTP statuses", async () => {
    for (const status of [400, 500, 502]) {
      const inv = scripted(() => httpStatus(status));
      const service = new SmartRouterService(SETTINGS, inv.invoke, undefined, new FakeClock());
      await assert.rejects(
        service.select(MESSAGES, claudeCandidates(["system.ai.gpt-fast"]), {
          client: fakeClient(),
        }),
        { status, message: `router returned HTTP ${status}` },
      );
      assert.equal(inv.calls.length, 1);
      service.dispose();
    }
  });

  it("skips a retry that cannot leave the minimum attempt time", async () => {
    const clock = new FakeClock();
    const inv = scripted(() => httpStatus(429, { "retry-after": "6" }));
    const service = new SmartRouterService(SETTINGS, inv.invoke, undefined, clock);
    await assert.rejects(
      service.select(MESSAGES, claudeCandidates(["system.ai.gpt-fast"]), { client: fakeClient() }),
      { status: 429 },
    );
    assert.equal(inv.calls.length, 1);
    assert.deepEqual(clock.sleeps, []);
    service.dispose();
  });

  it("keeps one absolute deadline across attempts", async () => {
    const clock = new FakeClock();
    const inv = scripted((_call, index) =>
      index === 1 ? httpStatus(503, { "retry-after": "1" }) : picked("system.ai.gpt-fast"),
    );
    const service = new SmartRouterService(SETTINGS, inv.invoke, undefined, clock);
    await service.select(MESSAGES, claudeCandidates(["system.ai.gpt-fast"]), {
      client: fakeClient(),
    });
    assert.equal(inv.calls[0]?.timeoutMs, 10_000);
    assert.equal(inv.calls[1]?.timeoutMs, 9_000);
    service.dispose();
  });

  it("discards a result that arrives after the deadline", async () => {
    const clock = new FakeClock();
    const inv = scripted(async () => {
      clock.advance(10_001);
      return picked("system.ai.gpt-fast");
    });
    const service = new SmartRouterService(SETTINGS, inv.invoke, undefined, clock);
    await assert.rejects(
      service.select(MESSAGES, claudeCandidates(["system.ai.gpt-fast"]), { client: fakeClient() }),
      { message: "router request timed out" },
    );
    assert.equal(inv.calls.length, 1);
    service.dispose();
  });

  it("reports each HTTP attempt to the router observer", async () => {
    const clock = new FakeClock();
    const inv = scripted((_call, index) =>
      index === 1 ? httpStatus(503) : picked("system.ai.gpt-fast"),
    );
    const started: Pick<RouterAttempt, "attempt">[] = [];
    const completed: RouterAttempt[] = [];
    const service = new SmartRouterService(SETTINGS, inv.invoke, undefined, clock);
    await service.select(MESSAGES, claudeCandidates(["system.ai.gpt-fast"]), {
      client: fakeClient(),
      observer: {
        started: (attempt) => started.push(attempt),
        completed: (attempt) => completed.push(attempt),
      },
    });
    assert.deepEqual(
      started.map((attempt) => attempt.attempt),
      [1, 2],
    );
    assert.equal(completed[0]?.status, 503);
    assert.equal(completed[0]?.router, "smart-router");
    assert.equal(completed[0]?.profileIndex, 0);
    assert.equal(completed[1]?.status, 200);
    assert.equal(completed[1]?.errorCategory, undefined);
    service.dispose();
  });
});

describe("Smart Router fail-open", () => {
  it("returns the fallback target with a fixed failure reason", async () => {
    const inv = scripted(() => httpStatus(500));
    const router = new SmartModelRouter(
      SETTINGS,
      serviceFor(inv.invoke),
      new MemoryStore(),
      fakeClient(),
    );
    const result = await router.resolve({
      ...common(),
      body: body(MESSAGES),
      fallbackTarget: () => Promise.resolve(targets()[0]),
    });
    assert.equal(result.target.id, "fast");
    assert.equal(result.observation.source, "fallback");
    assert.equal(result.observation.failure, "router returned HTTP 500");
    assert.equal(result.reasoningEffort, undefined);
  });

  it("throws without a fallback target or when fail-open is off", async () => {
    const inv = scripted(() => httpStatus(500));
    const router = new SmartModelRouter(
      SETTINGS,
      serviceFor(inv.invoke),
      new MemoryStore(),
      fakeClient(),
    );
    await assert.rejects(router.resolve({ ...common(), body: body(MESSAGES) }), { status: 500 });

    const closed = new SmartModelRouter(
      { ...SETTINGS, smartRouterFailOpen: false },
      serviceFor(inv.invoke),
      new MemoryStore(),
      fakeClient(),
    );
    await assert.rejects(
      closed.resolve({
        ...common(),
        body: body(MESSAGES),
        fallbackTarget: () => Promise.resolve(targets()[0]),
      }),
      { status: 500 },
    );
  });
});

describe("Smart Router pinning", () => {
  it("pins per session and agent and renews the idle TTL on reuse", async () => {
    const inv = scripted(() => picked("system.ai.gpt-thinking"));
    const store = new MemoryStore();
    const router = new SmartModelRouter(SETTINGS, serviceFor(inv.invoke), store, fakeClient());
    const withAgent = (agent: string) => ({
      ...common(),
      protocol: "anthropic-messages" as const,
      headers: new Headers({ "x-claude-code-session-id": "s1", "x-claude-code-agent-id": agent }),
      body: body(MESSAGES),
    });

    const first = await router.resolve(withAgent("a1"));
    const reused = await router.resolve(withAgent("a1"));
    const otherAgent = await router.resolve(withAgent("a2"));

    assert.equal(first.observation.source, "router");
    assert.equal(reused.observation.source, "pin");
    assert.equal(reused.target.id, "thinking");
    assert.equal(otherAgent.observation.source, "router");
    assert.equal(inv.calls.length, 2);
    assert.equal(store.ttlMs.at(-1), 7_200_000);
    assert.equal(store.writes, 3);
  });

  it("keeps the logical-turn key for requests without attribution headers", async () => {
    const inv = scripted(() => picked("system.ai.gpt-thinking"));
    const router = new SmartModelRouter(
      SETTINGS,
      serviceFor(inv.invoke),
      new MemoryStore(),
      fakeClient(),
    );
    const continuation = [
      ...MESSAGES,
      { role: "assistant", content: "", tool_calls: [{ id: "1" }] },
      { role: "tool", content: "completed" },
    ];
    await router.resolve({ ...common(), body: body(MESSAGES) });
    const second = await router.resolve({ ...common(), body: body(continuation) });
    assert.equal(second.observation.source, "pin");
    assert.equal(inv.calls.length, 1);
  });
});

describe("Smart Router explanation and rationale", () => {
  it("sanitizes a JSON-string explanation and enforces the limits", () => {
    const raw = JSON.stringify({
      summary: "\u001b[31mPick\u001b[0m this\u0007 model\n\nnow",
      selected_model: "system.ai.gpt-thinking",
      task_understanding: ["a".repeat(300)],
      models: [
        { id: "system.ai.gpt-thinking", reason: "best\u0000fit", selected: true, considered: true },
        { id: "system.ai.gpt-fast", reason: "cheaper", selected: false, considered: true },
      ],
      quality_estimate: 0.9,
      estimated_cost_usd: -1,
      components: { Quality: 1, "bad key!": 2 },
    });
    const explanation = parseRoutingExplanation(
      raw,
      ["system.ai.gpt-thinking", "system.ai.gpt-fast"],
      "system.ai.gpt-thinking",
    );
    assert.equal(explanation?.summary, "Pick this model now");
    assert.equal(explanation?.models[0]?.reason, "best fit");
    assert.equal(explanation?.taskUnderstanding?.[0]?.length, 240);
    assert.equal(explanation?.qualityEstimate, 0.9);
    assert.equal(explanation?.estimatedCostUsd, undefined);
    assert.equal(explanation?.components, undefined);
  });

  it("drops the whole explanation when the selection or model ids do not match", () => {
    const explanation = {
      summary: "Summary",
      selected_model: "system.ai.gpt-thinking",
      models: [{ id: "system.ai.gpt-thinking", reason: "r", selected: true, considered: true }],
    };
    assert.equal(
      parseRoutingExplanation(explanation, ["system.ai.gpt-thinking"], "system.ai.gpt-fast"),
      undefined,
    );
    assert.equal(
      parseRoutingExplanation(
        {
          ...explanation,
          models: [{ id: "system.ai.unknown", reason: "r", selected: true, considered: true }],
        },
        ["system.ai.gpt-thinking"],
        "system.ai.gpt-thinking",
      ),
      undefined,
    );
  });

  it("formats task_v3 rationales from exact sentences only", () => {
    const params = {
      router_version: "task_v3",
      task_tier: "Low",
      served_tier: "High",
      profiler_status: "ok",
      task_profile: { localization_burden: "explicit_target", scope: "localized" },
      evidence_spans: ["fix it"],
    };
    const raw =
      "Picked for the request. Request: “fix it”. Your configured model availability requires service at High.";
    assert.equal(
      formatRationale(params, raw),
      "This task has a clear target and limited scope. A higher-tier model was selected because the requested tier isn't available.",
    );
    assert.equal(formatRationale({ ...params, router_version: "other" }, raw), raw);
    assert.equal(formatRationale({ ...params, served_tier: "Low", task_tier: "High" }, raw), raw);
    assert.equal(formatRationale(params, "No ending here."), "No ending here.");
  });

  it("formats a same-tier task_v3 rationale from the first matching profile dimension", () => {
    const params = {
      router_version: "task_v3",
      task_tier: "High",
      served_tier: "High",
      profiler_status: "ok",
      task_profile: { scope: "cross_cutting", reasoning_depth: "open_ended" },
      evidence_spans: "refactor auth",
    };
    const raw = "Routed. Request: “refactor auth”.";
    assert.equal(formatRationale(params, raw), "This task spans several components.");
  });
});

describe("Smart Router reasoning effort", () => {
  const ACCEPT = { ...SETTINGS, smartRouterAcceptEffort: true };

  it("applies high or max only when enabled, clamped to the target, and only without an explicit effort", async () => {
    const inv = scripted(() => picked("system.ai.gpt-thinking", { reasoning_effort: "max" }));
    const router = new SmartModelRouter(
      ACCEPT,
      serviceFor(inv.invoke, ACCEPT),
      new MemoryStore(),
      fakeClient(),
    );
    const applied = await router.resolve({ ...common(), body: body(MESSAGES) });
    assert.equal(applied.reasoningEffort, "high");
    assert.equal(applied.observation.reasoningEffort, "high");

    const explicit = await new SmartModelRouter(
      ACCEPT,
      serviceFor(inv.invoke, ACCEPT),
      new MemoryStore(),
      fakeClient(),
    ).resolve({
      ...common(),
      body: { ...body(MESSAGES), reasoning: { effort: "low" } },
    });
    assert.equal(explicit.reasoningEffort, undefined);
  });

  it("never lowers a routed effort to none or minimal", async () => {
    const inv = scripted(() => picked("system.ai.gpt-thinking", { reasoning_effort: "high" }));
    const offOrXhigh = common().targets.map((candidate) => ({
      ...candidate,
      reasoningEfforts: ["none", "minimal", "xhigh"] satisfies ReasoningEffort[],
    }));
    const applied = await new SmartModelRouter(
      ACCEPT,
      serviceFor(inv.invoke, ACCEPT),
      new MemoryStore(),
      fakeClient(),
    ).resolve({ ...common(), targets: offOrXhigh, body: body(MESSAGES) });
    assert.equal(applied.reasoningEffort, "xhigh");
  });

  it("ignores provider_default and disabled acceptance", async () => {
    const inv = scripted(() => picked("system.ai.gpt-thinking", { reasoning_effort: "max" }));
    const off = await new SmartModelRouter(
      SETTINGS,
      serviceFor(inv.invoke),
      new MemoryStore(),
      fakeClient(),
    ).resolve({ ...common(), body: body(MESSAGES) });
    assert.equal(off.reasoningEffort, undefined);

    const inv2 = scripted(() =>
      picked("system.ai.gpt-thinking", { reasoning_effort: "provider_default" }),
    );
    const provider = await new SmartModelRouter(
      ACCEPT,
      serviceFor(inv2.invoke, ACCEPT),
      new MemoryStore(),
      fakeClient(),
    ).resolve({ ...common(), body: body(MESSAGES) });
    assert.equal(provider.observation.reasoningEffort, undefined);
  });
});

describe("Smart Router availability probe", () => {
  it("uses routes:validate with only the menu and router name", async () => {
    const inv = scripted(() => ({
      status: 200,
      headers: new Headers(),
      body: { is_supported: true },
    }));
    const service = new SmartRouterService(
      SETTINGS,
      inv.invoke,
      new MemoryProbeStore(),
      new FakeClock(),
    );
    const enabled = await service.isEnabled(claudeCandidates(["system.ai.gpt-fast"]), fakeClient());
    assert.equal(enabled, true);
    assert.equal(inv.calls[0]?.path, "/ai-gateway/routing/v1/routes:validate");
    assert.deepEqual(Object.keys(inv.calls[0]?.body ?? {}).sort(), [
      "route_options",
      "route_selector",
    ]);
    assert.equal(inv.calls[0]?.timeoutMs, 10_000);
    service.dispose();
  });

  it("treats 404 as enabled and is_supported false, failures, and throws as disabled", async () => {
    const cases: [
      string,
      () => SmartRouterHttpResponse | Promise<SmartRouterHttpResponse>,
      boolean,
    ][] = [
      ["404", () => httpStatus(404), true],
      [
        "unsupported",
        () => ({ status: 200, headers: new Headers(), body: { is_supported: false } }),
        false,
      ],
      ["server error", () => httpStatus(500), false],
      ["throws", () => Promise.reject(new Error("network down")), false],
    ];
    for (const [name, respond, expected] of cases) {
      const inv = scripted(respond);
      const service = new SmartRouterService(
        SETTINGS,
        inv.invoke,
        new MemoryProbeStore(),
        new FakeClock(),
      );
      assert.equal(
        await service.isEnabled(claudeCandidates(["system.ai.gpt-fast"]), fakeClient()),
        expected,
        name,
      );
      service.dispose();
    }
  });
});

function serviceFor(
  invoke: ReturnType<typeof scripted>["invoke"],
  settings: Partial<SmartRouterSettings> = SETTINGS,
): SmartRouterService {
  return new SmartRouterService(settings, invoke, undefined, new FakeClock());
}

function common() {
  return {
    protocol: "openai-chat" as const,
    headers: new Headers(),
    features: FEATURES,
    targets: targets(),
    preferSystemModels: false,
    signal: new AbortController().signal,
  };
}

function body(messages: readonly Record<string, unknown>[]) {
  return {
    model: "smart-router",
    messages,
    tools: [{ type: "function", function: { name: "shell", parameters: {} } }],
  };
}

function targets(): ModelTarget[] {
  return [
    target("fast", "system.ai.gpt-fast"),
    target("balanced", "system.ai.claude-balanced"),
    target("thinking", "system.ai.gpt-thinking"),
  ];
}

function claudeCandidates(models: readonly string[]): SmartRouterCandidate<string>[] {
  return models.map((model) => ({ harness: "claude", model, value: model }));
}

function target(id: string, modelServiceName: string): ModelTarget {
  return {
    id,
    aliases: [id],
    displayName: id,
    modelServiceName,
    endpoint: {
      name: id,
      task: "llm/v1/chat",
      supportsTools: true,
      reasoningEfforts: ["low", "high"],
      modelServiceName,
    },
    capabilities: CAPABILITIES,
    reasoningEfforts: ["low", "high"],
  };
}

function fakeClient(): WorkspaceClient {
  return { config: {} } as unknown as WorkspaceClient;
}

class MemoryStore implements SmartRouterStore {
  private readonly values = new Map<string, SmartRouterObservation>();
  readonly ttlMs: number[] = [];
  writes = 0;

  get(key: string): Promise<unknown> {
    return Promise.resolve(this.values.get(key));
  }

  set(key: string, value: SmartRouterObservation, ttlMs: number): Promise<void> {
    this.values.set(key, value);
    this.ttlMs.push(ttlMs);
    this.writes += 1;
    return Promise.resolve();
  }
}

class MemoryProbeStore implements ProbeStore {
  private readonly values = new Map<string, unknown>();

  get(key: string): Promise<unknown> {
    return Promise.resolve(this.values.get(key));
  }

  set(key: string, value: unknown): Promise<void> {
    this.values.set(key, value);
    return Promise.resolve();
  }
}

const CAPABILITIES: ModelCapabilities = {
  responses: true,
  openResponses: true,
  chat: true,
  anthropic: true,
  embeddings: false,
  aiGatewayCodex: true,
  tools: true,
  reasoning: true,
  streaming: true,
  parallelTools: true,
  customTools: true,
  structuredOutput: true,
  webSearch: true,
  imageInput: true,
  applyPatch: true,
};
