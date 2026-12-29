import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError } from "@databricks/sdk-experimental";
import type { SearchReadBackend } from "../src/client.ts";
import { createSearchClient } from "../src/client.ts";
import { SearchPlugin } from "../src/plugin.ts";
import type { SearchRuntime } from "../src/runtime.ts";

// A workspace client whose index never reports ready, so provisioning sits in
// its readiness poll (5 s between reads) until something cancels it.
function notReadyWorkspace() {
  const getIndexCalls: string[] = [];
  const pollRead = Promise.withResolvers<void>();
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
        getIndexCalls.push(request.index_name);
        if (getIndexCalls.length === 2) pollRead.resolve();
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
  return { client, getIndexCalls, pollRead: pollRead.promise };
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
    await fake.pollRead;

    instance.abortActiveOperations();
    await inFlight;
    assert.equal(fake.getIndexCalls.length, 2);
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
          throw new ApiError("missing", "NOT_FOUND", 404, {}, []);
        },
        createEndpoint: async () => ({ wait: () => neverReady }),
      },
    };
    const { runtime } = plugin();
    const search = createSearchClient(runtime.config, () => client as never);
    const controller = new AbortController();
    const pending = search.ensureEndpoint("vs-endpoint", { wait: true, signal: controller.signal });
    await new Promise<void>((resolve) => setImmediate(resolve));
    controller.abort(new DOMException("stop", "AbortError"));
    await assert.rejects(pending, /canceled/);
  });
});
