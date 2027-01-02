import { spyOn } from "bun:test";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CloudProvider } from "@dbx-tools/shared-core";
import { createModelCatalogClient } from "@dbx-tools/dbx-model-catalog";

import {
  expireModelServices,
  type ListModelServicesOptions,
  listModelServices,
  servingEndpointSummaries,
  type LegacyModelServingClient,
  modelServingClientOption,
  modelServices,
} from "../index.ts";
import { unityGatewayRoute } from "../src/policy.ts";

type Fetcher = NonNullable<ListModelServicesOptions["fetcher"]>;

const source = new URL("./fixtures/model-catalog/catalog.json", import.meta.url);

function gatewayClient(host: string) {
  return {
    async getHost() {
      return new URL(host);
    },
    async authenticate(headers: Headers) {
      headers.set("authorization", "Bearer token");
    },
  };
}

function listing(ids: readonly string[]): Fetcher {
  return async () => Response.json({ data: ids.map((id) => ({ id })) });
}

describe("Unity Gateway model-service inventory", () => {
  it("allows background callers a longer deadline without changing the default", async () => {
    const timeout = spyOn(AbortSignal, "timeout").mockImplementation(
      () => new AbortController().signal,
    );
    try {
      const fetcher = listing(["system.ai.gpt-test"]);
      await listModelServices(gatewayClient("https://default.example.com"), { fetcher });
      await listModelServices(gatewayClient("https://background.example.com"), {
        fetcher,
        timeoutMs: 45_000,
      });
      assert.deepEqual(timeout.mock.calls, [[15_000], [45_000]]);
    } finally {
      timeout.mockRestore();
    }
  });

  it("coalesces concurrent reads and serves the fresh inventory from cache", async () => {
    const client = gatewayClient("https://inventory-a.example.com");
    let calls = 0;
    const fetcher: Fetcher = async (...args) => {
      calls += 1;
      return listing(["system.ai.gpt-6-3-astra"])(...args);
    };

    const [first, second] = await Promise.all([
      listModelServices(client, { fetcher }),
      listModelServices(client, { fetcher }),
    ]);
    await listModelServices(client, { fetcher });
    assert.equal(calls, 1);
    assert.deepEqual([...first!], ["system.ai.gpt-6-3-astra"]);
    assert.deepEqual([...second!], ["system.ai.gpt-6-3-astra"]);
  });

  it("returns an expired inventory while one background request replaces it", async () => {
    const client = gatewayClient("https://inventory-refresh.example.com");
    await listModelServices(client, { fetcher: listing(["system.ai.gpt-6-2-astra"]) });
    const now = Date.now();
    const clock = spyOn(Date, "now").mockImplementation(() => now + 6 * 60_000);
    const started = Promise.withResolvers<void>();
    const released = Promise.withResolvers<Response>();
    try {
      const fetcher: Fetcher = () => {
        started.resolve();
        return released.promise;
      };
      const expired = await listModelServices(client, { fetcher });
      assert.deepEqual([...expired!], ["system.ai.gpt-6-2-astra"]);
      await started.promise;
      released.resolve(Response.json({ data: [{ id: "system.ai.gpt-6-3-astra" }] }));

      let current = expired;
      while (!current!.has("system.ai.gpt-6-3-astra")) {
        await new Promise((resolve) => setImmediate(resolve));
        current = await listModelServices(client, { fetcher });
      }
      assert.deepEqual([...current!], ["system.ai.gpt-6-3-astra"]);
    } finally {
      clock.mockRestore();
    }
  });

  it("does not share an inventory between clients on the same host", async () => {
    const host = "https://inventory-shared.example.com";
    const left = await listModelServices(gatewayClient(host), {
      fetcher: listing(["system.ai.gpt-6-3-astra"]),
    });
    const right = await listModelServices(gatewayClient(host), {
      fetcher: listing(["system.ai.gpt-6-2-astra"]),
    });
    assert.deepEqual([...left!], ["system.ai.gpt-6-3-astra"]);
    assert.deepEqual([...right!], ["system.ai.gpt-6-2-astra"]);
  });

  it("keeps serving the last good inventory when a forced refresh fails", async () => {
    const client = gatewayClient("https://inventory-b.example.com");
    await listModelServices(client, { fetcher: listing(["system.ai.gpt-6-3-astra"]) });
    const stale = await listModelServices(client, {
      refresh: true,
      fetcher: async () => new Response("no", { status: 503 }),
    });
    assert.deepEqual([...stale!], ["system.ai.gpt-6-3-astra"]);

    await expireModelServices(client);
    const expired = await listModelServices(client, {
      fetcher: async () => new Response("no", { status: 503 }),
    });
    assert.deepEqual([...expired!], ["system.ai.gpt-6-3-astra"]);

    const reloaded = await listModelServices(client, {
      refresh: true,
      fetcher: listing(["system.ai.gpt-6-2-astra"]),
    });
    assert.deepEqual([...reloaded!], ["system.ai.gpt-6-2-astra"]);
  });

  it("reports no inventory instead of throwing when none ever loaded", async () => {
    const client = gatewayClient("https://inventory-c.example.com");
    const listed = await listModelServices(client, {
      fetcher: async () => new Response("denied", { status: 403 }),
    });
    assert.equal(listed, undefined);
  });
});

