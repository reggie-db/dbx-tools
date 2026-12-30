import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import type { WorkspaceClient } from "@databricks/appkit";
import type { SelectionFeed, TierDefinition } from "@dbx-tools/dbx-model-catalog/browser";
import { AiDecideObservationSchema, type AiDecideTier } from "@dbx-tools/shared-model";
import {
  CodexModelListResponseSchema,
  OpenAIModelListResponseSchema,
  type ModelTarget,
  resolveModelGatewayOptions,
  resolveRateLimitCooldownPolicy,
  aiDecideModelId,
} from "@dbx-tools/shared-model-gateway";
// oxlint-disable-next-line dbx-tools/no-relative-packages -- Reuse the model package's deterministic catalog fixture.
import { fixtureCatalogRecord } from "../../model/test/fixtures/model-catalog/record.ts";

import { AiDecideRouterService } from "../src/ai-decide.ts";
import { adaptInferenceTemperature } from "../src/failover.ts";
import {
  ModelGateway,
  ModelGatewayError,
  type ModelGatewayOptions,
  sanitizeInferenceBody,
} from "../src/gateway.ts";
import { DatabricksModelRegistry, type ModelRegistry } from "../src/registry.ts";
import { SmartRouterService } from "../src/smart-router.ts";
import { gatewayModelSelection } from "../src/virtual-models.ts";

const SMART_ROUTER_SETTINGS = {
  smartRouterContextTokenBudget: 1_024,
  routerProbeRefreshMs: 60_000,
  routerProbeTtlMs: 60_000,
  smartRouterPinTtlMs: 600_000,
  smartRouterName: "task_v3",
  smartRouterTimeoutMs: 1_000,
} as const;

/** 429 whose Retry-After is zero: the executor fails over without a same-model wait. */
function limited(): Response {
  return new Response(JSON.stringify({ message: "limited" }), {
    status: 429,
    headers: { "content-type": "application/json", "retry-after": "0" },
  });
}

const previousCatalogPath = process.env.DBX_MODEL_CATALOG_PATH;
before(() => {
  process.env.DBX_MODEL_CATALOG_PATH = fileURLToPath(
    new URL("../../model/test/fixtures/model-catalog/catalog.json", import.meta.url),
  );
});
after(() => {
  if (previousCatalogPath === undefined) delete process.env.DBX_MODEL_CATALOG_PATH;
  else process.env.DBX_MODEL_CATALOG_PATH = previousCatalogPath;
});

