import { beforeEach, describe, it, mock } from "bun:test";
import assert from "node:assert/strict";

import * as authModule from "@dbx-tools/auth";
import type { AuthClient } from "@dbx-tools/auth";
import * as modelModule from "@dbx-tools/model";
import type { ModelClient } from "@dbx-tools/model";
import type { ServingEndpointSummary } from "@dbx-tools/shared-model";
import { Model } from "@opencode/plugin";
import type { Plugin } from "@opencode/plugin";

type SelectWithAiDecideInput = Parameters<typeof modelModule.selectWithAiDecide>[0];

const createAuthClient = mock<typeof authModule.createAuthClient>();
const createModelClient = mock<typeof modelModule.createModelClient>();
const selectWithAiDecide = mock<typeof modelModule.selectWithAiDecide>();

mock.module("@dbx-tools/auth", () => ({
  ...authModule,
  createAuthClient,
}));
mock.module("@dbx-tools/model", () => ({
  ...modelModule,
  createModelClient,
  selectWithAiDecide,
}));

const { default: codePlugin } = await import("../src/plugin.ts");

type Hook = (event: never) => Promise<void>;

describe("native OpenCode plugin", () => {
  beforeEach(() => {
    createAuthClient.mockReset();
    createModelClient.mockReset();
    selectWithAiDecide.mockReset();
  });

  it("registers real models and selectors while bypassing AI Decide for real selections", async () => {
    const runtime = await setup();
    assert.deepEqual(
      runtime.registered.map(({ id }) => id),
      [
        "databricks-gpt-test",
        "databricks-claude-test",
        "auto",
        "prophet",
        "elite",
        "jackal",
        "grunt",
      ],
    );

    const event = resolveEvent("databricks-gpt-test");
    await runtime.hook("experimental.model.resolve")(event as never);

    assert.equal(event.model.id, "databricks-gpt-test");
    assert.equal(selectWithAiDecide.mock.calls.length, 0);
    await runtime.cleanup();
    assert.equal(runtime.close.mock.calls.length, 1);
  });

  it("passes common authentication options to auth without resolving them through the CLI", async () => {
    const runtime = await setup({});

    assert.deepEqual(createAuthClient.mock.calls[0]?.[0], {});
    await runtime.cleanup();
  });

  it("retains per-session affinity through tool loops and reroutes at a new user turn", async () => {
    const runtime = await setup();
    runtime.contexts.set("parent", [user("user-1", "Implement the migration.")]);
    runtime.contexts.set("child", [user("child-user-1", "Inspect the database owner.")]);

    const first = resolveEvent("auto", "parent");
    await runtime.hook("experimental.model.resolve")(first as never);
    assert.equal(first.model.id, "databricks-gpt-test");
    assert.equal(first.model.variant, "high");
    assert.equal(selectWithAiDecide.mock.calls.length, 1);

    const toolLoop = resolveEvent("auto", "parent");
    await runtime.hook("experimental.model.resolve")(toolLoop as never);
    assert.equal(toolLoop.model.id, "databricks-gpt-test");
    assert.equal(selectWithAiDecide.mock.calls.length, 1);

    runtime.contexts.set("parent", [
      user("user-1", "Implement the migration."),
      user("user-2", "Now add rollback coverage."),
    ]);
    const nextTurn = resolveEvent("auto", "parent");
    await runtime.hook("experimental.model.resolve")(nextTurn as never);
    assert.equal(selectWithAiDecide.mock.calls.length, 2);

    const child = resolveEvent("auto", "child");
    await runtime.hook("experimental.model.resolve")(child as never);
    assert.equal(selectWithAiDecide.mock.calls.length, 3);
    assert.deepEqual([...runtime.storage.keys()].sort(), [
      "dbx-tools.code/affinity/child",
      "dbx-tools.code/affinity/parent",
    ]);

    const firstCall = selectWithAiDecide.mock.calls[0]?.[0] as SelectWithAiDecideInput;
    assert.deepEqual(firstCall.context.routingMessages, [
      { role: "user", content: "Implement the migration." },
    ]);
    await runtime.cleanup();
  });

  it("uses cheap auxiliary models and keeps compaction independent from a Grunt affinity", async () => {
    const runtime = await setup();
    runtime.contexts.set("session", [user("user-1", "Routine edit.")]);

    const primary = resolveEvent("grunt");
    await runtime.hook("experimental.model.resolve")(primary as never);
    assert.equal(primary.model.id, "databricks-gpt-test");

    const title = resolveEvent("grunt", "session", "title");
    await runtime.hook("experimental.model.resolve")(title as never);
    assert.equal(title.model.id, "databricks-claude-test");

    const compaction = resolveEvent("grunt", "session", "compaction");
    await runtime.hook("experimental.model.resolve")(compaction as never);
    assert.equal(compaction.model.id, "databricks-gpt-test");
    assert.equal(selectWithAiDecide.mock.calls.length, 1);
    await runtime.cleanup();
  });

  it("refreshes auth at native request boundaries without replacing the request body", async () => {
    const runtime = await setup();
    const modelRequest: {
      sessionID: string;
      agent: string;
      kind: string;
      model: ReturnType<typeof modelRef>;
      baseURL?: string;
      headers: Record<string, string>;
    } = {
      sessionID: "session",
      agent: "build",
      kind: "primary",
      model: modelRef("databricks-gpt-test"),
      headers: {
        Authorization: "Bearer stale",
        "x-existing": "keep",
      },
    };
    await runtime.hook("model.request")(modelRequest as never);
    assert.equal(modelRequest.baseURL, "https://workspace.invalid/ai-gateway/mlflow/v1");
    assert.deepEqual(modelRequest.headers, {
      authorization: "Bearer fresh",
      "x-existing": "keep",
    });

    const body = '{"model":"system.ai.gpt-test","input":"unchanged"}';
    const request = new Request("https://workspace.invalid/ai-gateway/mlflow/v1/responses", {
      method: "POST",
      headers: {
        authorization: "Bearer stale",
        "content-type": "application/json",
      },
      body,
    });
    const httpEvent = {
      sessionID: "session",
      agent: "build",
      kind: "primary",
      model: modelRef("databricks-gpt-test"),
      request,
    };
    await runtime.hook("http.request")(httpEvent as never);
    assert.equal(httpEvent.request, request);
    assert.equal(request.headers.get("authorization"), "Bearer fresh");
    assert.equal(await request.text(), body);
    await runtime.cleanup();
  });

  it("fails closed if a virtual selector or unknown model reaches inference", async () => {
    const runtime = await setup();
    await assert.rejects(
      runtime.hook("model.request")({
        sessionID: "session",
        agent: "build",
        kind: "primary",
        model: modelRef("auto"),
        headers: {},
      } as never),
      /selector reached inference unresolved/,
    );
    await assert.rejects(
      runtime.hook("model.request")({
        sessionID: "session",
        agent: "build",
        kind: "primary",
        model: modelRef("unknown"),
        headers: {},
      } as never),
      /outside the current registry/,
    );
    await runtime.cleanup();
  });
});

