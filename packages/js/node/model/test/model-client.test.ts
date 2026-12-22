import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import type { AuthClient } from "@dbx-tools/auth";

import {
  createModelClientWithDatabricksClient,
  DEFAULT_MODEL_CLIENT_CACHE_TTL_MS,
} from "../src/model-client.ts";

const HOST = "https://workspace.example.com";
const previousCatalogPath = process.env.DBX_MODEL_CATALOG_PATH;

before(() => {
  process.env.DBX_MODEL_CATALOG_PATH = fileURLToPath(
    new URL("fixtures/model-catalog/catalog.json", import.meta.url),
  );
});

after(() => {
  if (previousCatalogPath === undefined) delete process.env.DBX_MODEL_CATALOG_PATH;
  else process.env.DBX_MODEL_CATALOG_PATH = previousCatalogPath;
});

describe("ModelClient", () => {
  it("coalesces cached discovery and refreshes explicitly", async () => {
    let calls = 0;
    const client = createModelClientWithDatabricksClient(
      fakeClient(async () => {
        calls += 1;
        return response("databricks-gpt-5-4");
      }),
    );
    const [left, right] = await Promise.all([client.listModels(), client.listModels()]);
    assert.equal(calls, 1);
    const index = await client.catalogIndex();
    assert.equal(index.resolve("system.ai.gpt-test")?.record.id, "databricks-gpt-test");
    assert.deepEqual(index.selection({}, new Map()).models, {});
    assert.equal(calls, 1);
    assert.equal(left[0]?.name, "databricks-gpt-5-4");
    assert.equal(right[0]?.name, "databricks-gpt-5-4");
    await client.listModels(true);
    assert.equal(calls, 2);
    assert.equal(client.status().cacheTtlMs, DEFAULT_MODEL_CLIENT_CACHE_TTL_MS);
    assert.equal(client.status().preferSystemModels, false);
  });

  it("applies the client-level system-model preference", async () => {
    const client = createModelClientWithDatabricksClient(
      fakeClient(
        async () => ({
          endpoints: [endpoint("system.ai.gpt-5-6-sol"), endpoint("databricks-gpt-5-6-sol")],
        }),
        "prefer-system-models",
      ),
      DEFAULT_MODEL_CLIENT_CACHE_TTL_MS,
      true,
    );

    assert.equal(
      (await client.route({ explicit: "gpt-5-6-sol", protocol: "chat" })).modelId,
      "system.ai.gpt-5-6-sol",
    );
    assert.equal(client.status().preferSystemModels, true);
  });

  it("routes Responses through the system.ai service only when preferred or exact", async () => {
    const load = async () => ({ endpoints: [endpoint("databricks-gpt-5-6-sol")] });
    const workspace = createModelClientWithDatabricksClient(fakeClient(load, "service-default"));
    const system = createModelClientWithDatabricksClient(
      fakeClient(load, "service-preferred"),
      DEFAULT_MODEL_CLIENT_CACHE_TTL_MS,
      true,
    );
    const route = (client: typeof workspace, explicit: string) =>
      client.route({ explicit, protocol: "responses" });

    assert.equal((await route(workspace, "gpt-5-6-sol")).modelId, "databricks-gpt-5-6-sol");
    assert.equal(
      (await route(workspace, "gpt-5-6-sol")).url,
      `${HOST}/serving-endpoints/responses`,
    );
    const exactSystem = await route(workspace, "system.ai.gpt-5-6-sol");
    assert.equal(exactSystem.modelId, "system.ai.gpt-5-6-sol");
    assert.equal(exactSystem.url, `${HOST}/ai-gateway/codex/v1/responses`);
    assert.equal((await route(system, "gpt-5-6-sol")).modelId, "system.ai.gpt-5-6-sol");
    assert.equal((await route(system, "databricks-gpt-5-6-sol")).modelId, "databricks-gpt-5-6-sol");
  });

  it("isolates catalogues by principal", async () => {
    let leftCalls = 0;
    let rightCalls = 0;
    const left = createModelClientWithDatabricksClient(
      fakeClient(async () => {
        leftCalls += 1;
        return response("left-private");
      }, "left"),
    );
    const right = createModelClientWithDatabricksClient(
      fakeClient(async () => {
        rightCalls += 1;
        return response("right-private");
      }, "right"),
    );
    assert.equal((await left.listModels())[0]?.name, "left-private");
    assert.equal((await right.listModels())[0]?.name, "right-private");
    assert.equal(leftCalls, 1);
    assert.equal(rightCalls, 1);
  });

  it("resolves live models and returns authenticated routes", async () => {
    const client = createModelClientWithDatabricksClient(
      fakeClient(async () => ({
        endpoints: [
          endpoint("databricks-gpt-test"),
          endpoint("databricks-bge-large-en", "llm/v1/embeddings"),
        ],
      })),
    );
    const route = await client.route({ explicit: "gpt", protocol: "responses" });
    assert.equal(route.protocol, "responses");
    assert.equal(route.url, `${HOST}/serving-endpoints/responses`);
    assert.deepEqual(route.headers, {
      authorization: "Bearer token",
      "x-databricks-workspace-id": "123",
    });
    assert.equal(route.catalog?.capabilities.responses, true);
    assert.equal(
      (await client.route({ explicit: "bge", protocol: "embeddings" })).url,
      `${HOST}/serving-endpoints/databricks-bge-large-en/invocations`,
    );
  });

  it("lists embedding metadata without invoking endpoints when probes are disabled", async () => {
    const operations: string[] = [];
    const client = createModelClientWithDatabricksClient(
      fakeClient(async (operation) => {
        operations.push(operation);
        return { endpoints: [endpoint("databricks-qwen-embedding", "llm/v1/embeddings")] };
      }, "metadata-only"),
    );
    assert.equal(
      (await client.listModels(false, { measureEmbeddingDimensions: false }))[0]?.name,
      "databricks-qwen-embedding",
    );
    assert.deepEqual(operations, ["list"]);
  });

  it("measures missing embedding dimensions from the selected endpoint", async () => {
    const requests: Array<{ operation: string; request?: unknown }> = [];
    const client = createModelClientWithDatabricksClient(
      fakeClient(async (operation, request) => {
        requests.push({ operation, request });
        if (operation === "list") {
          return {
            endpoints: [endpoint("databricks-qwen-embedding", "llm/v1/embeddings")],
          };
        }
        return { data: [{ embedding: [0.1, 0.2, 0.3] }] };
      }, "embedding-dimension"),
    );

    assert.equal((await client.listModels())[0]?.dimension, 3);
    assert.deepEqual(requests[1], {
      operation: "query",
      request: { name: "databricks-qwen-embedding", input: "ping" },
    });
  });

  it("validates cache TTLs and degrades invalid workspace responses safely", async () => {
    assert.throws(() =>
      createModelClientWithDatabricksClient(
        fakeClient(async () => ({})),
        0,
      ),
    );
    assert.deepEqual(
      await createModelClientWithDatabricksClient(
        fakeClient(async () => ({}), "invalid"),
      ).listModels(),
      [],
    );
  });
});