describe("ModelGateway model discovery", () => {
  it("discovers a gateway-only model on a fallback and invokes its service without trying the primary", async () => {
    const primary = "https://union-primary.example.com";
    const secondary = "https://union-secondary.example.com";
    const sent: { host: string; model: string }[] = [];
    const originalFetch = globalThis.fetch;
    let available = true;
    globalThis.fetch = Object.assign(async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input.toString());
      assert.ok([primary, secondary].includes(url.origin));
      if (url.pathname.endsWith("/Me")) return Response.json({ id: url.hostname });
      if (url.pathname === "/api/2.0/serving-endpoints") return Response.json({ endpoints: [] });
      if (url.pathname === "/ai-gateway/mlflow/v1/models") {
        return Response.json({
          data: url.origin === secondary && available ? [{ id: "system.ai.gpt-test" }] : [],
        });
      }
      assert.equal(url.pathname, "/ai-gateway/mlflow/v1/responses");
      const body = JSON.parse(String(init?.body)) as { model: string };
      sent.push({ host: url.origin, model: body.model });
      return Response.json({
        id: "resp-test",
        object: "response",
        status: "completed",
        output: [],
      });
    }, originalFetch);
    const profiles = [primary, secondary].map((workspace, index) => ({
      workspace,
      profile: `PROFILE-${index}`,
      client: {
        getHost: async () => workspace,
        authenticate: async (headers: Headers) => {
          headers.set("authorization", `Bearer token-${index}`);
        },
      } as unknown as WorkspaceClient,
    }));
    const gateway = new ModelGateway({ profiles, smartRouter: "false" });
    try {
      const listed = OpenAIModelListResponseSchema.parse(await gateway.models());
      assert.ok(listed.data.some(({ id }) => id === "databricks-gpt-test"));
      const response = await gateway.inference(
        "openai-responses",
        {
          model: "databricks-gpt-test",
          input: "Hello",
        },
        new Headers(),
        new AbortController().signal,
      );
      assert.equal(response.status, 200);
      assert.deepEqual(sent, [{ host: secondary, model: "system.ai.gpt-test" }]);
      available = false;
      await gateway.refresh();
      const refreshed = OpenAIModelListResponseSchema.parse(await gateway.models());
      assert.ok(!refreshed.data.some(({ id }) => id === "databricks-gpt-test"));
    } finally {
      await gateway.close();
      globalThis.fetch = originalFetch;
    }
  });

  it("uses registry search for the optional models query", async () => {
    const calls: string[] = [];
    const target = embeddingTarget();
    const registry: ModelRegistry = {
      async list() {
        return [];
      },
      async search(query) {
        calls.push(query);
        return [target];
      },
      async resolve() {
        return target;
      },
      async refresh() {},
    };
    const gateway = new ModelGateway({ smartRouter: "false" }, registry);

    const response = await gateway.models(false, "gte large");

    assert.deepEqual(calls, ["gte large"]);
    assert.equal("data" in response ? response.data[0]?.id : undefined, target.id);
  });

  it("publishes smart-router after its capability probe succeeds", async () => {
    const target = chatTarget();
    const registry: ModelRegistry = {
      async list() {
        return [target];
      },
      async search() {
        return [target];
      },
      async resolve() {
        return target;
      },
      async refresh() {},
    };
    const service = new (class extends SmartRouterService {
      override isEnabled(): Promise<boolean> {
        return Promise.resolve(true);
      }
    })(SMART_ROUTER_SETTINGS);
    const gateway = new ModelGateway({ smartRouterService: service }, registry);

    const standard = await gateway.models();
    const codex = await gateway.models(true);

    assert.equal("data" in standard ? standard.data[0]?.id : undefined, "smart-router");
    assert.equal("models" in codex ? codex.models[0]?.slug : undefined, "databricks/smart-router");
  });

  it("fails model discovery when Smart Router is required but unavailable", async () => {
    const target = chatTarget();
    const registry: ModelRegistry = {
      async list() {
        return [target];
      },
      async search() {
        return [target];
      },
      async resolve() {
        return target;
      },
      async refresh() {},
    };
    const service = new (class extends SmartRouterService {
      override isEnabled(): Promise<boolean> {
        return Promise.resolve(false);
      }
    })(SMART_ROUTER_SETTINGS);
    const gateway = new ModelGateway(
      { smartRouter: "true", smartRouterService: service },
      registry,
    );

    await assert.rejects(() => gateway.models(), /required but unavailable/);
  });

  it("keeps cached discovery on the primary when fallback profiles are configured", async () => {
    let primaryLists = 0;
    let fallbackLists = 0;
    const primaryWorkspace = `https://profile-cache-${Date.now()}.example.com`;
    const fallbackWorkspace = `https://profile-fallback-${Date.now()}.example.com`;
    const primaryClient = {
      async getHost() {
        return new URL(primaryWorkspace);
      },
      servingEndpoints: {
        async *list() {
          primaryLists += 1;
          yield {
            name: "databricks-gpt-5-6-sol",
            task: "llm/v1/chat",
            state: { ready: "READY" },
          };
        },
      },
    } as unknown as WorkspaceClient;
    const fallbackClient = {
      async getHost() {
        return new URL(fallbackWorkspace);
      },
      servingEndpoints: {
        async *list() {
          fallbackLists += 1;
        },
      },
    } as unknown as WorkspaceClient;
    const gateway = new ModelGateway(
      {
        profiles: [
          {
            profile: "PRIMARY",
            workspace: primaryWorkspace,
            client: primaryClient,
          },
          {
            profile: "FALLBACK",
            workspace: fallbackWorkspace,
            client: fallbackClient,
          },
        ],
        smartRouter: "false",
      },
      new DatabricksModelRegistry({
        client: primaryClient,
      }),
    );

    await gateway.models(false, "gpt");
    await gateway.models(false, "gpt");

    assert.equal(primaryLists, 1);
    assert.equal(fallbackLists, 0);
  });

  it("publishes humanized fallback chains in OpenAI and Codex discovery", async () => {
    const targets = [chainTarget("model-1"), chainTarget("model-2")];
    const registry: ModelRegistry = {
      async list() {
        return targets;
      },
      async search() {
        return targets;
      },
      async resolve(query) {
        return targets.find((target) => target.id === query);
      },
      async refresh() {},
    };
    const gateway = new ModelGateway(
      {
        fallbackChain: ["gpt-code:model-1,model-2"],
        smartRouter: "false",
      },
      registry,
    );

    const openAi = await gateway.models(false);
    const codex = CodexModelListResponseSchema.parse(await gateway.models(true));

    const openAiChain =
      "data" in openAi ? openAi.data.find((model) => model.id === "gpt-code") : undefined;
    assert.equal(openAiChain?.id, "gpt-code");
    assert.equal(openAiChain?.name, "GPT Code");
    assert.equal(
      codex.models.find((model) => model.slug === "databricks/gpt-code")?.display_name,
      "Databricks GPT Code",
    );
  });

  it("publishes overlapping chain capabilities, modalities, defaults and minimum token limits", async () => {
    const members = [
      chainTarget("model-1"),
      {
        ...chainTarget("model-2"),
        reasoningEfforts: ["medium", "high"] as ModelTarget["reasoningEfforts"],
      },
    ].map((member, index): ModelTarget => ({
      ...member,
      defaultReasoningEffort: "high",
      capabilities: {
        ...member.capabilities,
        imageInput: true,
        webSearch: index === 0,
        parallelTools: index === 0,
        customTools: index === 0,
        structuredOutput: index === 0,
      },
      endpoint: {
        ...member.endpoint!,
        catalog: fixtureCatalogRecord(member.id, {
          modalities: {
            input: index === 0 ? ["text", "image", "audio"] : ["text", "image"],
            output: ["text"],
          },
          limits:
            index === 0
              ? { context: 128_000, input: 120_000, output: 8_000 }
              : { context: 256_000, input: 200_000, output: 4_000 },
        }),
      },
    }));
    const gateway = discoveryChainGateway(members);
    const openAi = OpenAIModelListResponseSchema.parse(
      await gateway.models(false, undefined, "all", true),
    ).data.find((model) => model.id === "gpt-code");
    const codex = CodexModelListResponseSchema.parse(
      await gateway.models(true, undefined, "all", true),
    ).models.find((model) => model.slug === "databricks/gpt-code");
    assert.ok(openAi);
    assert.ok(codex);
    assert.equal(openAi.context_window, 128_000);
    assert.equal(openAi.max_input_tokens, 120_000);
    assert.equal(openAi.max_output_tokens, 4_000);
    assert.equal(codex.context_window, 128_000);
    assert.equal(codex.auto_compact_token_limit, 120_000);
    assert.deepEqual(codex.input_modalities, ["text", "image"]);
    assert.equal(openAi.capabilities.image_input, true);
    assert.equal(openAi.capabilities.tools, true);
    assert.equal(openAi.capabilities.chat, true);
    assert.equal(openAi.capabilities.parallel_tools, false);
    assert.equal(openAi.capabilities.custom_tools, false);
    assert.equal(openAi.capabilities.structured_output, false);
    assert.equal(openAi.capabilities.web_search, false);
    assert.equal(codex.supports_search_tool, false);
    assert.equal(codex.apply_patch_tool_type, null);
    assert.deepEqual(openAi.reasoning_efforts, ["medium", "high"]);
    assert.equal(openAi.default_reasoning_effort, "high");
    assert.deepEqual(
      codex.supported_reasoning_levels.map((level) => level.effort),
      ["medium", "high"],
    );
    assert.equal(codex.default_reasoning_level, "high");
    assert.equal(openAi.task, "llm/v1/chat");
    assert.equal(openAi.description, "Fallback chain gpt-code: model-1, model-2.");
    assert.equal(codex.description, openAi.description);
    // A virtual aggregate is not one concrete model's catalog record.
    assert.equal(openAi.catalog, undefined);
    assert.equal(codex.catalog, undefined);
  });

  it("omits chain limits with unknown members and conflicting defaults without inventing values", async () => {
    const members = [chainTarget("model-1"), chainTarget("model-2")].map(
      (member, index): ModelTarget => ({
        ...member,
        defaultReasoningEffort: index === 0 ? "high" : "medium",
        reasoningEfforts: index === 0 ? ["low", "high"] : ["medium", "high"],
        capabilities: { ...member.capabilities, imageInput: index === 0 },
        endpoint: {
          ...member.endpoint!,
          catalog: fixtureCatalogRecord(member.id, {
            modalities: { input: index === 0 ? ["text", "image"] : ["text"], output: ["text"] },
            limits:
              index === 0
                ? { context: 128_000, input: 120_000, output: 8_000 }
                : { context: null, input: null, output: 4_000 },
          }),
        },
      }),
    );
    const gateway = discoveryChainGateway(members);
    const openAi = OpenAIModelListResponseSchema.parse(await gateway.models(false)).data.find(
      (model) => model.id === "gpt-code",
    );
    const codex = CodexModelListResponseSchema.parse(await gateway.models(true)).models.find(
      (model) => model.slug === "databricks/gpt-code",
    );
    assert.ok(openAi);
    assert.ok(codex);
    assert.equal(openAi.context_window, undefined);
    assert.equal(openAi.max_input_tokens, undefined);
    assert.equal(openAi.max_output_tokens, 4_000);
    assert.equal(codex.context_window, null);
    assert.equal(codex.auto_compact_token_limit, undefined);
    assert.equal(openAi.default_reasoning_effort, undefined);
    assert.equal(codex.default_reasoning_level, undefined);
    assert.deepEqual(openAi.reasoning_efforts, ["high"]);
    assert.equal(openAi.capabilities.image_input, false);
    assert.deepEqual(codex.input_modalities, ["text"]);
  });

  it("uses image capability metadata when chain members lack catalog modality records", async () => {
    const members = [chainTarget("model-1"), chainTarget("model-2")].map((member) => ({
      ...member,
      capabilities: { ...member.capabilities, imageInput: true },
    }));
    const gateway = discoveryChainGateway(members);
    const codex = CodexModelListResponseSchema.parse(await gateway.models(true)).models.find(
      (model) => model.slug === "databricks/gpt-code",
    );
    assert.deepEqual(codex?.input_modalities, ["text", "image"]);
    assert.equal(codex?.context_window, null);
    assert.equal(codex?.auto_compact_token_limit, undefined);

    members[1]!.capabilities.imageInput = false;
    const changed = CodexModelListResponseSchema.parse(await gateway.models(true)).models.find(
      (model) => model.slug === "databricks/gpt-code",
    );
    assert.deepEqual(changed?.input_modalities, ["text"]);
  });

  it("does not advertise reasoning when members have disjoint efforts or disable reasoning", async () => {
    for (const disabled of [false, true]) {
      const members = [chainTarget("model-1"), chainTarget("model-2")].map(
        (member, index): ModelTarget => ({
          ...member,
          reasoningEfforts: index === 0 || disabled ? ["high"] : ["low"],
          defaultReasoningEffort: "high",
          capabilities: { ...member.capabilities, reasoning: index === 0 || !disabled },
        }),
      );
      const payload = OpenAIModelListResponseSchema.parse(
        await discoveryChainGateway(members).models(false),
      );
      const chain = payload.data.find((model) => model.id === "gpt-code");
      assert.deepEqual(chain?.reasoning_efforts, []);
      assert.equal(chain?.default_reasoning_effort, undefined);
    }
  });

  it("discovers and routes provider-qualified chains without adding another provider", async () => {
    for (const [name, slug] of [
      ["gpt-code", "databricks/gpt-code"],
      ["databricks/gpt-code", "databricks/gpt-code"],
      ["dbx/gpt-code", "dbx/gpt-code"],
      ["openai/gpt-code", "openai/gpt-code"],
      ["custom/team/gpt-code", "custom/team/gpt-code"],
    ]) {
      const calls: string[] = [];
      const gateway = rulesGateway({}, calls, () => new Response("ok"), name);
      const openAi = OpenAIModelListResponseSchema.parse(await gateway.models(false));
      const codex = CodexModelListResponseSchema.parse(await gateway.models(true));
      assert.ok(openAi.data.some((model) => model.id === name));
      assert.ok(codex.models.some((model) => model.slug === slug));
      const response = await gateway.inference(
        "openai-chat",
        { model: slug, messages: [{ role: "user", content: "hello" }] },
        new Headers(),
        new AbortController().signal,
      );
      assert.equal(await response.text(), "ok");
      assert.deepEqual(calls, ["model-1:PRIMARY"]);
      if (name!.startsWith("openai/") || name!.startsWith("custom/")) {
        await assert.rejects(
          gateway.inference(
            "openai-chat",
            { model: `databricks/${name}`, messages: [{ role: "user", content: "hello" }] },
            new Headers(),
            new AbortController().signal,
          ),
          (error: unknown) => error instanceof ModelGatewayError && error.status === 404,
        );
      }
    }
  });

  it("rejects a provider-qualified chain that shadows a concrete Databricks model", async () => {
    const members = [chainTarget("model-1"), chainTarget("model-2")];
    await assert.rejects(
      discoveryChainGateway(members, "databricks/model-1").models(false),
      /collides with a concrete model/,
    );
  });
});

