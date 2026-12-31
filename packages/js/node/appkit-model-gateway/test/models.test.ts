import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ModelCapabilities, ModelTarget } from "@dbx-tools/shared-model-gateway";
// oxlint-disable-next-line dbx-tools/no-relative-packages -- Reuse the model package's deterministic catalog fixture.
import { fixtureCatalogRecord } from "../../model/test/fixtures/model-catalog/record.ts";

import { codexModelSlug, gatewayModelTokenLimits, listModelsPayload } from "../src/models.ts";
import { aiDecideModels, smartRouterModel } from "../src/virtual-models.ts";

const CAPABILITIES: ModelCapabilities = {
  responses: false,
  openResponses: true,
  chat: true,
  anthropic: false,
  embeddings: false,
  aiGatewayCodex: true,
  tools: true,
  reasoning: true,
  streaming: true,
  parallelTools: true,
  customTools: false,
  structuredOutput: true,
  webSearch: false,
  imageInput: false,
  applyPatch: false,
};

describe("model gateway catalogue", () => {
  it("lists leading virtual router models first with their own Codex priorities", () => {
    const members = [target("gpt")];
    const leading = [
      smartRouterModel(members).target,
      ...aiDecideModels(members).map((v) => v.target),
    ];
    const openAi = listModelsPayload(members, { codex: false, leading });
    const codex = listModelsPayload(members, { codex: true, leading });

    assert.equal(openAi.data[0]?.id, "smart-router");
    assert.equal(openAi.data[0]?.capabilities.smart_router, true);
    assert.equal(openAi.data[1]?.id, "ai-decide-auto");
    assert.equal(openAi.data[1]?.capabilities.ai_decide, true);
    assert.equal(openAi.data[1]?.model_source, "foundation");
    assert.equal(openAi.data.at(-1)?.capabilities.ai_decide, false);
    assert.equal(codex.models[0]?.slug, "databricks/smart-router");
    assert.equal(codex.models[0]?.display_name, "Smart Router");
    assert.equal(codex.models[0]?.priority, 9000);
    assert.equal(codex.models[1]?.slug, "databricks/ai-decide-auto");
    assert.equal(codex.models[1]?.priority, 9001);
    assert.equal(codex.models.at(-1)?.priority, 10000);
  });

  it("aggregates router capabilities from the live chat candidate pool", () => {
    const members = [
      target("gpt", { webSearch: true, applyPatch: true, customTools: true }),
      target("gemini", { imageInput: true }),
    ];
    const payload = listModelsPayload(members, {
      codex: false,
      leading: [smartRouterModel(members).target],
    });

    assert.equal(payload.data[0]?.capabilities.web_search, true);
    assert.equal(payload.data[0]?.capabilities.image_input, true);
    assert.equal(payload.data[0]?.capabilities.apply_patch, true);
  });

  it("lists an AI Decide tier only when a member belongs to it", () => {
    const frontier = target("gpt");
    const tiered = {
      ...frontier,
      endpoint: {
        ...frontier.endpoint!,
        catalog: { tiers: [{ tier: "frontier" }] },
      },
    } as unknown as ModelTarget;
    assert.deepEqual(
      aiDecideModels([tiered]).map(({ target: value }) => value.id),
      ["ai-decide-auto", "ai-decide-frontier"],
    );
  });

  it("derives Codex slugs from the model-service name when AI Gateway Codex is available", () => {
    const gpt = target("gpt", { responses: true, openResponses: false, customTools: true });
    const claude = target("claude", { anthropic: true, aiGatewayCodex: false });
    assert.equal(codexModelSlug(gpt, true), "databricks/system.ai.gpt-test");
    assert.equal(codexModelSlug(gpt, false), "databricks/databricks-gpt-test");
    assert.equal(codexModelSlug(claude, true), "databricks/databricks-claude-test");
  });

  it("preserves an explicit provider without double-prefixing Codex discovery", () => {
    for (const id of [
      "databricks/gpt-sol",
      "openai/gpt-sol",
      "custom/team/gpt-sol",
      "dbx/gpt-sol",
    ]) {
      const model = { ...target("gpt"), id };
      assert.equal(codexModelSlug(model, false), id);
      assert.equal(codexModelSlug(model, true), id);
      const payload = listModelsPayload([model], { codex: true });
      assert.equal(payload.models[0]?.slug, id);
      if (id.startsWith("openai/") || id.startsWith("custom/")) {
        assert.equal(payload.models[0]?.display_name, model.displayName);
      }
    }
  });

  it("publishes exact efforts and only documented defaults", () => {
    const withoutDefault = target("gpt");
    const withDefault = { ...target("gpt"), defaultReasoningEffort: "medium" as const };
    const openAi = listModelsPayload([withDefault], { codex: false });
    const codexWithoutDefault = listModelsPayload([withoutDefault], { codex: true });
    const codexWithDefault = listModelsPayload([withDefault], { codex: true });

    assert.deepEqual(openAi.data[0]?.reasoning_efforts, ["medium"]);
    assert.equal(openAi.data[0]?.default_reasoning_effort, "medium");
    assert.equal(codexWithoutDefault.models[0]?.default_reasoning_level, undefined);
    assert.equal(codexWithDefault.models[0]?.default_reasoning_level, "medium");
  });

  it("publishes Codex models after bundled priorities with GPT first", () => {
    const targets = [
      target("gpt", { responses: true, openResponses: false, customTools: true }),
      target("claude", { anthropic: true }),
      target("gemini"),
      unnamed("Address Matching Embed"),
      unnamed("Agents Ann Default Final Langgraph Mcp"),
    ];
    const payload = listModelsPayload(targets, { codex: true });
    const codex = payload.models as Array<{ slug: string; priority: number }>;

    assert.deepEqual(
      codex.map((entry) => entry.slug),
      [
        "databricks/databricks-gpt-test",
        "databricks/databricks-claude-test",
        "databricks/databricks-gemini-test",
      ],
    );
    assert.deepEqual(
      codex.map((entry) => entry.priority),
      [10000, 10001, 10002],
    );
    assert.equal("object" in payload, false);
    assert.equal("data" in payload, false);
  });

  it("sorts newer Codex models first and distinguishes Databricks GPT labels", () => {
    const payload = listModelsPayload(
      [
        named("GPT-5.6 Sol", "gpt"),
        named("Claude Sonnet 5", "claude"),
        named("GPT-6.1 Sol", "gpt"),
        named("GPT-5.5 Pro", "gpt"),
        named("gpt-3.5-turbo-0125", "gpt"),
        { ...named("GPT OSS 120B", "gpt"), id: "databricks-gpt-oss-120b" },
      ],
      { codex: true },
    );

    assert.deepEqual(
      payload.models.map((entry) => entry.display_name),
      [
        "Databricks GPT-6.1 Sol",
        "Databricks GPT-5.6 Sol",
        "Databricks GPT-5.5 Pro",
        "Databricks GPT-3.5-turbo-0125",
        "Databricks GPT OSS 120B",
        "Claude Sonnet 5",
      ],
    );
  });

  it("publishes discovered web search on OpenAI and Codex catalogues", () => {
    const gpt = target("gpt", { webSearch: true });
    const gemini = target("gemini", { webSearch: false });
    const openAiPayload = listModelsPayload([gpt, gemini], { codex: false });
    const codexPayload = listModelsPayload([gpt, gemini], { codex: true });

    assert.equal(openAiPayload.data[0]?.capabilities.web_search, true);
    assert.equal(openAiPayload.data[1]?.capabilities.web_search, false);
    assert.equal(codexPayload.models[0]?.supports_search_tool, true);
    assert.equal(codexPayload.models[1]?.supports_search_tool, false);
  });

  it("keeps direct catalog records opt-in for standard and Codex clients", () => {
    const model = catalogTarget("databricks-gpt-5-4");
    const standard = listModelsPayload([model], { codex: false });
    const standardWithCatalog = listModelsPayload([model], { codex: false, includeCatalog: true });
    const codex = listModelsPayload([model], { codex: true });
    const codexWithCatalog = listModelsPayload([model], { codex: true, includeCatalog: true });

    assert.equal(standard.data[0]?.catalog, undefined);
    assert.equal(codex.models[0]?.catalog, undefined);
    assert.equal(standardWithCatalog.data[0]?.catalog?.id, "databricks-gpt-5-4");
    assert.equal(codexWithCatalog.models[0]?.catalog?.id, "databricks-gpt-5-4");
  });

  it("publishes documented catalog limits and omits undocumented ones", () => {
    const catalog = catalogTarget("databricks-gpt-5-4");
    const limits = catalog.endpoint?.catalog?.limits;
    assert.ok(limits?.context);
    assert.ok(limits.input);
    assert.ok(limits.output);

    const standard = listModelsPayload([catalog], { codex: false }).data[0];
    const codex = listModelsPayload([catalog], { codex: true }).models[0];
    assert.equal(standard?.context_window, limits.context);
    assert.equal(standard?.max_input_tokens, limits.input);
    assert.equal(standard?.max_output_tokens, limits.output);
    assert.equal(codex?.context_window, limits.context);
    assert.equal(codex?.auto_compact_token_limit, limits.input);
    assert.deepEqual(codex?.truncation_policy, { mode: "tokens", limit: 10_000 });

    const undocumentedStandard = listModelsPayload([target("gpt")], { codex: false }).data[0];
    const undocumentedCodex = listModelsPayload([target("gpt")], { codex: true }).models[0];
    assert.equal(undocumentedStandard?.context_window, undefined);
    assert.equal(undocumentedStandard?.max_input_tokens, undefined);
    assert.equal(undocumentedStandard?.max_output_tokens, undefined);
    assert.equal(undocumentedCodex?.context_window, null);
    assert.equal(undocumentedCodex && "auto_compact_token_limit" in undocumentedCodex, false);
  });

  it("publishes the largest documented member limit for routers and the minimum for chains", () => {
    const documented = catalogTarget("databricks-gpt-5-4");
    const context = documented.endpoint?.catalog?.limits?.context;
    assert.ok(context);
    const members = [target("gpt"), documented];
    const [auto] = aiDecideModels(members).map((value) => value.target);
    assert.ok(auto);

    const router = listModelsPayload(members, {
      codex: true,
      leading: [auto],
      members: new Map([[auto.id, members]]),
    }).models[0];
    assert.equal(router?.slug, "databricks/ai-decide-auto");
    assert.equal(router?.context_window, context);
    assert.equal(gatewayModelTokenLimits(auto, members, "any").contextWindow, context);
    assert.equal(gatewayModelTokenLimits(auto, members).contextWindow, undefined);
  });

  it("does not derive an input limit when the catalog publishes only context and output", () => {
    const grok = catalogTarget("databricks-grok-4-7");
    const limits = gatewayModelTokenLimits(grok);
    const documented = grok.endpoint?.catalog?.limits;

    assert.equal(limits.contextWindow, documented?.context);
    assert.equal(limits.output, documented?.output);
    assert.equal(limits.input, undefined);
  });

  it("publishes only Codex-supported input modalities", () => {
    const codex = listModelsPayload([catalogTarget("databricks-gpt-5-4")], { codex: true })
      .models[0];
    assert.ok(codex);
    assert.ok(
      codex.input_modalities.every((modality) => ["text", "image", "audio"].includes(modality)),
    );
  });

  it("asks Codex models for short progress updates around tool calls", () => {
    const codex = listModelsPayload([catalogTarget("databricks-claude-sonnet-5-6")], {
      codex: true,
    }).models[0];
    assert.ok(codex);
    assert.match(codex.base_instructions, /before .*tool calls/i);
    assert.match(codex.base_instructions, /progress/i);
  });

  it("sorts OpenAI models as major-provider families, other chat, then embeddings", () => {
    const payload = listModelsPayload(
      [
        embedding("Test Pt Disabled Legacy It", "bge"),
        named("GPT Zeta", "gpt"),
        unnamed("Zed"),
        unnamed("Ben Test GPT OSS 1"),
        unnamed("AI Query E 2 E Pt Chat"),
        embedding("GTE Large (En)", "gte"),
        named("Veo 3.1 Generate", "gemini"),
        named("Claude Beta", "claude"),
        unnamed("Ada"),
        named("GPT Alpha", "gpt"),
      ],
      { codex: false },
    );

    assert.deepEqual(
      payload.data.map((entry) => entry.name),
      [
        "Claude Beta",
        "GPT Alpha",
        "GPT Zeta",
        "Veo 3.1 Generate",
        "Ada",
        "AI Query E 2 E Pt Chat",
        "Ben Test GPT OSS 1",
        "Zed",
        "GTE Large (En)",
        "Test Pt Disabled Legacy It",
      ],
    );
  });

  it("preserves model-owner ranking for searched catalogues", () => {
    const payload = listModelsPayload(
      [named("GPT 6.1", "gpt"), named("GPT 5.6 Sol", "gpt"), named("GPT 5.5 Pro", "gpt")],
      { codex: false, preserveOrder: true },
    );

    assert.deepEqual(
      payload.data.map((entry) => entry.name),
      ["GPT 6.1", "GPT 5.6 Sol", "GPT 5.5 Pro"],
    );
  });

  it("omits deprecated models from both catalogue shapes", () => {
    const catalog = fixtureCatalogRecord("databricks-gemini-3-6-flash", {
      status: "deprecated",
    });
    assert.equal(catalog.status, "deprecated");
    const deprecated = {
      ...target("gpt"),
      endpoint: {
        name: catalog.id,
        catalog,
      },
    } satisfies ModelTarget;
    const openAiPayload = listModelsPayload([deprecated], { codex: false });
    const codexPayload = listModelsPayload([deprecated], { codex: true });

    assert.deepEqual(openAiPayload.data, []);
    assert.deepEqual(codexPayload.models, []);
  });
});