async function setup(options: Plugin.Context["options"] = { profile: "test" }) {
  const endpoints = [
    endpoint("gpt", "OpenAI", "system.ai.gpt-test", {
      quality: 0.95,
      speed: 0.4,
      cost: 0.9,
    }),
    endpoint("claude", "Anthropic", "system.ai.claude-test", {
      quality: 0.7,
      speed: 0.9,
      cost: 0.1,
    }),
  ];
  const headers = mock(async () => ({ authorization: "Bearer fresh" }));
  const auth = {
    host: "https://workspace.invalid",
    headers,
  } as unknown as AuthClient;
  const close = mock(async () => {});
  const modelClient = {
    listModels: mock(async () => endpoints),
    close,
  } as unknown as ModelClient;
  createAuthClient.mockResolvedValue(auth);
  createModelClient.mockResolvedValue(modelClient);
  selectWithAiDecide.mockImplementation(async (input: SelectWithAiDecideInput) => {
    const candidate = input.candidates[0]!;
    return {
      endpoint: candidate.endpoint,
      route: candidate.route,
      reasoningEffort: "high",
      observation: {
        selectedModel: candidate.endpoint.name,
        objective: input.objective ?? "automatic",
        route: candidate.route.id,
        reasoningEffort: "high",
        preparationMs: 0.5,
        routerMs: 0.5,
        elapsedMs: 1,
      },
    };
  });

  const hooks = new Map<string, Hook>();
  const contexts = new Map<string, ReturnType<typeof user>[]>();
  const storage = new Map<string, unknown>();
  const registered: Array<Model.Info> = [];
  const context = {
    options,
    provider: {
      transform: async (
        transform: (editor: {
          get(id: string):
            | {
                provider: Record<string, unknown>;
                models: Map<string, Model.Info>;
              }
            | undefined;
          update(id: string, update: (provider: Record<string, unknown>) => void): void;
          models: { set(id: string, models: readonly Model.Info[]): void };
        }) => void,
      ) => {
        const provider: Record<string, unknown> = {};
        transform({
          get: (id) =>
            id === "databricks" ? { provider, models: new Map<string, Model.Info>() } : undefined,
          update: (_id, update) => update(provider),
          models: {
            set: (_id, models) => {
              registered.splice(0, registered.length, ...models);
            },
          },
        });
        const dispose = mock(async () => {});
        return { dispose };
      },
    },
    model: {
      transform: async (
        transform: (editor: {
          list(id: string): Model.Info[];
          update(providerID: string, modelID: string, update: (model: Model.Info) => void): void;
        }) => void,
      ) => {
        transform({
          list: () => registered,
          update: (_providerID, modelID, update) => {
            const model = registered.find(({ id }) => id === modelID);
            if (model) update(model);
          },
        });
        const dispose = mock(async () => {});
        return { dispose };
      },
    },
    session: {
      context: async ({ sessionID }: { sessionID: string }) => contexts.get(sessionID) ?? [],
      hook: async (name: string, hook: Hook) => {
        hooks.set(name, hook);
        const dispose = mock(async () => {});
        return { dispose };
      },
    },
    storage: {
      get: async (key: string) => storage.get(key),
      set: async (key: string, value: unknown) => {
        storage.set(key, value);
      },
    },
  } as unknown as Plugin.Context;
  const cleanup = await codePlugin.setup(context);
  if (!cleanup) throw new Error("Plugin did not return cleanup.");

  return {
    close,
    contexts,
    registered,
    storage,
    hook(name: string): Hook {
      const hook = hooks.get(name);
      if (!hook) throw new Error(`Missing ${name} hook.`);
      return hook;
    },
    cleanup,
  };
}