describe("ModelGateway rate-limit rules", () => {
  it("resolves cooldown fields from global through exact target precedence", () => {
    const rules = resolveModelGatewayOptions({
      rateLimitCooldownMs: 10_000,
      rateLimitWorkspaceTokenCooldownMs: 20_000,
      rateLimitMaxCooldownMs: 120_000,
      rateLimitOverrides: {
        profiles: {
          SECONDARY: { defaultMs: 30_000, minimumMs: 5_000 },
        },
        models: {
          "databricks-gpt-6-sol": { workspaceTokenMs: 40_000, maximumMs: 90_000 },
          "gpt 5.6": { workspaceTokenMs: 45_000 },
        },
        targets: [
          {
            model: "databricks-gpt-6-sol",
            profile: "SECONDARY",
            cooldown: { defaultMs: 50_000 },
          },
          {
            model: "databricks-gpt-6-sol",
            profile: "SECONDARY",
            cooldown: { defaultMs: 60_000, upstreamHints: "ignore" },
          },
        ],
      },
    });

    assert.deepEqual(
      resolveRateLimitCooldownPolicy(rules, "databricks-gpt-6-sol", "gpt 6", "SECONDARY"),
      {
        defaultMs: 60_000,
        workspaceTokenMs: 40_000,
        minimumMs: 5_000,
        maximumMs: 90_000,
        upstreamHints: "ignore",
      },
    );
    assert.equal(
      resolveRateLimitCooldownPolicy(rules, "databricks-gpt-5-6-sol", "gpt 5.6").workspaceTokenMs,
      45_000,
    );
    assert.throws(
      () =>
        resolveRateLimitCooldownPolicy(
          resolveModelGatewayOptions({
            rateLimitOverrides: {
              profiles: { SECONDARY: { minimumMs: 60_000 } },
              models: { "databricks-gpt-6-sol": { maximumMs: 30_000 } },
            },
          }),
          "databricks-gpt-6-sol",
          "gpt 6",
          "SECONDARY",
        ),
      /minimumMs exceeds maximumMs/,
    );
  });

  it("can restrict chain traversal to the primary profile", async () => {
    const calls: string[] = [];
    const gateway = rulesGateway(
      { failoverProfiles: false, failoverModels: true, skipCooling: true },
      calls,
      ({ model }) => (model === "model-1" ? limited() : Response.json({ ok: true })),
    );

    const response = await gateway.inference(
      "openai-chat",
      { model: "code", messages: [{ role: "user", content: "hello" }] },
      new Headers(),
      new AbortController().signal,
    );

    assert.equal(response.status, 200);
    assert.deepEqual(calls, ["model-1:PRIMARY", "model-2:PRIMARY"]);
  });

  it("can stop traversal after the first chain member and return its upstream 429", async () => {
    const calls: string[] = [];
    const gateway = rulesGateway(
      { failoverProfiles: false, failoverModels: false, skipCooling: true },
      calls,
      () => limited(),
    );

    const response = await gateway.inference(
      "openai-chat",
      { model: "code", messages: [{ role: "user", content: "hello" }] },
      new Headers(),
      new AbortController().signal,
    );

    assert.equal(response.status, 429);
    assert.deepEqual(calls, ["model-1:PRIMARY"]);
  });
});

