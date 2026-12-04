import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { describe, it } from "node:test";
import { PostgresStore } from "@mastra/pg";
import { context, trace } from "@opentelemetry/api";
import { InMemorySpanExporter, SimpleSpanProcessor } from "@opentelemetry/sdk-trace-base";
import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node";
import type { PoolConfig } from "pg";

import type { AnyMastraAgentDefinition } from "../src/agents.ts";
import type { MastraPluginConfig } from "../src/config.ts";
import {
  createMastraLakebasePool,
  createMemoryBuilder,
  withSoftStorageInit,
} from "../src/memory.ts";

type SoftStore = PostgresStore & {
  isInitialized: boolean;
};

type MemoryThreadConfig = {
  threadConfig: {
    generateTitle?: unknown;
  };
};

class TestPoolClient extends EventEmitter {
  _ending = false;
  _queryable = true;

  connect(callback: (error: Error | null, client?: TestPoolClient) => void): void {
    setImmediate(() => callback(null, this));
  }

  end(callback?: () => void): Promise<void> {
    this._ending = true;
    this.emit("end");
    callback?.();
    return Promise.resolve();
  }

  ref(): void {}

  unref(): void {}
}

function failingStore(
  id: string,
  attempts: { count: number },
  message = "must be owner of table mastra_threads",
  repairs?: string[],
): SoftStore {
  return {
    id,
    schema: "mastra_test",
    db: {
      async none(statement: string) {
        repairs?.push(statement);
        return null;
      },
    },
    stores: {
      memory: {
        constructor: {
          getExportDDL: () => [
            'CREATE TABLE IF NOT EXISTS "mastra_test"."mastra_threads" (id TEXT)',
            'CREATE TABLE IF NOT EXISTS "mastra_test"."mastra_memory_run_fences" (id TEXT)',
            'CREATE INDEX IF NOT EXISTS "ignored" ON "mastra_test"."mastra_threads" (id)',
          ],
        },
      },
    },
    isInitialized: false,
    async init() {
      attempts.count += 1;
      await Promise.resolve();
      throw new Error(message);
    },
  } as unknown as SoftStore;
}

describe("soft storage initialization", () => {
  it("coalesces concurrent calls and suppresses retries after a soft failure", async () => {
    const attempts = { count: 0 };
    const repairs: string[] = [];
    const store = withSoftStorageInit(failingStore("one", attempts, undefined, repairs));

    await Promise.all([store.init(), store.init()]);
    await store.init();

    assert.equal(attempts.count, 1);
    assert.equal((store as SoftStore).isInitialized, true);
    assert.deepEqual(repairs, [
      'CREATE TABLE IF NOT EXISTS "mastra_test"."mastra_threads" (id TEXT)',
      'CREATE TABLE IF NOT EXISTS "mastra_test"."mastra_memory_run_fences" (id TEXT)',
    ]);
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
  });

  it("rethrows non-ownership migration failures", async () => {
    const attempts = { count: 0 };
    const store = withSoftStorageInit(
      failingStore("broken", attempts, "permission denied for schema mastra_test"),
    );

    await assert.rejects(store.init(), /permission denied/);

    assert.equal(attempts.count, 1);
    assert.equal((store as SoftStore).isInitialized, false);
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
      const generateTitle = (memory as unknown as MemoryThreadConfig).threadConfig.generateTitle;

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
    const options = (pool as unknown as { options: Record<string, unknown> }).options;
    const state = pool as unknown as { ended: boolean };
    const store = new PostgresStore({
      id: "durable-test",
      pool,
      schemaName: "mastra_instance",
    });

    try {
      assert.equal(options.allowExitOnIdle, true);
      assert.equal(options.idleTimeoutMillis, 1_234);
      await store.close();
      assert.equal(state.ended, false);
    } finally {
      await pool.end();
    }
  });

  it("traces physical connection reuse, acquisition, checkout, and removal", async () => {
    trace.disable();
    context.disable();
    const exporter = new InMemorySpanExporter();
    const provider = new NodeTracerProvider({
      spanProcessors: [new SimpleSpanProcessor(exporter)],
    });
    provider.register();
    const pool = createMastraLakebasePool({
      Client: TestPoolClient as unknown as PoolConfig["Client"],
      idleTimeoutMillis: 0,
      max: 1,
    });

    try {
      const first = await pool.connect();
      first.release();
      const second = await pool.connect();
      second.release();
      await pool.end();
      await provider.forceFlush();

      const spans = exporter.getFinishedSpans();
      const openSpans = spans.filter((span) => span.name === "mastra.pg.connection.open");
      const acquireSpans = spans.filter((span) => span.name === "mastra.pg.pool.acquire");
      const checkoutSpans = spans.filter((span) => span.name === "mastra.pg.pool.checkout");
      const removeSpans = spans.filter((span) => span.name === "mastra.pg.connection.remove");

      assert.equal(openSpans.length, 1);
      assert.equal(acquireSpans.length, 2);
      assert.equal(checkoutSpans.length, 2);
      assert.equal(removeSpans.length, 1);
      assert.equal(acquireSpans[0]?.attributes["appkit.mastra.pg.connection.opened"], true);
      assert.equal(acquireSpans[1]?.attributes["appkit.mastra.pg.connection.opened"], false);
      assert.equal(acquireSpans[1]?.attributes["appkit.mastra.pg.pool.idle_count.before"], 1);
      assert.equal(checkoutSpans[1]?.attributes["appkit.mastra.pg.pool.idle_count.after"], 1);
    } finally {
      if (!pool.ended) await pool.end();
      await provider.shutdown();
      trace.disable();
      context.disable();
    }
  });
});
