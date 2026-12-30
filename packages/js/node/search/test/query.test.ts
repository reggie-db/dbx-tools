import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { toAiSearchQueryType } from "@dbx-tools/shared-search";
import { toSearchOptions, toUniversalSearchOptions } from "../src/_search-options.ts";
import {
  defaultAlias,
  resolveSearchConfig,
  resolveIndexName,
  SEARCH_CONFIG_SCHEMA,
  SearchPluginOptionsSchema,
} from "../src/config.ts";
import { toDocumentArray } from "../src/query.ts";

describe("search query translation", () => {
  it("maps modes onto AppKit AI Search query types", () => {
    assert.equal(toAiSearchQueryType("hybrid"), "hybrid");
    assert.equal(toAiSearchQueryType("vector"), "ann");
    assert.equal(toAiSearchQueryType("keyword"), "full_text");
  });

  it("coerces a document string / object / array into an array of records", () => {
    assert.deepEqual(toDocumentArray('{"id":"1"}'), [{ id: "1" }]);
    assert.deepEqual(toDocumentArray([{ id: "1" }, { id: "2" }]), [{ id: "1" }, { id: "2" }]);
    assert.throws(() => toDocumentArray("not json"));
  });

  it("maps validated requests onto shared client options", () => {
    const signal = AbortSignal.abort();
    assert.deepEqual(
      toSearchOptions(
        {
          query: "billing",
          index: "main.support.docs",
          limit: 4,
          mode: "keyword",
          columns: ["title"],
          filter: { locale: "en" },
          scoreThreshold: 0,
        },
        signal,
      ),
      {
        index: "main.support.docs",
        limit: 4,
        mode: "keyword",
        columns: ["title"],
        filter: { locale: "en" },
        scoreThreshold: 0,
        signal,
      },
    );
    assert.deepEqual(
      toUniversalSearchOptions(
        { query: "billing", indexes: ["docs", "tickets"], limit: 3, mode: "hybrid" },
        signal,
      ),
      { indexes: ["docs", "tickets"], limit: 3, mode: "hybrid", signal },
    );
  });
});

describe("search config", () => {
  it("derives an alias from the last dotted segment", () => {
    assert.equal(defaultAlias("main.support.docs"), "docs");
  });

  it("unions the default index into the known set and resolves it by alias", () => {
    const config = resolveSearchConfig({ index: "main.support.docs" });
    assert.equal(config.defaultIndex, "main.support.docs");
    assert.equal(config.indexes[0]!.alias, "docs");
    assert.equal(resolveIndexName(config, "docs"), "main.support.docs");
    assert.equal(resolveIndexName(config, undefined), "main.support.docs");
  });

  it("accepts an unregistered fully-qualified index name", () => {
    const config = resolveSearchConfig({ index: "main.support.docs" });
    assert.equal(resolveIndexName(config, "main.other.things"), "main.other.things");
  });

  it("de-duplicates aliases across indexes", () => {
    const config = resolveSearchConfig({
      indexes: ["a.b.docs", "x.y.docs"],
    });
    const aliases = config.indexes.map((i) => i.alias);
    assert.equal(new Set(aliases).size, aliases.length);
  });

  it("defaults mode and page size", () => {
    const config = resolveSearchConfig({});
    assert.equal(config.mode, "hybrid");
    assert.equal(config.pageSize, 10);
    assert.equal(config.allowWrite, false);
  });

  it("reads declared environment names and rejects invalid values", () => {
    const keys = [
      "DATABRICKS_VECTOR_SEARCH_INDEX",
      "SEARCH_COLUMNS",
      "SEARCH_MODE",
      "SEARCH_WRITE",
    ];
    const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
    try {
      process.env.DATABRICKS_VECTOR_SEARCH_INDEX = "main.support.docs";
      process.env.SEARCH_COLUMNS = "id, title";
      process.env.SEARCH_WRITE = "yes";
      const config = resolveSearchConfig({ basePath: "/search" });
      assert.equal(config.defaultIndex, "main.support.docs");
      assert.deepEqual(config.columns, ["id", "title"]);
      assert.deepEqual(config.indexes[0]?.columns, ["id", "title"]);
      assert.equal(config.allowWrite, true);
      assert.equal("basePath" in config, false);
      process.env.SEARCH_MODE = "fuzzy";
      assert.throws(() => resolveSearchConfig(), /Invalid mode from SEARCH_MODE \(env\)/);
    } finally {
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  it("publishes the config JSON Schema from the owning Zod schema", () => {
    assert.deepEqual(
      SEARCH_CONFIG_SCHEMA,
      SearchPluginOptionsSchema.toJSONSchema({ target: "draft-7", io: "input" }),
    );
    assert.deepEqual(Object.keys(SEARCH_CONFIG_SCHEMA.properties ?? {}), [
      "index",
      "indexes",
      "endpoint",
      "columns",
      "pageSize",
      "mode",
      "embeddingModel",
      "timeoutMs",
      "allowWrite",
      "ensureOnSetup",
      "ingest",
    ]);
  });
});