describe("ModelGateway chain members missing from discovery", () => {
  it("routes through the members that still resolve", async () => {
    const calls: string[] = [];
    const gateway = rulesGateway(
      { failoverProfiles: false, failoverModels: true, skipCooling: true },
      calls,
      () => Response.json({ ok: true }),
      "code",
      ["model-0", "model-1"],
    );

    const response = await gateway.inference(
      "openai-chat",
      { model: "code", messages: [{ role: "user", content: "hello" }] },
      new Headers(),
      new AbortController().signal,
    );

    assert.equal(response.status, 200);
    assert.deepEqual(calls, ["model-1:PRIMARY"]);
  });

  it("returns 404 only when no member resolves", async () => {
    const gateway = rulesGateway(
      { failoverProfiles: false, failoverModels: true, skipCooling: true },
      [],
      () => Response.json({ ok: true }),
      "code",
      ["model-8", "model-9"],
    );

    await assert.rejects(
      () =>
        gateway.inference(
          "openai-chat",
          { model: "code", messages: [{ role: "user", content: "hello" }] },
          new Headers(),
          new AbortController().signal,
        ),
      (error: unknown) =>
        error instanceof ModelGatewayError &&
        error.status === 404 &&
        error.message === "Model not found in chain code: model-8, model-9",
    );
  });
});