function target(family: string, capabilities: Partial<ModelCapabilities> = {}): ModelTarget {
  return {
    id: `databricks-${family}-test`,
    aliases: [`databricks-${family}-test`, `system.ai.${family}-test`],
    displayName: `${family} test`,
    family,
    modelServiceName: `system.ai.${family}-test`,
    endpoint: {
      name: `databricks-${family}-test`,
      family,
      task: "llm/v1/chat",
    },
    capabilities: {
      ...CAPABILITIES,
      ...(family === "claude" || family === "gemini" ? { aiGatewayCodex: false } : {}),
      ...capabilities,
    },
    reasoningEfforts: ["medium"],
  };
}

function named(displayName: string, family: string): ModelTarget {
  return {
    ...target(family),
    id: displayName.toLowerCase(),
    aliases: [displayName.toLowerCase()],
    displayName,
    endpoint: {
      name: displayName.toLowerCase(),
      family,
      task: "llm/v1/chat",
    },
  };
}

function embedding(displayName: string, family: string): ModelTarget {
  const id = displayName.toLowerCase().replaceAll(" ", "_");
  return {
    ...unnamed(displayName),
    id,
    family,
    capabilities: { ...CAPABILITIES, embeddings: true, chat: false, tools: false },
    endpoint: {
      name: id,
      family,
      task: "llm/v1/embeddings",
    },
  };
}

function unnamed(displayName: string): ModelTarget {
  const id = displayName.toLowerCase().replaceAll(" ", "-");
  return {
    id,
    aliases: [id],
    displayName,
    endpoint: {
      name: id,
    },
    capabilities: CAPABILITIES,
    reasoningEfforts: [],
  };
}

function catalogTarget(id: string): ModelTarget {
  const catalog = fixtureCatalogRecord(id, {
    ...(id === "databricks-gpt-5-4"
      ? { limits: { context: 128_000, input: 120_000, output: 8_000 } }
      : {}),
  });
  return {
    ...target("gpt"),
    id,
    aliases: catalog.aliases,
    displayName: catalog.name,
    endpoint: {
      name: id,
      ...(catalog.family ? { family: catalog.family } : {}),
      catalog,
    },
  };
}
