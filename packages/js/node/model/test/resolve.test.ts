import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createWorkspaceClient } from "@databricks/appkit";
import { createModelCatalogClient } from "@dbx-tools/dbx-model-catalog";
import { parseModelCatalog, type Tier } from "@dbx-tools/dbx-model-catalog/browser";
import type { ServingEndpointSummary } from "@dbx-tools/shared-model";

import { endpointCapabilities } from "../src/classify.ts";
import { FALLBACK_MODEL_IDS } from "../src/fallback.ts";
import {
  modelServingClientOption,
  resolveModelId,
  searchServingEndpoints,
} from "../src/model-catalog.ts";
import { selectModel } from "../src/resolve.ts";
import { lookupModels, resolveModel } from "../src/selection.ts";
import { fixtureCatalogRecord } from "./fixtures/model-catalog/record.ts";

const CHAT_TASK = "llm/v1/chat";
const EMBEDDING_TASK = "llm/v1/embeddings";
const OPUS_8 = "databricks-claude-opus-4-8";
const OPUS_7 = "databricks-claude-opus-4-7";
const OPUS_6 = "databricks-claude-opus-4-6";
const SONNET = "databricks-claude-sonnet-4-6";
const GTE = "databricks-gte-large-en";
const BGE = "databricks-bge-large-en";
const CATALOG_SOURCE = new URL("./fixtures/model-catalog/catalog.json", import.meta.url);
const FIXTURE = parseModelCatalog(
  await Bun.file(new URL("./fixtures/model-catalog/catalog.json", import.meta.url)).json(),
);
const FIXTURE_RECORD = {
  ...FIXTURE.models["databricks-gpt-test"]!,
  id: "databricks-gpt-test",
};

function chat(
  name: string,
  options: {
    tiers?: readonly Tier[];
    profile?: ServingEndpointSummary["profile"];
    tools?: boolean;
    source?: ServingEndpointSummary["modelSource"];
  } = {},
): ServingEndpointSummary {
  const catalog = fixtureCatalogRecord(name);
  catalog.tiers = (options.tiers ?? []).map((tier) => ({
    tier,
    basis: "measured",
    reason: `${name} belongs to ${tier}.`,
    evidence: [],
  }));
  return {
    name,
    task: CHAT_TASK,
    modelSource: options.source ?? "foundation",
    supportsTools: options.tools,
    ...(options.profile ? { profile: options.profile } : {}),
    catalog,
  };
}

function embedding(name: string, dimension?: number): ServingEndpointSummary {
  const catalog = fixtureCatalogRecord(name);
  catalog.type = "embedding";
  catalog.tasks = [EMBEDDING_TASK];
  catalog.tiers = [];
  return {
    name,
    task: EMBEDDING_TASK,
    modelSource: "foundation",
    catalog,
    ...(dimension ? { dimension } : {}),
  };
}

function names(models: readonly { endpoint: ServingEndpointSummary }[]): string[] {
  return models.map(({ endpoint }) => endpoint.name);
}

describe("endpoint capabilities", () => {
  it("separates chat and embedding endpoints through catalog type and task metadata", () => {
    assert.deepEqual(endpointCapabilities(chat("chat-model")), {
      chat: true,
      embedding: false,
      tools: false,
    });
    assert.deepEqual(endpointCapabilities(embedding("embedding-model")), {
      chat: false,
      embedding: true,
      tools: false,
    });
    assert.deepEqual(
      endpointCapabilities({
        name: "task-only-embedding",
        task: EMBEDDING_TASK,
        modelSource: "custom",
      }),
      { chat: false, embedding: true, tools: false },
    );
  });
});

describe("searchServingEndpoints / resolveModelId", () => {
  const endpoints = [chat(OPUS_8), chat(SONNET), chat("databricks-claude-haiku-4-5")];

  it("short-circuits an exact name to score zero", () => {
    const [best] = searchServingEndpoints(SONNET, endpoints);
    assert.equal(best?.endpoint.name, SONNET);
    assert.equal(best?.score, 0);
  });

  it("tokenized fuzzy-matches a loose name and prefers the newest version", () => {
    assert.equal(resolveModelId("claude sonnet", endpoints).modelId, SONNET);
    assert.equal(
      resolveModelId("claude opus", [chat(OPUS_6), chat(OPUS_8), chat(OPUS_7)]).modelId,
      OPUS_8,
    );
  });

  it("returns the input verbatim when nothing matches", () => {
    assert.deepEqual(resolveModelId("zzz-no-such-model", endpoints), {
      modelId: "zzz-no-such-model",
      matched: false,
    });
  });

  it("omits retired records", () => {
    const retired = { ...FIXTURE_RECORD, status: "retired" as const };
    assert.deepEqual(lookupModels([{ ...chat(retired.id), catalog: retired }]), []);
  });
});

