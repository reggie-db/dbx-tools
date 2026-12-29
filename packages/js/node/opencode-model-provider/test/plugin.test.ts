import { beforeEach, describe, it, mock, spyOn } from "bun:test";
import assert from "node:assert/strict";

import * as authModule from "@dbx-tools/auth";
import type { AuthClient } from "@dbx-tools/auth";
import type { SelectionFeed } from "@dbx-tools/dbx-model-catalog/browser";
import * as modelModule from "@dbx-tools/model";
import type { ModelClient } from "@dbx-tools/model";
import * as sharedCore from "@dbx-tools/shared-core";
import type { ServingEndpointSummary } from "@dbx-tools/shared-model";
import { Model, Provider } from "@opencode/plugin";
import type { Plugin } from "@opencode/plugin";

const createAuthClient = mock<typeof authModule.createAuthClient>();
const createModelClient = mock<typeof modelModule.createModelClient>();
mock.module("@dbx-tools/auth", () => ({ ...authModule, createAuthClient }));
mock.module("@dbx-tools/model", () => ({ ...modelModule, createModelClient }));
const { default: plugin } = await import("../src/plugin.ts");
const { liveDatabricksRoutingCatalog, registerAiDecideReady } =
  await import("../src/live-models.ts");
const location = {
  directory: "/workspace",
  project: { id: "project", directory: "/workspace", canonical: "/workspace" },
} as unknown as Plugin.Context["location"];