describe("ModelGateway AI Decide catalog guidance", () => {
  const definitions: TierDefinition[] = [
    {
      id: "fast",
      kind: "objective",
      description: "Low-latency tasks with straightforward requirements.",
      use_cases: ["Answer a short factual question."],
      rule: "Published speed evidence qualifies this tier.",
    },
    {
      id: "frontier",
      kind: "objective",
      description: "Tasks requiring the strongest applicable reasoning evidence.",
      use_cases: ["Review a cross-package security migration."],
      rule: "Published capability evidence qualifies this tier.",
    },
  ];
  const metadata: NonNullable<SelectionFeed["selection"]> = {
    policy_version: 2,
    price_aggregation: "arithmetic_mean",
    cost_comparison_relative_tolerance: 1e-12,
    reference_input_tokens: 3000,
    reference_output_tokens: 1000,
    maximum_speed_age_days: 90,
  };
  const cases = [
    { name: "loads and forwards all definitions for Auto", tier: "auto", feed: "full" },
    { name: "forwards all definitions for a tier", tier: "fast", feed: "full" },
    { name: "routes without a selection method", tier: "auto", feed: "absent" },
    { name: "routes without selection metadata", tier: "fast", feed: "missing" },
    { name: "routes with null selection metadata", tier: "auto", feed: "null" },
    { name: "routes without tier definitions", tier: "fast", feed: "no-definitions" },
  ] as const satisfies readonly {
    readonly name: string;
    readonly tier: AiDecideTier;
    readonly feed: string;
  }[];

  for (const { name, tier, feed } of cases) {
    it(name, async () => {
      // Tier members come from the catalog, so the fast tier needs a fast-tier endpoint.
      const target: ModelTarget = {
        ...chatTarget(),
        endpoint: {
          ...chatTarget().endpoint!,
          catalog: fixtureCatalogRecord("databricks-gpt-oss-120b", {
            tiers: [{ tier: "fast", basis: "measured", reason: "Fast tier.", evidence: [] }],
          }),
        },
      };
      let feedCalls = 0;
      const registry: ModelRegistry = {
        async list() {
          return [target];
        },
        async search() {
          return [target];
        },
        async resolve() {
          return target;
        },
        async refresh() {},
        ...(feed === "absent"
          ? {}
          : {
              async selection(): Promise<SelectionFeed> {
                feedCalls += 1;
                return {
                  schema_version: 18,
                  updated_at: "2026-12-15T00:00:00Z",
                  models: {},
                  ...(feed === "missing"
                    ? {}
                    : {
                        selection:
                          feed === "null"
                            ? null
                            : {
                                ...metadata,
                                ...(feed === "full" ? { definitions } : {}),
                              },
                      }),
                };
              },
            }),
      };
      const routeInputs: { readonly tier: AiDecideTier; readonly tierDefinitions?: unknown }[] = [];
      const service = new AiDecideRouterService();
      service.route = async (input) => {
        routeInputs.push(input);
        assert.equal(input.candidates.length, 1);
        const candidate = input.candidates[0]!;
        return {
          ranked: [candidate],
          observation: AiDecideObservationSchema.parse({
            selectedModel: candidate.endpoint.name,
            tier: input.tier,
            route: candidate.route.id,
            source: "router",
            preparationMs: 0,
            routerMs: 0,
          }),
        };
      };
      const workspace = "https://gateway-guidance.example";
      const client = {
        async getHost() {
          return workspace;
        },
        async authenticate() {},
      } as unknown as WorkspaceClient;
      const gateway = new ModelGateway(
        {
          aiDecideService: service,
          smartRouter: "false",
          profiles: [{ client, workspace }],
        },
        registry,
      );
      const originalFetch = globalThis.fetch;
      let inferenceCalls = 0;
      globalThis.fetch = Object.assign(async () => {
        inferenceCalls += 1;
        return Response.json({ choices: [] });
      }, originalFetch);
      try {
        const response = await gateway.inference(
          "openai-chat",
          {
            model: aiDecideModelId(tier),
            messages: [{ role: "user", content: "Explain this function." }],
          },
          new Headers(),
          new AbortController().signal,
        );

        assert.equal(response.status, 200);
        assert.equal(inferenceCalls, 1);
        assert.equal(feedCalls, feed === "absent" ? 0 : 1);
        assert.equal(routeInputs.length, 1);
        assert.equal(routeInputs[0]?.tier, tier);
        assert.equal(routeInputs[0]?.tierDefinitions, feed === "full" ? definitions : undefined);
        await response.body?.cancel();
      } finally {
        globalThis.fetch = originalFetch;
        await gateway.close();
        service.dispose();
      }
    });
  }
});