describe("catalog-backed ranking", () => {
  const grouped = [
    chat(OPUS_8, { tiers: ["frontier", "advanced"], profile: { quality: 95 } }),
    chat(SONNET, { tiers: ["advanced"], profile: { quality: 80 } }),
    chat("databricks-claude-haiku-4-5", {
      tiers: ["fast", "economy"],
      profile: { quality: 60, speed: 100, cost: 1 },
    }),
  ];

  it("filters by exact catalog tier membership without applying a local ceiling", () => {
    assert.deepEqual(names(lookupModels(grouped, { modelTier: "frontier" })), [OPUS_8]);
    assert.deepEqual(names(lookupModels(grouped, { modelTier: "advanced" })), [OPUS_8, SONNET]);
    assert.deepEqual(names(lookupModels(grouped, { modelTier: "fast" })), [
      "databricks-claude-haiku-4-5",
    ]);
  });

  it("uses catalog tiers only for chat endpoints", () => {
    const catalog = embedding(GTE).catalog!;
    catalog.tiers = [
      {
        tier: "fast",
        basis: "measured",
        reason: "Malformed fixture membership.",
        evidence: [],
      },
    ];
    assert.deepEqual(
      lookupModels([embedding(BGE), { ...embedding(GTE), catalog }], {
        modelTier: "fast",
      }),
      [],
    );
  });

  it("selects embeddings through task metadata and dimension filters", () => {
    assert.deepEqual(
      names(
        lookupModels(
          [
            embedding("databricks-gte-large-en-v2", 1024),
            embedding(GTE, 1024),
            embedding(BGE, 768),
            chat(OPUS_8),
          ],
          { task: EMBEDDING_TASK, dimension: 1024 },
        ),
      ),
      ["databricks-gte-large-en-v2", GTE],
    );
  });

  it("excludes embeddings from automatic chat ranking", () => {
    assert.deepEqual(names(lookupModels([chat(OPUS_8), embedding(GTE), embedding(BGE)])), [OPUS_8]);
  });

  it("prefers known quality over unknown quality before version recency", () => {
    const known = chat("databricks-gpt-5-4", { profile: { quality: 57 } });
    const unknown = chat("databricks-gpt-6-1-sol");
    assert.equal(lookupModels([unknown, known], { limit: 1 })[0]?.endpoint.name, known.name);
  });

  it("uses explicit optimization within the eligible set", () => {
    const fast = chat("databricks-fast", {
      tiers: ["fast"],
      profile: { quality: 60, speed: 100, cost: 2 },
    });
    const cheap = chat("databricks-cheap", {
      tiers: ["fast", "economy"],
      profile: { quality: 50, speed: 60, cost: 1 },
    });
    assert.equal(
      lookupModels([cheap, fast], {
        modelTier: "fast",
        optimizeFor: "speed",
        limit: 1,
      })[0]?.endpoint.name,
      fast.name,
    );
    assert.equal(
      lookupModels([cheap, fast], {
        modelTier: "fast",
        optimizeFor: "cost",
        limit: 1,
      })[0]?.endpoint.name,
      cheap.name,
    );
  });

  it("filters required capabilities after tier membership", () => {
    const structured = {
      ...chat("structured", { tiers: ["fast"], tools: true }),
      supportsStructuredOutput: true,
    };
    const plain = chat("plain", { tiers: ["fast"], tools: true });
    assert.deepEqual(
      names(
        lookupModels([plain, structured], {
          modelTier: "fast",
          requiresTools: true,
          requiresStructuredOutput: true,
        }),
      ),
      ["structured"],
    );
  });

  it("keeps exact endpoint ids ahead of the system preference", () => {
    const models = [chat("system.ai.gpt-5-6-sol"), chat("databricks-gpt-5-6-sol")];
    assert.equal(
      resolveModel(models, { explicit: "databricks-gpt-5-6-sol" }, { preferSystemModels: true })
        .modelId,
      "databricks-gpt-5-6-sol",
    );
  });
});