function resolveEvent(
  id: string,
  sessionID = "session",
  kind: "primary" | "compaction" | "title" | "generate" = "primary",
) {
  return {
    sessionID,
    agent: "build",
    kind,
    model: modelRef(id),
  };
}

function modelRef(id: string) {
  return {
    providerID: "databricks",
    id,
    variant: undefined as string | undefined,
  };
}

function user(id: string, text: string) {
  return {
    id,
    type: "user" as const,
    time: { created: 1 },
    text,
  };
}

function endpoint(
  family: string,
  publisher: string,
  modelServiceName: string,
  profile: NonNullable<ServingEndpointSummary["profile"]>,
): ServingEndpointSummary {
  return {
    name: `databricks-${family}-test`,
    family,
    modelServiceName,
    reasoningEfforts: family === "gpt" ? ["low", "high"] : [],
    profile,
    catalog: {
      id: `databricks-${family}-test`,
      name: `${family} test`,
      publisher,
      provider: "Databricks",
      description: `${family} fixture`,
      type: "chat",
      status: "active",
      aliases: [modelServiceName],
      modalities: { input: ["text"], output: ["text"] },
      capabilities: {
        tools: true,
        streaming: true,
        structured_output: true,
        reasoning: family === "gpt",
      },
      limits: { context: 128_000, input: 120_000, output: 16_384 },
      price: {},
    } as unknown as NonNullable<ServingEndpointSummary["catalog"]>,
  };
}