describe("Databricks OpenCode provider plugin", () => {
  beforeEach(() => {
    createAuthClient.mockReset();
    createModelClient.mockReset();
  });

  for (const fail of [false, true]) {
    it(`holds early Databricks prompts until discovery ${fail ? "fails" : "publishes routes"} without blocking other providers`, async () => {
      const discovery = Promise.withResolvers<readonly ServingEndpointSummary[]>();
      const registered = Promise.withResolvers<void>();
      const hooks = new Map<string, (event: never) => Promise<void>>();
      const models: Model.Info[] = [];
      const failure = new Error("Discovery failed");
      createAuthClient.mockResolvedValue(auth("PRIMARY", "https://primary.invalid", "Bearer test"));
      createModelClient.mockResolvedValue({
        ...modelClient("primary"),
        listModels: () => discovery.promise,
      } as ModelClient);
      const setup = Promise.resolve(
        plugin.setup({
          location,
          options: { profiles: ["PRIMARY"] },
          provider: {
            transform: async (callback: Parameters<Plugin.Context["provider"]["transform"]>[0]) => {
              callback(providerEditor(models));
              return registration();
            },
          },
          session: {
            get: async ({ sessionID }: Parameters<Plugin.Context["session"]["get"]>[0]) => ({
              model: { providerID: sessionID },
            }),
            hook: async (name: string, hook: (event: never) => Promise<void>) => {
              hooks.set(name, hook as (event: never) => Promise<void>);
              if (name === "prompt") registered.resolve();
              return registration();
            },
          },
        } as unknown as Plugin.Context),
      );
      // Attach a rejection handler before releasing the failing setup.
      const result = setup.then(
        (cleanup) => ({ cleanup }),
        (error: unknown) => ({ error }),
      );
      await registered.promise;
      await hooks.get("prompt")!({ sessionID: "other-provider" } as never);
      let admitted = false;
      const prompt = hooks.get("prompt")!({ sessionID: "databricks" } as never).then(() => {
        admitted = true;
      });
      const promptResult = prompt.then(
        () => undefined,
        (error: unknown) => error,
      );
      await Promise.resolve();
      assert.equal(admitted, false);
      if (fail) discovery.reject(failure);
      else discovery.resolve([endpoint("primary")]);
      const settled = await result;
      if (fail) {
        assert.ok("error" in settled);
        assert.equal(settled.error, failure);
        assert.equal(await promptResult, failure);
        assert.equal(admitted, false);
      } else {
        assert.ok("cleanup" in settled);
        assert.equal(await promptResult, undefined);
        assert.equal(admitted, true);
        assert.equal(models[0]?.id, endpoint("primary").name);
        await settled.cleanup?.();
      }
    });
  }

  it("publishes profile-scoped models and authenticates the selected profile directly", async () => {
    const primary = auth("PRIMARY", "https://primary.invalid", "Bearer primary");
    const secondary = auth("SECONDARY", "https://secondary.invalid", "Bearer secondary");
    createAuthClient.mockImplementation(async ({ profile } = {}) =>
      profile === "SECONDARY" ? secondary : primary,
    );
    createModelClient.mockImplementation(async ({ authClient } = {}) => {
      const profile = ((authClient as AuthClient).profile ?? "default").toLowerCase();
      return modelClient(profile, [endpoint(profile), endpoint(`${profile}-no-patch`, false)]);
    });
    const hooks = new Map<string, (event: never) => Promise<void>>();
    const models: Model.Info[] = [];
    const context = {
      location,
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
        "databricks/primary/databricks-gpt-primary-no-patch",
        "databricks/secondary/databricks-gpt-secondary",
        "databricks/secondary/databricks-gpt-secondary-no-patch",
      ],
    );
    const live = liveDatabricksRoutingCatalog(location)!;
    assert.deepEqual(
      [...live.models.keys()],
      [
        "primary/databricks-gpt-primary",
        "primary/databricks-gpt-primary-no-patch",
        "secondary/databricks-gpt-secondary",
        "secondary/databricks-gpt-secondary-no-patch",
      ],
    );
    assert.equal(
      live.models.get("primary/databricks-gpt-primary")?.catalog?.id,
      "databricks-gpt-primary",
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

    const call = {
      type: "function_call",
      call_id: "call_1",
      name: "x".repeat(99),
      arguments: "{}",
    };
    const output = { type: "function_call_output", call_id: call.call_id, output: "OK" };
    const history = { model: "system.ai.gpt-secondary", input: [call, output] as const };
    const original = new Request(request.url, {
      method: "POST",
      headers: { authorization: "stale", "content-type": "application/json" },
      body: JSON.stringify(history),
    });
    const replay = { model: ref, request: original };
    await hooks.get("http.request")!(replay as never);
    assert.notEqual(replay.request, original);
    assert.equal(replay.request.headers.get("authorization"), "Bearer secondary");
    const body = (await replay.request.json()) as typeof history;
    assert.match(body.input[0].name, /^[\w-]{1,64}$/);
    assert.deepEqual(body, {
      model: "system.ai.gpt-secondary",
      input: [{ ...call, name: body.input[0].name }, output],
    });
    await cleanup?.();
    assert.equal(liveDatabricksRoutingCatalog(location), undefined);
  });

  for (const disposeEarly of [false, true]) {
    it(`publishes both profiles before a slow gateway and ${disposeEarly ? "ignores late results after disposal" : "reloads allowed additions"}`, async () => {
      let finish!: (models: ServingEndpointSummary[]) => void;
      const full = new Promise<ServingEndpointSummary[]>((resolve) => {
        finish = resolve;
      });
      let expire!: () => void;
      const grace = new Promise<void>((resolve) => {
        expire = resolve;
      });
      const sleep = sharedCore.sleep;
      const timer = spyOn(sharedCore, "sleep").mockImplementation((ms, signal) =>
        ms === 2_500 ? grace : sleep(ms, signal),
      );
      const models: Model.Info[] = [];
      const started: string[] = [];
      let publish!: () => void;
      const published = new Promise<void>((resolve) => {
        publish = resolve;
      });
      const transforms: Array<Parameters<Plugin.Context["provider"]["transform"]>[0]> = [];
      const reload = mock(async () => {
        for (const transform of transforms) transform(providerEditor(models));
        publish();
      });
      createAuthClient.mockImplementation(async ({ profile } = {}) =>
        auth(profile!, "https://workspace.invalid", "Bearer test"),
      );
      createModelClient.mockImplementation(async ({ authClient } = {}) => {
        const profile = authClient!.profile!.toLowerCase();
        return {
          ...modelClient(profile),
          listModels: async (_, options) => {
            assert.equal(options?.measureEmbeddingDimensions, false);
            if (options?.includeModelServices !== false) {
              assert.equal(options?.modelServiceTimeoutMs, 45_000);
              started.push(profile);
              if (profile === "primary") return full;
              expire();
            }
            return [endpoint(profile)];
          },
        };
      });
      const hooks = new Map<string, (event: never) => Promise<void>>();
      const ready = registerAiDecideReady(location);
      try {
        const cleanup = await plugin.setup({
          location,
          options: {
            profiles: ["PRIMARY", "SECONDARY"],
            includeSelectors: true,
            allowedModels: ["primary", "secondary", "late"].map((name) => endpoint(name).name),
          },
          provider: {
            reload,
            transform: async (callback: (typeof transforms)[number]) => {
              transforms.push(callback);
              callback(providerEditor(models));
              return registration();
            },
          },
          session: {
            get: async () => ({ model: { providerID: "databricks" } }),
            hook: async (name: string, hook: (event: never) => Promise<void>) => {
              hooks.set(name, hook);
              return registration();
            },
          },
        } as unknown as Plugin.Context);
        let admitted = false;
        const prompt = hooks.get("prompt")!({ sessionID: "early" } as never).then(() => {
          admitted = true;
        });
        const promptResult = prompt.then(
          () => undefined,
          (error: unknown) => error,
        );
        await Promise.resolve();
        assert.equal(admitted, false);
        assert.deepEqual(started, ["primary", "secondary"]);
        const ids = () => models.map(({ id }) => id);
        assert.deepEqual(ids(), [
          "auto",
          "frontier",
          "advanced",
          "primary/databricks-gpt-primary",
          "secondary/databricks-gpt-secondary",
        ]);
        if (disposeEarly) await cleanup?.();
        finish([
          endpoint("primary"),
          { ...endpoint("late"), unityGatewayOnly: true },
          { ...endpoint("blocked"), unityGatewayOnly: true },
        ]);
        if (disposeEarly) {
          await new Promise<void>((resolve) => setImmediate(resolve));
          assert.match(String(await promptResult), /discovery stopped before readiness/);
          assert.equal(admitted, false);
          assert.equal(reload.mock.calls.length, 0);
          assert.equal(liveDatabricksRoutingCatalog(location), undefined);
        } else {
          await published;
          assert.equal(await promptResult, undefined);
          assert.equal(admitted, true);
          assert.equal(reload.mock.calls.length, 1);
          assert.ok(ids().includes(Model.ID.make("primary/databricks-gpt-late")));
          assert.ok(!ids().some((id) => id.includes("blocked")));
          assert.equal(liveDatabricksRoutingCatalog(location)?.models.size, 3);
          await cleanup?.();
        }
      } finally {
        ready.dispose();
        timer.mockRestore();
      }
    });
  }

  it("classifies the allowed profile union once without promoting fallback capability", async () => {
    const measured = endpoint("measured");
    const unknown = endpoint("unknown");
    const catalog = selectionFeed();
    catalog.selection!.thresholds = [
      {
        tier: "frontier",
        dataset: "intelligence",
        sample_count: 1,
        values: { capability_level: 2 },
      },
      {
        tier: "advanced",
        dataset: "intelligence",
        sample_count: 1,
        values: { capability_level: 1 },
      },
    ];
    measured.catalog!.evidence = [
      {
        id: "score",
        source: "test",
        source_model: measured.name,
        sources: [],
        fetched_at: catalog.updated_at,
        dataset: "artificial-analysis",
        name: "intelligence_index",
        score: 80,
        metadata: { capability_revision: 1, capability_level: 2 },
      },
    ];
    unknown.catalog!.tiers = [
      { tier: "frontier", basis: "fallback", reason: "Sparse cohort", evidence: [] },
      { tier: "fast", basis: "stale", reason: "Old measurement", evidence: [] },
    ];
    catalog.models = { [measured.name]: measured.catalog!, [unknown.name]: unknown.catalog! };
    const cohorts: string[][] = [];
    const index = {
      catalog,
      resolve: (service: string) => ({
        record: { id: service.replace("system.ai.", "databricks-") },
      }),
      selection: (_: unknown, allowed: Map<string, string>) => {
        cohorts.push([...allowed.keys()].sort());
        return catalog;
      },
    };
    createAuthClient.mockImplementation(async ({ profile } = {}) =>
      auth(profile!, "https://workspace.invalid", "Bearer test"),
    );
    createModelClient.mockImplementation(
      async ({ authClient } = {}) =>
        ({
          listModels: async () =>
            (authClient as AuthClient).profile === "PRIMARY"
              ? [unknown, { ...endpoint("offline"), state: "NOT_READY" }, endpoint("denied")]
              : [measured, unknown],
          catalogIndex: async () => index,
          close: async () => {},
        }) as unknown as ModelClient,
    );
    const cleanup = await plugin.setup({
      location,
      options: {
        profiles: ["PRIMARY", "SECONDARY"],
        allowedModels: [measured.name, unknown.name, endpoint("offline").name],
      },
      provider: {
        transform: async (transform: (editor: unknown) => void) => {
          transform(providerEditor([]));
          return registration();
        },
      },
      session: { hook: async () => registration() },
    } as unknown as Plugin.Context);
    try {
      assert.deepEqual(cohorts, [[measured.name, unknown.name]]);
      const live = liveDatabricksRoutingCatalog(location)!;
      assert.equal(live.models.size, 3);
      for (const profile of ["primary", "secondary"]) {
        assert.deepEqual(
          live.models.get(`${profile}/${unknown.name}`)?.catalog?.tiers?.map((t) => t.tier),
          ["fast"],
        );
      }
      assert.deepEqual(
        live.models.get(`secondary/${measured.name}`)?.catalog?.tiers?.map((t) => t.tier),
        ["frontier", "advanced"],
      );
      assert.equal(live.models.has(`primary/${measured.name}`), false);
    } finally {
      await cleanup?.();
    }
  });

  it("hides models until AI Decide is ready, then publishes selectors and concrete models together", async () => {
    const primary = auth("PRIMARY", "https://primary.invalid", "Bearer primary");
    let discoveryStarted!: () => void;
    let finishDiscovery!: (models: readonly ServingEndpointSummary[]) => void;
    const started = new Promise<void>((resolve) => {
      discoveryStarted = resolve;
    });
    const discovered = new Promise<readonly ServingEndpointSummary[]>((resolve) => {
      finishDiscovery = resolve;
    });
    createAuthClient.mockResolvedValue(primary);
    createModelClient.mockResolvedValue({
      listModels: () => {
        discoveryStarted();
        return discovered;
      },
      catalogIndex: fixtureIndex,
      close: async () => {},
    } as unknown as ModelClient);

    const models: Model.Info[] = [];
    const hooks = new Map<string, (event: never) => Promise<void>>();
    let updates = 0;
    const transforms: Array<Parameters<Plugin.Context["provider"]["transform"]>[0]> = [];
    const setup = plugin.setup({
      location,
      options: { includeSelectors: true, profiles: ["PRIMARY"] },
      provider: {
        transform: async (transform: (editor: unknown) => void) => {
          updates += 1;
          transforms.push(transform as Parameters<Plugin.Context["provider"]["transform"]>[0]);
          transform(providerEditor(models));
          return registration();
        },
      },
      session: {
        get: async () => ({ model: { providerID: "databricks" } }),
        hook: async (name: string, hook: (event: never) => Promise<void>) => {
          hooks.set(name, hook);
          return registration();
        },
      },
    } as unknown as Plugin.Context);

    await started;
    assert.equal(updates, 1);
    assert.equal(models.length, 0);

    finishDiscovery([endpoint("primary")]);
    const cleanup = await setup;
    assert.equal(updates, 2);
    assert.equal(models.length, 0);
    let admitted = false;
    const prompt = hooks.get("prompt")!({ sessionID: "early" } as never).then(() => {
      admitted = true;
    });
    await Promise.resolve();
    assert.equal(admitted, false);

    const readiness = registerAiDecideReady(location);
    for (const transform of transforms) transform(providerEditor(models));
    assert.deepEqual(
      models.map(({ id }) => id),
      ["auto", "frontier", "advanced", "databricks-gpt-primary"],
    );
    await prompt;
    assert.equal(admitted, true);
    assert.equal(models[0]?.name, "AI Decide - Auto");
    assert.equal(models[1]?.name, "AI Decide - Frontier");
    assert.equal(models[2]?.name, "AI Decide - Advanced");
    readiness.dispose();
    await cleanup?.();
  });

  it("keeps configured models and their transport when a discovered model has the same ID", async () => {
    const original = {
      ...Model.Info.default(
        Provider.ID.make("databricks"),
        Model.ID.make("primary/databricks-gpt-primary"),
      ),
      name: "Configured primary",
      modelID: Model.ID.make("custom-primary"),
      package: "configured-driver",
    };
    const other = {
      ...Model.Info.default(Provider.ID.make("databricks"), Model.ID.make("configured-only")),
      name: "Configured only",
    };
    const current: Model.Info[] = [original, other];
    const provider = Provider.Info.empty(Provider.ID.make("databricks"));
    const hooks = new Map<string, (event: never) => Promise<void>>();
    createAuthClient.mockImplementation(async ({ profile } = {}) =>
      auth(profile ?? "", `https://${profile?.toLowerCase()}.invalid`, `Bearer ${profile}`),
    );
    createModelClient.mockImplementation(async ({ authClient } = {}) =>
      modelClient((authClient as AuthClient).profile ?? "default"),
    );
    const context = {
      location,
      options: { profiles: ["PRIMARY", "SECONDARY"] },
      provider: {
        transform: async (transform: (editor: unknown) => void) => {
          transform({
            get: () => ({ provider, models: new Map(current.map((model) => [model.id, model])) }),
            update: (_: string, mutate: (value: typeof provider) => void) => mutate(provider),
            models: {
              set: (_: string, next: Model.Info[]) => current.splice(0, current.length, ...next),
            },
          });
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
    assert.equal(provider.activation, "enabled");
    assert.equal(current[0], original);
    assert.equal(current[1], other);
    assert.deepEqual(
      current.map(({ id }) => id),
      ["primary/databricks-gpt-primary", "configured-only", "secondary/databricks-gpt-secondary"],
    );
    const event = {
      model: { providerID: Provider.ID.make("databricks"), id: original.id },
      headers: { authorization: "configured" },
      baseURL: "https://configured.invalid",
    };
    await hooks.get("model.request")!(event as never);
    assert.equal(event.headers.authorization, "configured");
    assert.equal(event.baseURL, "https://configured.invalid");
    await cleanup?.();
  });

  it("binds opted-in native aliases to one profile with fresh auth and Responses transport", async () => {
    let credential = "Bearer initial";
    const nativeAuth = {
      ...auth("SECONDARY", "https://secondary.invalid", credential),
      headers: async () => ({
        authorization: credential,
        "x-databricks-workspace-id": "secondary-workspace",
      }),
    };
    createAuthClient.mockImplementation(async ({ profile } = {}) =>
      profile === "SECONDARY"
        ? nativeAuth
        : auth("PRIMARY", "https://primary.invalid", "Bearer primary"),
    );
    const primaryEndpoints = [endpoint("shared"), endpoint("primary-only")];
    const secondaryEndpoints = [endpoint("shared")];
    createModelClient.mockImplementation(async ({ authClient } = {}) =>
      modelClient(
        authClient!.profile!,
        authClient!.profile === "PRIMARY" ? primaryEndpoints : secondaryEndpoints,
      ),
    );
    const standard = {
      ...Model.Info.default(Provider.ID.make("databricks"), Model.ID.make("system.ai.gpt-shared")),
      package: "@opencode/ai/providers/anthropic-compatible",
      capabilities: { tools: true, input: ["text"], output: ["text"], freeform: [] },
      modelID: Model.ID.make("databricks-gpt-shared"),
      body: { service_tier: "priority" },
      variants: [{ id: "low" as Model.VariantID, settings: { reasoningEffort: "low" } }],
      settings: { baseURL: "https://primary.invalid/wrong", apiKey: "stale" },
    } as Model.Info;
    const missing = {
      ...standard,
      id: Model.ID.make("system.ai.gpt-primary-only"),
      modelID: Model.ID.make("system.ai.gpt-primary-only"),
    };
    const disabled = {
      ...standard,
      id: Model.ID.make("system.ai.disabled"),
      modelID: Model.ID.make("system.ai.gpt-shared"),
      enabled: false,
    };
    const custom = { ...standard, id: Model.ID.make("my-custom-route") };
    const source: Model.Info[] = [standard, missing, disabled, custom];
    const models: Model.Info[] = [];
    const hooks = new Map<string, (event: never) => Promise<void>>();
    let refresh!: Parameters<Plugin.Context["provider"]["transform"]>[0];
    const cleanup = await plugin.setup({
      location,
      options: { profiles: ["PRIMARY", "SECONDARY"], nativeProfile: "SECONDARY" },
      provider: {
        transform: async (callback: typeof refresh) => {
          refresh = callback;
          callback(providerEditor(models, source));
          return registration();
        },
      },
      session: {
        hook: async (name: string, hook: (event: never) => Promise<void>) => {
          hooks.set(name, hook);
          return registration();
        },
      },
    } as unknown as Plugin.Context);
    try {
      const native = models.find(({ id }) => id === standard.id)!;
      assert.equal(native.modelID, "system.ai.gpt-shared");
      assert.equal(native.package, "@opencode/ai/providers/openai-compatible/responses");
      assert.equal(native.settings?.baseURL, "https://secondary.invalid/ai-gateway/mlflow/v1");
      assert.equal(native.body, standard.body);
      assert.equal(native.variants, standard.variants);
      assert.equal(models.find(({ id }) => id === missing.id)!.enabled, false);
      assert.equal(
        models.find(({ id }) => id === disabled.id),
        disabled,
      );
      assert.equal(models.find(({ id }) => id === custom.id)?.package, custom.package);
      const ref = { providerID: Provider.ID.make("databricks"), id: native.id };
      const event = {
        model: ref,
        baseURL: "https://primary.invalid/wrong",
        headers: { Authorization: "stale" } as Record<string, string>,
      };
      await hooks.get("model.request")!(event as never);
      assert.equal(event.baseURL, "https://secondary.invalid/ai-gateway/mlflow/v1");
      assert.deepEqual(event.headers, {
        authorization: "Bearer initial",
        "x-databricks-workspace-id": "secondary-workspace",
      });
      credential = "Bearer renewed";
      const request = new Request(`${event.baseURL}/responses`, {
        method: "POST",
        headers: { authorization: "stale", "content-type": "application/json" },
        body: JSON.stringify({ model: "system.ai.gpt-shared", input: [] }),
      });
      await hooks.get("http.request")!({ model: ref, request } as never);
      assert.equal(request.headers.get("authorization"), "Bearer renewed");
      assert.equal(request.headers.get("x-databricks-workspace-id"), "secondary-workspace");
      const unavailable = { ...event, model: { ...ref, id: missing.id } };
      await assert.rejects(
        hooks.get("model.request")!(unavailable as never),
        /unavailable in nativeProfile SECONDARY/,
      );
      await assert.rejects(
        hooks.get("http.request")!({ model: unavailable.model, request } as never),
        /unavailable in nativeProfile SECONDARY/,
      );
      const otherProvider = {
        ...event,
        model: { ...ref, providerID: Provider.ID.make("other") },
        headers: { authorization: "preserve" },
      };
      await hooks.get("model.request")!(otherProvider as never);
      assert.equal(otherProvider.headers.authorization, "preserve");
      source[0] = { ...standard, modelID: Model.ID.make("system.ai.unavailable") };
      refresh(providerEditor(models, source));
      assert.equal(models.find(({ id }) => id === native.id)!.enabled, false);
      await assert.rejects(
        hooks.get("model.request")!(event as never),
        /unavailable in nativeProfile SECONDARY/,
      );
      source[0] = standard;
      refresh(providerEditor(models, source));
      assert.equal(models.find(({ id }) => id === native.id)!.enabled, true);
      await hooks.get("model.request")!(event as never);
      assert.equal(event.headers.authorization, "Bearer renewed");
    } finally {
      await cleanup?.();
    }
  });

  it("derives native service aliases from catalog modelID on every registry refresh", async () => {
    createAuthClient.mockResolvedValue(
      auth("PRIMARY", "https://primary.invalid", "Bearer primary"),
    );
    createModelClient.mockResolvedValue(modelClient("primary"));
    const regular = {
      ...Model.Info.default(Provider.ID.make("databricks"), Model.ID.make("catalog-standard")),
      modelID: Model.ID.make("databricks-catalog-base"),
    };
    const quick = {
      ...regular,
      id: Model.ID.make("catalog-quick"),
      body: { service_tier: "priority", catalog_setting: true },
      variants: [{ id: "low" as Model.VariantID, settings: { reasoningEffort: "low" } }],
    };
    const direct = {
      ...regular,
      id: Model.ID.make("catalog-direct"),
      modelID: Model.ID.make("system.ai.catalog-direct-fast"),
    };
    const custom = {
      ...regular,
      id: Model.ID.make("custom"),
      modelID: Model.ID.make("custom-upstream"),
      package: "configured-driver",
    };
    const inventory: Model.Info[] = [regular, quick, direct, custom];
    const models: Model.Info[] = [];
    let refresh!: Parameters<Plugin.Context["provider"]["transform"]>[0];
    const hooks = new Map<string, (event: never) => Promise<void>>();
    const transform: Plugin.Context["provider"]["transform"] = async (callback) => {
      refresh = callback;
      callback(providerEditor(models, inventory));
      return registration();
    };
    const cleanup = await plugin.setup({
      location,
      options: { profiles: ["PRIMARY"] },
      provider: { transform },
      session: {
        hook: async (name: string, hook: (event: never) => Promise<void>) => {
          hooks.set(name, hook);
          return registration();
        },
      },
    } as unknown as Plugin.Context);

    const nativeEvent = {
      model: { providerID: direct.providerID, id: direct.id },
      baseURL: "https://configured.invalid",
      headers: { authorization: "configured" },
    };
    await hooks.get("model.request")!(nativeEvent as never);
    assert.equal(nativeEvent.baseURL, "https://configured.invalid");
    assert.equal(nativeEvent.headers.authorization, "configured");
    const nativeRequest = new Request("https://configured.invalid/responses", {
      method: "POST",
      headers: { authorization: "configured" },
    });
    await hooks.get("http.request")!({ model: nativeEvent.model, request: nativeRequest } as never);
    assert.equal(nativeRequest.headers.get("authorization"), "configured");
    assert.deepEqual(models[0], { ...regular, modelID: "system.ai.catalog-base" });
    assert.deepEqual(models[1], { ...quick, modelID: "system.ai.catalog-base" });
    assert.equal(models[1]!.body, quick.body);
    assert.equal(models[1]!.variants, quick.variants);
    assert.equal(models[2], direct);
    assert.equal(models[3], custom);
    assert.equal(quick.modelID, "databricks-catalog-base");

    inventory.splice(0, inventory.length, {
      ...regular,
      id: Model.ID.make("new-catalog-mode"),
      modelID: Model.ID.make("databricks-new-upstream"),
      body: { service_tier: "priority" },
    });
    refresh(providerEditor(models, inventory));
    assert.equal(models[0]!.id, "new-catalog-mode");
    assert.equal(models[0]!.modelID, "system.ai.new-upstream");
    assert.deepEqual(models[0]!.body, { service_tier: "priority" });
    assert.ok(!models.some(({ id }) => id === quick.id));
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

function modelClient(
  profile: string,
  endpoints: readonly ServingEndpointSummary[] = [endpoint(profile.toLowerCase())],
): ModelClient {
  return {
    listModels: async () => endpoints,
    catalogIndex: fixtureIndex,
    close: async () => {},
  } as unknown as ModelClient;
}

function endpoint(name: string, applyPatch = true): ServingEndpointSummary {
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
      capabilities: {
        tools: true,
        responses: true,
        streaming: true,
        structured_output: true,
        apply_patch: applyPatch,
      },
      limits: { context: 128_000, output: 16_000 },
      price: {},
      rankings: [],
      tiers: [
        {
          tier: "frontier",
          basis: "measured",
          reason: "Frontier fixture.",
          evidence: [],
        },
        {
          tier: "advanced",
          basis: "measured",
          reason: "Advanced fixture.",
          evidence: [],
        },
      ],
    } as unknown as NonNullable<ServingEndpointSummary["catalog"]>,
  };
}

async function fixtureIndex() {
  return {
    catalog: selectionFeed(),
    resolve: (id: string) => ({ record: { id } }),
    selection: (_: unknown, allowed: Map<string, string>) => ({
      ...selectionFeed(),
      models: Object.fromEntries([...allowed.keys()].map((id) => [id, endpoint(id).catalog])),
    }),
  };
}

function selectionFeed(): SelectionFeed {
  return {
    schema_version: 19,
    updated_at: "2026-12-15T00:00:00Z",
    selection: {
      policy_version: 2,
      evaluated_at: "2026-12-15T00:00:00Z",
      maximum_speed_age_days: 90,
      reference_input_tokens: 3_000,
      reference_output_tokens: 1_000,
      price_aggregation: "arithmetic_mean",
      cost_comparison_relative_tolerance: 1e-12,
      definitions: [
        {
          id: "frontier",
          kind: "objective",
          description: "Highest capability.",
          rule: "Top quality cohort.",
        },
        {
          id: "advanced",
          kind: "objective",
          description: "Strong general capability.",
          rule: "General quality cohort.",
        },
        {
          id: "fast",
          kind: "objective",
          description: "Quick responses.",
          rule: "Fast latency cohort.",
        },
      ],
      thresholds: [],
    },
    models: {},
  };
}

function providerEditor(
  models: Model.Info[],
  source: readonly Model.Info[] = [],
): Parameters<Parameters<Plugin.Context["provider"]["transform"]>[0]>[0] {
  const provider = Provider.Info.empty(Provider.ID.make("databricks"));
  return {
    list: () => [{ provider, models: new Map(source.map((model) => [model.id, model])) }],
    add: () => assert.fail("Unexpected provider addition"),
    remove: () => assert.fail("Unexpected provider removal"),
    get: (id: string) =>
      id === "databricks"
        ? { provider, models: new Map(source.map((model) => [model.id, model])) }
        : undefined,
    update: (_id, update) => update(provider as Parameters<typeof update>[0]),
    models: {
      set: (_id, next) => {
        models.splice(0, models.length, ...next);
      },
      update: () => assert.fail("Unexpected model update"),
      remove: () => assert.fail("Unexpected model removal"),
    },
  };
}

function registration() {
  return { dispose: async () => {} };
}
