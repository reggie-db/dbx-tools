import { beforeEach, describe, it, mock, spyOn } from "bun:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

import * as authModule from "@dbx-tools/auth";
import type { TierDefinition } from "@dbx-tools/dbx-model-catalog/browser";
import * as modelModule from "@dbx-tools/model";
import {
  aiDecideReady,
  codeSelectors,
  DATABRICKS_RESPONSES_DRIVER,
  registerLiveDatabricksRoutingCatalog,
  selectorModels,
} from "@dbx-tools/opencode-model-provider/api";
import type { ServingEndpointSummary } from "@dbx-tools/shared-model";
import { Model, Provider } from "@opencode/plugin";
import type { Plugin } from "@opencode/plugin";
import { Host } from "@opencode/plugin/host";

import { CodeAffinitySchema, CODE_SELECTION_METADATA_KEY } from "../src/routing.ts";

const actualSelectWithAiDecide = modelModule.selectWithAiDecide;
const createAuthClient = mock<typeof authModule.createAuthClient>();
const selectWithAiDecide = mock<typeof modelModule.selectWithAiDecide>();

mock.module("@dbx-tools/auth", () => ({ ...authModule, createAuthClient }));
mock.module("@dbx-tools/model", () => ({ ...modelModule, selectWithAiDecide }));

