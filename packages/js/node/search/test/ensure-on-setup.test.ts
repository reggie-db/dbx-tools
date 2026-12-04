import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SearchReadBackend } from "../src/client.ts";
import { createSearchClient } from "../src/client.ts";
import { SearchPlugin } from "../src/plugin.ts";
import type { SearchRuntime } from "../src/runtime.ts";

// A workspace client whose index never reports ready, so provisioning sits in
// its readiness poll (5 s between reads) until something cancels it.
function notReadyWorkspace() {
  const getIndexCalls: number[] = [];
  const client = {
    config: {
      getHost: async () => "https://example.databricks.com",
      authenticate: async (headers: Headers) => headers.set("authorization", "Bearer test"),
    },
    vectorSearchEndpoints: {
      getEndpoint: async () => ({ name: "vs-endpoint" }),
      createEndpoint: async () => ({ wait: async () => undefined }),
    },
    vectorSearchIndexes: {
      getIndex: async (request: { index_name: string }) => {
        getIndexCalls.push(Date.now());
        return {
          name: request.index_name,
          endpoint_name: "vs-endpoint",
          primary_key: "id",
          status: { ready: false, indexed_row_count: 0 },
          delta_sync_index_spec: { embedding_source_columns: [{ name: "text" }] },
        };
      },
    },
  };
  return { client, getIndexCalls };
}

function backend(): SearchReadBackend {
  return {
    supportsLifecycle: true,
    requiresUserContext: true,
    async search(index, query) {
      return { index, query, hits: [], count: 0 };
    },
  };
}

function plugin(): { instance: SearchPlugin; runtime: SearchRuntime } {
  const instance = new SearchPlugin({
    indexes: [{ name: "main.docs.idx", alias: "docs" }],
    ensureOnSetup: { index: "main.docs.idx", endpoint: "vs-endpoint" },
  });
  const runtime = (instance as unknown as { runtime: SearchRuntime }).runtime;
  return { instance, runtime };
}

describe("ensureOnSetup cancellation", () => {
  it("cancels an in-flight provision when the plugin aborts its active operations", async () => {
    const { instance, runtime } = plugin();
    const fake = notReadyWorkspace();
    runtime.client = createSearchClient(runtime.config, () => fake.client as never, backend());
    const runEnsure = (
      instance as unknown as { runEnsureOnSetup(config: SearchRuntime["config"]): Promise<void> }
    ).runEnsureOnSetup.bind(instance);

    const inFlight = runEnsure(runtime.config);
    // Wait for the first readiness read so provisioning is parked in its poll.
    while (fake.getIndexCalls.length === 0) await new Promise((r) => setImmediate(r));

    const started = Date.now();
    instance.abortActiveOperations();
    await inFlight;
    const reads = fake.getIndexCalls.length;

    // Cancellation unwinds the poll instead of waiting for the next 5 s read,
    // and no further readiness reads are issued afterwards.
    assert.ok(Date.now() - started < 1_000, "shutdown should not wait out the poll interval");
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(fake.getIndexCalls.length, reads);
  });

  it("cancels a pending endpoint wait when the signal aborts", async () => {
    const neverReady = new Promise<void>(() => undefined);
    const client = {
      config: {
        getHost: async () => "https://example.databricks.com",
        authenticate: async (headers: Headers) => headers.set("authorization", "Bearer test"),
      },
      vectorSearchEndpoints: {
        getEndpoint: async () => {
          throw new Error("missing");
        },
        createEndpoint: async () => ({ wait: () => neverReady }),
      },
    };
    const { runtime } = plugin();
    const search = createSearchClient(runtime.config, () => client as never);
    const controller = new AbortController();
    const pending = search.ensureEndpoint("vs-endpoint", { wait: true, signal: controller.signal });
    setTimeout(() => controller.abort(new DOMException("stop", "AbortError")), 10);
    await assert.rejects(pending, /canceled/);
  });
});
