import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { AiDecideError } from "@dbx-tools/model";
import type { AiDecideRequest, ServingEndpointSummary } from "@dbx-tools/shared-model";

import type { ProbeStore } from "../src/_probe-cache.ts";
import { aiDecideCandidates, AiDecideRouterService } from "../src/ai-decide.ts";
import type { GatewayIdentity, RoutingSession } from "../src/route-affinity.ts";

const MESSAGES = [
  { role: "user" as const, content: "Design a safe migration." },
  { role: "assistant" as const, content: "I will inspect the implementation." },
  { role: "user" as const, content: "Implement it with rollback tests." },
];

function session(key: string, turn: string): RoutingSession {
  return { key, addressable: true, turn };
}

function candidates(endpoints: ServingEndpointSummary[]) {
  return aiDecideCandidates(endpoints, "gateway", "Gateway transport.");
}

function requestState(request: AiDecideRequest): Record<string, unknown> {
  const state = request.state[0]?.type === "json" ? request.state[0].data : undefined;
  assert.ok(state && !Array.isArray(state));
  return state;
}

function gatewayIdentity(identity: string): GatewayIdentity {
  return {
    client: {
      getHost: () => "https://identity.example.com",
      authenticate: () => assert.fail("unexpected credential read"),
    },
    identity,
  };
}