describe("resolveModel", () => {
  it("resolves a catalog tier and reports the tier source", () => {
    const result = resolveModel(
      [
        chat(OPUS_8, { tiers: ["frontier"], profile: { quality: 95 } }),
        chat(SONNET, { tiers: ["advanced"], profile: { quality: 80 } }),
      ],
      { modelTier: "advanced" },
    );
    assert.deepEqual(result, { modelId: SONNET, source: "tier" });
  });

  it("does not fabricate offline membership for an unavailable catalog tier", () => {
    assert.throws(
      () => resolveModel([], { modelTier: "advanced" }),
      /No model in catalog tier "advanced" is available/,
    );
  });

  it("fuzzy-resolves an explicit name and can preserve an exact pinned name", () => {
    assert.deepEqual(
      resolveModel([chat(OPUS_6), chat(OPUS_8), chat(OPUS_7)], { explicit: "opus" }),
      { modelId: OPUS_8, source: "fuzzy-match" },
    );
    assert.deepEqual(resolveModel([chat(OPUS_8)], { explicit: "my-pinned-model", fuzzy: false }), {
      modelId: "my-pinned-model",
      source: "explicit",
    });
  });

  it("reports an unmatched explicit name", () => {
    assert.deepEqual(resolveModel([chat(OPUS_8)], { explicit: "zzz-no-such-model" }), {
      modelId: "zzz-no-such-model",
      source: "unmatched",
    });
  });

  it("uses operator fallbacks only when no catalog tier is requested", () => {
    const pinned = "databricks-approved-custom";
    assert.deepEqual(resolveModel([chat(pinned)], { fallbacks: [pinned] }), {
      modelId: pinned,
      source: "fallback",
    });
    assert.throws(
      () =>
        resolveModel([chat(pinned)], {
          modelTier: "frontier",
          fallbacks: [pinned],
        }),
      /No model in catalog tier "frontier" is available/,
    );
  });

  it("retains the generic emergency floor only for non-grouped resolution", () => {
    assert.deepEqual(resolveModel([], {}), {
      modelId: FALLBACK_MODEL_IDS[0]!,
      source: "fallback",
    });
    assert.deepEqual(FALLBACK_MODEL_IDS, [
      "databricks-claude-opus-4-8",
      "databricks-gpt-5-5-pro",
      "databricks-gemini-3-1-pro",
      "databricks-claude-sonnet-4-6",
      "databricks-gpt-5-5",
      "databricks-meta-llama-3-3-70b-instruct",
      "databricks-claude-haiku-4-5",
      "databricks-gpt-5-nano",
      "databricks-meta-llama-3-1-8b-instruct",
    ]);
  });

  it("rejects an explicit model that is not tool-capable", () => {
    assert.throws(
      () =>
        resolveModel([chat("databricks-gemini-3-5-flash", { tools: false })], {
          explicit: "databricks-gemini-3-5-flash",
          fuzzy: false,
          requiresTools: true,
        }),
      /does not support function tools/,
    );
  });
});

describe("selectModel", () => {
  it("checks tool support for an explicit non-fuzzy model", async () => {
    const host = "https://tools.example.com";
    const client = createWorkspaceClient({ host, token: "test-token" });
    await using catalog = await createModelCatalogClient(CATALOG_SOURCE, {
      modelServingClient: modelServingClientOption(client, host),
      fetch: new Proxy(globalThis.fetch, {
        apply: () =>
          Promise.resolve(
            Response.json({ endpoints: [{ name: "custom-no-tools", task: CHAT_TASK }] }),
          ),
      }),
      workspaceCache: { persistent: false },
    });

    await assert.rejects(
      () =>
        selectModel(catalog, {
          explicit: "custom-no-tools",
          fuzzy: false,
          requiresTools: true,
        }),
      /does not support function tools/,
    );
  });
});

describe("Unity Gateway-only models", () => {
  const gatewayOnly: ServingEndpointSummary = {
    name: "system.ai.claude-opus-5-6",
    task: CHAT_TASK,
    modelSource: "foundation",
    supportsTools: true,
    modelServiceName: "system.ai.claude-opus-5-6",
    unityGatewayOnly: true,
    catalog: fixtureCatalogRecord("system.ai.claude-opus-5-6", {
      aliases: ["databricks-claude-opus-5-6", "anthropic/claude-opus-5-6"],
    }),
  };
  const systemDuplicate: ServingEndpointSummary = {
    name: "system.ai.gpt-6-luna",
    task: CHAT_TASK,
    modelSource: "foundation",
    supportsTools: true,
    modelServiceName: "system.ai.gpt-6-luna",
  };

  it("resolves a gateway-only model by its documented legacy endpoint name", () => {
    assert.deepEqual(
      resolveModel([gatewayOnly, systemDuplicate], { explicit: "databricks-claude-opus-5-6" }),
      { modelId: "system.ai.claude-opus-5-6", source: "fuzzy-match" },
    );
  });

  it("still leaves out system.ai duplicates of models with an endpoint", () => {
    assert.deepEqual(
      lookupModels([gatewayOnly, systemDuplicate], { search: "gpt-6-luna" }).map(
        ({ endpoint }) => endpoint.name,
      ),
      [],
    );
  });
});
