import assert from "node:assert/strict";
import { createServer } from "node:http";
import { describe, it } from "node:test";
import { provisionGeneratorSchemaWithIdentity, type GeneratorIdentity } from "../src/namespace.ts";

async function withCatalogClient<T>(
  catalog: string,
  onRequest: () => void,
  run: (client: GeneratorIdentity["userClient"]) => Promise<T>,
): Promise<T> {
  const server = createServer((_request, response) => {
    onRequest();
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ name: catalog }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  const client = {
    getHost: async () => new URL(`http://127.0.0.1:${port}`),
    authenticate: async () => {},
  } as unknown as GeneratorIdentity["userClient"];
  try {
    return await run(client);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

describe("generator schema provisioning", () => {
  it("uses SP for schema/grants and OBO only for catalog preflight", async () => {
    const calls: string[] = [];
    let schema:
      Awaited<ReturnType<GeneratorIdentity["serviceClient"]["schemas"]["get"]>> | undefined;
    const serviceClient = {
      schemas: {
        get: async () => {
          calls.push("sp:schema:get");
          if (!schema) {
            throw Object.assign(new Error("does not exist"), { statusCode: 404 });
          }
          return schema;
        },
        create: async (
          request: Parameters<GeneratorIdentity["serviceClient"]["schemas"]["create"]>[0],
        ) => {
          calls.push("sp:schema:create");
          schema = { properties: request.properties };
          return schema;
        },
      },
      grants: {
        update: async (
          request: Parameters<GeneratorIdentity["serviceClient"]["grants"]["update"]>[0],
        ) => {
          calls.push("sp:grants:update");
          assert.deepEqual(request.changes, [
            {
              principal: "reggie@databricks.com",
              add: ["ALL_PRIVILEGES", "MANAGE"],
            },
          ]);
          return {};
        },
      },
    } as unknown as GeneratorIdentity["serviceClient"];
    const location = await withCatalogClient(
      "reggie_pierce_aws_catalog",
      () => calls.push("obo:catalog"),
      (userClient) =>
        provisionGeneratorSchemaWithIdentity(
          {
            catalog: "reggie_pierce_aws_catalog",
            request: { company: "Acme", purpose: "Support" },
          },
          {
            userClient,
            serviceClient,
            principal: "reggie@databricks.com",
            userId: "user-1",
          } satisfies GeneratorIdentity,
        ),
    );

    assert.equal(location.schema, "reggie_acme_support");
    assert.deepEqual(calls, [
      "obo:catalog",
      "sp:schema:get",
      "sp:schema:create",
      "sp:schema:get",
      "sp:grants:update",
    ]);
  });

  it("fails closed when a readable slug belongs to another request", async () => {
    const serviceClient = {
      schemas: {
        get: async () => ({
          properties: {
            "dbx_tools.generator.owner_digest": "different",
            "dbx_tools.generator.request_digest": "different",
          },
        }),
      },
      grants: {
        update: async () => {
          throw new Error("grant should not run");
        },
      },
    } as unknown as GeneratorIdentity["serviceClient"];

    await assert.rejects(
      withCatalogClient(
        "catalog",
        () => {},
        (userClient) =>
          provisionGeneratorSchemaWithIdentity(
            {
              catalog: "catalog",
              request: { company: "Acme", purpose: "Support" },
            },
            {
              userClient,
              serviceClient,
              principal: "reggie@databricks.com",
              userId: "user-1",
            },
          ),
      ),
      /different ownership markers/,
    );
  });
});