describe("AiDecideRouterService", () => {
  const lead = (turn: string): RoutingSession => session("s1", turn);
  const child = (agent: string, turn = "t1"): RoutingSession => ({ ...session("s1", turn), agent });

  function scoped(scope: "session" | "agent" | undefined, choices: readonly string[] = []) {
    const requests: AiDecideRequest[] = [];
    const service = new AiDecideRouterService(scope ? { aiDecideSubagentScope: scope } : {}, {
      invoke: (_client, request) => {
        requests.push(request);
        return Promise.resolve(responseFor(choices[requests.length - 1] ?? "choice_1"));
      },
    });
    const client = gatewayIdentity("client");
    const pool = candidates([endpoint("fast", "fast", 1), endpoint("thinking", "advanced", 3)]);
    const route = (value: RoutingSession) =>
      service.route({
        tier: "auto",
        clients: [client],
        session: value,
        messages: MESSAGES,
        candidates: pool,
      });
    return { service, client, requests, route };
  }

  it("gives each subagent its own decision and affinity by default", async () => {
    const { service, client, requests, route } = scoped(undefined, ["choice_1", "choice_2"]);
    const first = await route(lead("t1"));
    const own = await route(child("a1"));
    assert.equal(requests.length, 2);
    assert.equal(requestState(requests[0]!).request_source, undefined);
    assert.equal(requestState(requests[1]!).request_source, "subagent");
    assert.equal(first.observation.subagent, undefined);
    assert.equal(own.observation.subagent, true);
    assert.notEqual(own.ranked[0]?.endpoint.name, first.ranked[0]?.endpoint.name);
    const again = await route(child("a1", "t2"));
    const leadAgain = await route(lead("t2"));
    assert.equal(requests.length, 2);
    assert.equal(again.ranked[0]?.endpoint.name, own.ranked[0]?.endpoint.name);
    assert.equal(leadAgain.ranked[0]?.endpoint.name, first.ranked[0]?.endpoint.name);
    assert.equal(leadAgain.observation.subagent, undefined);
    await route(child("a2"));
    assert.equal(requests.length, 3);

    await service.commit({
      clients: [client],
      session: child("a1"),
      tier: "auto",
      endpoint: endpoint("fast", "fast", 1),
      observation: own.observation,
    });
    assert.equal((await service.session([client], "s1"))?.affinities[0]?.model, "fast");
    const record = await service.session([client], "s1", "a1");
    assert.equal(record?.agent, "a1");
    assert.equal(record?.decisions.length, 2);
    assert.ok(record?.decisions.every((decision) => decision.subagent));
    service.dispose();
  });

  it("shares the session record with subagents under session scope and still labels them", async () => {
    const { service, requests, route } = scoped("session");
    await route(lead("t1"));
    const reused = await route(child("a1"));
    assert.equal(requests.length, 1);
    assert.equal(reused.observation.source, "affinity");
    assert.equal(reused.observation.subagent, true);
    assert.equal((await route(lead("t2"))).observation.subagent, undefined);
    service.dispose();
  });

  it("scopes an upgrade to the agent that requested it", async () => {
    const { service, client, route } = scoped("agent");
    await route(lead("t1"));
    await route(child("a1"));
    await route(child("a2"));
    const upgrade = await service.requestUpgrade([client], "s1", { reason: "harder" }, "a1");
    assert.equal(upgrade.status, "pending");
    assert.equal((await service.session([client], "s1"))?.upgrade, undefined);
    assert.equal((await service.session([client], "s1", "a2"))?.upgrade, undefined);
    assert.equal((await route(child("a1", "t2"))).ranked[0]?.endpoint.name, "thinking");
    assert.equal((await route(child("a2", "t2"))).ranked[0]?.endpoint.name, "fast");
    assert.equal((await route(lead("t2"))).ranked[0]?.endpoint.name, "fast");

    await service.requestUpgrade([client], "s1", { reason: "lead too" });
    assert.equal((await route(child("a2", "t3"))).ranked[0]?.endpoint.name, "fast");
    assert.equal((await route(lead("t3"))).ranked[0]?.endpoint.name, "thinking");
    service.dispose();
  });

  it("tells AI Decide and the record that an encrypted task was not read", async () => {
    const { service, client, requests } = scoped("agent");
    const result = await service.route({
      tier: "auto",
      clients: [client],
      session: child("a1"),
      unreadableAgentMessages: true,
      messages: MESSAGES,
      candidates: candidates([endpoint("fast", "fast"), endpoint("thinking", "advanced")]),
    });
    assert.equal(requestState(requests[0]!).unreadable_agent_messages, true);
    assert.match(JSON.stringify(requests[0]!.questions), /You have not read them/);
    assert.equal(result.observation.unreadableAgentMessages, true);
    service.dispose();
  });

  it("delegates one decision, returns ranked routes and records the presented context", async () => {
    const requests: AiDecideRequest[] = [];
    const service = new AiDecideRouterService(
      {},
      {
        invoke: (_client, request) => {
          requests.push(request);
          return Promise.resolve(responseFor("choice_1"));
        },
      },
    );
    const client = gatewayIdentity("client");
    const result = await service.route({
      tier: "auto",
      clients: [client],
      messages: MESSAGES,
      candidates: candidates([endpoint("fast", "fast"), endpoint("thinking", "advanced")]),
      requirements: { requiresTools: true },
    });

    assert.equal(requests.length, 1);
    assert.equal(requestState(requests[0]!).current_request, "Implement it with rollback tests.");
    assert.equal(result.ranked[0]?.endpoint.name, "fast");
    assert.equal(result.observation.source, "router");
    assert.ok(result.observation.decisionId);
    assert.ok(result.observation.presented);
    const record = await service.decision([client], result.observation.decisionId!);
    assert.equal(record?.decisionId, result.observation.decisionId);
    assert.ok(record?.presented);
    assert.equal(
      await service.decision([gatewayIdentity("other")], result.observation.decisionId!),
      undefined,
    );
    service.dispose();
  });

  it("retains reported decision metadata on affinity reuse without recharging a decision", async () => {
    let calls = 0;
    const service = new AiDecideRouterService(
      { aiDecideAffinity: "session" },
      {
        invoke: () => {
          calls += 1;
          return Promise.resolve({
            ...responseFor("choice_1"),
            model: "decision-backend",
            usage: { input_tokens: 0, output_tokens: 3 },
          });
        },
      },
    );
    const client = gatewayIdentity("client");
    const pool = candidates([endpoint("fast", "fast"), endpoint("thinking", "advanced")]);
    const first = await service.route({
      tier: "auto",
      clients: [client],
      session: session("metadata", "turn-1"),
      messages: MESSAGES,
      candidates: pool,
    });
    const second = await service.route({
      tier: "auto",
      clients: [client],
      session: session("metadata", "turn-2"),
      messages: MESSAGES,
      candidates: pool,
    });
    assert.equal(calls, 1);
    assert.equal(first.observation.decisionService, "ai-decide-v2");
    assert.equal(second.observation.source, "affinity");
    assert.equal(second.observation.decisionModel, "decision-backend");
    assert.deepEqual(second.observation.usage, { inputTokens: 0, outputTokens: 3, totalTokens: 3 });
    assert.deepEqual(
      await service.decision([client], second.observation.decisionId!),
      second.observation,
    );
    service.dispose();
  });

  it("reuses session affinity without a router call in session mode and renews it", async () => {
    let calls = 0;
    const service = new AiDecideRouterService(
      { aiDecideAffinity: "session" },
      {
        invoke: () => {
          calls += 1;
          return Promise.resolve(responseFor("choice_1"));
        },
      },
    );
    const client = gatewayIdentity("client");
    const endpoints = candidates([endpoint("fast", "fast"), endpoint("thinking", "advanced")]);
    await service.route({
      tier: "auto",
      clients: [client],
      session: session("s1", "t1"),
      messages: MESSAGES,
      candidates: endpoints,
    });
    const reused = await service.route({
      tier: "auto",
      clients: [client],
      session: session("s1", "t2"),
      messages: MESSAGES,
      candidates: endpoints,
    });
    assert.equal(calls, 1);
    assert.equal(reused.observation.source, "affinity");
    assert.equal(reused.ranked[0]?.endpoint.name, "fast");
    service.dispose();
  });

  it("re-decides on a new turn in turn mode and never reuses in request mode", async () => {
    for (const [mode, expectedCalls] of [
      ["turn", 2],
      ["request", 2],
    ] as const) {
      let calls = 0;
      const service = new AiDecideRouterService(
        { aiDecideAffinity: mode },
        {
          invoke: () => {
            calls += 1;
            return Promise.resolve(responseFor("choice_1"));
          },
        },
      );
      const client = gatewayIdentity("client");
      const endpoints = candidates([endpoint("fast", "fast"), endpoint("thinking", "advanced")]);
      await service.route({
        tier: "auto",
        clients: [client],
        session: session("s1", "t1"),
        messages: MESSAGES,
        candidates: endpoints,
      });
      await service.route({
        tier: "auto",
        clients: [client],
        session: session("s1", "t2"),
        messages: MESSAGES,
        candidates: endpoints,
      });
      assert.equal(calls, expectedCalls, mode);
      service.dispose();
    }
  });

  it("excludes cooling and failed endpoints and ranks context-misfits last", async () => {
    const service = new AiDecideRouterService(
      {},
      {
        invoke: () => Promise.resolve(responseFor("choice_1")),
      },
    );
    const small = endpoint("small", "fast", undefined, 8_000);
    const large = endpoint("large", "advanced", undefined, 200_000);
    const cooling = endpoint("cooling", "advanced", undefined, 200_000);
    const failed = endpoint("failed", "advanced", undefined, 200_000);
    const result = await service.route({
      tier: "auto",
      clients: [gatewayIdentity("other")],
      messages: MESSAGES,
      contextTokens: 50_000,
      candidates: candidates([small, large, cooling, failed]),
      available: (name) => name !== "cooling",
      exclude: ["failed"],
    });
    const names = result.ranked.map(({ endpoint: item }) => item.name);
    assert.ok(!names.includes("cooling"));
    assert.ok(!names.includes("failed"));
    assert.equal(names.at(-1), "small");
    service.dispose();
  });

  it("rotates profiles under one deadline and starts later decisions on the healthy profile", async () => {
    const seen: string[] = [];
    const first = gatewayIdentity("first");
    const second = gatewayIdentity("second");
    const service = new AiDecideRouterService(
      { aiDecideAffinity: "request" },
      {
        invoke: (client) => {
          seen.push(client === first.client ? first.identity : second.identity);
          if (client === first.client) {
            return Promise.reject(new AiDecideError(429, "limited", true));
          }
          return Promise.resolve(responseFor("choice_1"));
        },
      },
    );
    const endpoints = candidates([endpoint("fast", "fast"), endpoint("thinking", "advanced")]);
    await service.route({
      tier: "auto",
      clients: [first, second],
      messages: MESSAGES,
      candidates: endpoints,
    });
    await service.route({
      tier: "auto",
      clients: [first, second],
      messages: MESSAGES,
      candidates: endpoints,
    });
    assert.deepEqual(seen, ["first", "second", "second"]);
    service.dispose();
  });

  it("applies an upgrade floor once per turn and never reuses the excluded model", async () => {
    const service = new AiDecideRouterService(
      {},
      {
        invoke: () => Promise.resolve(responseFor("choice_1")),
      },
    );
    const client = gatewayIdentity("client");
    const low = endpoint("low", "fast", 1);
    const high = endpoint("high", "frontier", 3);
    const endpoints = candidates([low, high]);
    await assert.rejects(
      service.requestUpgrade([client], "s1", { reason: "needs planning" }),
      (error: unknown) => error instanceof AiDecideError && error.status === 409,
    );
    await service.route({
      tier: "auto",
      clients: [client],
      session: session("s1", "t1"),
      messages: MESSAGES,
      candidates: endpoints,
      available: (name) => name === "low",
    });
    const upgrade = await service.requestUpgrade([client], "s1", { reason: "needs planning" });
    assert.equal(upgrade.fromModel, "low");
    assert.equal(upgrade.minimumLevel, 3);
    await assert.rejects(
      service.requestUpgrade([client], "s1", { reason: "again" }),
      (error: unknown) => error instanceof AiDecideError && error.status === 409,
    );
    const routed = await service.route({
      tier: "auto",
      clients: [client],
      session: session("s1", "t2"),
      messages: MESSAGES,
      candidates: endpoints,
    });
    assert.equal(routed.observation.source, "upgrade");
    assert.equal(routed.ranked[0]?.endpoint.name, "high");
    const next = await service.route({
      tier: "auto",
      clients: [client],
      session: session("s1", "t3"),
      messages: MESSAGES,
      candidates: endpoints,
    });
    assert.equal(next.ranked[0]?.endpoint.name, "high");
    assert.equal(next.observation.source, "affinity");
    service.dispose();
  });

  it("rejects an upgrade when no measured stronger model exists", async () => {
    const service = new AiDecideRouterService(
      {},
      {
        invoke: () => Promise.resolve(responseFor("choice_1")),
      },
    );
    const client = gatewayIdentity("client");
    await service.route({
      tier: "auto",
      clients: [client],
      session: session("s1", "t1"),
      messages: MESSAGES,
      candidates: candidates([endpoint("top", "frontier", 3), endpoint("low", "fast", 1)]),
      available: (name) => name === "top",
    });
    await assert.rejects(
      service.requestUpgrade([client], "s1", { reason: "need more" }),
      (error: unknown) => error instanceof AiDecideError && error.status === 409,
    );
    service.dispose();
  });

  it("fails open to the fallback candidate when the decision fails", async () => {
    const service = new AiDecideRouterService(
      {},
      {
        invoke: () => Promise.reject(new AiDecideError(400, "bad request")),
      },
    );
    const fallback = endpoint("default", "fast");
    const result = await service.route({
      tier: "auto",
      clients: [gatewayIdentity("other")],
      messages: MESSAGES,
      candidates: candidates([endpoint("fast", "fast"), endpoint("thinking", "advanced")]),
      fallback: () =>
        Promise.resolve({
          endpoint: fallback,
          route: { id: "gateway", description: "Gateway transport." },
        }),
    });
    assert.equal(result.observation.source, "fallback");
    assert.equal(result.observation.decisionService, undefined);
    assert.equal(result.observation.decisionModel, undefined);
    assert.equal(result.observation.usage, undefined);
    assert.equal(result.ranked[0]?.endpoint.name, "default");
    service.dispose();
  });

  it("offers forced_tool_choice false models only to requests that do not force a tool call", async () => {
    const menu = async (requiresForcedToolChoice: boolean) => {
      const requests: AiDecideRequest[] = [];
      const service = new AiDecideRouterService(
        { aiDecideAffinity: "request" },
        {
          invoke: (_client, request) => {
            requests.push(request);
            return Promise.resolve(responseFor("choice_1"));
          },
        },
      );
      await service.route({
        tier: "auto",
        clients: [gatewayIdentity("other")],
        messages: MESSAGES,
        candidates: candidates([forcedEndpoint("glm", false), forcedEndpoint("gpt", true)]),
        requirements: {
          requiresTools: true,
          ...(requiresForcedToolChoice ? { requiresForcedToolChoice } : {}),
        },
      });
      service.dispose();
      const offered = requestState(requests[0]!).candidates as Array<{ id: string }>;
      return offered.map(({ id }) => id).sort();
    };
    assert.deepEqual(await menu(true), ["gpt"]);
    assert.deepEqual(await menu(false), ["glm", "gpt"]);
  });

  it("never fails open to a forced_tool_choice false model for a forced request", async () => {
    const route = (requiresForcedToolChoice: boolean) => {
      const service = new AiDecideRouterService(
        {},
        { invoke: () => Promise.reject(new AiDecideError(400, "bad request")) },
      );
      return service
        .route({
          tier: "auto",
          clients: [gatewayIdentity("other")],
          messages: MESSAGES,
          candidates: candidates([forcedEndpoint("gpt", true)]),
          ...(requiresForcedToolChoice ? { requirements: { requiresForcedToolChoice } } : {}),
          fallback: () =>
            Promise.resolve({
              endpoint: forcedEndpoint("glm", false),
              route: { id: "gateway", description: "Gateway transport." },
            }),
        })
        .finally(() => service.dispose());
    };
    await assert.rejects(route(true), /bad request/);
    assert.equal((await route(false)).ranked[0]?.endpoint.name, "glm");
  });

  it("names the forced tool choice requirement when no AI Decide candidate remains", async () => {
    const service = new AiDecideRouterService(
      { aiDecideFailOpen: false },
      { invoke: () => Promise.resolve(responseFor("choice_1")) },
    );
    await assert.rejects(
      service.route({
        tier: "auto",
        clients: [gatewayIdentity("other")],
        messages: MESSAGES,
        candidates: candidates([forcedEndpoint("glm", false)]),
        requirements: { requiresForcedToolChoice: true },
      }),
      /No AI Decide candidate is available.*forced tool choice/,
    );
    service.dispose();
  });

  it("keeps decision records owner-scoped and bounded per session", async () => {
    const service = new AiDecideRouterService(
      { aiDecideAffinity: "request", aiDecideDecisionsPerSession: 2 },
      {
        invoke: () => Promise.resolve(responseFor("choice_1")),
      },
    );
    const owner = gatewayIdentity("owner");
    const other = gatewayIdentity("other");
    const endpoints = candidates([endpoint("fast", "fast")]);
    const ids: string[] = [];
    for (let index = 0; index < 3; index += 1) {
      const result = await service.route({
        tier: "auto",
        clients: [owner],
        session: session("s1", `t${index}`),
        messages: MESSAGES,
        candidates: endpoints,
      });
      ids.push(result.observation.decisionId!);
    }
    const retained = await service.session([gatewayIdentity("owner")], "s1");
    assert.deepEqual(
      retained?.decisions.map(({ decisionId }) => decisionId),
      ids.slice(1).reverse(),
    );
    assert.equal(await service.session([other], "s1"), undefined);
    assert.equal(await service.decision([other], ids[2]!), undefined);
    service.dispose();
  });

  it("keeps decision records out of the shared session store", async () => {
    const keys: string[] = [];
    const service = new AiDecideRouterService(
      {},
      {
        invoke: () => Promise.resolve(responseFor("choice_1")),
        stores: {
          session: {
            get: () => Promise.resolve(undefined),
            set: (key) => {
              keys.push(key);
              return Promise.resolve();
            },
          },
        },
      },
    );
    const result = await service.route({
      tier: "auto",
      clients: [gatewayIdentity("other")],
      session: session("s1", "t1"),
      messages: MESSAGES,
      candidates: candidates([endpoint("fast", "fast")]),
    });
    assert.ok(keys.length > 0);
    assert.ok(keys.every((key) => !key.includes(result.observation.decisionId!)));
    service.dispose();
  });

  it("expires affinity after the idle session TTL", async () => {
    let now = 0;
    const service = new AiDecideRouterService(
      { aiDecideAffinity: "session", aiDecideSessionTtlMs: 60_000 },
      {
        invoke: () => Promise.resolve(responseFor("choice_1")),
        now: () => now,
      },
    );
    const client = gatewayIdentity("client");
    const endpoints = candidates([endpoint("fast", "fast"), endpoint("thinking", "advanced")]);
    await service.route({
      tier: "auto",
      clients: [client],
      session: session("s1", "t1"),
      messages: MESSAGES,
      candidates: endpoints,
    });
    now += 30_000;
    assert.equal(
      (
        await service.route({
          tier: "auto",
          clients: [client],
          session: session("s1", "t2"),
          messages: MESSAGES,
          candidates: endpoints,
        })
      ).observation.source,
      "affinity",
    );
    now += 61_000;
    assert.equal(
      (
        await service.route({
          tier: "auto",
          clients: [client],
          session: session("s1", "t3"),
          messages: MESSAGES,
          candidates: endpoints,
        })
      ).observation.source,
      "router",
    );
    service.dispose();
  });

  it("reuses the same routing for a probe and memoizes the identity-scoped result", async () => {
    const values = new Map<string, unknown>();
    const probeStore: ProbeStore = {
      get: (key) => Promise.resolve(values.get(key)),
      set: (key, value) => {
        values.set(key, value);
        return Promise.resolve();
      },
    };
    let calls = 0;
    const invoke = () => {
      calls += 1;
      return Promise.resolve(responseFor("choice_1"));
    };
    const endpoints = candidates([endpoint("fast", "fast"), endpoint("thinking", "frontier")]);
    const client = gatewayIdentity("client");
    const first = new AiDecideRouterService({}, { invoke, stores: { probe: probeStore } });
    const second = new AiDecideRouterService({}, { invoke, stores: { probe: probeStore } });

    assert.equal(await first.isEnabled(endpoints, client), true);
    assert.equal(await second.isEnabled(endpoints, client), true);
    assert.equal(calls, 1);
    first.dispose();
    second.dispose();
  });
});

