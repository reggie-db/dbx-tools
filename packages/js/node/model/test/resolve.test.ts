import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { bundledModelCatalogIndex } from "@dbx-tools/dbx-model-catalog/snapshot";
import { type ServingEndpointSummary, ModelClass } from "@dbx-tools/shared-model";

import { classifyByFamily } from "../src/classify.ts";
import { FALLBACK_MODEL_IDS, modelsForClass } from "../src/fallback.ts";
import {
  clearServingEndpointsCache,
  listServingEndpoints,
  listServingEndpointsUncached,
  resolveModelId,
  searchServingEndpoints,
  type WorkspaceClientLike,
} from "../src/model-catalog.ts";
import { selectModel } from "../src/resolve.ts";
import { lookupModels, resolveModel } from "../src/selection.ts";

const CHAT_TASK = "llm/v1/chat";
const EMBEDDING_TASK = "llm/v1/embeddings";

/**
 * Unscored chat endpoints classify deterministically by family name (opus ->
 * ChatThinking, sonnet -> ChatBalanced, haiku -> ChatFast), so class membership
 * in these tests doesn't depend on quality quantiles.
 */
function chat(name: string): ServingEndpointSummary {
  return { name, task: CHAT_TASK, modelSource: "foundation" };
}

/** An embedding endpoint - classified into ModelClass.Embedding by task. */
function embedding(name: string, dimension?: number): ServingEndpointSummary {
  return {
    name,
    task: EMBEDDING_TASK,
    modelSource: "foundation",
    ...(dimension ? { dimension } : {}),
  };
}

const OPUS_8 = "databricks-claude-opus-4-8";
const OPUS_7 = "databricks-claude-opus-4-7";
const OPUS_6 = "databricks-claude-opus-4-6";
const SONNET = "databricks-claude-sonnet-4-6";
const HAIKU_5 = "databricks-claude-haiku-4-5";
const HAIKU_3 = "databricks-claude-haiku-4-3";
const GTE = "databricks-gte-large-en";
const BGE = "databricks-bge-large-en";

/** opus (ChatThinking) / sonnet (ChatBalanced) / haiku (ChatFast) - one per band. */
const TIERED = [chat(OPUS_8), chat(SONNET), chat(HAIKU_5)];

function names(models: { endpoint: ServingEndpointSummary }[]): string[] {
  return models.map((m) => m.endpoint.name);
}

describe("family classification", () => {
  it("maps GPT named tiers to their intended capability bands", () => {
    assert.equal(classifyByFamily("databricks-gpt-6-1-sol")?.class, ModelClass.ChatThinking);
    assert.equal(classifyByFamily("databricks-gpt-6-astra")?.class, ModelClass.ChatThinking);
    assert.equal(classifyByFamily("databricks-gpt-6-1-terra")?.class, ModelClass.ChatBalanced);
    assert.equal(classifyByFamily("databricks-gpt-6-luna")?.class, ModelClass.ChatFast);
  });
});

describe("searchServingEndpoints / resolveModelId", () => {
  const endpoints = [chat(OPUS_8), chat(SONNET), chat(HAIKU_5)];

  it("short-circuits an exact name to score 0", () => {
    const [best] = searchServingEndpoints(SONNET, endpoints);
    assert.equal(best?.endpoint.name, SONNET);
    assert.equal(best?.score, 0);
  });

  it("tokenized fuzzy-matches a loose name", () => {
    const result = resolveModelId("claude sonnet", endpoints);
    assert.equal(result.matched, true);
    assert.equal(result.modelId, SONNET);
  });

  it("uses the same version-aware ranking as lookupModels", () => {
    const versions = [chat(OPUS_6), chat(OPUS_8), chat(OPUS_7)];
    assert.equal(resolveModelId("claude opus", versions).modelId, OPUS_8);
    assert.equal(
      lookupModels(versions, { search: "claude opus", limit: 1 })[0]?.endpoint.name,
      OPUS_8,
    );
  });

  it("text-searches live chat endpoints without requiring a quality band", () => {
    const grok = {
      name: "databricks-grok-4-7",
      displayName: "Grok 4.7",
      family: "grok",
      task: CHAT_TASK,
      supportsTools: true,
    };
    const [match] = lookupModels([grok], {
      search: "grok 4",
      requiresTools: true,
      limit: 1,
    });

    assert.equal(match?.endpoint.name, grok.name);
    assert.equal(match?.score, 0);
  });

  it("searches explicit custom endpoint records through the model ranker", () => {
    const custom = { name: "approved-custom-endpoint" };
    assert.deepEqual(searchServingEndpoints("approved custom", [custom]), [
      { endpoint: custom, score: 0 },
    ]);
  });

  it("returns the input verbatim when nothing matches", () => {
    const result = resolveModelId("zzz-no-such-model", endpoints);
    assert.equal(result.matched, false);
    assert.equal(result.modelId, "zzz-no-such-model");
  });

  it("keeps later point releases selectable when an earlier release is retired", () => {
    const retired = bundledModelCatalogIndex.records.find(
      (record) => record.status === "deprecated" || record.status === "retired",
    );
    assert.ok(retired);
    assert.deepEqual(lookupModels([{ ...chat(retired.id), catalog: retired }]), []);
    assert.deepEqual(
      resolveModel([chat("databricks-claude-sonnet-4"), chat("databricks-claude-sonnet-4-5")], {
        explicit: "claude sonnet 4 5",
      }),
      { modelId: "databricks-claude-sonnet-4-5", source: "fuzzy-match" },
    );
  });

  it("returns [] for an empty catalogue", () => {
    assert.deepEqual(searchServingEndpoints("opus", []), []);
  });
});