const entrypoints = Host.resolve({ directory: fileURLToPath(new URL("../", import.meta.url)) });
assert.ok(entrypoints.server);
const { default: plugin } = (await Host.load(
  entrypoints.server,
)) as typeof import("../src/plugin.ts");
const location = {
  directory: "/workspace",
  project: { id: "project", directory: "/workspace", canonical: "/workspace" },
} as unknown as Plugin.Context["location"];
const DEFINITIONS: TierDefinition[] = [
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
];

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
    const live = registerLiveDatabricksRoutingCatalog(location);
    live.replace({
      models: new Map(
        models
          .slice(0, 2)
          .map(({ id }, index) => [
            id,
            discoveredEndpoint(id, index === 0 ? "2026-09-29" : "2026-08-05"),
          ]),
      ),
      definitions: DEFINITIONS,
    });
    let messages = [user("u1", "Implement this.")];
    const { hooks, updates, synthetic, cleanup } = await setupPlugin(models, () => messages, {
      profiles: ["PRIMARY", "SECONDARY"],
      maxCandidates: 30,
    });
    assert.deepEqual(
      models.slice(0, 3).map(({ id }) => id),
      ["auto", "frontier", "advanced"],
    );

    const first = resolveEvent();
    await hooks.get("experimental.model.resolve")!(first as never);
    assert.equal(first.model.providerID, "databricks");
    assert.equal(first.model.id, "primary/databricks-gpt-test");
    const firstCandidate = selectWithAiDecide.mock.calls[0]![0].candidates[0]!;
    const selectionRecord = {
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
        selectedModel: "system.ai.gpt-test",
        objective: "automatic",
        route: firstCandidate.route.id,
        preparationMs: 1,
        routerMs: 1,
      },
    };
    assert.deepEqual(updates[0], {
      sessionID: "session",
      metadata: { [CODE_SELECTION_METADATA_KEY]: selectionRecord },
    });
    assert.deepEqual(synthetic, []);
    assert.deepEqual(
      selectWithAiDecide.mock.calls[0]?.[0].candidates.map(({ endpoint }) => endpoint.name),
      ["system.ai.gpt-test", "system.ai.claude-test"],
    );
    assert.ok(firstCandidate.route.id.startsWith(DATABRICKS_RESPONSES_DRIVER));
    assert.deepEqual(selectWithAiDecide.mock.calls[0]?.[0].modelTierDefinitions, DEFINITIONS);
    assert.equal(selectWithAiDecide.mock.calls[0]?.[0].maxCandidates, 30);
    assert.ok(models.some(({ id }) => id === "system.ai.gpt-6-2-sol"));
    assert.deepEqual(selectWithAiDecide.mock.calls[0]?.[0].candidates[0]?.endpoint.profile, {
      quality: 90,
      speed: 70,
      cost: 5,
    });
    assert.equal(
      selectWithAiDecide.mock.calls[0]?.[0].candidates[0]?.endpoint.catalog?.release_date,
      "2026-09-29",
    );
    models.push(realModel("databricks", "primary/databricks-gpt-added"));
    live.replace({
      models: new Map(
        [
          "primary/databricks-gpt-test",
          "secondary/databricks-claude-test",
          "primary/databricks-gpt-added",
        ].map((id) => [id, discoveredEndpoint(id, "2026-10-01")]),
      ),
      definitions: DEFINITIONS,
    });
    const secondaryIndex = models.findIndex(({ id }) => id === "secondary/databricks-claude-test");
    models[secondaryIndex] = { ...models[secondaryIndex]!, enabled: false };
    messages = [user("u1", "Implement this."), user("u2", "Use the new model.")];
    await hooks.get("experimental.model.resolve")!(resolveEvent() as never);
    assert.equal(updates.length, 2);
    assert.deepEqual(
      selectWithAiDecide.mock.calls[1]?.[0].candidates.map(({ endpoint }) => endpoint.name),
      ["system.ai.gpt-test", "system.ai.gpt-added"],
    );

    await hooks.get("http.response")!({
      model: { providerID: "databricks", id: "primary/databricks-gpt-test" },
      response: new Response("invalid request", { status: 400 }),
    } as never);
    messages = [
      user("u1", "Implement this."),
      user("u2", "Use the new model."),
      user("u3", "Try again."),
    ];
    await hooks.get("experimental.model.resolve")!(resolveEvent() as never);
    assert.equal(updates.length, 3);
    assert.equal(
      selectWithAiDecide.mock.calls[2]?.[0].candidates[0]?.recentActivity?.httpStatusCounts["400"],
      1,
    );
    const nativeIndex = models.findIndex(({ id }) => id === "primary/databricks-gpt-test");
    models[nativeIndex] = {
      ...models[nativeIndex]!,
      package: "configured/native-driver",
      settings: { transport: "websocket" },
    };
    messages = [user("u4", "Use the configured native transport.")];
    await hooks.get("experimental.model.resolve")!(resolveEvent() as never);
    assert.ok(
      selectWithAiDecide.mock.calls[3]?.[0].candidates[0]?.route.id.startsWith(
        "configured/native-driver:websocket#",
      ),
    );
    await cleanup?.();
    live.dispose();
  });

  it("keeps the provider's ready selector registry without publishing it again", async () => {
    createAuthClient.mockResolvedValue({} as never);
    const concrete = realModel("databricks", "databricks-gpt-test");
    const selectors = codeSelectors(DEFINITIONS);
    const models = [
      ...selectorModels(selectors, concrete, { context: 128_000, output: 16_000 }),
      concrete,
    ];
    const { cleanup, modelUpdates } = await setupPlugin(models, () => [
      user("u1", "Implement this."),
    ]);
    assert.equal(aiDecideReady(location), true);
    assert.equal(modelUpdates, 0);
    assert.deepEqual(
      models.slice(0, selectors.length).map(({ id }) => id),
      selectors.map(({ id }) => id),
    );
    await cleanup?.();
    assert.equal(aiDecideReady(location), false);
  });

  it("restricts a dynamic tier selector to live members of that catalog tier", async () => {
    createAuthClient.mockResolvedValue({} as never);
    let captured: modelModule.AiDecideRequest | undefined;
    selectWithAiDecide.mockImplementation((input) =>
      actualSelectWithAiDecide(input, {
        invoke: async (_client, request) => {
          captured = request;
          return {
            response: { answers: { selection: { type: "choice", choice: "choice_1" } } },
            metadata: { version: "2.0" },
          };
        },
      }),
    );
    const models = [
      realModel("databricks", "databricks-gpt-frontier"),
      realModel("databricks", "databricks-gpt-fast"),
    ];
    const live = registerLiveDatabricksRoutingCatalog(location);
    live.replace({
      models: new Map([
        [
          "databricks-gpt-frontier",
          discoveredEndpoint("databricks-gpt-frontier", "2026-10-01", ["frontier", "advanced"]),
        ],
        ["databricks-gpt-fast", discoveredEndpoint("databricks-gpt-fast", "2026-10-01", ["fast"])],
      ]),
      definitions: DEFINITIONS,
    });
    const { hooks, cleanup } = await setupPlugin(models, () => [user("u1", "Quick answer.")]);
    try {
      const event = resolveEvent("fast");
      await hooks.get("experimental.model.resolve")!(event as never);
      assert.equal(event.model.id, "databricks-gpt-fast");
      assert.deepEqual(
        selectWithAiDecide.mock.calls[0]?.[0].candidates.map(({ endpoint }) => endpoint.name),
        ["system.ai.gpt-fast"],
      );
      assert.equal(selectWithAiDecide.mock.calls[0]?.[0].objective, "fast");
      assert.deepEqual(selectWithAiDecide.mock.calls[0]?.[0].modelTierDefinitions, DEFINITIONS);
      assert.deepEqual(
        selectWithAiDecide.mock.calls[0]?.[0].guidanceCandidates?.map(
          ({ endpoint }) => endpoint.name,
        ),
        ["system.ai.gpt-fast", "system.ai.gpt-frontier"],
      );
      const state = captured?.state[0]?.type === "json" ? captured.state[0].data : undefined;
      assert.ok(state && !Array.isArray(state));
      assert.deepEqual(
        (state.model_tier_definitions as Array<{ id: string }>).map(({ id }) => id),
        ["frontier", "advanced", "fast"],
      );
      assert.deepEqual(
        (state.candidates as Array<{ id: string }>).map(({ id }) => id),
        ["system.ai.gpt-fast"],
      );
    } finally {
      await cleanup?.();
      live.dispose();
    }
  });

  it("distinguishes an empty compatible inventory from temporary cooldown exhaustion", async () => {
    createAuthClient.mockResolvedValue({} as never);
    const { hooks, cleanup } = await setupPlugin([], () => [user("u1", "Test.")]);
    try {
      await assert.rejects(
        hooks.get("experimental.model.resolve")!(resolveEvent() as never),
        /No compatible Databricks models are available/,
      );
    } finally {
      await cleanup?.();
    }
  });

  it("does not mark AI Decide ready when hook setup fails", async () => {
    createAuthClient.mockResolvedValue({} as never);
    await assert.rejects(
      Promise.resolve(
        plugin.setup({
          location,
          options: {},
          provider: {
            transform: async () => assert.fail("must not publish models before hooks are ready"),
          },
          session: {
            hook: async () => {
              throw new Error("hook setup failed");
            },
          },
        } as unknown as Plugin.Context),
      ),
      /hook setup failed/,
    );
    assert.equal(aiDecideReady(location), false);
  });

  it("fails over when Databricks reports a model-specific zero-rate-limit 403", async () => {
    createAuthClient.mockResolvedValue({} as never);
    selectFirstCandidate();
    const { hooks, cleanup } = await setupPlugin(
      [realModel("databricks", "primary/model-a"), realModel("databricks", "secondary/model-b")],
      () => [user("u1", "Test.")],
      { failureCooldownMs: 100 },
    );
    try {
      const first = resolveEvent();
      await hooks.get("experimental.model.resolve")!(first as never);
      assert.equal(first.model.id, "primary/model-a");
      const retry = {
        sessionID: first.sessionID,
        model: first.model,
        error: {
          type: "provider.auth",
          status: 403,
          message: "Endpoint system.ai.claude-haiku-5-5 has a rate limit set to 0.",
        },
        decision: { retry: false },
      };
      await hooks.get("retry")!(retry as never);
      assert.deepEqual(retry.decision, { retry: true, delay: 0 });
      const second = resolveEvent();
      await hooks.get("experimental.model.resolve")!(second as never);
      assert.equal(second.model.id, "secondary/model-b");
    } finally {
      await cleanup?.();
    }
  });

  it("skips failed models on the same turn, honors Retry-After, and stops on exhaustion", async () => {
    createAuthClient.mockResolvedValue({} as never);
    selectWithAiDecide.mockImplementation(async (input) => ({
      endpoint: input.candidates[0]!.endpoint,
      route: input.candidates[0]!.route,
      alternatives: input.candidates
        .slice(1)
        .map((candidate) => ({ ...candidate, probability: 0.3 })),
      observation: {
        selectedModel: input.candidates[0]!.endpoint.name,
        objective: input.objective ?? "automatic",
        route: input.candidates[0]!.route.id,
        preparationMs: 0,
        routerMs: 0,
      },
    }));
    const models = [
      realModel("databricks", "primary/model-a"),
      realModel("databricks", "secondary/model-a"),
      realModel("databricks", "primary/model-b"),
    ];
    let now = 10_000;
    const clock = spyOn(Date, "now").mockImplementation(() => now);
    const { hooks, cleanup, updates } = await setupPlugin(models, () => [user("u1", "Test.")], {
      failureCooldownMs: 100,
      retryWaitMs: 0,
    });
    try {
      for (const id of ["primary/model-a", "secondary/model-a", "primary/model-b"]) {
        const event = resolveEvent();
        await hooks.get("experimental.model.resolve")!(event as never);
        assert.equal(event.model.id, id);
        const retry = {
          sessionID: event.sessionID,
          model: event.model,
          error: {
            type: "provider.internal",
            status: 500,
            message: "Unavailable.",
            retryAfterMs: id === "primary/model-a" ? 500 : 5000,
          },
          attempt: 2,
          decision: { retry: true, delay: 3000 },
        };
        await hooks.get("retry")!(retry as never);
        assert.deepEqual(
          retry.decision,
          id === "primary/model-b" ? { retry: true, delay: 500 } : { retry: true, delay: 0 },
        );
      }
      assert.equal(updates.length, 3);
      assert.deepEqual(
        selectWithAiDecide.mock.calls.map(([input]) =>
          input.candidates.map(({ endpoint }) => endpoint.name),
        ),
        [["system.ai.model-a", "system.ai.model-b"]],
      );
      now += 500;
      const afterWait = resolveEvent();
      await hooks.get("experimental.model.resolve")!(afterWait as never);
      assert.equal(afterWait.model.id, "primary/model-a");
      const exhausted = {
        sessionID: afterWait.sessionID,
        model: afterWait.model,
        error: {
          type: "provider.internal",
          status: 500,
          message: "Unavailable.",
          retryAfterMs: 5000,
        },
        attempt: 5,
        decision: { retry: true, delay: 3000 },
      };
      await hooks.get("retry")!(exhausted as never);
      assert.deepEqual(exhausted.decision, { retry: false });
      const nextAttempt = resolveEvent();
      await hooks.get("experimental.model.resolve")!(nextAttempt as never);
      const httpRequest = {
        sessionID: nextAttempt.sessionID,
        agent: "build",
        kind: "primary",
        model: nextAttempt.model,
        request: new Request("https://workspace.example/api/2.0/serving-endpoints/responses", {
          method: "POST",
        }),
        response: undefined as Response | undefined,
      };
      await hooks.get("http.request")!(httpRequest as never);
      assert.equal(httpRequest.response?.status, 429);
      assert.equal(httpRequest.response?.headers.get("retry-after"), "5");
      assert.match(
        await httpRequest.response!.clone().text(),
        /All 3 compatible Databricks routes/,
      );
      await hooks.get("http.response")!({
        ...httpRequest,
        response: httpRequest.response!,
      } as never);
      const waitRetry = {
        sessionID: nextAttempt.sessionID,
        model: nextAttempt.model,
        error: {
          type: "provider.rate-limit",
          status: 429,
          message: "Databricks model routes are cooling down.",
        },
        attempt: 1,
        decision: { retry: false },
      };
      await hooks.get("retry")!(waitRetry as never);
      assert.deepEqual(waitRetry.decision, { retry: true, delay: 4500 });
      assert.equal(selectWithAiDecide.mock.calls.length, 1);
      // A successful explicit request restores that exact identity for a later turn.
      await hooks.get("http.response")!({
        model: { providerID: "databricks", id: "secondary/model-a" },
        response: new Response("ok"),
      } as never);
      const recovered = resolveEvent();
      await hooks.get("experimental.model.resolve")!(recovered as never);
      assert.equal(recovered.model.id, "secondary/model-a");
    } finally {
      await cleanup?.();
      clock.mockRestore();
    }
  });

  it("does not switch models after partial output, tool calls, or a new user turn", async () => {
    createAuthClient.mockResolvedValue({} as never);
    selectFirstCandidate();
    for (const content of [
      [{ type: "text", text: "Partial" }],
      [{ type: "reasoning", text: "Thinking" }],
      [{ type: "tool", id: "call", name: "write", state: { status: "running" } }],
      undefined,
    ]) {
      let messages: unknown[] = [user("u1", "Test.")];
      const { hooks, cleanup } = await setupPlugin(
        [realModel("databricks", "a"), realModel("databricks", "b")],
        () => messages,
      );
      try {
        const event = resolveEvent();
        await hooks.get("experimental.model.resolve")!(event as never);
        messages = content
          ? [...messages, { type: "assistant", id: "a1", content }]
          : [...messages, user("u2", "A new turn.")];
        const retry = {
          sessionID: event.sessionID,
          model: event.model,
          error: { type: "provider.transport", message: "Disconnected." },
          decision: { retry: true, delay: 5000 },
        };
        await hooks.get("retry")!(retry as never);
        assert.deepEqual(retry.decision, { retry: false });
      } finally {
        await cleanup?.();
      }
    }
  });

  it("leaves fixed models and nonavailability errors under native retry control", async () => {
    createAuthClient.mockResolvedValue({} as never);
    selectFirstCandidate();
    const { hooks, cleanup } = await setupPlugin(
      [realModel("databricks", "a"), realModel("databricks", "b")],
      () => [user("u1", "Test.")],
    );
    try {
      const event = resolveEvent();
      await hooks.get("experimental.model.resolve")!(event as never);
      for (const error of [
        { type: "provider.invalid-request", status: 400, message: "Invalid schema." },
        { type: "provider.auth", status: 401, message: "Sign in." },
        { type: "provider.auth", status: 403, message: "Unauthorized." },
        { type: "aborted", message: "Cancelled." },
      ]) {
        const decision = { retry: false };
        const retry = { sessionID: event.sessionID, model: event.model, error, decision };
        await hooks.get("retry")!(retry as never);
        assert.strictEqual(retry.decision, decision);
      }
      const fixed = { ...resolveEvent(), model: event.model };
      await hooks.get("experimental.model.resolve")!(fixed as never);
      const decision = { retry: true, delay: 2000 };
      const retry = {
        sessionID: fixed.sessionID,
        model: fixed.model,
        error: { type: "provider.internal", status: 500, message: "Unavailable." },
        decision,
      };
      await hooks.get("retry")!(retry as never);
      assert.strictEqual(retry.decision, decision);
      assert.equal(selectWithAiDecide.mock.calls.length, 1);
    } finally {
      await cleanup?.();
    }
  });

  it("falls back to the next highest choice probability when a model's profiles are exhausted, and re-selects when probabilities are missing", async () => {
    createAuthClient.mockResolvedValue({} as never);
    selectWithAiDecide.mockImplementation(async (input) => ({
      endpoint: input.candidates[0]!.endpoint,
      ...(input.candidates[0]!.endpoint.reasoningEfforts?.includes("high")
        ? { reasoningEffort: "high" as const }
        : {}),
      route: input.candidates[0]!.route,
      ...(selectWithAiDecide.mock.calls.length === 1
        ? {
            alternatives: [
              { ...input.candidates[2]!, probability: 0.7 },
              { ...input.candidates[1]!, probability: 0.2 },
            ],
          }
        : {}),
      observation: {
        selectedModel: input.candidates[0]!.endpoint.name,
        objective: "automatic",
        ...(input.candidates[0]!.endpoint.reasoningEfforts?.includes("high")
          ? { reasoningEffort: "high" as const }
          : {}),
        route: input.candidates[0]!.route.id,
        confidence: 0.9,
        preparationMs: 0,
        routerMs: 0,
      },
    }));
    const models = [
      {
        ...realModel("databricks", "primary/model-a"),
        variants: [{ id: Model.VariantID.make("high"), settings: {} }],
      },
      {
        ...realModel("databricks", "secondary/model-a"),
        variants: [{ id: Model.VariantID.make("high"), settings: {} }],
      },
      realModel("databricks", "primary/model-b"),
      realModel("databricks", "primary/model-c"),
    ];
    let messages = [user("u1", "Test.")];
    const { hooks, updates, cleanup } = await setupPlugin(models, () => messages, {
      failureCooldownMs: 100,
    });
    try {
      for (const expected of ["primary/model-a", "secondary/model-a", "primary/model-c"]) {
        const event = resolveEvent();
        await hooks.get("experimental.model.resolve")!(event as never);
        assert.equal(event.model.id, expected);
        assert.equal(event.model.variant, expected.endsWith("model-a") ? "high" : undefined);
        if (expected !== "primary/model-c") {
          await hooks.get("retry")!({
            sessionID: event.sessionID,
            model: event.model,
            error: { type: "provider.rate-limit", status: 429, message: "Rate limited." },
            decision: { retry: false },
          } as never);
        }
      }
      assert.equal(selectWithAiDecide.mock.calls.length, 1);
      assert.equal(
        (updates[0]?.metadata as Record<string, { observation: { confidence?: number } }>)[
          CODE_SELECTION_METADATA_KEY
        ]?.observation.confidence,
        0.9,
      );
      assert.equal(
        (updates[2]?.metadata as Record<string, { observation: { confidence?: number } }>)[
          CODE_SELECTION_METADATA_KEY
        ]?.observation.confidence,
        undefined,
      );

      messages = [user("u2", "No probabilities.")];
      const next = resolveEvent();
      await hooks.get("experimental.model.resolve")!(next as never);
      assert.equal(next.model.id, "primary/model-b");
      assert.equal(selectWithAiDecide.mock.calls[1]?.[0].context.currentModel, "system.ai.model-c");
      assert.equal(selectWithAiDecide.mock.calls[1]?.[0].context.currentReasoningEffort, undefined);
      await hooks.get("retry")!({
        sessionID: next.sessionID,
        model: next.model,
        error: { type: "provider.rate-limit", status: 429, message: "Rate limited." },
        decision: { retry: false },
      } as never);
      const rerun = resolveEvent();
      await hooks.get("experimental.model.resolve")!(rerun as never);
      assert.equal(rerun.model.id, "primary/model-c");
      assert.equal(selectWithAiDecide.mock.calls.length, 3);
    } finally {
      await cleanup?.();
    }
  });

  it("supplies current canonical model and effort and retains the healthy profile across turns", async () => {
    createAuthClient.mockResolvedValue({} as never);
    selectWithAiDecide.mockImplementation(async (input) => ({
      endpoint: input.candidates[0]!.endpoint,
      route: input.candidates[0]!.route,
      reasoningEffort: "high",
      observation: {
        selectedModel: input.candidates[0]!.endpoint.name,
        objective: "automatic",
        reasoningEffort: "high",
        route: input.candidates[0]!.route.id,
        preparationMs: 0,
        routerMs: 0,
      },
    }));
    const models = ["primary/a", "secondary/a"].map((id) => ({
      ...realModel("databricks", id),
      variants: [{ id: Model.VariantID.make("high"), settings: {} }],
    }));
    let messages = [user("u1", "Start.")];
    const { hooks, cleanup } = await setupPlugin(models, () => messages);
    try {
      const first = resolveEvent();
      await hooks.get("experimental.model.resolve")!(first as never);
      await hooks.get("http.response")!({
        model: first.model,
        response: new Response("ok"),
      } as never);
      messages = [user("u2", "Continue.")];
      const second = resolveEvent();
      await hooks.get("experimental.model.resolve")!(second as never);
      assert.equal(second.model.id, "primary/a");
      assert.equal(second.model.variant, "high");
      assert.equal(selectWithAiDecide.mock.calls[1]?.[0].context.currentModel, "system.ai.a");
      assert.equal(selectWithAiDecide.mock.calls[1]?.[0].context.currentReasoningEffort, "high");
    } finally {
      await cleanup?.();
    }
  });

  it("routes once per session so later turns and Paseo notifications reuse the model", async () => {
    createAuthClient.mockResolvedValue({} as never);
    selectFirstCandidate();
    const models = [realModel("databricks", "primary/a"), realModel("databricks", "primary/b")];
    let messages: unknown[] = [user("u1", "Plan the migration.")];
    const { hooks, updates, cleanup } = await setupPlugin(models, () => messages, {
      routingMode: "session",
    });
    try {
      const first = resolveEvent();
      await hooks.get("experimental.model.resolve")!(first as never);
      for (const text of [
        "Agent 596492ed (review this code) finished",
        "Agent 7a6c5524 (verify) finished",
        "go after the fixes",
      ]) {
        messages = [...messages, user(`u${messages.length + 1}`, text)];
        const next = resolveEvent();
        await hooks.get("experimental.model.resolve")!(next as never);
        assert.equal(next.model.id, first.model.id);
      }
      assert.equal(selectWithAiDecide.mock.calls.length, 1);
      assert.equal(updates.length, 1);
    } finally {
      await cleanup?.();
    }
  });

  it("reconsiders a changed selector while preserving session affinity otherwise", async () => {
    createAuthClient.mockResolvedValue({} as never);
    selectFirstCandidate();
    const models = [realModel("databricks", "cheap"), realModel("databricks", "top")];
    const live = registerLiveDatabricksRoutingCatalog(location);
    live.replace({
      models: new Map([
        ["cheap", discoveredEndpoint("cheap", "2026-10-01", ["economy"])],
        ["top", discoveredEndpoint("top", "2026-10-01", ["frontier", "advanced"])],
      ]),
      definitions: DEFINITIONS,
    });
    const { hooks, cleanup } = await setupPlugin(models, () => [user("u1", "Plan.")], {
      routingMode: "session",
    });
    try {
      await hooks.get("experimental.model.resolve")!(resolveEvent() as never);
      const changed = resolveEvent("frontier");
      await hooks.get("experimental.model.resolve")!(changed as never);
      assert.equal(changed.model.id, "top");
      assert.equal(selectWithAiDecide.mock.calls.length, 2);
      await hooks.get("experimental.model.resolve")!(resolveEvent("frontier") as never);
      assert.equal(selectWithAiDecide.mock.calls.length, 2);
    } finally {
      await cleanup?.();
      live.dispose();
    }
  });

  it("routes again on every turn only in explicit turn mode", async () => {
    createAuthClient.mockResolvedValue({} as never);
    selectFirstCandidate();
    const models = [realModel("databricks", "primary/a"), realModel("databricks", "primary/b")];
    let messages: unknown[] = [user("u1", "First.")];
    const { hooks, cleanup } = await setupPlugin(models, () => messages, { routingMode: "turn" });
    try {
      await hooks.get("experimental.model.resolve")!(resolveEvent() as never);
      messages = [user("u2", "Second.")];
      await hooks.get("experimental.model.resolve")!(resolveEvent() as never);
      assert.equal(selectWithAiDecide.mock.calls.length, 2);
    } finally {
      await cleanup?.();
    }
  });

  it("keeps an applied upgrade floor for later turns in session mode and allows one more upgrade", async () => {
    createAuthClient.mockResolvedValue({} as never);
    selectFirstCandidate();
    const models = [
      realModel("databricks", "primary/cheap"),
      realModel("databricks", "primary/strong"),
      realModel("databricks", "primary/top"),
    ];
    const live = registerLiveDatabricksRoutingCatalog(location);
    live.replace({
      models: new Map([
        ["primary/cheap", discoveredEndpoint("primary/cheap", "2026-10-01", ["economy"])],
        ["primary/strong", discoveredEndpoint("primary/strong", "2026-10-01", ["advanced"])],
        ["primary/top", discoveredEndpoint("primary/top", "2026-10-01", ["frontier", "advanced"])],
      ]),
      definitions: DEFINITIONS,
    });
    let messages: unknown[] = [user("u1", "Start.")];
    const { hooks, tools, cleanup } = await setupPlugin(models, () => messages, {
      routingMode: "session",
    });
    try {
      const first = resolveEvent();
      await hooks.get("experimental.model.resolve")!(first as never);
      assert.equal(first.model.id, "primary/cheap");
      messages.push({ type: "assistant", id: "a1", finish: "tool-calls", content: [] });
      await tools[0]!.execute({ reason: "Needs deeper work." }, {
        sessionID: "session",
        messageID: "a1",
      } as never);
      const upgraded = resolveEvent();
      await hooks.get("experimental.model.resolve")!(upgraded as never);
      assert.equal(upgraded.model.id, "primary/strong");
      messages = [
        user("u2", "Agent finished."),
        { type: "assistant", id: "a2", finish: "tool-calls", content: [] },
      ];
      const later = resolveEvent();
      await hooks.get("experimental.model.resolve")!(later as never);
      assert.equal(later.model.id, "primary/strong");
      assert.equal(selectWithAiDecide.mock.calls.length, 2);
      // A pending second upgrade cannot drop the previous session capability floor.
      messages[1] = { type: "assistant", id: "a2", content: [{ type: "text", text: "Working." }] };
      await tools[0]!.execute({ reason: "Still too hard." }, {
        sessionID: "session",
        messageID: "a2",
      } as never);
      const beforeBoundary = resolveEvent();
      await hooks.get("experimental.model.resolve")!(beforeBoundary as never);
      assert.equal(beforeBoundary.model.id, "primary/strong");
      assert.equal(selectWithAiDecide.mock.calls.length, 2);
      messages[1] = { type: "assistant", id: "a2", finish: "tool-calls", content: [] };
      const frontier = resolveEvent();
      await hooks.get("experimental.model.resolve")!(frontier as never);
      assert.equal(frontier.model.id, "primary/top");
    } finally {
      await cleanup?.();
      live.dispose();
    }
  });

  it("waits out a short upstream retry hint on the same model before failing over", async () => {
    createAuthClient.mockResolvedValue({} as never);
    selectFirstCandidate();
    const models = [realModel("databricks", "primary/a"), realModel("databricks", "secondary/a")];
    let now = 10_000;
    const clock = spyOn(Date, "now").mockImplementation(() => now);
    const { hooks, cleanup } = await setupPlugin(models, () => [user("u1", "Test.")], {
      routingMode: "session",
      retryWaitMs: 5_000,
    });
    try {
      const first = resolveEvent();
      await hooks.get("experimental.model.resolve")!(first as never);
      const retry = (retryAfterMs: number) => ({
        sessionID: "session",
        model: first.model,
        error: { type: "provider.rate-limit", status: 429, message: "Slow down.", retryAfterMs },
        decision: { retry: false } as { retry: boolean; delay?: number },
      });
      await hooks.get("http.response")!({
        model: first.model,
        response: new Response("limited", { status: 429, headers: { "retry-after": "2" } }),
      } as never);
      const short = retry(2_000);
      await hooks.get("retry")!(short as never);
      assert.deepEqual(short.decision, { retry: true, delay: 2_000 });
      now += 2_000;
      const resumed = resolveEvent();
      await hooks.get("experimental.model.resolve")!(resumed as never);
      assert.equal(resumed.model.id, first.model.id);
      const long = retry(60_000);
      await hooks.get("retry")!(long as never);
      assert.deepEqual(long.decision, { retry: true, delay: 0 });
      const failover = resolveEvent();
      await hooks.get("experimental.model.resolve")!(failover as never);
      assert.notEqual(failover.model.id, first.model.id);
    } finally {
      await cleanup?.();
      clock.mockRestore();
    }
  });

  for (const phase of ["before", "after"] as const) {
    it(`keeps the native delay when compaction is rate limited ${phase} primary dispatch`, async () => {
      createAuthClient.mockResolvedValue({} as never);
      selectFirstCandidate();
      const models = [realModel("databricks", "primary/a"), realModel("databricks", "secondary/b")];
      const { hooks, cleanup } = await setupPlugin(models, () => [user("u1", "Test.")]);
      try {
        const primary = { ...resolveEvent(), agent: "build" };
        await hooks.get("experimental.model.resolve")!(primary as never);
        if (phase === "after") await hooks.get("model.request")!(primary as never);
        // OpenCode compacts on the resolved model without another resolve hook.
        const compaction = { ...primary, kind: "compaction" };
        const fail = async (request: { kind: string }, attempt: number) => {
          await hooks.get("model.request")!(request as never);
          await hooks.get("http.response")!({
            ...request,
            response: new Response("limited", { status: 429 }),
          } as never);
          const retry = {
            sessionID: "session",
            agent: primary.agent,
            model: primary.model,
            attempt,
            error: {
              type: "provider.rate-limit",
              status: 429,
              message: "Limited",
              retryAfterMs: 60_000,
            },
            decision: { retry: true, delay: 60_000 },
          };
          await hooks.get("retry")!(retry as never);
          return retry.decision;
        };
        for (const attempt of [2, 3, 4, 5]) {
          assert.deepEqual(await fail(compaction, attempt), { retry: true, delay: 60_000 });
        }
        // A title failure on the same model must not be mistaken for the primary one.
        await hooks.get("http.response")!({
          ...primary,
          agent: "title",
          kind: "title",
          response: new Response("limited", { status: 429 }),
        } as never);
        // The primary request still fails over, with its retry budget untouched.
        assert.deepEqual(await fail(primary, 2), { retry: true, delay: 0 });
        const failover = { ...resolveEvent(), agent: primary.agent };
        await hooks.get("experimental.model.resolve")!(failover as never);
        assert.equal(failover.model.id, "secondary/b");
      } finally {
        await cleanup?.();
      }
    });
  }

  it("tries an untried model before revisiting a failed route whose cooldown elapsed", async () => {
    createAuthClient.mockResolvedValue({} as never);
    selectWithAiDecide.mockImplementation(async (input) => ({
      endpoint: input.candidates[0]!.endpoint,
      route: input.candidates[0]!.route,
      alternatives: input.candidates
        .slice(1)
        .map((candidate) => ({ ...candidate, probability: 0.1 })),
      observation: {
        selectedModel: input.candidates[0]!.endpoint.name,
        objective: "automatic",
        route: input.candidates[0]!.route.id,
        preparationMs: 0,
        routerMs: 0,
      },
    }));
    let now = 1000;
    const clock = spyOn(Date, "now").mockImplementation(() => now);
    const { hooks, cleanup } = await setupPlugin(
      ["a", "b", "c"].map((id) => realModel("databricks", id)),
      () => [user("u1", "Test")],
      { failureCooldownMs: 100 },
    );
    try {
      for (const id of ["a", "b", "c"]) {
        const event = resolveEvent();
        await hooks.get("experimental.model.resolve")!(event as never);
        assert.equal(event.model.id, id);
        if (id !== "c") {
          now += 101;
          await hooks.get("retry")!({
            sessionID: event.sessionID,
            model: event.model,
            error: { type: "provider.rate-limit", status: 429, message: "Limited" },
            decision: { retry: false },
          } as never);
        }
      }
      assert.equal(selectWithAiDecide.mock.calls.length, 1);
    } finally {
      await cleanup?.();
      clock.mockRestore();
    }
  });

  it("tries a compatible same-model effort across unequal variant menus before a different model", async () => {
    createAuthClient.mockResolvedValue({} as never);
    const high = { id: Model.VariantID.make("high"), settings: {} };
    selectWithAiDecide.mockImplementation(async (input) => ({
      endpoint: input.candidates[0]!.endpoint,
      reasoningEffort: "high",
      route: input.candidates[0]!.route,
      alternatives: [{ ...input.candidates[2]!, probability: 0.3 }],
      observation: {
        selectedModel: input.candidates[0]!.endpoint.name,
        objective: "automatic",
        route: input.candidates[0]!.route.id,
        preparationMs: 0,
        routerMs: 0,
      },
    }));
    const { hooks, cleanup } = await setupPlugin(
      [
        { ...realModel("databricks", "primary/a"), variants: [high] },
        {
          ...realModel("databricks", "secondary/a"),
          variants: [high, { id: Model.VariantID.make("low"), settings: {} }],
        },
        realModel("databricks", "b"),
      ],
      () => [user("u1", "Test")],
    );
    try {
      const first = resolveEvent();
      await hooks.get("experimental.model.resolve")!(first as never);
      await hooks.get("retry")!({
        sessionID: first.sessionID,
        model: first.model,
        error: { type: "provider.rate-limit", status: 429, message: "Limited" },
        decision: { retry: false },
      } as never);
      const second = resolveEvent();
      await hooks.get("experimental.model.resolve")!(second as never);
      assert.equal(second.model.id, "secondary/a");
      assert.equal(second.model.variant, "high");
      assert.equal(selectWithAiDecide.mock.calls.length, 1);
    } finally {
      await cleanup?.();
    }
  });

  it("does not collapse different native compatibility settings", async () => {
    createAuthClient.mockResolvedValue({} as never);
    selectFirstCandidate();
    const { hooks, cleanup } = await setupPlugin(
      [
        {
          ...realModel("databricks", "primary/a"),
          compatibility: { supportsPromptCacheKey: true },
        },
        {
          ...realModel("databricks", "secondary/a"),
          compatibility: { supportsPromptCacheKey: false },
        },
      ],
      () => [user("u1", "Test")],
    );
    try {
      await hooks.get("experimental.model.resolve")!(resolveEvent() as never);
      assert.equal(selectWithAiDecide.mock.calls[0]?.[0].candidates.length, 2);
    } finally {
      await cleanup?.();
    }
  });

  it("reuses a retained decision after a single-model cooldown wait", async () => {
    createAuthClient.mockResolvedValue({} as never);
    selectFirstCandidate();
    let now = 1000;
    const clock = spyOn(Date, "now").mockImplementation(() => now);
    const { hooks, cleanup } = await setupPlugin(
      [realModel("databricks", "a")],
      () => [user("u1", "Test")],
      { failureCooldownMs: 100 },
    );
    try {
      const first = resolveEvent();
      await hooks.get("experimental.model.resolve")!(first as never);
      await hooks.get("retry")!({
        sessionID: first.sessionID,
        model: first.model,
        error: { type: "provider.rate-limit", status: 429, message: "Limited" },
        decision: { retry: false },
      } as never);
      now += 100;
      await hooks.get("experimental.model.resolve")!(resolveEvent() as never);
      assert.equal(selectWithAiDecide.mock.calls.length, 1);
    } finally {
      await cleanup?.();
      clock.mockRestore();
    }
  });

  it("validates a replacement profile against the fresh registry before persisting it", async () => {
    createAuthClient.mockResolvedValue({} as never);
    const models = [realModel("databricks", "primary/a")];
    selectWithAiDecide.mockImplementation(async (input) => {
      const selection = {
        endpoint: input.candidates[0]!.endpoint,
        route: input.candidates[0]!.route,
        observation: {
          selectedModel: input.candidates[0]!.endpoint.name,
          objective: "automatic" as const,
          route: input.candidates[0]!.route.id,
          preparationMs: 0,
          routerMs: 0,
        },
      };
      models.splice(
        models.findIndex(({ id }) => id === "primary/a"),
        1,
        realModel("databricks", "secondary/a"),
      );
      return selection;
    });
    const { hooks, cleanup, updates } = await setupPlugin(models, () => [user("u1", "Test")]);
    try {
      const event = resolveEvent();
      await hooks.get("experimental.model.resolve")!(event as never);
      assert.equal(event.model.id, "secondary/a");
      assert.equal(updates.length, 1);
    } finally {
      await cleanup?.();
    }
  });

  it("invalidates same-turn affinity when its registered reasoning variant changes", async () => {
    createAuthClient.mockResolvedValue({} as never);
    const models = [
      {
        ...realModel("databricks", "a"),
        variants: [{ id: Model.VariantID.make("high"), settings: {} }],
      },
    ];
    selectWithAiDecide.mockImplementation(async (input) => ({
      endpoint: input.candidates[0]!.endpoint,
      route: input.candidates[0]!.route,
      ...(input.candidates[0]!.endpoint.reasoningEfforts?.includes("high")
        ? { reasoningEffort: "high" as const }
        : {}),
      observation: {
        selectedModel: input.candidates[0]!.endpoint.name,
        objective: "automatic",
        route: input.candidates[0]!.route.id,
        preparationMs: 0,
        routerMs: 0,
      },
    }));
    const { hooks, cleanup } = await setupPlugin(models, () => [user("u1", "Test")]);
    try {
      await hooks.get("experimental.model.resolve")!(resolveEvent() as never);
      models[models.findIndex(({ id }) => id === "a")]!.variants = [];
      const next = resolveEvent();
      await hooks.get("experimental.model.resolve")!(next as never);
      assert.equal(next.model.variant, undefined);
      assert.equal(selectWithAiDecide.mock.calls.length, 2);
    } finally {
      await cleanup?.();
    }
  });

  it("does not offer discovered reasoning efforts absent from the native registry", async () => {
    createAuthClient.mockResolvedValue({} as never);
    selectFirstCandidate();
    const live = registerLiveDatabricksRoutingCatalog(location);
    const endpoint = discoveredEndpoint("a", "2026-10-01");
    endpoint.reasoningEfforts = ["high"];
    live.replace({ models: new Map([["a", endpoint]]), definitions: DEFINITIONS });
    const { hooks, cleanup } = await setupPlugin([realModel("databricks", "a")], () => [
      user("u1", "Test"),
    ]);
    try {
      await hooks.get("experimental.model.resolve")!(resolveEvent() as never);
      assert.equal(
        selectWithAiDecide.mock.calls[0]?.[0].candidates[0]?.endpoint.reasoningEfforts,
        undefined,
      );
    } finally {
      await cleanup?.();
      live.dispose();
    }
  });

  it("keeps profile copies separate when their capabilities or reasoning variants differ", async () => {
    createAuthClient.mockResolvedValue({} as never);
    selectFirstCandidate();
    const { hooks, cleanup } = await setupPlugin(
      [
        realModel("databricks", "primary/model-a"),
        {
          ...realModel("databricks", "secondary/model-a"),
          variants: [{ id: Model.VariantID.make("high"), settings: {} }],
        },
      ],
      () => [user("u1", "Test.")],
    );
    try {
      await hooks.get("experimental.model.resolve")!(resolveEvent() as never);
      assert.equal(selectWithAiDecide.mock.calls[0]?.[0].candidates.length, 2);
    } finally {
      await cleanup?.();
    }
  });

  it("expires cooldowns on later turns without waiting or excluding another profile", async () => {
    createAuthClient.mockResolvedValue({} as never);
    selectFirstCandidate();
    let now = 10_000;
    const clock = spyOn(Date, "now").mockImplementation(() => now);
    let messages = [user("u1", "Test.")];
    const { hooks, cleanup } = await setupPlugin(
      [realModel("databricks", "primary/model"), realModel("databricks", "secondary/model")],
      () => messages,
      { failureCooldownMs: 100 },
    );
    try {
      const event = resolveEvent();
      await hooks.get("experimental.model.resolve")!(event as never);
      await hooks.get("retry")!({
        sessionID: event.sessionID,
        model: event.model,
        error: {
          type: "provider.internal",
          status: 503,
          message: "Unavailable.",
          retryAfterMs: 500,
        },
        decision: { retry: true, delay: 2000 },
      } as never);
      messages = [user("u2", "New turn.")];
      now += 499;
      const cooling = resolveEvent();
      await hooks.get("experimental.model.resolve")!(cooling as never);
      assert.equal(cooling.model.id, "secondary/model");
      messages = [user("u3", "Next turn.")];
      now += 1;
      const expired = resolveEvent();
      await hooks.get("experimental.model.resolve")!(expired as never);
      assert.equal(expired.model.id, "secondary/model");
      assert.equal(
        selectWithAiDecide.mock.calls.at(-1)?.[0].context.currentModel,
        "system.ai.model",
      );
    } finally {
      await cleanup?.();
      clock.mockRestore();
    }
  });

  for (const source of ["tool", "command"] as const) {
    for (const routingMode of ["turn", "step", "session"] as const) {
      it(`upgrades via ${source} once per turn in ${routingMode} mode without replaying partial output`, async () => {
        createAuthClient.mockResolvedValue({} as never);
        selectFirstCandidate();
        const models = [
          realModel("databricks", "primary/cheap"),
          realModel("databricks", "secondary/cheap"),
          realModel("databricks", "primary/strong"),
          realModel("databricks", "primary/stronger"),
        ];
        const live = registerLiveDatabricksRoutingCatalog(location);
        live.replace({
          models: new Map(
            models.map((model) => [
              model.id,
              discoveredEndpoint(
                model.id,
                "2026-10-01",
                model.id.endsWith("cheap") ? ["economy"] : ["frontier", "advanced"],
              ),
            ]),
          ),
          definitions: DEFINITIONS,
        });
        let messages: unknown[] = [user("u1", "Implement this task.")];
        const { hooks, tools, commands, updates, synthetic, cleanup } = await setupPlugin(
          models,
          () => messages,
          { routingMode },
        );
        const invoke = async () =>
          source === "tool"
            ? tools[0]!
                .execute({ reason: "The task needs a multi-step plan." }, {
                  sessionID: "session",
                  messageID: "a1",
                } as never)
                .then(() => undefined)
            : commands[0]!.execute({
                sessionID: "session",
                prompt: { text: "The task needs a multi-step plan." },
              } as never);
        try {
          const first = resolveEvent();
          await hooks.get("experimental.model.resolve")!(first as never);
          assert.equal(first.model.id, "primary/cheap");
          messages.push({
            type: "assistant",
            id: "a1",
            content: [{ type: "text", text: "I found more work." }],
          });
          const reservations = await Promise.allSettled([invoke(), invoke()]);
          assert.equal(reservations.filter((result) => result.status === "fulfilled").length, 1);
          assert.equal(reservations.filter((result) => result.status === "rejected").length, 1);
          const partial = resolveEvent();
          await hooks.get("experimental.model.resolve")!(partial as never);
          assert.equal(partial.model.id, "primary/cheap");
          messages[1] = {
            type: "assistant",
            id: "a1",
            finish: "tool-calls",
            content: [{ type: "text", text: "I found more work." }],
          };
          await hooks.get("experimental.model.resolve")!({
            ...resolveEvent(),
            kind: "compaction",
          } as never);
          messages = [
            {
              type: "compaction",
              id: "before-upgrade",
              status: "completed",
              reason: "auto",
              summary: "Continue the same implementation.",
            },
          ];
          const next = resolveEvent();
          await hooks.get("experimental.model.resolve")!(next as never);
          assert.equal(next.model.id, "primary/strong");
          const input = selectWithAiDecide.mock.calls.at(-1)![0];
          assert.deepEqual(
            input.candidates.map(({ endpoint }) => endpoint.name),
            ["system.ai.strong", "system.ai.stronger"],
          );
          const record = (
            updates.at(-1)!.metadata as Record<
              string,
              { upgrade: { reason: string; source: string; status: string } }
            >
          )[CODE_SELECTION_METADATA_KEY]!;
          assert.equal(record.upgrade.reason, "The task needs a multi-step plan.");
          assert.equal(record.upgrade.source, source);
          assert.equal(record.upgrade.status, "applied");
          assert.deepEqual(synthetic, []);
          await assert.rejects(invoke(), /already requested/);
          await hooks.get("experimental.idle")!({ sessionID: "session" } as never);
          const resumed = resolveEvent();
          await hooks.get("experimental.model.resolve")!(resumed as never);
          assert.equal(resumed.model.id, "primary/strong");
          await assert.rejects(invoke(), /already requested/);
          messages = [
            {
              type: "compaction",
              id: "compact1",
              status: "completed",
              reason: "auto",
              summary: "Continue the same implementation.",
            },
          ];
          const compacted = resolveEvent();
          await hooks.get("experimental.model.resolve")!(compacted as never);
          assert.equal(compacted.model.id, "primary/strong");
          await assert.rejects(invoke(), /already requested/);
          messages = [
            user("u2", "A new bounded change."),
            { type: "assistant", id: "a1", content: [] },
          ];
          await hooks.get("experimental.model.resolve")!(resolveEvent() as never);
          // Session mode keeps the Frontier upgrade, so no higher tier remains.
          if (routingMode === "session") await assert.rejects(invoke(), /highest capability tier/);
          else await invoke();
        } finally {
          await cleanup?.();
          live.dispose();
        }
      });
    }
  }

  it("binds queued upgrade requests to their originating turn", async () => {
    createAuthClient.mockResolvedValue({} as never);
    selectFirstCandidate();
    const models = [realModel("databricks", "cheap"), realModel("databricks", "strong")];
    const live = registerLiveDatabricksRoutingCatalog(location);
    live.replace({
      models: new Map(
        models.map((model) => [
          model.id,
          discoveredEndpoint(
            model.id,
            "2026-10-01",
            model.id === "cheap" ? ["economy"] : ["frontier", "advanced"],
          ),
        ]),
      ),
      definitions: DEFINITIONS,
    });
    let messages: unknown[] = [
      user("u1", "First task."),
      { type: "assistant", id: "a1", content: [] },
    ];
    let pause = false;
    let release!: () => void;
    let reached!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const blocked = new Promise<void>((resolve) => {
      reached = resolve;
    });
    const { hooks, commands, cleanup } = await setupPlugin(
      models,
      () => messages,
      {},
      (context) => {
        const list = context.model.list;
        spyOn(context.model, "list").mockImplementation(async () => {
          if (pause) {
            pause = false;
            reached();
            await gate;
          }
          return list();
        });
      },
    );
    const invoke = () =>
      commands[0]!.execute({
        sessionID: "session",
        prompt: { text: "Need deeper reasoning." },
      } as never);
    try {
      await hooks.get("experimental.model.resolve")!(resolveEvent() as never);
      pause = true;
      const first = invoke();
      const queued = invoke();
      const results = Promise.allSettled([first, queued]);
      await blocked;
      messages = [user("u2", "A different task."), { type: "assistant", id: "a2", content: [] }];
      await hooks.get("experimental.model.resolve")!(resolveEvent() as never);
      release();
      assert.deepEqual(
        (await results).map((result) => result.status),
        ["rejected", "rejected"],
      );
      await invoke();
    } finally {
      release();
      await cleanup?.();
      live.dispose();
    }
  });

  it("promotes the capability floor from the freshly validated profile catalog", async () => {
    createAuthClient.mockResolvedValue({} as never);
    const models = [
      realModel("databricks", "cheap"),
      realModel("databricks", "advanced"),
      realModel("databricks", "primary/frontier"),
    ];
    const frontier = discoveredEndpoint("frontier", "2026-10-01", ["frontier", "advanced"]);
    const cheap = discoveredEndpoint("cheap", "2026-10-01", ["economy"]);
    const advanced = discoveredEndpoint("advanced", "2026-10-01", ["advanced"]);
    const live = registerLiveDatabricksRoutingCatalog(location);
    live.replace({
      models: new Map([
        ["cheap", cheap],
        ["advanced", advanced],
        ["primary/frontier", frontier],
      ]),
      definitions: DEFINITIONS,
    });
    selectWithAiDecide.mockImplementation(async (input) => {
      const candidate =
        input.candidates.find(({ endpoint }) => endpoint.name === "system.ai.frontier") ??
        input.candidates[0]!;
      const choice = selectWithAiDecide.mock.calls.length === 1 ? input.candidates[0]! : candidate;
      if (selectWithAiDecide.mock.calls.length === 2) {
        models.splice(
          models.findIndex((model) => model.id === "primary/frontier"),
          1,
          realModel("databricks", "secondary/frontier"),
        );
        live.replace({
          models: new Map([
            ["cheap", cheap],
            ["advanced", advanced],
            ["secondary/frontier", frontier],
          ]),
          definitions: DEFINITIONS,
        });
      }
      return {
        ...choice,
        observation: {
          selectedModel: choice.endpoint.name,
          objective: input.objective ?? "automatic",
          route: choice.route.id,
          preparationMs: 0,
          routerMs: 0,
        },
      };
    });
    const messages = [
      user("u1", "Investigate."),
      { type: "assistant", id: "a1", finish: "tool-calls", content: [] },
    ];
    const { hooks, tools, updates, cleanup } = await setupPlugin(models, () => messages, {
      routingMode: "step",
    });
    try {
      await hooks.get("experimental.model.resolve")!(resolveEvent() as never);
      await tools[0]!.execute({ reason: "Requires deeper planning." }, {
        sessionID: "session",
        messageID: "a1",
      } as never);
      const event = resolveEvent();
      await hooks.get("experimental.model.resolve")!(event as never);
      assert.equal(event.model.id, "secondary/frontier");
      const record = (
        updates.at(-1)!.metadata as Record<string, { upgrade: { minimumLevel: number } }>
      )[CODE_SELECTION_METADATA_KEY]!;
      assert.equal(record.upgrade.minimumLevel, 2);
      const index = models.findIndex((model) => model.id === "secondary/frontier");
      models[index] = { ...models[index]!, enabled: false };
      await assert.rejects(
        hooks.get("experimental.model.resolve")!(resolveEvent() as never),
        /No compatible Databricks models/,
      );
    } finally {
      await cleanup?.();
      live.dispose();
    }
  });

  for (const status of [408, 429, 500, 503]) {
    it(`fails over the AI Decide profile on HTTP ${status} and reuses the working profile`, async () => {
      const firstClient = { profile: "FIRST" } as unknown as Awaited<
        ReturnType<typeof authModule.createAuthClient>
      >;
      const secondClient = { profile: "SECOND" } as unknown as Awaited<
        ReturnType<typeof authModule.createAuthClient>
      >;
      createAuthClient.mockResolvedValueOnce(firstClient).mockResolvedValueOnce(secondClient);
      selectFirstCandidate();
      const choose = selectWithAiDecide.getMockImplementation()!;
      selectWithAiDecide.mockImplementation(async (input) => {
        if (input.client === firstClient) {
          throw new modelModule.AiDecideError(
            status,
            "TEMPORARILY_UNAVAILABLE: Bad gateway error after multiple attempts.",
            true,
          );
        }
        return choose(input);
      });
      const models = [realModel("databricks", "first/model")];
      let messages = [user("u1", "Investigate.")];
      const { hooks, cleanup } = await setupPlugin(models, () => messages, {
        profiles: ["FIRST", "SECOND"],
      });
      try {
        await hooks.get("experimental.model.resolve")!(resolveEvent() as never);
        assert.equal(selectWithAiDecide.mock.calls[0]![0].client, firstClient);
        assert.equal(selectWithAiDecide.mock.calls[1]![0].client, secondClient);
        messages = [user("u2", "Continue.")];
        await hooks.get("experimental.model.resolve")!(resolveEvent() as never);
        assert.equal(selectWithAiDecide.mock.calls[2]![0].client, secondClient);
        assert.equal(createAuthClient.mock.calls.length, 2);
        assert.equal(createAuthClient.mock.calls[1]![0]!.profile, "SECOND");
      } finally {
        await cleanup?.();
      }
    });
  }

  it("recovers a reset while deciding the next step without replaying a completed tool", async () => {
    const first = { profile: "FIRST" } as authModule.AuthClient;
    const second = { profile: "SECOND" } as authModule.AuthClient;
    createAuthClient.mockResolvedValueOnce(first).mockResolvedValueOnce(second);
    const requests: modelModule.AiDecideRequest[] = [];
    selectWithAiDecide.mockImplementation((input) =>
      actualSelectWithAiDecide(input, {
        invoke: async (client, request) => {
          requests.push(request);
          if (client === first) {
            throw Object.assign(new TypeError("The socket connection was closed unexpectedly."), {
              code: "ECONNRESET",
            });
          }
          return {
            response: { answers: { selection: { type: "choice", choice: "choice_1" } } },
            metadata: { version: "2.0" },
          };
        },
      }),
    );
    const messages = [
      user("u1", "Return the marker."),
      {
        type: "assistant",
        id: "a1",
        finish: "tool-calls",
        content: [
          {
            type: "tool",
            name: "marker",
            state: { status: "completed", content: [{ type: "text", text: "done" }] },
          },
        ],
      },
    ];
    const original = structuredClone(messages);
    const { hooks, cleanup, updates, synthetic } = await setupPlugin(
      [realModel("databricks", "databricks-gpt-test")],
      () => messages,
      { profiles: ["FIRST", "SECOND"], routingMode: "step" },
    );
    try {
      const event = resolveEvent();
      await hooks.get("experimental.model.resolve")!(event as never);
      assert.equal(event.model.id, "databricks-gpt-test");
      assert.deepEqual(
        selectWithAiDecide.mock.calls.map(([input]) => input.client),
        [first, second],
      );
      assert.equal(requests.length, 2);
      assert.deepEqual(requests[0], requests[1]);
      assert.deepEqual(messages, original);
      assert.equal(updates.length, 1);
      assert.deepEqual(synthetic, []);
    } finally {
      await cleanup?.();
    }
  });

  it("bounds nested network failures to one attempt per distinct router profile", async () => {
    createAuthClient.mockResolvedValue({} as never);
    const failure = new TypeError("fetch failed", {
      cause: Object.assign(new Error("closed"), { code: "UND_ERR_SOCKET" }),
    });
    selectWithAiDecide.mockRejectedValue(failure);
    const { hooks, cleanup } = await setupPlugin(
      [realModel("databricks", "model")],
      () => [user("u1", "Implement.")],
      { profiles: ["FIRST", "SECOND", "FIRST"] },
    );
    try {
      await assert.rejects(
        hooks.get("experimental.model.resolve")!(resolveEvent() as never),
        (error) => error === failure,
      );
      assert.equal(selectWithAiDecide.mock.calls.length, 2);
    } finally {
      await cleanup?.();
    }
  });

  for (const failure of [
    ...[400, 401, 403].map(
      (status) => new modelModule.AiDecideError(status, `HTTP ${status}`, true),
    ),
    new TypeError("ECONNRESET: message without a network code"),
    ...["AuthError", "AbortError"].map((name) =>
      Object.assign(
        new Error("Stopped", { cause: Object.assign(new Error(), { code: "ECONNRESET" }) }),
        { name },
      ),
    ),
  ]) {
    it(`does not rotate router profiles on ${failure.name}: ${failure.message}`, async () => {
      createAuthClient.mockResolvedValue({} as never);
      selectWithAiDecide.mockRejectedValue(failure);
      const { hooks, cleanup } = await setupPlugin(
        [realModel("databricks", "first/model")],
        () => [user("u1", "Implement.")],
        { profiles: ["FIRST", "SECOND"] },
      );
      try {
        await assert.rejects(
          hooks.get("experimental.model.resolve")!(resolveEvent() as never),
          (error) => error === failure,
        );
        assert.equal(createAuthClient.mock.calls.length, 1);
        assert.equal(selectWithAiDecide.mock.calls.length, 1);
      } finally {
        await cleanup?.();
      }
    });
  }

  it("tries every configured profile once when the selector remains unavailable", async () => {
    createAuthClient.mockResolvedValue({} as never);
    selectWithAiDecide.mockRejectedValue(new modelModule.AiDecideError(503, "Unavailable", true));
    const { hooks, cleanup } = await setupPlugin(
      [realModel("databricks", "model")],
      () => [user("u1", "Implement.")],
      { profiles: ["FIRST", "SECOND", "THIRD", "FIRST"] },
    );
    try {
      await assert.rejects(
        hooks.get("experimental.model.resolve")!(resolveEvent() as never),
        /Unavailable/,
      );
      assert.deepEqual(
        createAuthClient.mock.calls.map(([options]) => options?.profile),
        ["FIRST", "SECOND", "THIRD"],
      );
      assert.equal(selectWithAiDecide.mock.calls.length, 3);
    } finally {
      await cleanup?.();
    }
  });

  it("offers the upgrade tool only below the highest live capability tier, including a new top tier", async () => {
    createAuthClient.mockResolvedValue({} as never);
    selectFirstCandidate();
    // Represents a future catalog version adding a tier ahead of Frontier.
    const apex = "apex" as TierDefinition["id"];
    const definitions: TierDefinition[] = [
      {
        id: apex,
        kind: "objective",
        description: "New highest tier.",
        rule: "Strongest measured cohort.",
      },
      ...DEFINITIONS,
    ];
    const models = [
      realModel("databricks", "advanced-model"),
      realModel("databricks", "frontier-model"),
      realModel("databricks", "apex-model"),
    ];
    const live = registerLiveDatabricksRoutingCatalog(location);
    live.replace({
      definitions,
      models: new Map(
        models.map((model) => {
          const endpoint = discoveredEndpoint(
            model.id,
            "2026-10-01",
            model.id === "advanced-model" ? ["advanced"] : ["frontier", "advanced"],
          );
          if (model.id === "apex-model") {
            endpoint.catalog!.tiers!.unshift({
              tier: apex,
              reason: "Highest measured cohort",
              evidence: [],
            });
          }
          return [model.id, endpoint];
        }),
      ),
    });
    const { hooks, tools, cleanup } = await setupPlugin(models, () => [
      user("u1", "Work."),
      { type: "assistant", id: "a1", finish: "tool-calls", content: [] },
    ]);
    const offered = async (id: string, sessionID = "session") => {
      const event = {
        sessionID,
        model: { providerID: "databricks", id },
        tools: { request_model_upgrade: { description: "Upgrade", input: {} } },
      };
      await hooks.get("context")!(event as never);
      return Object.hasOwn(event.tools, "request_model_upgrade");
    };
    try {
      await hooks.get("experimental.model.resolve")!(resolveEvent() as never);
      assert.equal(await offered("advanced-model"), true);
      // The tool belongs to the current routed primary, not an unrelated request.
      assert.equal(await offered("frontier-model"), false);
      assert.equal(await offered("apex-model"), false);
      assert.equal(await offered("advanced-model", "explicit-model-session"), false);
      await tools[0]!.execute({ reason: "Need a stronger tier" }, {
        sessionID: "session",
        messageID: "a1",
      } as never);
    } finally {
      await cleanup?.();
      live.dispose();
    }
  });

  it("rejects another upgrade when already on Frontier", async () => {
    createAuthClient.mockResolvedValue({} as never);
    selectFirstCandidate();
    const models = [
      realModel("databricks", "primary/frontier-a"),
      realModel("databricks", "secondary/frontier-a"),
      realModel("databricks", "primary/advanced"),
      realModel("databricks", "primary/frontier-b"),
    ];
    const live = registerLiveDatabricksRoutingCatalog(location);
    live.replace({
      models: new Map(
        models.map((model) => [
          model.id,
          discoveredEndpoint(
            model.id,
            "2026-10-01",
            model.id.endsWith("advanced") ? ["advanced"] : ["frontier", "advanced"],
          ),
        ]),
      ),
      definitions: DEFINITIONS,
    });
    const messages = [
      user("u1", "Plan the architecture."),
      { type: "assistant", id: "a1", finish: "tool-calls", content: [] },
    ];
    const { hooks, tools, cleanup } = await setupPlugin(models, () => messages);
    try {
      await hooks.get("experimental.model.resolve")!(resolveEvent("frontier") as never);
      await assert.rejects(
        tools[0]!.execute({ reason: "Need deeper reasoning." }, {
          sessionID: "session",
          messageID: "a1",
        } as never),
        /highest capability tier/,
      );
    } finally {
      await cleanup?.();
      live.dispose();
    }
  });
  for (const alternate of [false, true]) {
    it(`keeps tool schema rejection request-local with alternate=${alternate}`, async () => {
      createAuthClient.mockResolvedValue({} as never);
      selectFirstCandidate();
      const ids = ["primary/a", "secondary/a", ...(alternate ? ["primary/b"] : [])];
      const { hooks, cleanup, updates } = await setupPlugin(
        ids.map((id) => realModel("databricks", id)),
        () => [user("u1", "Test")],
      );
      try {
        const first = resolveEvent();
        await hooks.get("experimental.model.resolve")!(first as never);
        const retry = {
          ...first,
          error: {
            type: "provider.invalid-request",
            status: 400,
            message: "input_schema rejects anyOf at the top level",
          },
          decision: { retry: false },
        };
        await hooks.get("retry")!(retry as never);
        assert.deepEqual(retry.decision, alternate ? { retry: true, delay: 0 } : { retry: false });
        if (alternate) {
          const next = resolveEvent();
          await hooks.get("experimental.model.resolve")!(next as never);
          assert.equal(next.model.id, "primary/b");
          assert.deepEqual(
            selectWithAiDecide.mock.calls[1]![0].candidates.map((item) => item.endpoint.name),
            ["system.ai.b"],
          );
        } else {
          assert.match(JSON.stringify(updates.at(-1)), /schema-incompatible/);
        }
        const other = { ...resolveEvent(), sessionID: "other", response: undefined };
        await hooks.get("experimental.model.resolve")!(other as never);
        await hooks.get("http.request")!(other as never);
        assert.equal(other.model.id, "primary/a");
        assert.equal(other.response, undefined);
      } finally {
        await cleanup?.();
      }
    });
  }
  it("reports the safe retry time instead of scheduling an hour, including on synthetic pool recovery", async () => {
    createAuthClient.mockResolvedValue({} as never);
    selectFirstCandidate();
    const clock = spyOn(Date, "now").mockReturnValue(1000);
    const { hooks, updates, cleanup } = await setupPlugin([realModel("databricks", "a")], () => [
      user("u1", "Test"),
    ]);
    try {
      for (const sessionID of ["first", "second"]) {
        const event = { ...resolveEvent(), sessionID, response: undefined as Response | undefined };
        await hooks.get("experimental.model.resolve")!(event as never);
        await hooks.get("http.request")!(event as never);
        assert.equal(event.response?.status, sessionID === "second" ? 429 : undefined);
        const retry = {
          ...event,
          decision: { retry: true, delay: 3600000 },
          error: {
            type: "provider.rate-limit",
            message: "limited",
            status: 429,
            retryAfterMs: 3600000,
          },
        };
        await hooks.get("retry")!(retry as never);
        assert.deepEqual(retry.decision, { retry: false });
        assert.deepEqual(updates.at(-1)?.metadata, {
          "dbx-tools.ai-decide.recovery": { reason: "exhausted", retries: 0, retryAt: 3601000 },
        });
      }
      assert.equal(selectWithAiDecide.mock.calls.length, 1);
    } finally {
      clock.mockRestore();
      await cleanup?.();
    }
  });
  for (const options of [{ maxRetries: 0 }, { retryBudgetMs: 0 }, { maxRetries: 1 }]) {
    it(`bounds immediate retries independently of the native count: ${JSON.stringify(options)}`, async () => {
      createAuthClient.mockResolvedValue({} as never);
      selectFirstCandidate();
      const { hooks, cleanup } = await setupPlugin(
        ["first/a", "second/a", "third/a"].map((id) => realModel("databricks", id)),
        () => [user("u1", "Test")],
        options,
      );
      try {
        const allowed = options.maxRetries ?? 0;
        for (let index = 0; index <= allowed; index++) {
          const event = { ...resolveEvent(), agent: "build" };
          await hooks.get("experimental.model.resolve")!(event as never);
          const retry = {
            sessionID: event.sessionID,
            model: event.model,
            agent: event.agent,
            attempt: 1,
            error: { type: "provider.internal", status: 503, message: "Unavailable" },
            decision: { retry: true, delay: 100 },
          };
          await hooks.get("retry")!(retry as never);
          assert.deepEqual(
            retry.decision,
            index < allowed ? { retry: true, delay: 0 } : { retry: false },
          );
        }
        assert.equal(selectWithAiDecide.mock.calls.length, 1);
      } finally {
        await cleanup?.();
      }
    });
  }

  it("honors a header-only HTTP date and counts elapsed time across short retries", async () => {
    createAuthClient.mockResolvedValue({} as never);
    selectFirstCandidate();
    let now = 10_000;
    const clock = spyOn(Date, "now").mockImplementation(() => now);
    const { hooks, cleanup, updates } = await setupPlugin(
      [realModel("databricks", "a")],
      () => [user("u1", "Test")],
      { retryBudgetMs: 3000, failureCooldownMs: 100 },
    );
    try {
      for (const attempt of [1, 2]) {
        const event = resolveEvent();
        await hooks.get("experimental.model.resolve")!(event as never);
        await hooks.get("http.response")!({
          ...event,
          response: new Response(null, {
            status: 429,
            headers: { "retry-after": new Date(now + 2000).toUTCString() },
          }),
        } as never);
        const retry = {
          ...event,
          attempt,
          error: { type: "provider.rate-limit", status: 429, message: "Limited" },
          decision: { retry: true },
        };
        await hooks.get("retry")!(retry as never);
        assert.deepEqual(
          retry.decision,
          attempt === 1 ? { retry: true, delay: 2000 } : { retry: false },
        );
        now += 2000;
      }
      assert.deepEqual(updates.at(-1)?.metadata, {
        "dbx-tools.ai-decide.recovery": { reason: "exhausted", retries: 1, retryAt: 14000 },
      });
      assert.equal(selectWithAiDecide.mock.calls.length, 1);
    } finally {
      clock.mockRestore();
      await cleanup?.();
    }
  });

  it("does not fall back to a text-only route for an image attachment", async () => {
    createAuthClient.mockResolvedValue({} as never);
    selectFirstCandidate();
    const image = realModel("databricks", "vision");
    const { hooks, cleanup } = await setupPlugin(
      [
        realModel("databricks", "text"),
        { ...image, capabilities: { ...image.capabilities, input: ["text", "image"] } },
      ],
      () => [{ ...user("u1", "Describe"), files: [{ mime: "image/png" }] }],
    );
    try {
      const event = resolveEvent();
      await hooks.get("experimental.model.resolve")!(event as never);
      assert.equal(event.model.id, "vision");
      const retry = {
        ...event,
        error: { type: "provider.internal", status: 503, message: "Unavailable" },
        decision: { retry: true },
      };
      await hooks.get("retry")!(retry as never);
      assert.deepEqual(retry.decision, { retry: false });
    } finally {
      await cleanup?.();
    }
  });

  it("replays completed steps and overlapping profiles without turning evidence differences into votes", async () => {
    createAuthClient.mockResolvedValue({} as never);
    selectFirstCandidate();
    const models = ["primary/a", "secondary/a", "primary/b"].map((id) =>
      realModel("databricks", id),
    );
    const live = registerLiveDatabricksRoutingCatalog(location);
    const endpoints = new Map(
      models.map(({ id }, i) => [String(id), discoveredEndpoint(id, `2026-10-0${i + 1}`)]),
    );
    live.replace({ models: endpoints, definitions: DEFINITIONS });
    const messages: unknown[] = [user("u1", "Debug across two packages")];
    const { hooks, cleanup } = await setupPlugin(models, () => messages, {
      routingMode: "step",
      maxRetries: 1,
    });
    try {
      const first = resolveEvent();
      await hooks.get("experimental.model.resolve")!(first as never);
      assert.equal(selectWithAiDecide.mock.calls[0]![0].candidates.length, 2);
      const retry = {
        ...first,
        error: { type: "provider.internal", status: 503, message: "Unavailable" },
        decision: { retry: false },
      };
      await hooks.get("retry")!(retry as never);
      assert.deepEqual(retry.decision, { retry: true, delay: 0 });
      const next = resolveEvent();
      await hooks.get("experimental.model.resolve")!(next as never);
      assert.equal(next.model.id, "secondary/a");
      assert.equal(selectWithAiDecide.mock.calls.length, 1);
      messages.push({
        type: "assistant",
        id: "a1",
        finish: "tool-calls",
        content: [
          {
            type: "tool",
            name: "inspect",
            state: { status: "completed", content: [{ type: "text", text: "done" }] },
          },
        ],
      });
      await hooks.get("experimental.model.resolve")!(resolveEvent() as never);
      assert.equal(selectWithAiDecide.mock.calls.length, 2);
      endpoints.get("secondary/a")!.state = "NOT_READY";
      await assert.rejects(hooks.get("model.request")!(next as never), /no longer compatible/);
    } finally {
      await cleanup?.();
      live.dispose();
    }
  });
  for (const action of ["idle", "dispose", "turn", "interrupt"] as const) {
    it(`discards a late selector after ${action}`, async () => {
      createAuthClient.mockResolvedValue({} as never);
      selectFirstCandidate();
      const select = selectWithAiDecide.getMockImplementation()!;
      const entered = Promise.withResolvers<void>(),
        release = Promise.withResolvers<void>(),
        interrupt = Promise.withResolvers<void>();
      selectWithAiDecide.mockImplementationOnce(async (input) => {
        entered.resolve();
        await release.promise;
        return select(input);
      });
      const messages = [user("u1", "First")];
      const { hooks, cleanup, updates, storage } = await setupPlugin(
        [realModel("databricks", "a")],
        () => messages,
        { routingMode: "session" },
        (ctx) => {
          Object.assign(ctx, {
            event: {
              subscribe: async function* () {
                await interrupt.promise;
                yield { type: "session.execution.interrupted", data: { sessionID: "session" } };
              },
            },
          });
        },
      );
      try {
        const pending = assert.rejects(
          hooks.get("experimental.model.resolve")!(resolveEvent() as never),
          { name: "AbortError" },
        );
        await entered.promise;
        if (action === "idle") {
          await hooks.get("experimental.idle")!({ sessionID: "session" } as never);
        }
        if (action === "dispose") await cleanup?.();
        if (action === "interrupt") interrupt.resolve();
        if (action === "turn") {
          messages.push(user("u2", "Next"));
          await hooks.get("experimental.model.resolve")!(resolveEvent() as never);
        }
        release.resolve();
        await pending;
        assert.equal(updates.length, action === "turn" ? 1 : 0);
        assert.equal(
          (storage.get("affinity/session") as { turn: string } | undefined)?.turn,
          action === "turn" ? "u2" : undefined,
        );
      } finally {
        release.resolve();
        if (action !== "dispose") await cleanup?.();
      }
    });
  }
  it("shares a single selector deadline and does not rotate on a malformed success", async () => {
    createAuthClient.mockResolvedValue({} as never);
    let now = 1000;
    const clock = spyOn(Date, "now").mockImplementation(() => now);
    selectWithAiDecide
      .mockImplementationOnce(async () => {
        now += 700;
        throw new modelModule.AiDecideError(503, "Retry", true);
      })
      .mockImplementationOnce(async () => {
        throw new modelModule.AiDecideError(502, "Malformed answer");
      });
    const { hooks, cleanup } = await setupPlugin(
      [realModel("databricks", "a")],
      () => [user("u1", "Test")],
      { profiles: ["a", "b", "c"], routingTimeoutMs: 1000 },
    );
    try {
      await assert.rejects(
        hooks.get("experimental.model.resolve")!(resolveEvent() as never),
        /Malformed answer/,
      );
      assert.deepEqual(
        selectWithAiDecide.mock.calls.map(([input]) => input.timeoutMs),
        [1000, 300],
      );
    } finally {
      clock.mockRestore();
      await cleanup?.();
    }
  });
  for (const [name, ids, ranks, expected] of [
    ["skips a ranked smaller-context model", ["opus", "astra", "large"], [3], ["opus", "large"]],
    [
      "does not offer a smaller-context model to a fresh decision",
      ["opus", "astra", "large"],
      [1, 3],
      ["opus", "large"],
    ],
    [
      "still uses a smaller model when no larger one remains",
      ["opus", "astra"],
      [2],
      ["opus", "astra"],
    ],
    [
      "reaches a model never offered to the router after every larger one fails",
      ["opus", "astra", "large"],
      [1, 1],
      ["opus", "large", "astra"],
    ],
    [
      "reaches the smaller ranked model after every larger one fails",
      ["opus", "astra", "large"],
      [3],
      ["opus", "large", "astra"],
    ],
  ] as const) {
    it(`${name} when failing over a large session`, async () => {
      createAuthClient.mockResolvedValue({} as never);
      const limit = { context: 1_000_000, output: 16_000 };
      selectWithAiDecide.mockImplementation(async (input) => {
        // Rank in the listed order, so the smaller model outranks every later one.
        const [first, ...rest] = ids.flatMap((id) =>
          input.candidates.filter(({ endpoint }) => endpoint.name === `system.ai.${id}`),
        );
        const count = ranks[selectWithAiDecide.mock.calls.length - 1]!;
        return {
          endpoint: first!.endpoint,
          route: first!.route,
          ...(count > 1
            ? {
                alternatives: rest
                  .slice(0, count - 1)
                  .map((candidate) => ({ ...candidate, probability: 0.1 })),
              }
            : {}),
          observation: {
            selectedModel: first!.endpoint.name,
            objective: "automatic",
            route: first!.route.id,
            preparationMs: 0,
            routerMs: 0,
          },
        };
      });
      const messages = [
        user("u1", "Keep going."),
        {
          id: "a1",
          type: "assistant",
          time: { created: 2 },
          agent: "build",
          model: { providerID: "databricks", id: "opus" },
          content: [],
          finish: "stop",
          tokens: { input: 6_000, output: 0, reasoning: 0, cache: { read: 780_000, write: 0 } },
        },
        user("u2", "Recover."),
      ];
      const { hooks, cleanup } = await setupPlugin(
        ids.map((id) => ({
          ...realModel("databricks", id),
          limit: id === "astra" ? { ...limit, context: 1_050_000, input: 922_000 } : limit,
        })),
        () => messages,
        { routingMode: "session" },
      );
      try {
        for (const [index, id] of expected.entries()) {
          const event = resolveEvent();
          await hooks.get("experimental.model.resolve")!(event as never);
          assert.equal(event.model.id, id);
          if (index === expected.length - 1) break;
          await hooks.get("retry")!({
            sessionID: event.sessionID,
            model: event.model,
            error: { type: "provider.rate-limit", status: 429, message: "Rate limited." },
            decision: { retry: false },
          } as never);
        }
        assert.equal(selectWithAiDecide.mock.calls.length, ranks.length);
      } finally {
        await cleanup?.();
      }
    });
  }

  it("makes a fresh decision for a checkpoint-only context with no affinity", async () => {
    createAuthClient.mockResolvedValue({} as never);
    selectWithAiDecide.mockImplementation((input) =>
      actualSelectWithAiDecide(input, {
        invoke: async (_client, request) => {
          const state = request.state[0];
          assert.ok(state?.type === "json" && !Array.isArray(state.data));
          assert.match(
            String(state.data.current_request),
            /not a new instruction[\s\S]*Finish the migration\./,
          );
          return { response: { answers: { selection: { type: "choice", choice: "choice_1" } } } };
        },
      }),
    );
    const { hooks, cleanup, storage } = await setupPlugin(
      [realModel("databricks", "a")],
      () => [
        {
          id: "c1",
          type: "compaction",
          time: { created: 1 },
          status: "completed",
          reason: "auto",
          summary: "Finish the migration.",
        },
      ],
      { routingMode: "session" },
    );
    try {
      await hooks.get("experimental.model.resolve")!(resolveEvent() as never);
      assert.equal(selectWithAiDecide.mock.calls.length, 1);
      const context = selectWithAiDecide.mock.calls[0]![0].context;
      assert.equal(context.routingMessages?.[0]?.role, "user");
      assert.match(context.routingMessages![0]!.content, /Finish the migration\./);
      assert.equal(context.currentModel, undefined);
      assert.equal(CodeAffinitySchema.parse(storage.get("affinity/session")).turn, "c1");
    } finally {
      await cleanup?.();
    }
  });

  it("surfaces a missing ai-functions scope without retrying or rotating identity", async () => {
    createAuthClient.mockResolvedValue({
      getHost: () => "https://workspace.invalid",
      authenticate: () => {},
    } as never);
    selectWithAiDecide.mockImplementation(actualSelectWithAiDecide);
    const fetched = spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json(
        { message: "Token does not have required scopes: ai-functions [ReqId: request-1]" },
        { status: 403 },
      ),
    );
    const { hooks, updates, storage, cleanup } = await setupPlugin(
      [realModel("databricks", "a")],
      () => [user("u1", "Test")],
      { profiles: ["FIRST", "SECOND"] },
    );
    try {
      const event = resolveEvent();
      await assert.rejects(
        hooks.get("experimental.model.resolve")!(event as never),
        /HTTP 403: the access token is missing the required ai-functions scope.*ReqId: request-1/,
      );
      assert.equal(event.model.id, "auto");
      assert.equal(fetched.mock.calls.length, 1);
      assert.equal(createAuthClient.mock.calls.length, 1);
      assert.equal(updates.length, 0);
      assert.equal(storage.size, 0);
    } finally {
      fetched.mockRestore();
      await cleanup?.();
    }
  });

  it("keeps a sticky turn on the same canonical model after profile loss and isolates title retries", async () => {
    createAuthClient.mockResolvedValue({} as never);
    selectFirstCandidate();
    const messages = [user("u1", "Hello")];
    const { hooks, cleanup } = await setupPlugin(
      ["p/a", "p/b", "q/a"].map((id) => realModel("databricks", id)),
      () => messages,
      { routingMode: "session" },
    );
    try {
      await hooks.get("experimental.model.resolve")!(resolveEvent() as never);
      messages.push(user("u2", "Plan cross-package changes"));
      const next = resolveEvent();
      await hooks.get("experimental.model.resolve")!(next as never);
      const title = { ...resolveEvent(), kind: "title" };
      await hooks.get("experimental.model.resolve")!(title as never);
      const retry = {
        ...next,
        error: { type: "provider.internal", status: 503, message: "Unavailable" },
        decision: { retry: false },
      };
      await hooks.get("retry")!(retry as never);
      assert.deepEqual(retry.decision, { retry: false });
      await hooks.get("model.request")!(next as never);
      await hooks.get("retry")!(retry as never);
      assert.deepEqual(retry.decision, { retry: true, delay: 0 });
      const fallback = resolveEvent();
      await hooks.get("experimental.model.resolve")!(fallback as never);
      assert.equal(fallback.model.id, "q/a");
      assert.equal(selectWithAiDecide.mock.calls.length, 1);
    } finally {
      await cleanup?.();
    }
  });
});

