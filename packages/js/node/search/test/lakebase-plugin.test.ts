import assert from "node:assert/strict";
import { getPluginManifest } from "@databricks/appkit";
import {
  createMockRequest,
  createMockResponse,
  createMockRouter,
} from "@databricks/appkit/testing";
import { describe, it } from "vitest";

import { LakebaseAiSearchPlugin as PublishedPlugin } from "../index.ts";
import {
  DEFAULT_NUM_RESULTS,
  LakebaseAiSearchOptionsSchema,
  LakebaseAiSearchPlugin,
  type LakebaseAiSearchConfig,
} from "../src/lakebase-plugin.ts";
import { DEFAULT_TEXT_COLUMN } from "../src/lakebase.ts";

function plugin(config: LakebaseAiSearchConfig) {
  const instance = new LakebaseAiSearchPlugin(config);
  const writes: unknown[][] = [];
  const deletes: Array<Array<string | number>> = [];
  const backend = {
    async search() {
      return {
        hits: [
          {
            id: "1",
            score: 1,
            fields: { title: "Visible", internal: "secret" },
          },
        ],
        count: 1,
      };
    },
    async addDocuments(_index: string, documents: unknown[]) {
      writes.push(documents);
      return { index: "docs", count: documents.length };
    },
    async deleteDocuments(_index: string, ids: Array<string | number>) {
      deletes.push(ids);
      return { index: "docs", count: ids.length };
    },
  };
  Object.assign(instance, {
    servicePrincipalBackend: backend,
    userBackend: backend,
  });
  return { instance, writes, deletes };
}

function responseJson(response: ReturnType<typeof createMockResponse>): unknown {
  return response.json.mock.calls[0]?.[0];
}

describe("Lakebase AI Search configuration", () => {
  it("publishes the manifest schema derived from the options schema", () => {
    const schema = getPluginManifest(PublishedPlugin).config?.schema;
    assert.deepEqual(
      schema,
      LakebaseAiSearchOptionsSchema.toJSONSchema({ target: "draft-7", io: "input" }),
    );
    assert.deepEqual(schema?.required, ["indexes"]);
    const { properties } = LakebaseAiSearchOptionsSchema.shape.indexes.valueType.toJSONSchema({
      io: "input",
    });
    assert.deepEqual(Object.keys(properties ?? {}).sort(), [
      "auth",
      "columns",
      "documents",
      "indexName",
      "numResults",
      "queryType",
      "textColumn",
    ]);
    const defaults = LakebaseAiSearchOptionsSchema.parse({ indexes: { docs: {} } });
    assert.deepEqual(defaults, {
      indexes: { docs: { numResults: DEFAULT_NUM_RESULTS, textColumn: DEFAULT_TEXT_COLUMN } },
    });
  });

  it("still starts without configured indexes", () => {
    assert.deepEqual(new LakebaseAiSearchPlugin({}).clientConfig(), { indexes: [] });
  });
});

describe("Lakebase AI Search HTTP policy", () => {
  it("cannot widen configured columns over HTTP", async () => {
    const { instance } = plugin({
      indexes: { docs: { columns: ["id", "title"] } },
    });
    const { router, getHandler } = createMockRouter();
    instance.injectRoutes(router);
    const response = createMockResponse();

    await getHandler("post", "/:alias/query")(
      createMockRequest({
        params: { alias: "docs" },
        body: { queryText: "visible", columns: ["id", "title", "internal"] },
      }),
      response,
    );

    assert.deepEqual(responseJson(response), {
      results: [{ score: 1, data: { id: "1", title: "Visible" } }],
      totalCount: 1,
      queryTimeMs: (responseJson(response) as { queryTimeMs: number }).queryTimeMs,
      queryType: "full_text",
      nextPageToken: null,
    });
  });

  it("keeps trusted programmatic projection overrides", async () => {
    const { instance } = plugin({
      indexes: { docs: { columns: ["id", "title"] } },
    });

    const result = await instance.query("docs", {
      queryText: "visible",
      columns: ["id", "internal"],
    });

    assert.deepEqual(result.results[0]?.data, { id: "1", internal: "secret" });
  });

  it("uses the service-principal backend unless an index explicitly enables OBO", async () => {
    const instance = new LakebaseAiSearchPlugin({
      indexes: {
        shared: {},
        private: { auth: "on-behalf-of-user" },
      },
    });
    const identities: string[] = [];
    const backend = (identity: string) => ({
      async search() {
        identities.push(identity);
        return { hits: [], count: 0 };
      },
    });
    Object.assign(instance, {
      servicePrincipalBackend: backend("service-principal"),
      userBackend: backend("user-obo"),
    });

    await instance.query("shared", { queryText: "shared" });
    await instance.query("private", { queryText: "private" });

    assert.deepEqual(identities, ["service-principal", "user-obo"]);
  });

  it("enters OBO scope for query and write routes", async () => {
    const { instance, writes } = plugin({
      allowWrite: true,
      indexes: { docs: { auth: "on-behalf-of-user" } },
    });
    const requests: unknown[] = [];
    Object.assign(instance, {
      _asUserScoped(request: unknown) {
        requests.push(request);
        return instance;
      },
    });
    const { router, getHandler } = createMockRouter();
    instance.injectRoutes(router);
    const request = createMockRequest({
      obo: { userId: "user-a" },
      params: { alias: "docs" },
      body: { queryText: "visible" },
    });

    await getHandler("post", "/:alias/query")(request, createMockResponse());
    request.body = { documents: [{ id: "1", text: "private" }] };
    await getHandler("post", "/:alias/documents")(request, createMockResponse());

    assert.equal(requests.length, 2);
    assert.deepEqual(writes, [[{ id: "1", text: "private" }]]);
  });

  it("rejects an unsupported auth mode before resolving Lakebase", async () => {
    const instance = new LakebaseAiSearchPlugin({
      indexes: { docs: { auth: "invalid" } },
    } as unknown as LakebaseAiSearchConfig);

    await assert.rejects(instance.setup(), /Unknown AI Search auth mode/);
  });
});

describe("Lakebase AI Search in-process deletes", () => {
  it("deletes documents by id when writes are allowed", async () => {
    const { instance, deletes } = plugin({ indexes: { docs: {} }, allowWrite: true });

    const result = await instance.exports().deleteDocuments("docs", ["a", 2]);

    assert.deepEqual(deletes, [["a", 2]]);
    assert.equal(result.count, 2);
  });

  it("skips the backend for an empty id list", async () => {
    const { instance, deletes } = plugin({ indexes: { docs: {} }, allowWrite: true });

    const result = await instance.exports().deleteDocuments("docs", []);

    assert.deepEqual(deletes, []);
    assert.equal(result.count, 0);
  });

  it("refuses deletes when writes are disabled", async () => {
    const { instance, deletes } = plugin({ indexes: { docs: {} } });

    await assert.rejects(
      () => instance.exports().deleteDocuments("docs", ["a"]),
      /writes are disabled/,
    );
    assert.deepEqual(deletes, []);
  });
});