describe("listServingEndpointsUncached model policy", () => {
  it("lists endpoints through the modular Model Serving SDK", async () => {
    let calls = 0;
    const client = {
      modelServing: {
        async listInferenceEndpoints() {
          calls += 1;
          return { endpoints: [{ name: "databricks-gpt-5-4", task: CHAT_TASK }] };
        },
      },
      fetch: {},
    } as unknown as WorkspaceClientLike;

    assert.deepEqual(
      (await listServingEndpointsUncached(client)).map(({ name }) => name),
      ["databricks-gpt-5-4"],
    );
    assert.equal(calls, 1);
  });

  it("derives foundation versus custom source from served-entity metadata", async () => {
    const client = {
      servingEndpoints: {
        async *list() {
          yield {
            name: "john-doe-databricks-chat",
            task: CHAT_TASK,
            config: { served_entities: [{ entity_name: "catalog.schema.custom_model" }] },
          };
          yield {
            name: "company-friendly-name",
            task: CHAT_TASK,
            config: {
              served_entities: [
                {
                  entity_name: "system.ai.gpt-5-4",
                  foundation_model: { name: "system.ai.gpt-5-4" },
                },
              ],
            },
          };
        },
      },
    } as unknown as WorkspaceClientLike;

    const endpoints = await listServingEndpointsUncached(client);
    assert.deepEqual(
      endpoints.map(({ name, modelSource }) => ({ name, modelSource })),
      [
        { name: "john-doe-databricks-chat", modelSource: "custom" },
        { name: "company-friendly-name", modelSource: "foundation" },
      ],
    );
  });

  it("normalizes modular SDK camel-case serving metadata", async () => {
    const client = {
      modelServing: {
        async listInferenceEndpoints() {
          return {
            endpoints: [
              {
                name: "company-friendly-name",
                task: CHAT_TASK,
                state: { ready: "READY", configUpdate: "NOT_UPDATING" },
                config: {
                  servedEntities: [
                    {
                      entityName: "system.ai.gpt-5-4",
                      foundationModel: {
                        name: "system.ai.gpt-5-4",
                        displayName: "GPT 5.4",
                      },
                    },
                  ],
                },
              },
            ],
          };
        },
      },
      fetch: {},
    } as unknown as WorkspaceClientLike;

    const [endpoint] = await listServingEndpointsUncached(client);

    assert.equal(endpoint?.modelSource, "foundation");
    assert.equal(endpoint?.modelServiceName, "system.ai.gpt-5-4");
    assert.equal(endpoint?.displayName, "GPT 5.4");
    assert.equal(endpoint?.state, "READY");
  });

  it("exposes TypeScript-derived family, reasoning, and tool metadata", async () => {
    const client = {
      servingEndpoints: {
        async *list() {
          yield { name: "databricks-gpt-5-3-codex", task: CHAT_TASK };
          yield {
            name: "databricks-grok-4-7",
            task: CHAT_TASK,
            capabilities: { function_calling: true },
            config: {
              served_entities: [
                {
                  entity_name: "system.ai.databricks-grok-4-7",
                  foundation_model: {
                    name: "system.ai.databricks-grok-4-7",
                    display_name: "Grok 4.7",
                    description: "xAI reasoning model",
                    model_class: "grok",
                  },
                },
              ],
            },
          };
          yield { name: "databricks-gemini-3-5-flash", task: CHAT_TASK };
          yield {
            name: "databricks-gemini-2-5-pro",
            task: CHAT_TASK,
            tags: [{ key: "display_name", value: "Gemini Pro" }],
            config: {
              served_entities: [
                {
                  entity_name: "databricks-gemini-2-5-pro",
                  foundation_model: {
                    name: "system.ai.gemini-2-5-pro",
                    ai_gateway_model_profile: { quality: 5, speed: 3, cost: 2 },
                  },
                },
              ],
            },
          };
        },
      },
    } as unknown as WorkspaceClientLike;

    const endpoints = await listServingEndpointsUncached(client);
    assert.deepEqual(
      endpoints.map(({ name, family, reasoningEfforts, supportsTools }) => ({
        name,
        family,
        reasoningEfforts,
        supportsTools,
      })),
      [
        {
          name: "databricks-gpt-5-3-codex",
          family: "gpt",
          reasoningEfforts: ["none", "low", "medium", "high", "xhigh"],
          supportsTools: true,
        },
        {
          name: "databricks-grok-4-7",
          family: "grok",
          reasoningEfforts: ["low", "medium", "high", "xhigh"],
          supportsTools: true,
        },
        {
          name: "databricks-gemini-3-5-flash",
          family: "gemini",
          reasoningEfforts: ["minimal", "low", "medium", "high"],
          supportsTools: true,
        },
        {
          name: "databricks-gemini-2-5-pro",
          family: "gemini",
          reasoningEfforts: ["minimal", "low", "medium", "high"],
          supportsTools: false,
        },
      ],
    );
    assert.equal(endpoints[1]?.name, "databricks-grok-4-7");
    assert.equal(endpoints[1]?.catalog?.id, "databricks-grok-4-7");
    assert.equal(endpoints[1]?.supportsStructuredOutput, true);
    assert.deepEqual(endpoints[1]?.reasoningEfforts, ["low", "medium", "high", "xhigh"]);
    assert.equal(endpoints[3]?.name, "databricks-gemini-2-5-pro");
    assert.equal(endpoints[3]?.catalog?.id, "databricks-gemini-2-5-pro");
    assert.equal(endpoints[3]?.catalog?.status, "retired");
    assert.equal(endpoints[3]?.class, ModelClass.ChatThinking);
  });
});

