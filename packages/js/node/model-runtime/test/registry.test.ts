import assert from "node:assert/strict";
import { copyFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it, mock } from "node:test";
import { fileURLToPath } from "node:url";
import type { WorkspaceFetchClient } from "@dbx-tools/auth-fetch";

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

  it("returns the current catalogue while an expired one reloads", async () => {
    const source = inventory("databricks-gpt-5-6-sol");
    const registry = new DatabricksModelRegistry({ client: source.client });
    const now = Date.now();
    assert.deepEqual(await ids(registry), ["databricks-gpt-5-6-sol"]);

    const clock = mock.method(Date, "now", () => now + 6 * 60_000);
    try {
      const reload = source.hold("databricks-gpt-6-3-astra");
      assert.deepEqual(await ids(registry), ["databricks-gpt-5-6-sol"]);
      await reload.started;
      assert.deepEqual(await ids(registry), ["databricks-gpt-5-6-sol"]);

      reload.release();
      await registry.refresh();
      assert.deepEqual(await ids(registry), ["databricks-gpt-6-3-astra"]);
    } finally {
      clock.mock.restore();
      await registry.close();
    }
  });

  it("keeps the models of a profile that fails to reload", async () => {
    const primary = inventory("databricks-gpt-5-6-sol");
    const fallback = inventory("databricks-gpt-6-3-astra");
    const registry = new DatabricksModelRegistry({
      client: primary.client,
      fallbackClients: [fallback.client],
    });
    try {
      await registry.list();
      fallback.fail();
      primary.set("databricks-gpt-6-2-sol");
      await registry.refresh();

      assert.deepEqual(await ids(registry), ["databricks-gpt-6-2-sol", "databricks-gpt-6-3-astra"]);
      assert.deepEqual(registry.profilesFor("databricks-gpt-6-3-astra"), [1]);
    } finally {
      await registry.close();
    }
  });

  it("serves the saved catalogue after a restart, separately for each identity", async () => {
    const cacheDir = await mkdtemp(join(tmpdir(), "dbx-model-registry-"));
    const source = inventory("databricks-gpt-5-6-sol");
    const open = (persistKey: string) =>
      new DatabricksModelRegistry({ client: source.client, persistKey, cacheDir });
    try {
      const first = open("profile-a");
      await first.list();
      await first.close();

      source.set("databricks-gpt-6-3-astra");
      const restarted = open("profile-a");
      assert.deepEqual(await ids(restarted), ["databricks-gpt-5-6-sol"]);
      await restarted.refresh();
      assert.deepEqual(await ids(restarted), ["databricks-gpt-6-3-astra"]);
      await restarted.close();

      source.set("databricks-gpt-6-2-sol");
      const other = open("profile-b");
      assert.deepEqual(await ids(other), ["databricks-gpt-6-2-sol"]);
      await other.close();
    } finally {
      await rm(cacheDir, { recursive: true, force: true });
    }
  });
});

describe("DatabricksModelRegistry fallback profiles", () => {
  it("discovers through a fallback client while the primary workspace is unavailable", async () => {
    const primary = failingWorkspaceFetchClient(`https://primary-${Date.now()}.example.com`);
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
    } as unknown as WorkspaceFetchClient;
    const registry = new DatabricksModelRegistry({ client: primary, fallbackClients: [fallback] });

    assert.equal(
      (await registry.resolve("databricks-gpt-6-3-astra"))?.id,
      "databricks-gpt-6-3-astra",
    );
    assert.deepEqual(registry.profilesFor("databricks-gpt-6-3-astra"), [1]);
    assert.deepEqual(registry.profilesFor("databricks-gpt-5-6-sol"), [0]);
  });
});

describe("DatabricksModelRegistry image models", () => {
  it("lists image endpoints apart from chat targets, even without a service listing", async () => {
    const name = "databricks-image-test";
    const directory = await mkdtemp(join(tmpdir(), "registry-image-"));
    const fixtures = new URL("../../model/test/fixtures/model-catalog/", import.meta.url);
    const fixture = JSON.parse(await readFile(new URL("catalog.json", fixtures), "utf8")) as {
      models: Record<string, Record<string, unknown>>;
    };
    fixture.models[name] = {
      ...fixture.models["databricks-gpt-test"],
      name,
      aliases: [],
      type: "image",
      modalities: { input: ["text", "image"], output: ["image"] },
      availability: {
        aws: { status: "active", serving_modes: ["pay_per_token"], endpoint_name: name },
      },
    };
    await writeFile(join(directory, "catalog.json"), JSON.stringify(fixture));
    await copyFile(new URL("search-index.json", fixtures), join(directory, "search-index.json"));
    const previous = process.env.DBX_MODEL_CATALOG_PATH;
    process.env.DBX_MODEL_CATALOG_PATH = join(directory, "catalog.json");
    const client = {
      async getHost() {
        return new URL(`https://images-${crypto.randomUUID()}.example.com`);
      },
      servingEndpoints: {
        async *list() {
          yield endpoint(name);
        },
      },
    } as unknown as WorkspaceFetchClient;
    const registry = new DatabricksModelRegistry({ client });
    try {
      const targets = await registry.imageModels();
      assert.deepEqual(
        targets.map(({ id }) => id),
        [name],
      );
      assert.equal(targets[0]!.capabilities.chat, false);
      assert.equal(targets[0]!.capabilities.imageInput, true);
      assert.deepEqual(targets[0]!.reasoningEfforts, []);
    } finally {
      process.env.DBX_MODEL_CATALOG_PATH = previous;
      await registry.close();
      await rm(directory, { recursive: true, force: true });
    }
  });
});

async function ids(registry: DatabricksModelRegistry): Promise<string[]> {
  return (await registry.list()).map(({ id }) => id).sort();
}

/** Workspace whose single listed endpoint can change, fail, or wait for release. */
function inventory(initial: string) {
  const host = `https://inventory-${crypto.randomUUID()}.example.com`;
  let list = async () => initial;
  return {
    client: {
      async getHost() {
        return new URL(host);
      },
      servingEndpoints: {
        async *list() {
          yield endpoint(await list());
        },
      },
    } as unknown as WorkspaceFetchClient,
    set(name: string) {
      list = async () => name;
    },
    fail() {
      list = async () => {
        throw new Error("offline");
      };
    },
    hold(name: string) {
      const started = Promise.withResolvers<void>();
      const released = Promise.withResolvers<void>();
      list = async () => {
        started.resolve();
        await released.promise;
        return name;
      };
      return { started: started.promise, release: () => released.resolve() };
    },
  };
}

function failingWorkspaceFetchClient(host: string): WorkspaceFetchClient {
  return {
    async getHost() {
      return new URL(host);
    },
    servingEndpoints: {
      async *list() {
        throw new Error("RBAC: access denied");
      },
    },
  } as unknown as WorkspaceFetchClient;
}

function workspaceClient(
  calls?: { value: number },
  host = "https://workspace.example.com",
): WorkspaceFetchClient {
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
  } as unknown as WorkspaceFetchClient;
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
