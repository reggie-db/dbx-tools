import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, before, describe, it, mock } from "node:test";
import type { WorkspaceClient } from "@databricks/appkit";
import { MASTRA_USER_KEY } from "@dbx-tools/appkit";
import type { ExecutionContextLike } from "@dbx-tools/appkit";
import { aiDecideVirtualEndpoint } from "@dbx-tools/model-runtime";
import { AI_DECIDE_PATH } from "@dbx-tools/model";
import { isRecord, logger } from "@dbx-tools/shared-core";
import { AiDecideRequestSchema, type ServingEndpointSummary } from "@dbx-tools/shared-model";
import { MASTRA_THREAD_ID_KEY, RequestContext } from "@mastra/core/request-context";
import { createTool } from "@mastra/core/tools";
import { z } from "zod";

// oxlint-disable-next-line dbx-tools/no-relative-packages -- Reuse the model package's deterministic catalog fixture.
import { fixtureCatalogRecord } from "../../model/test/fixtures/model-catalog/record.ts";

// oxlint-disable-next-line dbx-tools/no-relative-packages -- Reuse the engine's scripted upstream replies.
import { upstreamResponse } from "../../model-runtime/test/fixtures/upstream.ts";
import { buildAgents } from "../src/agents.ts";
import type { MastraPluginConfig } from "../src/config.ts";
import {
  buildImageModels,
  buildModel,
  closeModelCatalogs,
  evictModelEndpoints,
  listModelEndpoints,
  requestAiDecideUpgrade,
  resolveDefaultModelId,
  resolveModelRoute,
  resolveModelWorkspaceClient,
  RESPONSES_PROVIDER_OPTIONS,
} from "../src/model.ts";
import {
  MASTRA_AI_DECIDE_REASONING_EFFORT_KEY,
  MASTRA_MODEL_OVERRIDE_KEY,
  MASTRA_MODEL_ROUTE_KEY,
  MASTRA_MODEL_ROUTING_INPUT_KEY,
  type MastraModelRoute,
} from "../src/serving.ts";

const MODEL_CATALOG_PATH = new URL(
  "../../model/test/fixtures/model-catalog/catalog.json",
  import.meta.url,
).pathname;
let previousModelCatalogPath: string | undefined;

before(() => {
  previousModelCatalogPath = process.env.DBX_MODEL_CATALOG_PATH;
  process.env.DBX_MODEL_CATALOG_PATH = MODEL_CATALOG_PATH;
});

after(() => {
  if (previousModelCatalogPath === undefined) delete process.env.DBX_MODEL_CATALOG_PATH;
  else process.env.DBX_MODEL_CATALOG_PATH = previousModelCatalogPath;
});