describe("listServingEndpoints embedding enrichment", () => {
  it("uses an AppKit modular client as its own authenticated invocation transport", async () => {
    const originalFetch = globalThis.fetch;
    const requests: Request[] = [];
    globalThis.fetch = (async (input, init) => {
      requests.push(new Request(input, init));
      return Response.json({ data: [{ embedding: [1, 2, 3, 4] }] });
    }) as typeof globalThis.fetch;

    try {
      const client = {
        modelServing: {
          async listInferenceEndpoints() {
            return {
              endpoints: [
                {
                  name: GTE,
                  task: EMBEDDING_TASK,
                  config: {
                    servedEntities: [
                      {
                        entityName: `system.ai.${GTE}`,
                        foundationModel: { name: `system.ai.${GTE}` },
                      },
                    ],
                  },
                },
              ],
            };
          },
        },
        getHost() {
          return "https://appkit.example.com";
        },
        authenticate(headers: Headers) {
          headers.set("authorization", "Bearer test");
        },
      } satisfies WorkspaceClientLike;

      const endpoints = await listServingEndpoints(client, "https://appkit.example.com");

      assert.equal(endpoints[0]?.dimension, 4);
      assert.equal(endpoints[0]?.modelSource, "foundation");
      assert.equal(
        requests[0]?.url,
        `https://appkit.example.com/serving-endpoints/${GTE}/invocations`,
      );
      assert.equal(requests[0]?.headers.get("authorization"), "Bearer test");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("keeps a failed modular embedding probe best-effort", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      throw new Error("embedding endpoint unavailable");
    }) as typeof globalThis.fetch;

    try {
      const client = {
        modelServing: {
          async listInferenceEndpoints() {
            return { endpoints: [{ name: GTE, task: EMBEDDING_TASK }] };
          },
        },
        getHost() {
          return "https://appkit.example.com";
        },
        authenticate() {},
      } satisfies WorkspaceClientLike;

      const endpoints = await listServingEndpoints(client, "https://appkit.example.com");

      assert.equal(endpoints[0]?.name, GTE);
      assert.equal(endpoints[0]?.dimension, undefined);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe("listServingEndpoints cache identity", () => {
  function catalogue(name: string, calls: { value: number }): WorkspaceClientLike {
    return {
      servingEndpoints: {
        async *list() {
          calls.value += 1;
          yield { name, task: CHAT_TASK };
        },
      },
    } as WorkspaceClientLike;
  }

  it("isolates principals, coalesces one identity, and bypasses when identity is unknown", async () => {
    const host = `https://identity-${Date.now()}.example.com`;
    const callsA = { value: 0 };
    const callsB = { value: 0 };
    const clientA = catalogue("principal-a-private", callsA);
    const clientB = catalogue("principal-b-private", callsB);

    const firstA = await listServingEndpoints(clientA, host, { cacheIdentity: "principal-a" });
    const secondA = await listServingEndpoints(clientA, host, { cacheIdentity: "principal-a" });
    const firstB = await listServingEndpoints(clientB, host, { cacheIdentity: "principal-b" });

    assert.deepEqual(
      firstA.map((endpoint) => endpoint.name),
      ["principal-a-private"],
    );
    assert.deepEqual(
      secondA.map((endpoint) => endpoint.name),
      ["principal-a-private"],
    );
    assert.deepEqual(
      firstB.map((endpoint) => endpoint.name),
      ["principal-b-private"],
    );
    assert.equal(callsA.value, 1);
    assert.equal(callsB.value, 1);

    await listServingEndpoints(clientA, host);
    await listServingEndpoints(clientA, host);
    assert.equal(callsA.value, 3);

    await clearServingEndpointsCache(host, "principal-a");
    await listServingEndpoints(clientA, host, { cacheIdentity: "principal-a" });
    await listServingEndpoints(clientB, host, { cacheIdentity: "principal-b" });
    assert.equal(callsA.value, 4);
    assert.equal(callsB.value, 1);
  });

  it("keeps chat-only catalogues separate from embedding-dimension enrichment", async () => {
    let queries = 0;
    const client = {
      servingEndpoints: {
        async *list() {
          yield { name: GTE, task: EMBEDDING_TASK };
          yield { name: HAIKU_5, task: CHAT_TASK };
        },
        async query() {
          queries += 1;
          return { data: [{ embedding: [1, 2, 3] }] };
        },
      },
    };
    const host = "https://chat-only.example.com";
    await clearServingEndpointsCache(host, "principal-a");

    const chatOnly = await listServingEndpoints(client, host, {
      cacheIdentity: "principal-a",
      measureEmbeddingDimensions: false,
    });
    const enriched = await listServingEndpoints(client, host, {
      cacheIdentity: "principal-a",
    });

    assert.equal(chatOnly.find((endpoint) => endpoint.name === GTE)?.dimension, undefined);
    assert.equal(enriched.find((endpoint) => endpoint.name === GTE)?.dimension, 3);
    assert.equal(queries, 1);
  });
});

describe("model resolution", () => {
  const lookupModelsForContract = (...args: Parameters<typeof lookupModels>) =>
    lookupModels(...args).map(({ endpoint, ...ranked }) => ({
      ...ranked,
      endpoint: {
        name: endpoint.name,
        task: endpoint.task,
        ...(endpoint.modelSource ? { modelSource: endpoint.modelSource } : {}),
      },
    }));

  describe("model resolution contract", () => {
    it("ranks by a class ceiling without search", () => {
      assert.deepEqual(
        lookupModelsForContract([chat(OPUS_8), chat(SONNET), chat(HAIKU_5), embedding(BGE)], {
          modelClass: ModelClass.ChatBalanced,
        }),
        [
          { endpoint: chat(SONNET), modelClass: ModelClass.ChatBalanced },
          { endpoint: chat(HAIKU_5), modelClass: ModelClass.ChatFast },
        ],
      );
    });

    it("returns an exact search with score zero", () => {
      assert.deepEqual(
        lookupModelsForContract([chat(OPUS_8), chat(SONNET)], {
          search: SONNET,
          limit: 1,
        }),
        [{ endpoint: chat(SONNET), modelClass: ModelClass.ChatBalanced, score: 0 }],
      );
    });

    it("prefers the newest deployed version for a family alias", () => {
      const [selected] = lookupModelsForContract(
        [
          chat("databricks-gemini-2-5-pro"),
          chat("databricks-gemini-3-5-flash"),
          chat("databricks-gemini-3-1-pro"),
        ],
        { search: "gemini", limit: 1 },
      );
      assert.equal(selected?.endpoint.name, "databricks-gemini-3-5-flash");
    });

    it("prefers the discovered catalogue over the static fallback floor", () => {
      const discovered = "databricks-claude-opus-99";

      assert.deepEqual(resolveModel([chat(discovered)], {}), {
        modelId: discovered,
        source: "fallback",
      });
    });

    it("prefers the newest live GPT over an older scored GPT", () => {
      assert.deepEqual(
        resolveModel(
          [
            {
              ...chat("databricks-gpt-5-4"),
              profile: { quality: 57, speed: 76.9, cost: 5.63 },
            },
            chat("databricks-gpt-6-1-sol"),
          ],
          {},
        ),
        {
          modelId: "databricks-gpt-6-1-sol",
          source: "fallback",
        },
      );
    });

    it("uses the static floor only when discovery returns no chat model", () => {
      assert.deepEqual(resolveModel([], {}), {
        modelId: FALLBACK_MODEL_IDS[0]!,
        source: "fallback",
      });
    });

    it("can require an actually available live endpoint", () => {
      assert.throws(
        () => resolveModel([], { liveOnly: true }),
        /No matching live Model Serving endpoint is available/,
      );
      assert.deepEqual(resolveModel([chat(OPUS_8)], { liveOnly: true }), {
        modelId: OPUS_8,
        source: "fallback",
      });
    });

    it("accepts only operator fallbacks present in discovery", () => {
      const discovered = "databricks-approved-custom";

      assert.deepEqual(resolveModel([chat(discovered)], { fallbacks: ["missing", discovered] }), {
        modelId: discovered,
        source: "fallback",
      });
    });
  });
});

describe("model fallback contract", () => {
  it("keeps the same last-resort model floor", () => {
    assert.deepEqual(FALLBACK_MODEL_IDS, [
      "databricks-gpt-5-5-pro",
      "databricks-claude-opus-4-8",
      "databricks-gemini-3-1-pro",
      "databricks-gpt-5-5",
      "databricks-claude-sonnet-4-6",
      "databricks-meta-llama-3-3-70b-instruct",
      "databricks-gpt-5-nano",
      "databricks-claude-haiku-4-5",
      "databricks-meta-llama-3-1-8b-instruct",
    ]);
  });
});

describe("lookupModels", () => {
  it("ranks a search match-then-class, version breaking the tie", () => {
    const ranked = lookupModels([chat(OPUS_6), chat(OPUS_8), chat(OPUS_7)], {
      search: "opus",
    });
    assert.deepEqual(names(ranked), [OPUS_8, OPUS_7, OPUS_6]);
  });

  it("prefers GPT 5.6 Sol over Luna", () => {
    const ranked = lookupModels([chat("databricks-gpt-5-6-luna"), chat("databricks-gpt-5-6-sol")], {
      search: "gpt",
    });
    assert.deepEqual(names(ranked), ["databricks-gpt-5-6-sol", "databricks-gpt-5-6-luna"]);
  });

  it("excludes system endpoints by default and prefers them only when enabled", () => {
    const models = [
      chat("system.ai.gpt-5-6-sol"),
      chat("databricks-gpt-5-6-sol"),
      chat("databricks-gpt-5-5-pro"),
    ];

    assert.equal(
      resolveModel(models, { explicit: "gpt-5-6-sol" }).modelId,
      "databricks-gpt-5-6-sol",
    );
    assert.equal(
      resolveModel(models, { explicit: "gpt-5-6-sol" }, { preferSystemModels: true }).modelId,
      "system.ai.gpt-5-6-sol",
    );
    assert.deepEqual(names(lookupModels(models, { search: "gpt" })), [
      "databricks-gpt-5-6-sol",
      "databricks-gpt-5-5-pro",
    ]);
    assert.deepEqual(names(lookupModels(models, { search: "gpt" }, { preferSystemModels: true })), [
      "system.ai.gpt-5-6-sol",
      "databricks-gpt-5-6-sol",
      "databricks-gpt-5-5-pro",
    ]);
  });

  it("keeps exact endpoint ids ahead of the system preference", () => {
    const models = [chat("system.ai.gpt-5-6-sol"), chat("databricks-gpt-5-6-sol")];

    assert.equal(
      resolveModel(models, { explicit: "databricks-gpt-5-6-sol" }, { preferSystemModels: true })
        .modelId,
      "databricks-gpt-5-6-sol",
    );
    assert.equal(
      resolveModel(models, { explicit: "system.ai.gpt-5-6-sol" }).modelId,
      "system.ai.gpt-5-6-sol",
    );
  });

  it("does not let GPT-OSS parameter size outrank hosted GPT for a family search", () => {
    const oss = { ...chat("databricks-gpt-oss-120b"), supportsTools: true };
    const ranked = lookupModels([oss, chat("databricks-gpt-5-6-sol")], { search: "gpt" });
    assert.deepEqual(names(ranked), ["databricks-gpt-5-6-sol", "databricks-gpt-oss-120b"]);
  });

  it("puts the newest GPT generation first for a family search", () => {
    const gptModels = [
      chat("databricks-gpt-5-6-sol"),
      chat("databricks-gpt-6-1"),
      chat("databricks-gpt-5-5-pro"),
    ];
    const ranked = lookupModels(gptModels, { search: "gpt" });
    assert.deepEqual(names(ranked), [
      "databricks-gpt-6-1",
      "databricks-gpt-5-6-sol",
      "databricks-gpt-5-5-pro",
    ]);
    assert.deepEqual(lookupModels(gptModels, { search: "gpt chat", limit: 1 }), []);
  });

  it("keeps fuzzy search literal instead of treating job words as hidden classes", () => {
    const models = [
      { ...chat("custom-chat-fast"), profile: { quality: 10 } },
      { ...chat("custom-chat-powerful"), profile: { quality: 90 } },
      { ...chat("custom-chat-balanced"), profile: { quality: 50 } },
      embedding(GTE),
    ];

    assert.equal(
      lookupModels(models, { search: "chat", limit: 1 })[0]?.endpoint.name,
      "custom-chat-powerful",
    );
    assert.deepEqual(lookupModels(models, { search: "summarize", limit: 1 }), []);
  });

  it("selects the best chat model when no model or class is supplied", () => {
    const models = [
      chat("databricks-gpt-5-4"),
      chat("databricks-gpt-6-1"),
      chat(OPUS_8),
      chat(SONNET),
    ];
    assert.equal(lookupModels(models, { limit: 1 })[0]?.endpoint.name, OPUS_8);
    assert.equal(
      lookupModels([chat("databricks-gpt-5-4"), chat("databricks-gpt-6-1"), chat(SONNET)], {
        limit: 1,
      })[0]?.endpoint.name,
      "databricks-gpt-6-1",
    );
    assert.equal(resolveModel(models).modelId, OPUS_8);
  });

  it("prefers a newer unscored successor within the leading chat family", () => {
    const older = {
      ...chat("databricks-gpt-5-4"),
      family: "gpt",
      profile: { quality: 57 },
    };
    const newer = {
      ...chat("databricks-gpt-6-1-sol"),
      family: "gpt",
    };

    assert.equal(
      lookupModels([older, newer], {
        requiresTools: true,
        limit: 1,
      })[0]?.endpoint.name,
      newer.name,
    );
  });

  it("maps generic embedding jobs to the strongest embedding model", () => {
    const models = [
      { ...embedding("databricks-gte-v2"), profile: { quality: 4 } },
      { ...embedding("databricks-gte-v3"), profile: { quality: 9 } },
      chat(OPUS_8),
    ];

    assert.equal(
      lookupModels(models, { modelClass: ModelClass.Embedding, limit: 1 })[0]?.endpoint.name,
      "databricks-gte-v3",
    );
  });

  it("prefers a non-reasoning high-throughput model for speed-sensitive work", () => {
    const models = [
      {
        ...chat("databricks-gemini-3-8-flash"),
        profile: { quality: 35, speed: 167.1, cost: 1.13 },
        reasoningEfforts: ["minimal", "low", "medium", "high"] as const,
      },
      {
        ...chat("databricks-meta-llama-3-1-8b-instruct"),
        profile: { quality: 12, speed: 156.4, cost: 0.1 },
        supportsStructuredOutput: true,
      },
      {
        ...chat("databricks-gemma-3-12b"),
        profile: { quality: 9, speed: 29.2, cost: 0 },
      },
      ...[14, 24, 27, 31, 34, 35].map((quality, index) => ({
        ...chat(`databricks-fixture-${index}`),
        profile: { quality, speed: 1, cost: 1 },
      })),
    ];

    assert.equal(
      lookupModels(models, {
        modelClass: ModelClass.ChatFast,
        optimizeFor: "speed",
        limit: 1,
      })[0]?.endpoint.name,
      "databricks-meta-llama-3-1-8b-instruct",
    );
  });

  it("filters speed-sensitive work by structured-output capability", () => {
    const models = [
      {
        ...chat("databricks-meta-llama-3-1-8b-instruct"),
        profile: { quality: 12, speed: 156.4, cost: 0.1 },
        supportsStructuredOutput: true,
      },
      {
        ...chat("databricks-gemma-2-9b"),
        profile: { quality: 9, speed: 200, cost: 0 },
      },
      ...[14, 24, 27, 31, 34, 35].map((quality, index) => ({
        ...chat(`databricks-fixture-${index}`),
        profile: { quality, speed: 1, cost: 1 },
      })),
    ];

    assert.deepEqual(
      names(
        lookupModels(models, {
          modelClass: ModelClass.ChatFast,
          optimizeFor: "speed",
          requiresStructuredOutput: true,
        }),
      ),
      ["databricks-meta-llama-3-1-8b-instruct"],
    );
  });

  it("with no search, orders by class then within-class rank", () => {
    const ranked = lookupModels(TIERED);
    assert.deepEqual(names(ranked), [OPUS_8, SONNET, HAIKU_5]);
    assert.deepEqual(
      ranked.map((m) => m.modelClass),
      [ModelClass.ChatThinking, ModelClass.ChatBalanced, ModelClass.ChatFast],
    );
  });

  it("defaults automatic ranking to foundation models and allows explicit source filters", () => {
    const foundation = { ...chat(SONNET), modelSource: "foundation" as const };
    const custom = { ...chat(OPUS_8), modelSource: "custom" as const };

    assert.deepEqual(names(lookupModels([custom, foundation])), [SONNET]);
    assert.deepEqual(names(lookupModels([custom, foundation], { modelSource: "custom" })), [
      OPUS_8,
    ]);
    assert.deepEqual(names(lookupModels([custom], { search: "opus" })), [OPUS_8]);
  });

  it("excludes embeddings from the default (chat-only) ranking", () => {
    const ranked = lookupModels([chat(OPUS_8), embedding(GTE), embedding(BGE)]);
    assert.deepEqual(names(ranked), [OPUS_8]);
  });

  it("ranks embeddings only when ModelClass.Embedding is requested", () => {
    const ranked = lookupModels([chat(OPUS_8), embedding(GTE), embedding(BGE)], {
      modelClass: ModelClass.Embedding,
    });
    assert.deepEqual(names(ranked), [GTE, BGE]); // no chat model leaks in
  });

  it("returns the best ranked embedding model matching dimension filters", () => {
    const ranked = lookupModels(
      [embedding("databricks-gte-large-en-v2", 1024), embedding(GTE, 1024), embedding(BGE, 768)],
      {
        modelClass: ModelClass.Embedding,
        dimension: 1024,
        limit: 1,
      },
    );
    assert.deepEqual(names(ranked), ["databricks-gte-large-en-v2"]);
  });

  it("combines exact name, task, dimension range, and feature filters", () => {
    const endpoint = {
      ...embedding(GTE, 1024),
      reasoningEfforts: ["low", "high"] as const,
    };
    assert.deepEqual(
      names(
        lookupModels([endpoint, embedding(BGE, 768)], {
          name: GTE,
          modelClass: ModelClass.Embedding,
          task: EMBEDDING_TASK,
          minDimension: 1000,
          maxDimension: 1100,
          reasoningEffort: "high",
        }),
      ),
      [GTE],
    );
  });

  it("treats a chat class as a ceiling: that band and below, never above", () => {
    const ranked = lookupModels(TIERED, { modelClass: ModelClass.ChatBalanced });
    assert.deepEqual(names(ranked), [SONNET, HAIKU_5]); // no opus (ChatThinking)
  });

  it("degrades to a lower band when the requested band is empty", () => {
    // "medium" requested but only "small" exists -> the highest small is
    // returned, never a "large".
    const ranked = lookupModels([chat(OPUS_8), chat(HAIKU_5), chat(HAIKU_3)], {
      modelClass: ModelClass.ChatBalanced,
      limit: 1,
    });
    assert.deepEqual(names(ranked), [HAIKU_5]);
  });

  it("scopes a search to the class ceiling", () => {
    const ranked = lookupModels(TIERED, {
      search: "claude",
      modelClass: ModelClass.ChatFast,
    });
    assert.deepEqual(names(ranked), [HAIKU_5]); // opus / sonnet excluded by ceiling
  });

  it("applies a limit", () => {
    assert.equal(lookupModels(TIERED, { limit: 2 }).length, 2);
  });

  it("filters out chat models without a complete tool round-trip", () => {
    const ranked = lookupModels(
      [
        chat("databricks-gpt-5-6-sol"),
        chat("databricks-gemini-3-5-flash"),
        chat("databricks-gpt-oss-120b"),
      ],
      { requiresTools: true },
    );
    assert.deepEqual(names(ranked), ["databricks-gpt-5-6-sol"]);
  });
});

describe("resolveModel", () => {
  it("fuzzy-resolves an explicit name to the best ranked match (limit 1)", () => {
    const result = resolveModel([chat(OPUS_6), chat(OPUS_8), chat(OPUS_7)], {
      explicit: "opus",
    });
    assert.deepEqual(result, { modelId: OPUS_8, source: "fuzzy-match" });
  });

  it("returns an explicit name verbatim when fuzzy is off", () => {
    const result = resolveModel(TIERED, { explicit: "my-pinned-model", fuzzy: false });
    assert.deepEqual(result, { modelId: "my-pinned-model", source: "explicit" });
  });

  it("reports an unmatched explicit name instead of a fuzzy match", () => {
    const result = resolveModel(TIERED, { explicit: "zzz-no-such-model" });
    assert.deepEqual(result, { modelId: "zzz-no-such-model", source: "unmatched" });
  });

  it("resolves a class ask to the top of that band and below", () => {
    const result = resolveModel(TIERED, { modelClass: ModelClass.ChatBalanced });
    assert.deepEqual(result, { modelId: SONNET, source: "class" });
  });

  it("never selects an embedding model for a general (chat) ask", () => {
    const result = resolveModel([embedding(GTE), chat(SONNET)]);
    assert.equal(result.modelId, SONNET);
  });

  it("lets an operator-pinned fallback present in the catalogue win", () => {
    const pinned = "databricks-approved-custom";
    const result = resolveModel([...TIERED, chat(pinned)], { fallbacks: [pinned] });
    assert.deepEqual(result, { modelId: pinned, source: "fallback" });
  });

  it("falls back to the class's static floor for an empty catalogue", () => {
    const result = resolveModel([], { modelClass: ModelClass.ChatBalanced });
    assert.deepEqual(result, {
      modelId: modelsForClass(ModelClass.ChatBalanced)[0]!,
      source: "class",
    });
  });

  it("falls back to the static floor with no intent and an empty catalogue", () => {
    const result = resolveModel([], {});
    assert.deepEqual(result, { modelId: FALLBACK_MODEL_IDS[0]!, source: "fallback" });
  });

  it("rejects an explicit model that is not tool-capable", () => {
    assert.throws(
      () =>
        resolveModel([chat("databricks-gemini-3-5-flash")], {
          explicit: "databricks-gemini-3-5-flash",
          fuzzy: false,
          requiresTools: true,
        }),
      /does not support function tools/,
    );
  });

  it("selects only live tool-capable fallbacks", () => {
    const result = resolveModel(
      [chat("databricks-gemini-3-5-flash"), chat("databricks-claude-sonnet-5")],
      {
        fallbacks: ["databricks-gemini-3-5-flash", "databricks-claude-sonnet-5"],
        requiresTools: true,
      },
    );
    assert.deepEqual(result, { modelId: "databricks-claude-sonnet-5", source: "fallback" });
  });
});

describe("selectModel", () => {
  it("checks tool support for an explicit non-fuzzy model", async () => {
    const client = {
      servingEndpoints: {
        async *list() {
          yield { name: "custom-no-tools", task: CHAT_TASK };
        },
      },
    } as WorkspaceClientLike;

    await assert.rejects(
      () =>
        selectModel(client, `https://tools-${Date.now()}.example.com`, {
          explicit: "custom-no-tools",
          fuzzy: false,
          requiresTools: true,
        }),
      /does not support function tools/,
    );
  });
});