describe("Unity Catalog image model-service listing", () => {
  const listImageModelServices = modelServices.listImageModelServices;
  const service = (id: string, destinations: unknown[] = []) => ({
    name: `model-services/system.ai.${id}`,
    config: { routing: { destinations } },
  });

  it("pages the full view, keeps destination identities and caches per client", async () => {
    const requests: URL[] = [];
    const fetcher: Fetcher = async (input) => {
      const url = new URL(input instanceof Request ? input.url : input.toString());
      requests.push(url);
      return url.searchParams.has("page_token")
        ? Response.json({ model_services: [service("plain")] })
        : Response.json({
            model_services: [
              service("edit", [
                { name: "edit-destination", pay_per_token_config: { model: "models/backing" } },
              ]),
            ],
            next_page_token: "next",
          });
    };
    const client = gatewayClient("https://images.example.com");

    const first = await listImageModelServices(client, { fetcher });
    await listImageModelServices(client, { fetcher });

    assert.deepEqual(first, [
      {
        modelId: "system.ai.edit",
        identities: ["model-services/system.ai.edit", "edit-destination", "models/backing"],
      },
      { modelId: "system.ai.plain", identities: ["model-services/system.ai.plain"] },
    ]);
    assert.equal(requests.length, 2);
    assert.equal(requests[0]!.pathname, "/api/2.1/unity-catalog/model-services");
    assert.equal(requests[0]!.searchParams.get("view"), "FULL");
    assert.equal(requests[0]!.searchParams.get("parent"), "schemas/system.ai");
  });

  it("stops at a repeated page token and reports no inventory on failure", async () => {
    let calls = 0;
    const listed = await listImageModelServices(gatewayClient("https://loop.example.com"), {
      fetcher: async () => {
        calls += 1;
        return Response.json({ model_services: [], next_page_token: "same" });
      },
    });
    assert.deepEqual(listed, []);
    assert.equal(calls, 2);
    assert.equal(
      await listImageModelServices(gatewayClient("https://denied.example.com"), {
        fetcher: async () => new Response("denied", { status: 403 }),
      }),
      undefined,
    );
  });
});