describe("ModelGateway inference resolution", () => {
  it("does not load the catalog or selection feed before resolving non-AI requests", async () => {
    let lists = 0;
    let feeds = 0;
    let resolutions = 0;
    const registry: ModelRegistry = {
      async list() {
        lists += 1;
        return [];
      },
      async selection() {
        feeds += 1;
        throw new Error("non-AI requests must not load selection metadata");
      },
      async search() {
        return [];
      },
      async resolve() {
        resolutions += 1;
        throw new Error("stop after resolution");
      },
      async refresh() {},
    };
    const gateway = new ModelGateway(
      {
        smartRouter: "false",
        profiles: [
          {
            profile: "PRIMARY",
            workspace: "https://primary.example",
            client: {
              getHost: async () => "https://primary.example",
            } as unknown as WorkspaceClient,
          },
        ],
      },
      registry,
    );

    for (const request of [
      { body: { model: "databricks-gpt-5-6-sol", input: "hello" }, headers: new Headers() },
      { body: { input: "hello" }, headers: new Headers({ "x-dbx-tools-model-tier": "fast" }) },
      { body: { input: "hello" }, headers: new Headers() },
    ]) {
      await assert.rejects(
        () =>
          gateway.inference(
            "openai-responses",
            request.body,
            request.headers,
            new AbortController().signal,
          ),
        /stop after resolution/,
      );
    }

    assert.equal(lists, 0);
    assert.equal(feeds, 0);
    assert.equal(resolutions, 3);
    await gateway.close();
  });
});