function endpoint(
  name: string,
  modelTier: "frontier" | "advanced" | "fast" | "economy",
  level?: number,
  contextLimit = 200_000,
): ServingEndpointSummary {
  return {
    name,
    displayName: name,
    task: "llm/v1/chat",
    state: "READY",
    modelSource: "foundation",
    supportsTools: true,
    supportsStructuredOutput: true,
    catalog: {
      id: name,
      name,
      publisher: "Test",
      description: name,
      type: "chat",
      status: "active",
      aliases: [],
      tasks: ["llm/v1/chat"],
      use_cases: [],
      notices: [],
      modalities: { input: ["text"], output: ["text"] },
      capabilities: {
        tools: true,
        structured_output: true,
        responses: false,
        apply_patch: false,
        web_search: false,
      },
      availability: {},
      price: {},
      average_price: {},
      rankings: [],
      benchmarks: [],
      sources: {},
      limits: { input: contextLimit, output: 8_192, context: contextLimit },
      evidence:
        level === undefined
          ? []
          : [
              {
                id: `${name}-intelligence`,
                source: "artificial-analysis",
                dataset: "artificial-analysis",
                name: "intelligence_index",
                source_model: name,
                sources: [],
                score: level,
                fetched_at: "2026-12-01T00:00:00Z",
                usable: true,
                metadata: { capability_revision: 1, capability_level: level },
              },
            ],
      tiers: [
        {
          tier: modelTier,
          basis: "measured",
          reason: `${name} belongs to ${modelTier}.`,
          evidence: [],
        },
      ],
    },
  };
}

/** Fast-tier endpoint whose catalog `forced_tool_choice` is `value`. */
function forcedEndpoint(name: string, value: boolean): ServingEndpointSummary {
  const base = endpoint(name, "fast");
  return {
    ...base,
    catalog: {
      ...base.catalog!,
      capabilities: { ...base.catalog!.capabilities, forced_tool_choice: value },
    },
  };
}

function responseFor(choice: string) {
  return {
    response: {
      answers: {
        selection: {
          type: "choice",
          choice,
          confidence: 1,
        },
      },
    },
    metadata: { version: "2.0" },
    error_message: null,
  };
}
