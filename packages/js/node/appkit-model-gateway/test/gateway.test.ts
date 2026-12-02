import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { WorkspaceClient } from "@databricks/appkit";
import type { ModelTarget } from "@dbx-tools/shared-model-gateway";

import {
  adaptInferenceTemperature,
  gatewayModelSelection,
  ModelGateway,
  ModelGatewayContextLimitError,
  ModelGatewayError,
  sanitizeInferenceBody,
} from "../src/gateway.ts";
import { DatabricksModelRegistry, type ModelRegistry } from "../src/registry.ts";
import { SmartRouterService } from "../src/smart-router.ts";

const SMART_ROUTER_SETTINGS = {
  contextTokenBudget: 1_024,
  probeRefreshIntervalMs: 60_000,
  probeTtlMs: 60_000,
  routeTtlSeconds: 600,
  routerName: "task_v3",
  timeoutMs: 1_000,
} as const;

describe("ModelGateway model discovery", () => {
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
      override isEnabled<T>(): Promise<boolean> {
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
      override isEnabled<T>(): Promise<boolean> {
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
        cacheIdentity: "test-primary",
      }),
    );

    await gateway.models(false, "gpt");
    await gateway.models(false, "gpt");

    assert.equal(primaryLists, 1);
    assert.equal(fallbackLists, 0);
  });
});

describe("ModelGateway inference resolution", () => {
  it("does not eagerly list the catalogue before resolving a concrete model", async () => {
    let lists = 0;
    let resolutions = 0;
    const registry: ModelRegistry = {
      async list() {
        lists += 1;
        return [];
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
    const gateway = new ModelGateway({ smartRouter: "false" }, registry);

    await assert.rejects(
      () =>
        gateway.inference(
          "openai-responses",
          { model: "databricks-gpt-5-6-sol", input: "hello" },
          new Headers(),
          new AbortController().signal,
        ),
      /stop after resolution/,
    );

    assert.equal(lists, 0);
    assert.equal(resolutions, 1);
  });

  it("rejects input beyond the advertised fallback limit before forwarding", async () => {
    const target = {
      ...chatTarget(),
      id: "custom-context-test",
      aliases: ["custom-context-test"],
      displayName: "Custom Context Test",
      endpoint: {
        name: "custom-context-test",
        task: "llm/v1/chat",
        class: "chat-balanced" as const,
        modelSource: "custom" as const,
      },
    } satisfies ModelTarget;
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
    const gateway = new ModelGateway({ smartRouter: "false" }, registry);

    await assert.rejects(
      () =>
        gateway.inference(
          "openai-responses",
          { model: target.id, input: "request ".repeat(120_000) },
          new Headers(),
          new AbortController().signal,
        ),
      (error) => {
        assert.ok(error instanceof ModelGatewayContextLimitError);
        assert.equal(error.code, "context_length_exceeded");
        assert.equal(error.headers["x-dbx-tools-request-input-limit"], "112000");
        return true;
      },
    );
  });
});

describe("ModelGateway request sanitization", () => {
  it("selects by explicit model, class header, configured default, or empty best-chat input", () => {
    assert.deepEqual(gatewayModelSelection({}, new Headers()), {});
    assert.deepEqual(
      gatewayModelSelection({}, new Headers({ "x-dbx-tools-model-class": "chat-fast" })),
      { modelClass: "chat-fast" },
    );
    assert.deepEqual(gatewayModelSelection({}, new Headers(), { modelClass: "chat-balanced" }), {
      modelClass: "chat-balanced",
    });
    assert.deepEqual(gatewayModelSelection({ model: "gpt" }, new Headers()), {
      model: "gpt",
    });
    assert.deepEqual(gatewayModelSelection({ model: "smart-router" }, new Headers()), {
      smartRouter: true,
    });
    assert.deepEqual(gatewayModelSelection({ model: "databricks/smart-router" }, new Headers()), {
      smartRouter: true,
    });
    assert.throws(
      () =>
        gatewayModelSelection(
          { model: "gpt" },
          new Headers({ "x-dbx-tools-model-class": "chat-fast" }),
        ),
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
    assert.deepEqual(adaptInferenceTemperature("databricks-gpt-5-4", { temperature: -1 }), {
      temperature: 0,
    });
    assert.deepEqual(adaptInferenceTemperature("databricks-gpt-5-4", { temperature: 3 }), {
      temperature: 2,
    });
    const supported = { temperature: 1 };
    assert.equal(adaptInferenceTemperature("databricks-gpt-5-4", supported), supported);
  });

  it("omits catalog-unsupported temperature and preserves unknown custom models", () => {
    assert.deepEqual(adaptInferenceTemperature("databricks-gpt-5-5-pro", { temperature: 1 }), {});
    const custom = { temperature: 3 };
    const omitted = { model: "custom-model" };
    assert.equal(adaptInferenceTemperature("custom-model", custom), custom);
    assert.equal(adaptInferenceTemperature("databricks-gpt-5-4", omitted), omitted);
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
      class: "embedding",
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