describe("gateway-only model summaries", () => {
  async function effectiveWithPublicModels(ids: readonly string[]) {
    const workspace: LegacyModelServingClient = {
      servingEndpoints: {
        async *list() {},
        async query() {
          return {};
        },
      },
    };
    await using catalog = await createModelCatalogClient(source, {
      modelServingClient: modelServingClientOption(workspace, "https://workspace.example.com"),
      workspaceCache: { persistent: false },
    });
    const effective = await catalog.effectiveCatalog();
    const template = effective.catalog.models["databricks-gpt-test"]!;
    return {
      ...effective,
      catalog: {
        ...effective.catalog,
        models: {
          ...effective.catalog.models,
          ...Object.fromEntries(
            ids.map((id) => [id, { ...structuredClone(template), name: `Model ${id}` }]),
          ),
        },
      },
    };
  }

  it("adds chat services that have no endpoint and marks them gateway-only", async () => {
    const effective = await effectiveWithPublicModels([
      "system.ai.gpt-6-3-astra",
      "system.ai.claude-fable-5-2",
    ]);
    const summaries = servingEndpointSummaries(
      effective,
      undefined,
      new Set([
        "system.ai.gpt-6-3-astra",
        "system.ai.claude-fable-5-2",
        "system.ai.unknown-model",
        "main.team.private-service",
      ]),
    );

    assert.deepEqual(
      summaries.map(({ name }) => name),
      ["databricks-claude-fable-5-2", "databricks-gpt-6-3-astra"],
    );
    const astra = summaries.find(({ name }) => name === "databricks-gpt-6-3-astra");
    assert.equal(astra?.unityGatewayOnly, true);
    assert.equal(astra?.modelServiceName, "system.ai.gpt-6-3-astra");
    assert.equal(astra?.family, "gpt");
    assert.equal(astra?.task, "llm/v1/chat");
  });

  it("takes families from the catalog and groups variants under their main family", async () => {
    const families = {
      "system.ai.claude-opus-9": "claude-opus",
      "system.ai.amazon-ergo-1-0": "ergo",
      "system.ai.gpt-oss-20b": "gpt-oss",
      "system.ai.gemma-3-12b": "gemma-3",
      // The catalog decides, even when the name suggests another family.
      "system.ai.claude-like-llama": "llama",
      "system.ai.gpt-without-family": undefined,
    };
    const effective = await effectiveWithPublicModels(Object.keys(families));
    for (const [id, family] of Object.entries(families)) {
      effective.catalog.models[id]!.family = family;
    }
    const expected = {
      "system.ai.claude-opus-9": "claude",
      "system.ai.amazon-ergo-1-0": "ergo",
      "system.ai.gpt-oss-20b": "gpt-oss",
      "system.ai.gemma-3-12b": "gemma",
      "system.ai.claude-like-llama": "llama",
      "system.ai.gpt-without-family": undefined,
    };
    const gatewayOnly = servingEndpointSummaries(
      effective,
      undefined,
      new Set(Object.keys(families)),
    );
    assert.deepEqual(
      Object.fromEntries(gatewayOnly.map(({ catalog, family }) => [catalog!.id, family])),
      expected,
    );

    const listed = (source: "foundation" | "custom") =>
      servingEndpointSummaries({
        ...effective,
        endpoints: Object.fromEntries(
          Object.keys(families).map((name) => [
            name,
            {
              name,
              kind: "serving_endpoint",
              source,
              identities: [],
              capabilities: {},
              fields: {},
            },
          ]),
        ),
      } as unknown as typeof effective);
    assert.deepEqual(
      Object.fromEntries(listed("foundation").map(({ name, family }) => [name, family])),
      expected,
    );
    assert.ok(listed("custom").every(({ family }) => family === undefined));
  });

  it("does not duplicate a service an endpoint already represents", async () => {
    const effective = await effectiveWithPublicModels(["system.ai.gpt-test"]);
    const withEndpoint = {
      ...effective,
      endpoints: {
        "databricks-gpt-test": {
          ...Object.values(effective.endpoints)[0],
          name: "databricks-gpt-test",
          identities: [{ kind: "model_service", value: "system.ai.gpt-test" }],
        },
      },
    } as unknown as typeof effective;
    const summaries = servingEndpointSummaries(
      withEndpoint,
      undefined,
      new Set(["system.ai.gpt-test"]),
    );
    assert.equal(summaries.filter(({ unityGatewayOnly }) => unityGatewayOnly).length, 0);
  });

  it("marks an endpoint gateway-only when its cloud publishes only a service name", async () => {
    const effective = await effectiveWithPublicModels([]);
    const withEndpoint = (required: boolean) => {
      const record = effective.catalog.models["databricks-gpt-test"]!;
      return {
        ...effective,
        catalog: {
          ...effective.catalog,
          models: {
            ...effective.catalog.models,
            "databricks-gpt-test": {
              ...record,
              availability: {
                ...record.availability,
                aws: {
                  status: "active",
                  serving_modes: ["pay_per_token"],
                  service_name: "system.ai.gpt-test",
                  ...(required ? {} : { endpoint_name: "databricks-gpt-test" }),
                },
              },
            },
          },
        },
        endpoints: {
          "databricks-gpt-test": {
            ...Object.values(effective.endpoints)[0],
            name: "databricks-gpt-test",
            identities: [{ kind: "foundation_model", value: "system.ai.databricks-gpt-test" }],
          },
        },
      } as unknown as typeof effective;
    };
    const summary = (required: boolean, cloud?: CloudProvider) =>
      servingEndpointSummaries(withEndpoint(required), undefined, undefined, cloud).find(
        ({ name }) => name === "databricks-gpt-test",
      );

    const required = summary(true, CloudProvider.Aws);
    assert.equal(required?.unityGatewayOnly, true);
    assert.equal(required?.modelServiceName, "system.ai.gpt-test");
    assert.equal(required?.unityGatewayApis, undefined);
    for (const result of [
      summary(false, CloudProvider.Aws),
      summary(true, CloudProvider.Azure),
      summary(true),
    ]) {
      assert.equal(result?.unityGatewayOnly, undefined);
      assert.equal(result?.modelServiceName, "system.ai.gpt-test");
    }
  });

  it("keeps a listed model service only when no serving endpoint reaches it", async () => {
    const effective = await effectiveWithPublicModels([
      "system.ai.gpt-test",
      "system.ai.only-service",
      "system.ai.claude-only",
    ]);
    const base = Object.values(effective.endpoints)[0];
    const listed = {
      ...effective,
      endpoints: {
        "databricks-gpt-test": {
          ...base,
          name: "databricks-gpt-test",
          kind: "serving_endpoint",
          identities: [{ kind: "model_service", value: "system.ai.gpt-test" }],
        },
        "system.ai.gpt-test": {
          ...base,
          name: "system.ai.gpt-test",
          kind: "model_service",
          identities: [{ kind: "model_service", value: "system.ai.gpt-test" }],
        },
        "system.ai.only-service": {
          ...base,
          name: "system.ai.only-service",
          kind: "model_service",
          identities: [{ kind: "model_service", value: "system.ai.only-service" }],
          api_types: ["mlflow/v1/chat/completions"],
        },
        "system.ai.claude-only": {
          ...base,
          name: "system.ai.claude-only",
          kind: "model_service",
          family: "claude",
          identities: [{ kind: "model_service", value: "system.ai.claude-only" }],
          api_types: ["mlflow/v1/chat/completions", "anthropic/v1/messages", "mlflow/v1/responses"],
        },
      },
    } as unknown as typeof effective;
    const summaries = servingEndpointSummaries(listed);
    assert.deepEqual(
      summaries.map((summary) => ({
        name: summary.name,
        unityGatewayOnly: summary.unityGatewayOnly,
        protocol: unityGatewayRoute(summary)?.protocol,
      })),
      [
        { name: "databricks-gpt-test", unityGatewayOnly: undefined, protocol: undefined },
        // A service without Unified Responses uses Chat Completions.
        { name: "system.ai.only-service", unityGatewayOnly: true, protocol: "chat" },
        // Claude uses its native Anthropic Messages API.
        { name: "system.ai.claude-only", unityGatewayOnly: true, protocol: "anthropic" },
      ],
    );
  });

  it("names a legacy-identity endpoint's service after the catalog's linked model service", async () => {
    const effective = await effectiveWithPublicModels(["system.ai.gpt-test"]);
    const base = Object.values(effective.endpoints)[0];
    const listed = {
      ...effective,
      endpoints: {
        "databricks-gpt-test": {
          ...base,
          name: "databricks-gpt-test",
          kind: "serving_endpoint",
          identities: [{ kind: "model_service", value: "system.ai.gpt_test_v1" }],
          match: { id: "system.ai.gpt-test" },
          model_service: { name: "system.ai.gpt-test", api_types: ["mlflow/v1/responses"] },
        },
        "system.ai.gpt-test": {
          ...base,
          name: "system.ai.gpt-test",
          kind: "model_service",
          identities: [{ kind: "model_service", value: "system.ai.gpt-test" }],
          match: { id: "system.ai.gpt-test" },
        },
      },
    } as unknown as typeof effective;
    assert.deepEqual(
      servingEndpointSummaries(listed).map(({ name, modelServiceName }) => ({
        name,
        modelServiceName,
      })),
      [{ name: "databricks-gpt-test", modelServiceName: "system.ai.gpt-test" }],
    );
  });

  it("names an endpoint's service as Unity Gateway lists it", async () => {
    const effective = await effectiveWithPublicModels(["system.ai.gpt-test"]);
    const withFoundationIdentity = {
      ...effective,
      endpoints: {
        "databricks-gpt-test": {
          ...Object.values(effective.endpoints)[0],
          name: "databricks-gpt-test",
          identities: [{ kind: "foundation_model", value: "system.ai.databricks-gpt-test" }],
        },
      },
    } as unknown as typeof effective;
    const summaries = servingEndpointSummaries(
      withFoundationIdentity,
      undefined,
      new Set(["system.ai.gpt-test"]),
    );
    assert.deepEqual(
      summaries.map(({ name, modelServiceName, unityGatewayOnly }) => ({
        name,
        modelServiceName,
        unityGatewayOnly,
      })),
      [
        {
          name: "databricks-gpt-test",
          modelServiceName: "system.ai.gpt-test",
          unityGatewayOnly: undefined,
        },
      ],
    );
  });
});
