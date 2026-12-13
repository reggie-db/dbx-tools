import assert from "node:assert/strict";
import { getExecutionContext, type WorkspaceClient } from "@databricks/appkit";
import {
  createTestPlugin,
  createTestPluginContext,
  getListeningPort,
  runWithRequestContext,
} from "@databricks/appkit/testing";
import {
  ServingEndpointsResponseSchema,
  StatementDataSchema,
  MASTRA_ROUTES,
} from "@dbx-tools/shared-mastra";
import express from "express";
import { afterAll, beforeAll, describe, it } from "vitest";

import { mastra, MastraPlugin } from "../src/plugin.ts";

const originalModelCatalogPath = process.env.DBX_MODEL_CATALOG_PATH;

beforeAll(() => {
  process.env.DBX_MODEL_CATALOG_PATH = new URL(
    "../../model/test/fixtures/model-catalog/catalog.json",
    import.meta.url,
  ).pathname;
});

afterAll(() => {
  if (originalModelCatalogPath === undefined) delete process.env.DBX_MODEL_CATALOG_PATH;
  else process.env.DBX_MODEL_CATALOG_PATH = originalModelCatalogPath;
});

async function withEmbedServer(
  plugin: MastraPlugin,
  run: (baseUrl: string) => Promise<void>,
): Promise<void> {
  const app = express();
  const router = express.Router();
  plugin.injectRoutes(router);
  app.use("/api/mastra", router);
  app.use(((error, _req, res, _next) => {
    res.status(error.statusCode ?? 500).json({ error: "Request failed" });
  }) as express.ErrorRequestHandler);
  const server = app.listen(0, "127.0.0.1");
  const port = await getListeningPort(server);
  try {
    await run(`http://127.0.0.1:${port}/api/mastra`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

function serializingCache(values: unknown[]): object {
  return {
    getOrExecute: async (
      _key: unknown,
      execute: (signal: AbortSignal) => Promise<unknown>,
    ): Promise<unknown> => {
      const value = await execute(new AbortController().signal);
      values.push(value);
      assert.doesNotThrow(() => Buffer.from(JSON.stringify(value), "utf8"));
      return value;
    },
  };
}

describe("Mastra embed routes", () => {
  it("lists OBO models when Mastra also uses Lakebase storage", async () => {
    const userClient = {
      getHost: () => Promise.resolve(new URL("https://example.cloud.databricks.com")),
      servingEndpoints: {
        async *list() {
          yield {
            name: "databricks-gpt-5-4",
            task: "llm/v1/chat",
            config: {
              served_entities: [
                {
                  entity_name: "system.ai.gpt-5-4",
                  foundation_model: { name: "system.ai.gpt-5-4" },
                },
              ],
            },
          };
        },
      },
    } as unknown as WorkspaceClient;
    const fixture = createTestPluginContext();
    const plugin = await fixture.attach(
      createTestPlugin(mastra, {
        storage: true,
        memory: false,
        observability: false,
      }),
    );

    await withEmbedServer(plugin, async (baseUrl) => {
      await runWithRequestContext(
        async () => {
          const response = await fetch(`${baseUrl}${MASTRA_ROUTES.models}`, {
            headers: {
              "x-forwarded-access-token": "user-token",
              "x-forwarded-user": "viewer-1",
            },
          });
          assert.equal(response.status, 200);
          const body = ServingEndpointsResponseSchema.parse(await response.json());
          assert.deepEqual(
            body.endpoints.map(({ name }) => name),
            ["databricks-gpt-5-4"],
          );
        },
        { userDatabricksClient: userClient },
      );
    });
  });

  it("returns a clean 404 without caching undefined for an inaccessible statement", async () => {
    const cached: unknown[] = [];
    const userClient = {
      statementExecution: {
        getStatementResult: async () => {
          throw Object.assign(new Error("statement not found"), { statusCode: 404 });
        },
      },
    } as unknown as WorkspaceClient;
    const fixture = createTestPluginContext();
    const plugin = await fixture.attach(
      new MastraPlugin({
        telemetry: false,
        retry: { enabled: false },
      }),
    );
    Object.assign(plugin, { cache: serializingCache(cached) });

    await withEmbedServer(plugin, async (baseUrl) => {
      await runWithRequestContext(
        async () => {
          const response = await fetch(`${baseUrl}/embed/data/missing-statement`, {
            headers: {
              "x-forwarded-access-token": "user-token",
              "x-forwarded-user": "viewer-1",
            },
          });
          assert.equal(response.status, 404);
          assert.deepEqual(await response.json(), { error: "data not found" });
        },
        { userDatabricksClient: userClient },
      );
    });

    assert.deepEqual(cached, [null]);
  });

  it("hydrates a statement through the requesting user's OBO identity", async () => {
    const cached: unknown[] = [];
    const serviceClient = {
      statementExecution: {
        getStatementResult: async () => {
          throw new Error("Must never use service principal");
        },
      },
    } as unknown as WorkspaceClient;
    const userClient = {
      statementExecution: {
        getStatementResult: async () => {
          const context = getExecutionContext();
          assert.equal("isUserContext" in context, true);
          assert.equal("userId" in context && context.userId, "viewer-1");
          return {
            manifest: {
              totalRowCount: 1,
              schema: { columns: [{ name: "value", typeName: "BIGINT" }] },
            },
            result: { dataArray: [["42"]] },
          };
        },
      },
    } as unknown as WorkspaceClient;
    const fixture = createTestPluginContext();
    const plugin = await fixture.attach(
      new MastraPlugin({ telemetry: false, retry: { enabled: false } }),
    );
    Object.assign(plugin, { cache: serializingCache(cached) });

    await withEmbedServer(plugin, async (baseUrl) => {
      await runWithRequestContext(
        async () => {
          const response = await fetch(`${baseUrl}/embed/data/statement-1`, {
            headers: {
              "x-forwarded-access-token": "user-token",
              "x-forwarded-user": "viewer-1",
            },
          });
          assert.equal(response.status, 200);
          const body = StatementDataSchema.parse(await response.json());
          assert.deepEqual(body.rows, [{ value: 42 }]);
          assert.equal(body.rowCount, 1);
        },
        { userDatabricksClient: userClient, serviceDatabricksClient: serviceClient },
      );
    });

    assert.equal(cached.length, 1);
    assert.notEqual(cached[0], undefined);
  });
});