describe("ModelGateway request sanitization", () => {
  it("selects by explicit model, tier header, configured default, or empty best-chat input", () => {
    const chain = { name: "gpt-code", members: ["model-1", "model-2"] };
    assert.deepEqual(gatewayModelSelection({}, new Headers()), { kind: "default" });
    assert.deepEqual(gatewayModelSelection({}, new Headers({ "x-dbx-tools-model-tier": "fast" })), {
      kind: "tier",
      modelTier: "fast",
    });
    assert.deepEqual(gatewayModelSelection({}, new Headers(), { modelTier: "advanced" }), {
      kind: "tier",
      modelTier: "advanced",
    });
    assert.deepEqual(gatewayModelSelection({ model: "gpt" }, new Headers()), {
      kind: "model",
      model: "gpt",
    });
    assert.deepEqual(gatewayModelSelection({ model: "smart-router" }, new Headers()), {
      kind: "smart-router",
    });
    assert.deepEqual(gatewayModelSelection({ model: "databricks/smart-router" }, new Headers()), {
      kind: "smart-router",
    });
    assert.deepEqual(gatewayModelSelection({ model: "ai-decide-fast" }, new Headers()), {
      kind: "ai-decide",
      tier: "fast",
    });
    assert.deepEqual(gatewayModelSelection({ model: "gpt-code" }, new Headers(), {}, [chain]), {
      kind: "chain",
      chain,
    });
    assert.throws(
      () =>
        gatewayModelSelection({ model: "gpt" }, new Headers({ "x-dbx-tools-model-tier": "fast" })),
      /mutually exclusive/,
    );
  });

  it("omits a null temperature without mutating the caller body", () => {
    const body = { model: "chat", temperature: null, stream: true };

    assert.deepEqual(sanitizeInferenceBody(body), {
      model: "chat",
      stream: true,
    });
    assert.equal(body.temperature, null);
  });

  it("preserves numeric and omitted temperatures", () => {
    const numeric = { model: "chat", temperature: 1 };
    const omitted = { model: "chat" };

    assert.equal(sanitizeInferenceBody(numeric), numeric);
    assert.equal(sanitizeInferenceBody(omitted), omitted);
  });

  it("rejects explicit nonnumeric or nonfinite temperatures", () => {
    for (const temperature of ["1", {}, Number.NaN, Number.POSITIVE_INFINITY]) {
      assert.throws(
        () => sanitizeInferenceBody({ model: "chat", temperature }),
        (error) => error instanceof ModelGatewayError && error.status === 400,
      );
    }
  });

  it("clamps temperature for models.dev-supported Databricks models", () => {
    const model = {
      name: "databricks-gpt-5-4",
      catalog: fixtureCatalogRecord("databricks-gpt-5-4", {
        capabilities: {
          ...fixtureCatalogRecord("base").capabilities,
          temperature: true,
        },
      }),
    };
    assert.deepEqual(adaptInferenceTemperature(model, { temperature: -1 }), {
      temperature: 0,
    });
    assert.deepEqual(adaptInferenceTemperature(model, { temperature: 3 }), {
      temperature: 2,
    });
    const supported = { temperature: 1 };
    assert.equal(adaptInferenceTemperature(model, supported), supported);
  });

  it("omits catalog-unsupported temperature and preserves unknown custom models", () => {
    const unsupported = {
      name: "databricks-gpt-5-5-pro",
      catalog: fixtureCatalogRecord("databricks-gpt-5-5-pro", {
        capabilities: {
          ...fixtureCatalogRecord("base").capabilities,
          temperature: false,
        },
      }),
    };
    assert.deepEqual(adaptInferenceTemperature(unsupported, { temperature: 1 }), {});
    const custom = { temperature: 3 };
    const omitted = { model: "custom-model" };
    assert.equal(adaptInferenceTemperature("custom-model", custom), custom);
    assert.equal(adaptInferenceTemperature(unsupported, omitted), omitted);
  });
});

