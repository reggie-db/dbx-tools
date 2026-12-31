import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import type { WorkspaceFetchClient } from "@dbx-tools/auth-fetch";

import { DatabricksModelRegistry } from "../src/registry.ts";

/** Catalog fixture models with `forced_tool_choice` false, true and missing. */
const FORCED = { "databricks-glm-test": false, "databricks-gpt-test": true } as const;
const MODELS = ["databricks-glm-test", "databricks-gpt-test", "databricks-llama-test"] as const;

const previousCatalogPath = process.env.DBX_MODEL_CATALOG_PATH;
let directory: string;
before(async () => {
  const read = async (file: string) =>
    JSON.parse(
      await readFile(
        fileURLToPath(new URL(`../../model/test/fixtures/model-catalog/${file}`, import.meta.url)),
        "utf8",
      ),
    ) as Record<string, unknown>;
  const fixture = (await read("catalog.json")) as {
    models: Record<string, Record<string, unknown>>;
  };
  const index = (await read("search-index.json")) as { documents: unknown[] };
  const document = JSON.stringify(index.documents[0]);
  const base = fixture.models["databricks-gpt-test"]!;
  const models = Object.fromEntries(
    MODELS.map((name) => {
      const value = FORCED[name as keyof typeof FORCED];
      const service = name.replace(/^databricks-/, "system.ai.");
      return [
        name,
        {
          ...base,
          name,
          aliases: [service],
          capabilities: {
            ...(base.capabilities as Record<string, unknown>),
            ...(value === undefined ? {} : { forced_tool_choice: value }),
          },
          availability: {
            aws: {
              status: "active",
              serving_modes: ["pay_per_token"],
              service_name: service,
              endpoint_name: name,
            },
          },
        },
      ];
    }),
  );
  directory = await mkdtemp(join(tmpdir(), "registry-forced-"));
  const path = join(directory, "catalog.json");
  await writeFile(path, JSON.stringify({ ...fixture, models }));
  const documents = MODELS.map((name) =>
    JSON.parse(document.replaceAll("gpt", name.replace(/^databricks-|-test$/g, ""))),
  );
  await writeFile(join(directory, "search-index.json"), JSON.stringify({ ...index, documents }));
  process.env.DBX_MODEL_CATALOG_PATH = path;
});
after(async () => {
  if (previousCatalogPath === undefined) delete process.env.DBX_MODEL_CATALOG_PATH;
  else process.env.DBX_MODEL_CATALOG_PATH = previousCatalogPath;
  await rm(directory, { recursive: true, force: true });
});

describe("DatabricksModelRegistry forced tool choice", () => {
  it("reads forced_tool_choice from the catalog", async () => {
    const registry = new DatabricksModelRegistry({ client: workspaceClient(...MODELS) });
    const targets = await registry.list();
    const capability = (id: string) =>
      targets.find((target) => target.id === id)?.capabilities.forcedToolChoice;
    assert.equal(capability("databricks-glm-test"), false);
    assert.equal(capability("databricks-gpt-test"), true);
    assert.equal(capability("databricks-llama-test"), undefined);
  });

  it("skips false models when the request forces a tool call", async () => {
    const forced = { requiresForcedToolChoice: true } as const;
    const withTrue = new DatabricksModelRegistry({
      client: workspaceClient("databricks-glm-test", "databricks-gpt-test"),
    });
    assert.equal((await withTrue.resolve(undefined, forced))?.id, "databricks-gpt-test");
    const withMissing = new DatabricksModelRegistry({
      client: workspaceClient("databricks-glm-test", "databricks-llama-test"),
    });
    assert.equal((await withMissing.resolve(undefined, forced))?.id, "databricks-llama-test");
    const onlyFalse = new DatabricksModelRegistry({
      client: workspaceClient("databricks-glm-test"),
    });
    const resolved = await onlyFalse.resolve(undefined, forced).catch(() => undefined);
    assert.equal(resolved, undefined);
  });

  it("resolves false models as before without the option", async () => {
    const registry = new DatabricksModelRegistry({
      client: workspaceClient("databricks-glm-test"),
    });
    assert.equal((await registry.resolve(undefined))?.id, "databricks-glm-test");
    assert.equal((await registry.resolve("databricks-glm-test"))?.id, "databricks-glm-test");
  });
});

function workspaceClient(...names: string[]): WorkspaceFetchClient {
  const host = `https://forced-${crypto.randomUUID()}.example.com`;
  return {
    async getHost() {
      return new URL(host);
    },
    servingEndpoints: {
      async *list() {
        for (const name of names) {
          yield {
            name,
            task: "llm/v1/chat",
            state: { ready: "READY" },
            config: {
              served_entities: [
                {
                  entity_name: name,
                  foundation_model: { name: name.replace(/^databricks-/, "system.ai.") },
                },
              ],
            },
          };
        }
      },
    },
  } as unknown as WorkspaceFetchClient;
}