describe("Mastra serving API selection", () => {
  it("keeps Responses tool continuations stateless", () => {
    assert.deepEqual(RESPONSES_PROVIDER_OPTIONS, {
      openai: {
        store: false,
        reasoningSummary: "auto",
      },
    });
  });

  it("falls back to a configured service-principal client outside a request", () => {
    assert.equal(typeof resolveModelWorkspaceClient(new RequestContext()).getHost, "function");
  });

  it("refuses the service-principal model fallback in user identity mode", async () => {
    assert.throws(
      () => resolveModelWorkspaceClient(new RequestContext(), { genieIdentity: "user" }),
      { code: "AUTHENTICATION_ERROR" },
    );
  });

  it("builds image models only from accessible Unity Gateway services", async () => {
    const restoreCatalog = await useCatalog([
      fixtureCatalogRecord("databricks-image-test", {
        aliases: ["system.ai.databricks-image-test"],
        type: "image",
        modalities: { input: ["text", "image"], output: ["text", "image"] },
        use_cases: ["image generation"],
      }),
    ]);
    const requests: string[] = [];
    const previousFetch = globalThis.fetch;
    const host = new URL(`https://${crypto.randomUUID()}.cloud.databricks.com`);
    const client = {
      getHost: () => Promise.resolve(host),
      authenticate: (headers: Headers) => {
        headers.set("authorization", "Bearer test");
        return Promise.resolve();
      },
      modelServing: {
        listInferenceEndpoints: () => Promise.resolve({ endpoints: [] }),
      },
    } as unknown as WorkspaceClient;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const { url } = new Request(input as string, init);
      if (!url.includes("/unity-catalog/model-services")) return Response.json({ endpoints: [] });
      requests.push(url);
      return Response.json({
        model_services: [
          {
            name: "model-services/system.ai.image-service",
            config: {
              routing: {
                destinations: [
                  {
                    name: "system.ai.databricks-image-test",
                    pay_per_token_config: { model: "models/system.ai.databricks-image-test" },
                  },
                ],
              },
            },
          },
        ],
      });
    }) as typeof fetch;

    try {
      await closeModelCatalogs();
      const models = await buildImageModels({}, undefined, { workspaceClient: client });
      assert.deepEqual(
        models.map(({ modelId }) => modelId),
        ["system.ai.image-service"],
      );
      const [listed] = requests.map((url) => new URL(url));
      assert.equal(listed?.pathname, "/api/2.1/unity-catalog/model-services");
      assert.equal(listed?.searchParams.get("parent"), "schemas/system.ai");
      assert.equal(listed?.searchParams.get("view"), "FULL");
    } finally {
      globalThis.fetch = previousFetch;
      await closeModelCatalogs();
      await restoreCatalog();
    }
  });

  it("prefers the request-scoped OBO client", () => {
    const requestContext = new RequestContext();
    const client = {
      getHost: () => "https://example.cloud.databricks.com",
      authenticate: () => undefined,
    };
    requestContext.set(MASTRA_USER_KEY, {
      id: "user-1",
      executionContext: { client, isUserContext: true },
    });

    assert.equal(resolveModelWorkspaceClient(requestContext), client);
  });

  it("rejects a serialized request-scoped client with stripped methods", () => {
    const requestContext = new RequestContext();
    const serializedClient = {};
    requestContext.set(MASTRA_USER_KEY, {
      id: "user-1",
      executionContext: { client: serializedClient, isUserContext: true },
    });

    assert.throws(() => resolveModelWorkspaceClient(requestContext), {
      code: "AUTHENTICATION_ERROR",
    });
  });

  it("uses the highest-ranked live model when no default is configured", () => {
    const previous = process.env.DATABRICKS_SERVING_ENDPOINT_NAME;
    delete process.env.DATABRICKS_SERVING_ENDPOINT_NAME;
    const endpoints: ServingEndpointSummary[] = [
      {
        name: "databricks-claude-opus-4-7",
        task: "llm/v1/chat",
        modelSource: "foundation",
      },
      {
        name: "databricks-claude-opus-4-8",
        task: "llm/v1/chat",
        modelSource: "foundation",
      },
      {
        name: "databricks-gpt-5-4",
        task: "llm/v1/chat",
        modelSource: "foundation",
        profile: { quality: 57, speed: 76.9, cost: 5.63 },
      },
      { name: "databricks-gpt-6-1-sol", task: "llm/v1/chat", modelSource: "foundation" },
      {
        name: "databricks-gte-large-en",
        task: "llm/v1/embeddings",
        modelSource: "foundation",
      },
    ];
    try {
      assert.equal(resolveDefaultModelId({}, endpoints), "databricks-gpt-5-4");
    } finally {
      if (previous === undefined) delete process.env.DATABRICKS_SERVING_ENDPOINT_NAME;
      else process.env.DATABRICKS_SERVING_ENDPOINT_NAME = previous;
    }
  });

  it("uses AI Decide as the default when its live probe published the virtual endpoint", () => {
    assert.equal(
      resolveDefaultModelId({}, [
        aiDecideVirtualEndpoint("auto"),
        {
          name: "databricks-gpt-6-1-sol",
          task: "llm/v1/chat",
          modelSource: "foundation",
        },
      ]),
      "ai-decide-auto",
    );
  });

  it("invokes a Unity Gateway-only model through Unified Responses", async () => {
    const host = new URL(`https://${crypto.randomUUID()}.cloud.databricks.com`);
    const client = {
      getHost: () => Promise.resolve(host),
      authenticate: (headers: Headers) => {
        headers.set("authorization", "Bearer test");
        return Promise.resolve();
      },
      servingEndpoints: {
        async *list() {},
      },
    } as unknown as WorkspaceClient;
    const invocations: Array<{ url: string; model: unknown }> = [];
    mock.method(
      globalThis,
      "fetch",
      async (...[input, init]: Parameters<typeof globalThis.fetch>) => {
        const request =
          input instanceof Request ? new Request(input, init) : new Request(String(input), init);
        const path = new URL(request.url).pathname;
        if (path === "/ai-gateway/mlflow/v1/models") {
          return Response.json({ object: "list", data: [{ id: "system.ai.gpt-test" }] });
        }
        const body = (await request.json()) as { model?: unknown };
        invocations.push({ url: request.url, model: body.model });
        return Response.json({ error: { message: "stop after the request" } }, { status: 400 });
      },
    );

    try {
      await closeModelCatalogs();
      const requestContext = new RequestContext();
      const model = await buildModel({}, requestContext, {
        modelId: "databricks-gpt-test",
        workspaceClient: client,
      });
      await assert.rejects(async () => {
        await model.doGenerate({
          prompt: [{ role: "user", content: [{ type: "text", text: "hi" }] }],
        });
      });

      assert.deepEqual(invocations, [
        { url: `${host.origin}/ai-gateway/mlflow/v1/responses`, model: "system.ai.gpt-test" },
      ]);
      const route = requestContext.get(MASTRA_MODEL_ROUTE_KEY) as MastraModelRoute;
      assert.equal(route.model, "databricks-gpt-test");
    } finally {
      mock.restoreAll();
      await closeModelCatalogs();
    }
  });

  it("routes ai-decide-economy within the economy tier", async () => {
    const previousFetch = globalThis.fetch;
    const client = workspaceClient(["databricks-gpt-test", "test-gpt-99-nano"]);
    let selectedModel = "";
    let routedState = "";
    mock.method(
      globalThis,
      "fetch",
      async (...[input, init]: Parameters<typeof globalThis.fetch>) => {
        const request =
          input instanceof Request ? new Request(input, init) : new Request(String(input), init);
        assert.equal(request.url, new URL(AI_DECIDE_PATH, await client.getHost()).href);
        const body = AiDecideRequestSchema.parse(await request.json());
        assert.equal(body.options.version, "2.0");
        routedState = JSON.stringify(body.state);
        const state = body.state[0];
        assert.ok(state?.type === "json" && !Array.isArray(state.data));
        assert.equal(state.data.tier, "economy");
        assert.ok(Array.isArray(state.data.candidates));
        const selectedCandidate: unknown = state.data.candidates[0];
        assert.ok(isRecord(selectedCandidate));
        assert.ok(typeof selectedCandidate.id === "string");
        assert.ok(typeof selectedCandidate.key === "string");
        selectedModel = String(selectedCandidate.id);
        const selection = body.questions.selection;
        assert.ok(selection?.type === "choice");
        const selectedChoice = Object.entries(selection.criteria).find(([, description]) => {
          const choice: unknown = JSON.parse(description);
          return (
            isRecord(choice) &&
            choice.candidate === selectedCandidate.key &&
            choice.reasoning_effort === "low"
          );
        })?.[0];
        assert.ok(selectedChoice);
        return Response.json({
          response: {
            answers: {
              selection: { type: "choice", choice: selectedChoice, confidence: 0.9 },
            },
          },
          metadata: { version: "2.0" },
          error_message: null,
        });
      },
    );

    try {
      const requestContext = new RequestContext();
      await buildModel({}, requestContext, {
        modelId: "ai-decide-economy",
        // The chat page sends AI SDK UI messages, whose text is in `parts`.
        routingInput: {
          id: "chat",
          messages: [
            {
              id: "message",
              role: "user",
              parts: [{ type: "text", text: "Summarize this sentence." }],
            },
          ],
        },
        workspaceClient: client,
      });

      assert.match(routedState, /Summarize this sentence\./);
      const route = requestContext.get(MASTRA_MODEL_ROUTE_KEY) as MastraModelRoute;
      assert.equal(route.model, selectedModel);
      assert.equal(route.aiDecide?.tier, "economy");
      assert.equal(route.aiDecide?.source, "router");
      assert.ok(route.aiDecide?.decisionId);
      assert.ok(route.aiDecide?.presented);
      assert.equal(route.aiDecide?.reasoningEffort, "low");
      assert.equal(requestContext.get(MASTRA_AI_DECIDE_REASONING_EFFORT_KEY), "low");
    } finally {
      globalThis.fetch = previousFetch;
    }
  });

  for (const upgrades of [false, true]) {
    it(`asks AI Decide once per run${upgrades ? ", and again after a model upgrade" : ""}`, async () => {
      const host = `https://${crypto.randomUUID()}.cloud.databricks.com`;
      // Ordered weakest first: only a stronger measured model can satisfy an upgrade.
      const ids = ["databricks-gpt-small", "databricks-gpt-large"];
      const restoreCatalog = await useCatalog(
        ids.map((id, level) =>
          fixtureCatalogRecord(id, {
            evidence: [
              {
                id,
                source: "fixture",
                source_model: id,
                dataset: "artificial-analysis",
                name: "intelligence_index",
                score: 50,
                usable: true,
                sources: [],
                fetched_at: "2026-12-01T00:00:00Z",
                metadata: { capability_revision: 1, capability_level: level },
              },
            ],
          }),
        ),
      );
      const client = {
        ...(workspaceClient(ids) as object),
        getHost: () => Promise.resolve(new URL(host)),
      } as unknown as WorkspaceClient;
      let decisions = 0;
      let lookups = 0;
      const served: string[] = [];
      mock.method(
        globalThis,
        "fetch",
        async (...[input, init]: Parameters<typeof globalThis.fetch>) => {
          const request = new Request(input as string, init);
          if (request.method === "GET") return Response.json({ object: "list", data: [] });
          if (new URL(request.url).pathname === AI_DECIDE_PATH) {
            const { questions } = AiDecideRequestSchema.parse(await request.json());
            const { selection } = questions;
            assert.ok(selection?.type === "choice");
            // Pick a different model for each decision.
            const wanted = ids[decisions++];
            const choice = Object.entries(selection.criteria).find(([, text]) =>
              text.includes(wanted!),
            )?.[0];
            return Response.json({
              response: {
                answers: {
                  selection: {
                    type: "choice",
                    choice: choice ?? Object.keys(selection.criteria)[0],
                    confidence: 0.9,
                  },
                },
              },
              metadata: { version: "2.0" },
              error_message: null,
            });
          }
          const text = JSON.stringify(await request.json());
          const model = ids.find((id) => request.url.includes(id) || text.includes(id))!;
          served.push(model);
          return upstreamResponse(
            request.url.endsWith("/responses") ? "responses" : "chat",
            served.length === 1
              ? { calls: [{ id: "call-1", name: "lookup", input: {} }] }
              : { text: "Done." },
          );
        },
      );
      try {
        const config: MastraPluginConfig = { modelWorkspaceClient: client };
        const built = await buildAgents({
          config: {
            ...config,
            agentMaxStepsCheck: false,
            genieOne: false,
            workspaceSkills: false,
            backgroundTurns: false,
            agents: {
              assistant: {
                instructions: "Answer.",
                ambientTools: false,
                codeMode: false,
                workspace: () => undefined,
                model: "ai-decide-auto",
                tools: () => ({
                  lookup: createTool({
                    id: "lookup",
                    description: "Look up.",
                    inputSchema: z.object({}),
                    execute: async (_input, context) => {
                      lookups += 1;
                      if (upgrades) {
                        await requestAiDecideUpgrade(context.requestContext!, config, {
                          reason: "The task needs planning.",
                        });
                      }
                      return "found";
                    },
                  }),
                }),
              },
            },
          },
          context: undefined,
          log: logger("test/model"),
        });
        const requestContext = new RequestContext();
        requestContext.set(MASTRA_THREAD_ID_KEY, crypto.randomUUID());
        requestContext.set(MASTRA_MODEL_ROUTING_INPUT_KEY, {
          messages: [{ role: "user", content: "Look it up." }],
        });
        const run = await built.agents.assistant!.stream("Look it up.", { requestContext });
        assert.equal(await run.text, "Done.");
        assert.equal(lookups, 1);
        assert.equal(decisions, upgrades ? 2 : 1);
        assert.equal(served.length, 2);
        assert.equal(served[0] === served[1], !upgrades);
        const route = requestContext.get(MASTRA_MODEL_ROUTE_KEY) as MastraModelRoute;
        assert.equal(route.model, served[1]);
        assert.equal(route.selection, "ai-decide");
      } finally {
        mock.restoreAll();
        await closeModelCatalogs();
        await restoreCatalog();
      }
    });
  }

  it("decides again on each message, without the uncertainty rules, when configured", async () => {
    const ids = ["databricks-gpt-small", "databricks-gpt-large"];
    const restoreCatalog = await useCatalog(
      ids.map((id, level) =>
        fixtureCatalogRecord(id, {
          evidence: [
            {
              id,
              source: "fixture",
              source_model: id,
              dataset: "artificial-analysis",
              name: "intelligence_index",
              score: 50,
              usable: true,
              sources: [],
              fetched_at: "2026-12-01T00:00:00Z",
              metadata: { capability_revision: 1, capability_level: level },
            },
          ],
        }),
      ),
    );
    const host = `https://${crypto.randomUUID()}.cloud.databricks.com`;
    const client = {
      ...(workspaceClient(ids) as object),
      getHost: () => Promise.resolve(new URL(host)),
    } as unknown as WorkspaceClient;
    let decisions = 0;
    mock.method(globalThis, "fetch", async (...[input, init]: Parameters<typeof fetch>) => {
      const request = new Request(input as string, init);
      if (request.method === "GET") return Response.json({ object: "list", data: [] });
      const { questions } = AiDecideRequestSchema.parse(await request.json());
      const { selection } = questions;
      assert.ok(selection?.type === "choice");
      decisions += 1;
      const choices = Object.entries(selection.criteria);
      const keyOf = (id: string) => choices.find(([, text]) => text.includes(id))![0];
      const [small, large] = ids.map(keyOf);
      return Response.json({
        response: {
          answers: {
            selection: {
              type: "choice",
              choice: small,
              confidence: 0.3,
              probabilities: Object.fromEntries(
                choices.map(([key]) => [key, key === small ? 0.52 : key === large ? 0.48 : 0]),
              ),
            },
          },
        },
        metadata: { version: "2.0" },
        error_message: null,
      });
    });
    const route = async (config: MastraPluginConfig, threadId: string, texts: string[]) => {
      const requestContext = new RequestContext();
      requestContext.set(MASTRA_THREAD_ID_KEY, threadId);
      requestContext.set(MASTRA_MODEL_ROUTING_INPUT_KEY, {
        messages: texts.map((text) => ({
          id: text,
          role: "user",
          parts: [{ type: "text", text }],
        })),
      });
      const resolved = await resolveModelRoute(
        { modelWorkspaceClient: client, ...config },
        requestContext,
        { modelId: "ai-decide-auto" },
      );
      return resolved.native.current.target.id;
    };
    try {
      const everyMessage: MastraPluginConfig = {
        aiDecideAffinity: "turn",
        aiDecideProbabilityMargin: 0,
        aiDecideConfidenceThreshold: 0,
      };
      assert.equal(await route(everyMessage, "turns", ["First"]), ids[0]);
      assert.equal(await route(everyMessage, "turns", ["First"]), ids[0]);
      assert.equal(decisions, 1);
      await route(everyMessage, "turns", ["First", "Second"]);
      assert.equal(decisions, 2);

      assert.equal(await route({}, "defaults", ["First"]), ids[1]);
      await route({}, "defaults", ["First", "Second"]);
      assert.equal(decisions, 3);
    } finally {
      mock.restoreAll();
      await closeModelCatalogs();
      await restoreCatalog();
    }
  });

  it("keeps internal model tiers independent from the request model override", async () => {
    const previousEndpoint = process.env.DATABRICKS_SERVING_ENDPOINT_NAME;
    process.env.DATABRICKS_SERVING_ENDPOINT_NAME = "ai-decide-auto";
    const client = {
      getHost: () => Promise.resolve(new URL("https://example.cloud.databricks.com")),
      authenticate: (headers: Headers) => {
        headers.set("authorization", "Bearer test");
        return Promise.resolve();
      },
      servingEndpoints: {
        async *list() {
          yield {
            name: "databricks-gpt-6-1-sol",
            task: "llm/v1/chat",
            config: {
              served_entities: [
                {
                  entity_name: "system.ai.databricks-gpt-6-1-sol",
                  foundation_model: { name: "system.ai.databricks-gpt-6-1-sol" },
                },
              ],
            },
          };
          yield {
            name: "databricks-gpt-test",
            task: "llm/v1/chat",
            config: {
              served_entities: [
                {
                  entity_name: "system.ai.gpt-test",
                  foundation_model: { name: "system.ai.gpt-test" },
                },
              ],
            },
          };
        },
      },
    } as unknown as WorkspaceClient;
    const requestContext = new RequestContext();
    requestContext.set(MASTRA_MODEL_OVERRIDE_KEY, "ai-decide-auto");
    requestContext.set(MASTRA_MODEL_ROUTING_INPUT_KEY, {
      messages: [{ role: "user", content: "Use the primary router only for this answer" }],
    });

    try {
      const model = await buildModel({}, requestContext, {
        modelTier: "fast",
        workspaceClient: client,
      });

      assert.equal(model.modelId, "databricks-gpt-test");
    } finally {
      if (previousEndpoint === undefined) delete process.env.DATABRICKS_SERVING_ENDPOINT_NAME;
      else process.env.DATABRICKS_SERVING_ENDPOINT_NAME = previousEndpoint;
    }
  });

  it("never sends the virtual AI Decide id to Model Serving", async () => {
    const client = {
      getHost: () => Promise.resolve(new URL("https://example.cloud.databricks.com")),
      authenticate: (headers: Headers) => {
        headers.set("authorization", "Bearer test");
        return Promise.resolve();
      },
    } as unknown as WorkspaceClient;

    await assert.rejects(
      buildModel({}, undefined, {
        modelId: "ai-decide-auto",
        workspaceClient: client,
      }),
      /AI Decide requires task input/,
    );
  });

  it("does not select a text-only model for image understanding", async () => {
    await closeModelCatalogs();
    try {
      await assert.rejects(
        buildModel({}, undefined, {
          modelTier: "frontier",
          optimizeFor: "quality",
          requiresImageInput: true,
          workspaceClient: workspaceClient(["databricks-gpt-test"]),
        }),
        /model|endpoint|candidate/i,
      );
    } finally {
      await closeModelCatalogs();
    }
  });

  it("uses the configured model workspace instead of a request customer workspace", async () => {
    let configuredCalls = 0;
    let customerCalls = 0;
    const client = (host: string, onList: () => void) =>
      ({
        getHost: () => Promise.resolve(new URL(host)),
        authenticate: (headers: Headers) => {
          headers.set("authorization", "Bearer test");
          return Promise.resolve();
        },
        servingEndpoints: {
          async *list() {
            onList();
            yield {
              name: "databricks-gpt-test",
              task: "llm/v1/chat",
              config: {
                served_entities: [
                  {
                    entity_name: "system.ai.gpt-test",
                    foundation_model: { name: "system.ai.gpt-test" },
                  },
                ],
              },
            };
          },
        },
      }) as unknown as WorkspaceClient;
    const configured = client(
      `https://${crypto.randomUUID()}.cloud.databricks.com`,
      () => configuredCalls++,
    );
    const customer = client(
      `https://${crypto.randomUUID()}.azuredatabricks.net`,
      () => customerCalls++,
    );
    const requestContext = new RequestContext();
    requestContext.set(MASTRA_USER_KEY, {
      id: "customer-user",
      executionContext: {
        client: customer,
        isUserContext: true,
        userId: "customer-user",
      },
    });

    await buildModel({ modelWorkspaceClient: configured }, requestContext, {
      modelTier: "fast",
    });

    assert.equal(configuredCalls, 1);
    assert.equal(customerCalls, 0);
  });

  it("reuses the credential-scoped catalogue for internal model tiers", async () => {
    let catalogueCalls = 0;
    const identity = `user-${crypto.randomUUID()}`;
    const host = new URL(`https://${crypto.randomUUID()}.cloud.databricks.com`);
    const client = {
      getHost: () => Promise.resolve(host),
      authenticate: (headers: Headers) => {
        headers.set("authorization", "Bearer test");
        return Promise.resolve();
      },
      servingEndpoints: {
        async *list() {
          catalogueCalls += 1;
          yield {
            name: "databricks-gpt-test",
            task: "llm/v1/chat",
            config: {
              served_entities: [
                {
                  entity_name: "system.ai.gpt-test",
                  foundation_model: { name: "system.ai.gpt-test" },
                },
              ],
            },
          };
        },
      },
    } as unknown as WorkspaceClient;
    const requestContext = new RequestContext();
    requestContext.set(MASTRA_USER_KEY, {
      id: identity,
      executionContext: {
        client,
        isUserContext: true,
        userId: identity,
      },
    });

    await buildModel({}, requestContext, { modelTier: "fast" });
    await buildModel({}, requestContext, { modelTier: "fast" });

    assert.equal(catalogueCalls, 1);
  });
});

