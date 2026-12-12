import { beforeEach, describe, it, mock } from "bun:test";
import assert from "node:assert/strict";

import * as authModule from "@dbx-tools/auth";
import type { AuthClient } from "@dbx-tools/auth";
import * as modelModule from "@dbx-tools/model";
import type { ModelClient } from "@dbx-tools/model";
import type { ServingEndpointSummary } from "@dbx-tools/shared-model";
import { Model, Provider } from "@opencode/plugin";
import type { Plugin } from "@opencode/plugin";

const createAuthClient = mock<typeof authModule.createAuthClient>();
const createModelClient = mock<typeof modelModule.createModelClient>();
mock.module("@dbx-tools/auth", () => ({ ...authModule, createAuthClient }));
mock.module("@dbx-tools/model", () => ({ ...modelModule, createModelClient }));
const { default: plugin } = await import("../src/plugin.ts");

describe("Databricks OpenCode provider plugin", () => {
  beforeEach(() => {
    createAuthClient.mockReset();
    createModelClient.mockReset();
  });

  it("publishes profile-scoped models and authenticates the selected profile directly", async () => {
    const primary = auth("PRIMARY", "https://primary.invalid", "Bearer primary");
    const secondary = auth("SECONDARY", "https://secondary.invalid", "Bearer secondary");
    createAuthClient.mockImplementation(async ({ profile } = {}) =>
      profile === "SECONDARY" ? secondary : primary,
    );
    createModelClient.mockImplementation(async ({ authClient } = {}) =>
      modelClient((authClient as AuthClient).profile ?? "default"),
    );
    const hooks = new Map<string, (event: never) => Promise<void>>();
    const models: Model.Info[] = [];
    const context = {
      options: { profiles: ["PRIMARY", "SECONDARY"] },
      provider: {
        transform: async (transform: (editor: unknown) => void) => {
          transform(providerEditor(models));
          return registration();
        },
      },
      session: {
        hook: async (name: string, hook: (event: never) => Promise<void>) => {
          hooks.set(name, hook);
          return registration();
        },
      },
    } as unknown as Plugin.Context;
    const cleanup = await plugin.setup(context);

    assert.deepEqual(
      models.map(({ providerID, id }) => `${providerID}/${id}`),
      [
        "databricks/primary/databricks-gpt-primary",
        "databricks/secondary/databricks-gpt-secondary",
      ],
    );
    const ref = {
      providerID: Provider.ID.make("databricks"),
      id: Model.ID.make("secondary/databricks-gpt-secondary"),
    };
    const requestEvent = {
      model: ref,
      headers: { authorization: "stale" },
      baseURL: undefined as string | undefined,
    };
    await hooks.get("model.request")!(requestEvent as never);
    assert.equal(requestEvent.baseURL, "https://secondary.invalid/ai-gateway/mlflow/v1");
    assert.deepEqual(requestEvent.headers, { authorization: "Bearer secondary" });

    const request = new Request("https://secondary.invalid/ai-gateway/mlflow/v1/responses", {
      method: "POST",
      headers: { authorization: "stale", "content-type": "application/json" },
      body: JSON.stringify({ model: "system.ai.gpt-secondary" }),
    });
    await hooks.get("http.request")!({ model: ref, request } as never);
    assert.equal(request.headers.get("authorization"), "Bearer secondary");
    await cleanup?.();
  });
});

function auth(profile: string, host: string, authorization: string): AuthClient {
  return {
    profile,
    host,
    headers: async () => ({ authorization }),
  } as unknown as AuthClient;
}

function modelClient(profile: string): ModelClient {
  return {
    listModels: async () => [endpoint(profile.toLowerCase())],
    close: async () => {},
  } as unknown as ModelClient;
}

function endpoint(name: string): ServingEndpointSummary {
  return {
    name: `databricks-gpt-${name}`,
    displayName: `GPT ${name}`,
    family: "gpt",
    modelServiceName: `system.ai.gpt-${name}`,
    reasoningEfforts: ["low", "high"],
    catalog: {
      id: `databricks-gpt-${name}`,
      name: `GPT ${name}`,
      publisher: "OpenAI",
      provider: "Databricks",
      description: name,
      type: "chat",
      status: "active",
      aliases: [`system.ai.gpt-${name}`],
      modalities: { input: ["text"], output: ["text"] },
      capabilities: { tools: true, streaming: true, structured_output: true },
      limits: { context: 128_000, output: 16_000 },
      price: {},
      rankings: [],
    } as unknown as NonNullable<ServingEndpointSummary["catalog"]>,
  };
}

function providerEditor(models: Model.Info[]) {
  const provider = Provider.Info.empty(Provider.ID.make("databricks"));
  return {
    get: (id: string) =>
      id === "databricks" ? { provider, models: new Map<string, Model.Info>() } : undefined,
    update: (_id: string, update: (value: typeof provider) => void) => update(provider),
    models: {
      set: (_id: string, next: Model.Info[]) => models.splice(0, models.length, ...next),
    },
  };
}

function registration() {
  return { dispose: async () => {} };
}