async function setupPlugin(
  models: Model.Info[],
  messages: () => unknown,
  explicitOptions: Plugin.Context["options"] = {},
  configure?: (context: Plugin.Context) => void,
) {
  // Fixtures exercise per-turn reconsideration unless a test selects another mode.
  const options = { routingMode: "turn", ...explicitOptions };
  const hooks = new Map<string, (event: never) => Promise<void>>();
  const storage = new Map<string, unknown>();
  const updates: Array<Record<string, unknown>> = [];
  const synthetic: Array<Record<string, unknown>> = [];
  let modelUpdates = 0;
  const tools: Array<import("@opencode/plugin/promise/tool").Info> = [];
  const commands: Array<import("@opencode/plugin/promise/command").CommandDefinition> = [];
  const context = {
    location,
    options,
    event: { subscribe: () => [] },
    provider: {
      transform: async (transform: (editor: unknown) => void) => {
        transform(
          providerEditor(models, () => {
            modelUpdates += 1;
          }),
        );
        return registration();
      },
    },
    model: { list: async () => ({ data: models }) },
    tool: {
      transform: async (
        transform: (editor: { add: (tool: (typeof tools)[number]) => void }) => void,
      ) => {
        transform({ add: (tool) => tools.push(tool) });
        return registration();
      },
    },
    command: {
      transform: async (
        transform: (editor: { add: (command: (typeof commands)[number]) => void }) => void,
      ) => {
        transform({ add: (command) => commands.push(command) });
        return registration();
      },
    },
    session: {
      context: async () => messages(),
      hook: async (name: string, hook: (event: never) => Promise<void>) => {
        hooks.set(name, hook);
        return registration();
      },
      update: async (input: Record<string, unknown>) => void updates.push(input),
      synthetic: async (input: Record<string, unknown>) => {
        synthetic.push(input);
        return {} as never;
      },
    },
    storage: {
      get: async (key: string) => storage.get(key),
      set: async (key: string, value: unknown) => void storage.set(key, value),
    },
  } as unknown as Plugin.Context;
  configure?.(context);
  const cleanup = await plugin.setup(context);
  return { hooks, updates, synthetic, cleanup, modelUpdates, tools, commands, storage };
}