function embeddingTarget(): ModelTarget {
  return {
    id: "databricks-gte-large-en",
    aliases: ["gte large"],
    displayName: "GTE Large",
    endpoint: {
      name: "databricks-gte-large-en",
      task: "llm/v1/embeddings",
      modelSource: "foundation",
    },
    capabilities: {
      responses: false,
      openResponses: false,
      chat: false,
      anthropic: false,
      embeddings: true,
      aiGatewayCodex: false,
      tools: false,
      reasoning: false,
      streaming: false,
      parallelTools: false,
      customTools: false,
      structuredOutput: false,
      webSearch: false,
      imageInput: false,
      applyPatch: false,
    },
    reasoningEfforts: [],
  };
}

function chatTarget(): ModelTarget {
  return {
    id: "databricks-gpt-oss-120b",
    aliases: ["databricks-gpt-oss-120b"],
    displayName: "GPT OSS 120B",
    endpoint: {
      name: "databricks-gpt-oss-120b",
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

function rulesGateway(
  options: Partial<ModelGatewayOptions>,
  calls: string[],
  respond: (attempt: { readonly model: string; readonly profile: string }) => Response,
  name = "code",
  members = ["model-1", "model-2"],
): ModelGateway {
  const targets = [chainTarget("model-1"), chainTarget("model-2")];
  const registry: ModelRegistry = {
    async list() {
      return targets;
    },
    async search() {
      return targets;
    },
    async resolve(query) {
      return targets.find((target) => target.id === query);
    },
    async refresh() {},
  };
  const client = {} as WorkspaceClient;
  const gateway = new ModelGateway(
    {
      profiles: [
        { profile: "PRIMARY", workspace: "https://primary.example", client },
        { profile: "SECONDARY", workspace: "https://secondary.example", client },
      ],
      fallbackChain: [`${name}:${members.join(",")}`],
      smartRouter: "false",
      ...options,
    },
    registry,
  );
  executorOf(gateway).forward = async (route, _body, profile) => {
    const upstream = route as { readonly upstreamModel: string };
    const profileName = (profile as { readonly profile?: string }).profile ?? "default";
    calls.push(`${upstream.upstreamModel}:${profileName}`);
    return respond({ model: upstream.upstreamModel, profile: profileName });
  };
  return gateway;
}

/** The executor's upstream send, replaced per test; the profile fallback still runs around it. */
function executorOf(gateway: ModelGateway): {
  forward: (...args: readonly unknown[]) => Promise<Response>;
} {
  return (
    gateway as unknown as {
      executor: { forward: (...args: readonly unknown[]) => Promise<Response> };
    }
  ).executor;
}

function chainTarget(id: string): ModelTarget {
  return {
    ...chatTarget(),
    id,
    aliases: [id],
    displayName: id,
    endpoint: {
      ...chatTarget().endpoint!,
      name: id,
    },
  };
}

function discoveryChainGateway(members: ModelTarget[], name = "gpt-code"): ModelGateway {
  return new ModelGateway(
    {
      fallbackChain: [`${name}:${members.map((member) => member.id).join(",")}`],
      smartRouter: "false",
    },
    {
      async list() {
        return members;
      },
      async search() {
        return members;
      },
      async resolve(query) {
        return members.find((member) => member.id === query);
      },
      async refresh() {},
    },
  );
}
