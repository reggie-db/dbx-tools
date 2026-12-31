import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseModelCatalog } from "@dbx-tools/dbx-model-catalog/browser";

import { ClientProtocolSchema } from "@dbx-tools/shared-model";
import {
  ModelCapabilityOverrideSchema,
  ModelTargetSchema,
  UpstreamProtocolSchema,
} from "../src/contracts.ts";
import {
  CodexModelListResponseSchema,
  EmbeddingResponseSchema,
  gatewayErrorResponse,
  GatewayErrorResponseSchema,
  OpenAIModelListResponseSchema,
} from "../src/models.ts";
import {
  SmartRouterObservationSchema,
  SmartRouterRouteOptionSchema,
  SmartRouterRouteSelectionSchema,
  SmartRouterRequestSchema,
  SmartRouterResponseSchema,
} from "../src/smart-router.ts";

const CAPABILITIES = {
  responses: true,
  openResponses: false,
  chat: false,
  anthropic: false,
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

const FIXTURE_CATALOG = parseModelCatalog(
  await Bun.file(
    new URL("../../../node/model/test/fixtures/model-catalog/catalog.json", import.meta.url),
  ).json(),
);
const CATALOG_RECORD = {
  ...FIXTURE_CATALOG.models["databricks-gpt-test"]!,
  id: "databricks-gpt-test",
};

describe("shared model-gateway schemas", () => {
  it("reuses route-option validation while preserving additive selection fields", () => {
    const routeOption = SmartRouterRouteSelectionSchema.shape.route_option;
    assert.equal(routeOption.shape.model, SmartRouterRouteOptionSchema.shape.model);
    assert.deepEqual(
      SmartRouterRouteSelectionSchema.parse({
        route_option: { model: " system.ai.chat ", provider: "databricks" },
        extra: true,
      }),
      {
        route_option: { model: "system.ai.chat", provider: "databricks" },
        extra: true,
      },
    );
    assert.throws(() => SmartRouterRouteOptionSchema.parse({ model: "system.ai.chat" }));
    for (const route_option of [
      {},
      { model: " " },
      { model: "system.ai.chat", harness: "unknown" },
    ]) {
      assert.throws(() => SmartRouterRouteSelectionSchema.parse({ route_option }));
    }
  });

  it("validates every protocol literal", () => {
    for (const protocol of [
      "openai-responses",
      "openai-chat",
      "anthropic-messages",
      "openai-embeddings",
    ]) {
      assert.doesNotThrow(() => ClientProtocolSchema.parse(protocol));
    }
    for (const protocol of [
      "databricks-ai-gateway-codex",
      "databricks-responses",
      "databricks-open-responses",
      "databricks-chat",
      "databricks-anthropic",
      "databricks-embeddings",
      "ai-sdk",
    ]) {
      assert.doesNotThrow(() => UpstreamProtocolSchema.parse(protocol));
    }
  });

  it("composes nested shared-model endpoint contracts", () => {
    assert.doesNotThrow(() =>
      ModelTargetSchema.parse({
        id: "databricks-gpt-test",
        aliases: ["gpt test"],
        displayName: "GPT Test",
        endpoint: {
          name: "databricks-gpt-test",
          reasoningEfforts: ["low", "high"],
        },
        capabilities: CAPABILITIES,
        reasoningEfforts: ["low", "high"],
      }),
    );
    assert.throws(() =>
      ModelTargetSchema.parse({
        id: "databricks-gpt-test",
        aliases: [],
        displayName: "GPT Test",
        capabilities: CAPABILITIES,
        reasoningEfforts: ["impossible"],
      }),
    );
  });

  it("accepts partial capability overrides", () => {
    assert.deepEqual(
      ModelCapabilityOverrideSchema.parse({
        model: "databricks-gpt-test",
        capabilities: { webSearch: false },
      }),
      {
        model: "databricks-gpt-test",
        capabilities: { webSearch: false },
      },
    );
  });

  it("validates OpenAI and Codex model catalogs", () => {
    assert.ok(CATALOG_RECORD);
    assert.doesNotThrow(() =>
      OpenAIModelListResponseSchema.parse({
        object: "list",
        data: [
          {
            id: "databricks-gpt-test",
            object: "model",
            created: 0,
            owned_by: "databricks",
            name: "GPT Test",
            description: "Test model",
            model_source: "foundation",
            context_window: 144000,
            max_input_tokens: 128000,
            max_output_tokens: 16000,
            reasoning_efforts: ["high"],
            catalog: CATALOG_RECORD,
            capabilities: {
              smart_router: false,
              ai_decide: false,
              tools: true,
              chat: true,
              parallel_tools: true,
              custom_tools: true,
              structured_output: true,
              reasoning: ["high"],
              responses: true,
              open_responses: false,
              anthropic: false,
              embeddings: false,
              ai_gateway_codex: true,
              streaming: true,
              web_search: true,
              image_input: true,
              apply_patch: true,
            },
          },
        ],
      }),
    );
    assert.doesNotThrow(() =>
      CodexModelListResponseSchema.parse({
        models: [
          {
            slug: "databricks/system.ai.gpt-test",
            display_name: "GPT Test",
            description: "Test model",
            base_instructions: "Act as a coding agent.",
            catalog: CATALOG_RECORD,
            supported_reasoning_levels: [{ effort: "high", description: "High" }],
            default_reasoning_level: "high",
            shell_type: "unified_exec",
            visibility: "list",
            supported_in_api: true,
            priority: 1,
            availability_nux: null,
            upgrade: null,
            support_verbosity: false,
            default_verbosity: null,
            apply_patch_tool_type: "freeform",
            truncation_policy: { mode: "tokens", limit: 128000 },
            context_window: 144000,
            experimental_supported_tools: [],
            input_modalities: ["text"],
            web_search_tool_type: "text",
            supports_search_tool: true,
            supports_image_detail_original: false,
          },
        ],
      }),
    );
  });

  it("validates Smart Router requests, responses, and observations", () => {
    assert.doesNotThrow(() =>
      SmartRouterRequestSchema.parse({
        route_options: [{ model: "system.ai.gpt-test", harness: "codex" }],
        task: { prompt: "Refactor the parser" },
        route_selector: { router_name: "task_v3" },
      }),
    );
    assert.doesNotThrow(() =>
      SmartRouterResponseSchema.parse({
        route_selection: [
          {
            route_option: { model: "system.ai.gpt-test", harness: "codex" },
            params: { task_tier: "High" },
          },
        ],
        rationale: "Cross-cutting task.",
      }),
    );
    assert.doesNotThrow(() =>
      SmartRouterObservationSchema.parse({
        selectedModel: "databricks-gpt-test",
        routeModel: "system.ai.gpt-test",
        harness: "codex",
        routerName: "task_v3",
        source: "router",
        params: { profiler_status: "ok" },
        latencyMs: 20,
      }),
    );
  });

  it("validates embeddings and both error envelopes", () => {
    assert.doesNotThrow(() =>
      EmbeddingResponseSchema.parse({
        object: "list",
        data: [{ object: "embedding", embedding: [0.1, 0.2], index: 0 }],
        model: "databricks-gte-large-en",
        usage: { prompt_tokens: 1, total_tokens: 1 },
      }),
    );
    const failure = { status: 400, message: "bad request" };
    const openai = gatewayErrorResponse("openai-chat", failure);
    const anthropic = gatewayErrorResponse("anthropic-messages", failure);
    assert.deepEqual(openai, {
      error: { message: "bad request", type: "invalid_request_error", code: 400 },
    });
    assert.deepEqual(anthropic, {
      type: "error",
      error: { type: "invalid_request_error", message: "bad request" },
    });
    assert.deepEqual(GatewayErrorResponseSchema.parse(openai), openai);
    assert.deepEqual(GatewayErrorResponseSchema.parse(anthropic), anthropic);
  });

  it("names server failures and keeps a provider's own error code", () => {
    assert.deepEqual(
      gatewayErrorResponse("openai-responses", {
        status: 503,
        message: "try again",
        code: "overloaded",
      }),
      { error: { message: "try again", type: "api_error", code: "overloaded" } },
    );
  });
});