describe("model catalog credentials", () => {
  afterEach(async () => {
    mock.restoreAll();
    await closeModelCatalogs();
  });

  const setup = (accepted: (token: string) => boolean) => {
    const host = `https://${crypto.randomUUID()}.cloud.databricks.com`;
    const listed: string[] = [];
    mock.method(
      globalThis,
      "fetch",
      async (...[input, init]: Parameters<typeof globalThis.fetch>) => {
        const request =
          input instanceof Request ? new Request(input, init) : new Request(String(input), init);
        assert.equal(new URL(request.url).origin, host);
        const token = request.headers.get("authorization")?.replace("Bearer ", "") ?? "";
        if (!accepted(token)) return new Response("expired", { status: 401 });
        // No principal id keeps the overlay out of the persistent user cache.
        if (!request.url.includes("/serving-endpoints")) return Response.json({});
        listed.push(token);
        return Response.json({
          endpoints: [
            {
              name: "databricks-gpt-test",
              task: "llm/v1/chat",
              config: {
                served_entities: [
                  {
                    entity_name: "system.ai.gpt-test",
                    foundation_model: { name: "system.ai.gpt-test" },
                  },
                ],
              },
            },
          ],
        });
      },
    );
    const context = (token: string, userId = "user-a") =>
      ({
        client: {
          getHost: () => Promise.resolve(host),
          authenticate: (headers: Headers) => {
            headers.set("authorization", `Bearer ${token}`);
            return Promise.resolve();
          },
          modelServing: {},
        },
        principal: { type: "user", userId },
        isUserContext: true,
      }) as unknown as ExecutionContextLike;
    return { listed, context };
  };
  const names = (endpoints: readonly ServingEndpointSummary[]) => endpoints.map(({ name }) => name);

  it("lists and evicts the configured inference workspace for both model routes", async () => {
    const { listed, context } = setup((token) => token === "configured");
    const config = { modelWorkspaceClient: context("configured").client };
    const request = context("caller");
    assert.deepEqual(names(await listModelEndpoints(config, request)), ["databricks-gpt-test"]);
    await evictModelEndpoints(config, request);
    await listModelEndpoints(config, request);
    assert.deepEqual(listed, ["configured", "configured"]);
  });

  it("reuses one identity's catalog and refreshes it with the current token", async () => {
    const { listed, context } = setup(() => true);
    await listModelEndpoints({}, context("first"));
    await listModelEndpoints({}, context("second"));
    assert.deepEqual(listed, ["first"]);

    await closeModelCatalogs();
    listed.length = 0;
    await listModelEndpoints({ modelCacheTtlMs: 0 }, context("first"));
    listed.length = 0;
    await listModelEndpoints({ modelCacheTtlMs: 0 }, context("second"));
    assert.ok(listed.length > 0);
    assert.ok(listed.every((token) => token === "second"));
  });

  it("recovers from an expired token as soon as a rotated token arrives", async () => {
    const { listed, context } = setup((token) => token === "rotated");
    assert.deepEqual(names(await listModelEndpoints({}, context("expired"))), []);
    assert.deepEqual(names(await listModelEndpoints({}, context("rotated"))), [
      "databricks-gpt-test",
    ]);
    assert.deepEqual(listed, ["rotated"]);
  });

  it("lists again after the identity's cached endpoints are evicted", async () => {
    const { listed, context } = setup(() => true);
    await listModelEndpoints({}, context("first"));
    await evictModelEndpoints({}, context("second"));
    await listModelEndpoints({}, context("third"));
    assert.deepEqual(listed, ["first", "third"]);
  });

  it("does not share a catalog between users", async () => {
    const { listed, context } = setup(() => true);
    await listModelEndpoints({}, context("token-a", "user-a"));
    await listModelEndpoints({}, context("token-b", "user-b"));
    assert.deepEqual(listed, ["token-a", "token-b"]);
  });
});

