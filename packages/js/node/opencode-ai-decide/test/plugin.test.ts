import { beforeEach, describe, it, mock } from "bun:test";
import assert from "node:assert/strict";

import * as authModule from "@dbx-tools/auth";
import * as modelModule from "@dbx-tools/model";
import { registerLiveDatabricksRoutingModels } from "@dbx-tools/opencode-model-provider/api";
import { Model, Provider } from "@opencode/plugin";
import type { Plugin } from "@opencode/plugin";

import { CODE_SELECTION_METADATA_KEY } from "../src/routing.ts";

const createAuthClient = mock<typeof authModule.createAuthClient>();
const selectWithAiDecide = mock<typeof modelModule.selectWithAiDecide>();

mock.module("@dbx-tools/auth", () => ({ ...authModule, createAuthClient }));
mock.module("@dbx-tools/model", () => ({ ...modelModule, selectWithAiDecide }));

const { default: plugin } = await import("../src/plugin.ts");
const location = {
  directory: "/workspace",
  project: { id: "project", directory: "/workspace", canonical: "/workspace" },
} as unknown as Plugin.Context["location"];

describe("OpenCode AI Decide plugin", () => {
  beforeEach(() => {
    createAuthClient.mockReset();
    selectWithAiDecide.mockReset();
  });

  it("routes selectors across registered profile providers and includes recent errors", async () => {
    createAuthClient.mockResolvedValue({} as never);
    selectWithAiDecide.mockImplementation(async (input) => ({
      endpoint: input.candidates[0]!.endpoint,
      route: input.candidates[0]!.route,
      observation: {
        selectedModel: input.candidates[0]!.endpoint.name,
        objective: input.objective ?? "automatic",
        route: input.candidates[0]!.route.id,
        preparationMs: 1,
        routerMs: 1,
      },
    }));
    const models = [
      realModel("databricks", "primary/databricks-gpt-test"),
      realModel("databricks", "secondary/databricks-claude-test"),
      realModel("databricks", "system.ai.gpt-6-2-sol"),
    ];
    const live = registerLiveDatabricksRoutingModels(location);
    live.replace(models.slice(0, 2).map(({ id }) => id));
    const hooks = new Map<string, (event: never) => Promise<void>>();
    const storage = new Map<string, unknown>();
    const updates: Array<Record<string, unknown>> = [];
    let messages = [user("u1", "Implement this.")];
    const context = {
      location,
      options: { profiles: ["PRIMARY", "SECONDARY"] },
      provider: {
        transform: async (transform: (editor: unknown) => void) => {
          transform(providerEditor(models));
          return registration();
        },
      },
      model: {
        list: async () => ({ data: models }),
      },
      session: {
        context: async () => messages,
        hook: async (name: string, hook: (event: never) => Promise<void>) => {
          hooks.set(name, hook);
          return registration();
        },
        update: async (input: Record<string, unknown>) => {
          updates.push(input);
        },
      },
      storage: {
        get: async (key: string) => storage.get(key),
        set: async (key: string, value: unknown) => void storage.set(key, value),
      },
    } as unknown as Plugin.Context;
    const cleanup = await plugin.setup(context);
    assert.deepEqual(
      models.slice(0, 5).map(({ id }) => id),
      ["auto", "prophet", "elite", "jackal", "grunt"],
    );

    const first = resolveEvent();
    await hooks.get("experimental.model.resolve")!(first as never);
    assert.equal(first.model.providerID, "databricks");
    assert.equal(first.model.id, "primary/databricks-gpt-test");
    assert.deepEqual(updates[0], {
      sessionID: "session",
      metadata: {
        [CODE_SELECTION_METADATA_KEY]: {
          kind: "ai-decide.model-selected",
          text: "AI Decide - Auto selected primary/databricks-gpt-test.",
          selector: {
            id: "auto",
            name: "AI Decide - Auto",
            objective: "automatic",
          },
          turn: "u1",
          model: {
            providerID: "databricks",
            id: "primary/databricks-gpt-test",
            name: "primary/databricks-gpt-test",
          },
          observation: {
            selectedModel: "databricks/primary/databricks-gpt-test",
            objective: "automatic",
            route: "databricks/primary/databricks-gpt-test",
            preparationMs: 1,
            routerMs: 1,
          },
        },
      },
    });
    assert.deepEqual(
      selectWithAiDecide.mock.calls[0]?.[0].candidates.map(({ endpoint, route }) => [
        endpoint.name,
        route.id,
      ]),
      [
        ["databricks/primary/databricks-gpt-test", "databricks/primary/databricks-gpt-test"],
        [
          "databricks/secondary/databricks-claude-test",
          "databricks/secondary/databricks-claude-test",
        ],
      ],
    );
    models.push(realModel("databricks", "primary/databricks-gpt-added"));
    live.replace([
      "primary/databricks-gpt-test",
      "secondary/databricks-claude-test",
      "primary/databricks-gpt-added",
    ]);
    models[6] = { ...models[6]!, enabled: false };
    messages = [user("u1", "Implement this."), user("u2", "Use the new model.")];
    await hooks.get("experimental.model.resolve")!(resolveEvent() as never);
    assert.equal(updates.length, 2);
    assert.deepEqual(
      selectWithAiDecide.mock.calls[1]?.[0].candidates.map(({ endpoint }) => endpoint.name),
      ["databricks/primary/databricks-gpt-test", "databricks/primary/databricks-gpt-added"],
    );

    await hooks.get("http.response")!({
      model: { providerID: "databricks", id: "primary/databricks-gpt-test" },
      response: new Response("limited", { status: 429 }),
    } as never);
    messages = [
      user("u1", "Implement this."),
      user("u2", "Use the new model."),
      user("u3", "Try again."),
    ];
    await hooks.get("experimental.model.resolve")!(resolveEvent() as never);
    assert.equal(updates.length, 3);
    assert.equal(
      selectWithAiDecide.mock.calls[2]?.[0].candidates[0]?.recentActivity?.httpStatusCounts["429"],
      1,
    );
    await cleanup?.();
    live.dispose();
  });
});

function realModel(providerID: string, id: string): Model.Info {
  return {
    ...Model.Info.default(Provider.ID.make(providerID), Model.ID.make(id)),
    providerID: Provider.ID.make(providerID),
    id: Model.ID.make(id),
    modelID: Model.ID.make(`system.ai.${id.replace("databricks-", "")}`),
    name: id,
    family: (id.includes("gpt") ? "gpt" : "claude") as Model.Family,
    enabled: true,
    status: "active",
    capabilities: { tools: true, input: ["text"], output: ["text"] },
    limit: { context: 128_000, output: 16_000 },
  };
}

function providerEditor(models: Model.Info[]) {
  return {
    get: (id: string) =>
      id === "databricks"
        ? { models: new Map(models.map((model) => [model.id, model])) }
        : undefined,
    models: {
      set: (_providerID: string, next: Model.Info[]) => models.splice(0, models.length, ...next),
    },
  };
}

function registration() {
  return { dispose: async () => {} };
}

function user(id: string, text: string) {
  return { id, type: "user" as const, time: { created: 1 }, text };
}

function resolveEvent() {
  return {
    sessionID: "session",
    kind: "primary" as const,
    model: {
      providerID: Provider.ID.make("databricks"),
      id: Model.ID.make("auto"),
      variant: undefined as Model.VariantID | undefined,
    },
  };
}