function response(name: string): unknown {
  return { endpoints: [endpoint(name)] };
}

function endpoint(name: string, task = "llm/v1/chat") {
  return {
    name,
    task,
    state: { ready: "READY" },
    config: {
      served_entities: [{ entity_name: name, foundation_model: { name: `system.ai.${name}` } }],
    },
  };
}

function fakeClient(
  load: (operation: "list" | "query", request?: unknown) => Promise<unknown>,
  principal = "principal",
) {
  const auth = {
    profile: "DEFAULT",
    host: HOST,
    workspaceId: "123",
    target: "workspace",
    authType: "pat",
    principal,
    headers: async () => ({
      authorization: "Bearer token",
      "x-databricks-workspace-id": "123",
    }),
  } as unknown as AuthClient;
  return {
    auth,
    host: () => HOST,
    principal: () => principal,
    workspaceId: () => "123",
    workspace: async () => ({
      servingEndpoints: {
        async *list() {
          const response = await load("list");
          if (
            typeof response !== "object" ||
            response === null ||
            !("endpoints" in response) ||
            !Array.isArray(response.endpoints)
          ) {
            throw new Error("Databricks serving-endpoints response is missing an endpoints array");
          }
          yield* response.endpoints;
        },
        query: (request: unknown) => load("query", request),
      },
    }),
  };
}
