import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";
import { PostgresStore } from "@mastra/pg";

import type { AnyMastraAgentDefinition } from "../src/agents.ts";
import type { MastraPluginConfig } from "../src/config.ts";
import {
  createMastraLakebasePool,
  createMemoryBuilder,
  withSoftStorageInit,
} from "../src/memory.ts";

function failingStore(
  id: string,
  attempts: { count: number },
  message = "must be owner of table mastra_threads",
  repairs?: string[],
): PostgresStore {
  const store = new PostgresStore({
    id,
    schemaName: "mastra_test",
    connectionString: "postgresql://127.0.0.1:1/test",
  });
  store.stores = { memory: store.stores.memory };
  mock.method(store.db, "none", async (...[statement]: Parameters<PostgresStore["db"]["none"]>) => {
    repairs?.push(statement);
    return null;
  });
  store.init = async () => {
    attempts.count += 1;
    await Promise.resolve();
    throw new Error(message);
  };
  return store;
}

describe("soft storage initialization", () => {
  it("coalesces concurrent calls and suppresses retries after a soft failure", async () => {
    const attempts = { count: 0 };
    const repairs: string[] = [];
    const store = withSoftStorageInit(failingStore("one", attempts, undefined, repairs));

    await Promise.all([store.init(), store.init()]);
    await store.init();

    assert.equal(attempts.count, 1);
    assert.ok(repairs.some((statement) => statement.includes('"mastra_threads"')));
    assert.ok(repairs.some((statement) => statement.includes('"mastra_memory_run_fences"')));
    assert.ok(repairs.every((statement) => /^\s*CREATE TABLE IF NOT EXISTS\b/i.test(statement)));
    await store.close();
  });

  it("initializes every store instance independently", async () => {
    const firstAttempts = { count: 0 };
    const secondAttempts = { count: 0 };
    const first = withSoftStorageInit(failingStore("one", firstAttempts));
    const second = withSoftStorageInit(failingStore("two", secondAttempts));

    await first.init();
    await second.init();

    assert.equal(firstAttempts.count, 1);
    assert.equal(secondAttempts.count, 1);
    await Promise.all([first.close(), second.close()]);
  });

  it("rethrows non-ownership migration failures", async () => {
    const attempts = { count: 0 };
    const store = withSoftStorageInit(
      failingStore("broken", attempts, "permission denied for schema mastra_test"),
    );

    await assert.rejects(store.init(), /permission denied/);

    assert.equal(attempts.count, 1);
    await assert.rejects(store.init(), /permission denied/);
    assert.equal(attempts.count, 2);
    await store.close();
  });
});

describe("thread title generation", () => {
  it("leaves native memory title generation disabled", async () => {
    const pool = createMastraLakebasePool({
      database: "test",
      host: "127.0.0.1",
      password: "test",
      port: 1,
      user: "test",
    });
    const config: MastraPluginConfig = {
      storage: {
        id: "title-test",
        pool,
      },
    };
    const definition: AnyMastraAgentDefinition = {
      instructions: "Test agent",
    };

    try {
      const memory = createMemoryBuilder(config).forAgent("title-test", definition);
      assert.ok(memory);
      const generateTitle = memory.getMergedThreadConfig().generateTitle;

      assert.equal(generateTitle, false);
    } finally {
      await pool.end();
    }
  });
});

describe("durable storage pool ownership", () => {
  it("keeps the plugin-owned pool live when Mastra closes a borrowed store", async () => {
    const pool = createMastraLakebasePool({
      database: "test",
      host: "127.0.0.1",
      idleTimeoutMillis: 1_234,
      password: "test",
      port: 1,
      user: "test",
    });
    const store = new PostgresStore({
      id: "durable-test",
      pool,
      schemaName: "mastra_instance",
    });

    try {
      assert.equal(pool.options.allowExitOnIdle, true);
      assert.equal(pool.options.idleTimeoutMillis, 1_234);
      await store.close();
      assert.equal(pool.ended, false);
    } finally {
      await pool.end();
    }
  });
});