function selectFirstCandidate() {
  selectWithAiDecide.mockImplementation(async (input) => ({
    endpoint: input.candidates[0]!.endpoint,
    route: input.candidates[0]!.route,
    observation: {
      selectedModel: input.candidates[0]!.endpoint.name,
      objective: input.objective ?? "automatic",
      route: input.candidates[0]!.route.id,
      preparationMs: 0,
      routerMs: 0,
    },
  }));
}

function realModel(providerID: string, id: string): Model.Info {
  return {
    ...Model.Info.default(Provider.ID.make(providerID), Model.ID.make(id)),
    providerID: Provider.ID.make(providerID),
    id: Model.ID.make(id),
    modelID: Model.ID.make(`system.ai.${id.split("/").at(-1)!.replace("databricks-", "")}`),
    name: id,
    family: (id.includes("gpt") ? "gpt" : "claude") as Model.Family,
    enabled: true,
    status: "active",
    capabilities: { tools: true, input: ["text"], output: ["text"] },
    limit: { context: 128_000, output: 16_000 },
  };
}

function discoveredEndpoint(
  id: string,
  releaseDate: string,
  tiers: readonly ("frontier" | "advanced" | "fast" | "economy")[] = ["frontier", "advanced"],
): ServingEndpointSummary {
  const family = id.includes("claude") ? "claude" : "gpt";
  return {
    name: id.split("/").at(-1)!,
    displayName: id,
    family,
    task: "llm/v1/chat",
    state: "READY",
    modelSource: "foundation",
    supportsTools: true,
    supportsStructuredOutput: true,
    reasoningEfforts: [],
    profile: { quality: 90, speed: 70, cost: 5 },
    catalog: {
      id: id.split("/").at(-1)!,
      name: id,
      publisher: family === "claude" ? "Anthropic" : "OpenAI",
      provider: "Databricks",
      description: id,
      type: "chat",
      status: "active",
      release_date: releaseDate,
      last_updated: releaseDate,
      aliases: [],
      modalities: { input: ["text"], output: ["text"] },
      capabilities: {
        tools: true,
        responses: true,
        streaming: true,
        structured_output: true,
        apply_patch: true,
      },
      limits: { context: 128_000, output: 16_000 },
      price: {},
      average_price: {},
      rankings: [],
      benchmarks: [],
      evidence: [
        {
          dataset: "artificial-analysis",
          name: "intelligence_index",
          score: 42,
          usable: true,
          metadata: {
            capability_revision: 1,
            capability_level:
              id === "apex-model"
                ? 3
                : tiers.includes("frontier")
                  ? 2
                  : tiers.includes("advanced")
                    ? 1
                    : 0,
          },
        },
      ],
      tiers: tiers.map((tier) => ({
        tier,
        basis: "measured",
        reason: `${id} belongs to ${tier}.`,
        evidence: [],
      })),
    } as unknown as NonNullable<ServingEndpointSummary["catalog"]>,
  };
}

function providerEditor(models: Model.Info[], onSet: () => void) {
  return {
    get: (id: string) =>
      id === "databricks"
        ? {
            provider: {
              ...Provider.Info.empty(Provider.ID.make("databricks")),
              package: DATABRICKS_RESPONSES_DRIVER,
            },
            models: new Map(models.map((model) => [model.id, model])),
          }
        : undefined,
    models: {
      set: (_providerID: string, next: Model.Info[]) => {
        onSet();
        models.splice(0, models.length, ...next);
      },
    },
  };
}

function registration() {
  return { dispose: async () => {} };
}

function user(id: string, text: string) {
  return { id, type: "user" as const, time: { created: 1 }, text };
}

function resolveEvent(id = "auto") {
  return {
    sessionID: "session",
    kind: "primary" as const,
    model: {
      providerID: Provider.ID.make("databricks"),
      id: Model.ID.make(id),
      variant: undefined as Model.VariantID | undefined,
    },
  };
}
