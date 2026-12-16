import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import type { WorkspaceClient } from "@databricks/appkit";

import { DatabricksModelRegistry } from "../src/registry.ts";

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

describe("DatabricksModelRegistry system-model preference", () => {
  it("prefers system endpoints only for non-exact resolution when enabled", async () => {
    const client = workspaceClient();
    const defaultRegistry = new DatabricksModelRegistry({ client });
    const preferredRegistry = new DatabricksModelRegistry({ client, preferSystemModels: true });

    assert.equal((await defaultRegistry.resolve("gpt-5-6-sol"))?.id, "databricks-gpt-5-6-sol");
    assert.equal((await preferredRegistry.resolve("gpt-5-6-sol"))?.id, "system.ai.gpt-5-6-sol");
    assert.equal(
      (await preferredRegistry.resolve("databricks-gpt-5-6-sol"))?.id,
      "databricks-gpt-5-6-sol",
    );
    assert.equal(
      (await defaultRegistry.resolve("system.ai.gpt-5-6-sol"))?.id,
      "system.ai.gpt-5-6-sol",
    );
  });
});

describe("DatabricksModelRegistry catalogue caching", () => {
  it("reuses the catalog-owned workspace cache for an injected client", async () => {
    const calls = { value: 0 };
    const registry = new DatabricksModelRegistry({
      client: workspaceClient(calls, `https://cache-${Date.now()}.example.com`),
    });

    await registry.list();
    await registry.list();

    assert.equal(calls.value, 1);
  });
});

describe("DatabricksModelRegistry fallback profiles", () => {
  it("discovers through a fallback client while the primary workspace is unavailable", async () => {
    const primary = failingWorkspaceClient(`https://primary-${Date.now()}.example.com`);
    const fallback = workspaceClient(undefined, `https://fallback-${Date.now()}.example.com`);
    const registry = new DatabricksModelRegistry({ client: primary, fallbackClients: [fallback] });

    assert.equal((await registry.resolve("databricks-gpt-5-6-sol"))?.id, "databricks-gpt-5-6-sol");
  });

  it("merges fallback inventories even when the primary is available", async () => {
    const calls = { value: 0 };
    const primary = workspaceClient(undefined, `https://primary-ok-${Date.now()}.example.com`);
    const fallback = workspaceClient(calls, `https://fallback-idle-${Date.now()}.example.com`);
    const registry = new DatabricksModelRegistry({ client: primary, fallbackClients: [fallback] });

    assert.equal((await registry.resolve("databricks-gpt-5-6-sol"))?.id, "databricks-gpt-5-6-sol");
    assert.equal(calls.value, 1);
    assert.deepEqual(registry.profilesFor("databricks-gpt-5-6-sol"), [0, 1]);
  });

  it("advertises a model found only on a fallback and records that profile alone", async () => {
    const primary = workspaceClient(undefined, `https://primary-union-${Date.now()}.example.com`);
    const fallback = {
      async getHost() {
        return new URL(`https://fallback-union-${Date.now()}.example.com`);
      },
      servingEndpoints: {
        async *list() {
          yield endpoint("databricks-gpt-6-3-astra");
        },
      },
    } as unknown as WorkspaceClient;
    const registry = new DatabricksModelRegistry({ client: primary, fallbackClients: [fallback] });

    assert.equal(
      (await registry.resolve("databricks-gpt-6-3-astra"))?.id,
      "databricks-gpt-6-3-astra",
    );
    assert.deepEqual(registry.profilesFor("databricks-gpt-6-3-astra"), [1]);
    assert.deepEqual(registry.profilesFor("databricks-gpt-5-6-sol"), [0]);
  });
});

function failingWorkspaceClient(host: string): WorkspaceClient {
  return {
    async getHost() {
      return new URL(host);
    },
    servingEndpoints: {
      async *list() {
        throw new Error("RBAC: access denied");
      },
    },
  } as unknown as WorkspaceClient;
}

function workspaceClient(
  calls?: { value: number },
  host = "https://workspace.example.com",
): WorkspaceClient {
  const endpoints = [endpoint("databricks-gpt-5-6-sol"), endpoint("system.ai.gpt-5-6-sol")];
  return {
    async getHost() {
      return new URL(host);
    },
    servingEndpoints: {
      async *list() {
        if (calls) calls.value += 1;
        yield* endpoints;
      },
    },
  } as unknown as WorkspaceClient;
}

function endpoint(name: string) {
  return {
    name,
    task: "llm/v1/chat",
    state: { ready: "READY" },
    config: {
      served_entities: [
        {
          entity_name: name,
          foundation_model: { name: "system.ai.gpt-5-6-sol" },
        },
      ],
    },
  };
}
