import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createModelCatalogClient } from "@dbx-tools/dbx-model-catalog";

import {
  loadServingEndpointSummaries,
  modelServingClientOption,
  servingEndpointSummaries,
  type LegacyModelServingClient,
} from "../index.ts";

const source = new URL("./fixtures/model-catalog/catalog.json", import.meta.url);

function workspaceClient(endpoints: readonly object[]): LegacyModelServingClient {
  return {
    servingEndpoints: {
      async *list() {
        yield* endpoints;
      },
      async query() {
        return {};
      },
    },
  };
}

describe("model catalog 0.3 workspace overlay", () => {
  it("adapts matched and sparse records without inventing an unmapped model", async () => {
    const workspace = workspaceClient([
      {
        name: "workspace-gpt-test",
        task: "llm/v1/chat",
        state: { ready: "READY" },
        capabilities: { function_calling: true },
        config: {
          served_entities: [
            {
              name: "workspace-gpt-test",
              entity_name: "system.ai.gpt-test",
              foundation_model: { name: "system.ai.gpt-test", model_class: "gpt" },
            },
          ],
        },
      },
      {
        name: "private-chat",
        task: "llm/v1/chat",
        state: { ready: "READY" },
        config: { served_entities: [{ name: "private-chat" }] },
      },
      {
        name: "custom-regression-model",
        state: { ready: "READY" },
        config: { served_entities: [{ name: "custom-regression-model" }] },
      },
    ]);

    await using catalog = await createModelCatalogClient(source, {
      modelServingClient: modelServingClientOption(workspace, "https://workspace.example.com"),
      workspaceCache: { persistent: false },
    });
    const effective = await catalog.effectiveCatalog();
    const summaries = servingEndpointSummaries(effective);

    assert.deepEqual(Object.keys(effective.endpoints).sort(), [
      "custom-regression-model",
      "private-chat",
      "workspace-gpt-test",
    ]);
    assert.deepEqual(summaries.map(({ name }) => name).sort(), [
      "private-chat",
      "workspace-gpt-test",
    ]);
    const matched = summaries.find(({ name }) => name === "workspace-gpt-test")!;
    assert.equal(matched.catalog?.publisher, "OpenAI");
    assert.equal(matched.supportsTools, true);
    assert.deepEqual(matched.reasoningEfforts, ["low", "medium", "high"]);
    assert.equal(
      matched.catalog?.tiers?.length ?? 0,
      0,
      "Workspace scoring must not fabricate catalog group membership.",
    );
    const scored = servingEndpointSummaries({
      ...effective,
      endpoints: {
        ...effective.endpoints,
        [matched.name]: {
          ...effective.endpoints[matched.name]!,
          profile: { quality: 60 },
        },
      },
    }).find(({ name }) => name === matched.name)!;
    assert.equal(scored.catalog?.tiers?.length ?? 0, 0);
    const sparse = summaries.find(({ name }) => name === "private-chat")!;
    assert.equal(sparse.catalog?.publisher, undefined);
    assert.equal(sparse.supportsTools, undefined);
  });

  it("keeps embedding dimension probes as optional dbx-tools enrichment", async () => {
    let queries = 0;
    const workspace: LegacyModelServingClient = {
      servingEndpoints: {
        async *list() {
          yield {
            name: "private-embedding",
            task: "llm/v1/embeddings",
            state: { ready: "READY" },
            config: { served_entities: [{ name: "private-embedding" }] },
          };
        },
        async query() {
          queries += 1;
          return { data: [{ embedding: [0, 1, 2] }] };
        },
      },
    };

    await using catalog = await createModelCatalogClient(source, {
      modelServingClient: modelServingClientOption(workspace, "https://workspace.example.com"),
      workspaceCache: { persistent: false },
    });
    const summaries = await loadServingEndpointSummaries(catalog, workspace, {
      measureEmbeddingDimensions: true,
    });
    assert.equal(summaries[0]?.dimension, 3);
    assert.equal(queries, 1);
  });
});