/** Serve a temporary model catalog; the result restores the previous one. */
async function useCatalog(
  records: readonly ReturnType<typeof fixtureCatalogRecord>[],
): Promise<() => Promise<void>> {
  const directory = await mkdtemp(join(tmpdir(), "dbx-model-catalog-"));
  const catalogPath = join(directory, "catalog.json");
  const updatedAt = "2026-12-05T00:00:00Z";
  await writeFile(
    catalogPath,
    JSON.stringify({
      schema_version: 16,
      updated_at: updatedAt,
      models: Object.fromEntries(records.map(({ id, ...model }) => [id, model])),
    }),
  );
  await writeFile(
    join(directory, "search-index.json"),
    JSON.stringify({
      schema_version: 1,
      catalog_schema_version: 16,
      updated_at: updatedAt,
      weights: {
        relevance: 1,
        leaderboard: 0,
        benchmark: 0,
        version: 0,
        freshness: 0,
        lifecycle: 0,
      },
      documents: [],
    }),
  );
  const previous = process.env.DBX_MODEL_CATALOG_PATH;
  process.env.DBX_MODEL_CATALOG_PATH = catalogPath;
  return async () => {
    if (previous === undefined) delete process.env.DBX_MODEL_CATALOG_PATH;
    else process.env.DBX_MODEL_CATALOG_PATH = previous;
    await rm(directory, { force: true, recursive: true });
  };
}

function workspaceClient(names: readonly string[]): WorkspaceClient {
  return {
    getHost: () => Promise.resolve(new URL("https://example.cloud.databricks.com")),
    authenticate: (headers: Headers) => {
      headers.set("authorization", "Bearer test");
      return Promise.resolve();
    },
    servingEndpoints: {
      async *list() {
        for (const name of names) {
          yield {
            name,
            task: "llm/v1/chat",
            capabilities: { function_calling: true },
            config: {
              served_entities: [
                {
                  entity_name: `system.ai.${name}`,
                  foundation_model: { name: `system.ai.${name}` },
                },
              ],
            },
          };
        }
      },
    },
  } as unknown as WorkspaceClient;
}
