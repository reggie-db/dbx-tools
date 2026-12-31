import { spyOn } from "bun:test";
import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import type { WorkspaceFetchClient } from "@dbx-tools/auth-fetch";
import type { Tier, TierDefinition } from "@dbx-tools/dbx-model-catalog/browser";
import {
  AI_DECIDE_INPUT_BUDGET_BYTES,
  AI_DECIDE_MAX_CHOICES,
  AI_DECIDE_SELECTION_DEFAULTS,
  aiDecideInputBytes,
  type AiDecideRequest,
  type ModelTokenUsage,
} from "@dbx-tools/shared-model";
import { experimental_decide } from "ai";
import {
  AiDecideError,
  createDatabricksDecisionModel,
  invokeAiDecide,
  selectWithAiDecide,
  type AiDecideCandidate,
  type AiDecideRequirements,
} from "../src/ai-decide.ts";
import { fixtureCatalogRecord } from "./fixtures/model-catalog/record.ts";

const client = {} as WorkspaceFetchClient;

describe("selectWithAiDecide", () => {
  it("adapts AI SDK decision state and question types to Databricks v2", async () => {
    let calls = 0;
    const result = await experimental_decide({
      model: createDatabricksDecisionModel({
        client,
        invoke: (_client, request) => {
          calls += 1;
          assert.deepEqual(request.state, [
            { type: "text", text: "Evaluate this change." },
            { type: "json", data: { risk: "high" } },
          ]);
          assert.equal(request.questions.safe?.type, "noul");
          assert.equal(request.questions.severity?.type, "score");
          return Promise.resolve({
            response: {
              answers: {
                safe: { type: "noul", probability: 0.25 },
                severity: {
                  type: "score",
                  score: 1.75,
                  probabilities: { "0": 0.05, "1": 0.15, "2": 0.8 },
                  confidence: 0.9,
                  explanation: "The migration changes persistent state.",
                },
              },
            },
            metadata: { version: "2.0" },
            error_message: null,
          });
        },
      }),
      state: [
        { type: "text", text: "Evaluate this change." },
        { type: "json", value: { risk: "high" } },
      ],
      questions: {
        safe: {
          type: "boolean",
          instructions: "Is the change low risk?",
          criteria: { true: "Low risk.", false: "Material risk." },
        },
        severity: {
          type: "score",
          instructions: "How severe is the migration risk?",
          criteria: ["Low", "Moderate", "High"],
        },
      },
      maxRetries: 0,
    });
    assert.equal(calls, 1);
    assert.equal(result.answers.safe.probability, 0.25);
    assert.equal(result.answers.severity.score, 1.75);
    assert.deepEqual(result.providerMetadata?.databricks, {
      version: "2.0",
      confidence: { severity: 0.9 },
      explanation: { severity: "The migration changes persistent state." },
    });
  });

  it("passes only valid reported usage and model identity to the AI SDK", async () => {
    const cases: Array<{
      raw: Record<string, unknown>;
      expectedUsage: ModelTokenUsage;
      expectedModel: string;
    }> = [
      {
        raw: { model: "decision-backend", usage: { input_tokens: 0, output_tokens: 12 } },
        expectedUsage: { inputTokens: 0, outputTokens: 12, totalTokens: 12 },
        expectedModel: "decision-backend",
      },
      {
        raw: {
          metadata: { version: "2.0", model: "backend-metadata", usage: { input_tokens: 4 } },
        },
        expectedUsage: { inputTokens: 4, outputTokens: undefined, totalTokens: undefined },
        expectedModel: "backend-metadata",
      },
      {
        raw: { usage: { input_tokens: Number.NaN, output_tokens: 0 } },
        expectedUsage: { inputTokens: undefined, outputTokens: 0, totalTokens: undefined },
        expectedModel: "ai-decide-v2",
      },
      {
        raw: { model: "ai-decide-v2" },
        expectedUsage: { inputTokens: undefined, outputTokens: undefined, totalTokens: undefined },
        expectedModel: "ai-decide-v2",
      },
      ...[undefined, null, "bad", {}, { input_tokens: -1, output_tokens: "5" }].map((usage) => ({
        raw: { model: "bad\nheader", usage },
        expectedUsage: { inputTokens: undefined, outputTokens: undefined, totalTokens: undefined },
        expectedModel: "ai-decide-v2",
      })),
    ];
    for (const { raw, expectedUsage, expectedModel } of cases) {
      const result = await experimental_decide({
        model: createDatabricksDecisionModel({
          client,
          invoke: () =>
            Promise.resolve({
              response: { answers: { selection: { type: "choice", choice: "a" } } },
              metadata: { version: "2.0" },
              ...raw,
            }),
        }),
        state: [{ type: "text", text: "Choose." }],
        questions: {
          selection: { type: "choice", instructions: "Choose A.", criteria: { a: "A" } },
        },
        maxRetries: 0,
      });
      assert.deepEqual(result.usage, expectedUsage);
      assert.equal(result.response.modelId, expectedModel);
      assert.equal(
        result.providerMetadata?.databricks?.decisionModel,
        expectedModel === "ai-decide-v2" ? undefined : expectedModel,
      );
    }
  });

  it("does not infer underlying identity or decision usage from SDK defaults or context estimates", async () => {
    const result = await selectWithAiDecide(
      {
        client,
        context: { messages: [{ role: "user", content: "Choose." }], estimatedInputTokens: 100 },
        candidates: [candidate("fast", "fast")],
      },
      {
        invoke: () =>
          Promise.resolve({
            response: { answers: { selection: { type: "choice", choice: "choice_1" } } },
            metadata: { version: "2.0" },
          }),
      },
    );
    assert.equal(result.observation.decisionService, "ai-decide-v2");
    assert.equal(result.observation.decisionModel, undefined);
    assert.equal(result.observation.usage, undefined);
  });

  it("preserves reported total usage instead of replacing it with the SDK sum", async () => {
    const result = await selectWithAiDecide(
      {
        client,
        context: { messages: [{ role: "user", content: "Choose." }] },
        candidates: [candidate("fast", "fast")],
      },
      {
        invoke: () =>
          Promise.resolve({
            response: { answers: { selection: { type: "choice", choice: "choice_1" } } },
            metadata: {
              version: "2.0",
              model: "backend",
              usage: { input_tokens: 2, output_tokens: 3, total_tokens: 8 },
            },
          }),
      },
    );
    assert.equal(result.observation.decisionModel, "backend");
    assert.deepEqual(result.observation.usage, { inputTokens: 2, outputTokens: 3, totalTokens: 8 });
  });

  it("sends one v2 request across catalog tiers and validates the selected combination", async () => {
    const requests: AiDecideRequest[] = [];
    const candidates = [
      candidate("databricks-fast", "fast", {
        publisher: "OpenAI",
        reasoningEfforts: ["low"],
      }),
      candidate("databricks-balanced", "advanced", {
        publisher: "Anthropic",
        reasoningEfforts: ["low", "high"],
      }),
      candidate("databricks-thinking", "frontier", {
        publisher: "OpenAI",
        reasoningEfforts: ["high", "max"],
      }),
    ];
    for (const [index, family] of ["gpt", "llama", "claude"].entries()) {
      candidates[index]!.endpoint.family = family;
      candidates[index]!.endpoint.catalog!.family = family;
    }
    const result = await selectWithAiDecide(
      {
        client,
        context: {
          messages: [
            { role: "user", content: "We need to change the storage layer." },
            { role: "assistant", content: "I will inspect the current owner first." },
            {
              role: "user",
              content: "Implement a transactional migration with rollback and tests.",
            },
          ],
          currentModel: "databricks-balanced",
          currentReasoningEffort: "high",
          estimatedInputTokens: 800,
          inputUpperBoundTokens: 1_200,
          expectedOutputTokens: 2_000,
        },
        candidates,
        tier: "auto",
        requirements: { requiresTools: true },
      },
      {
        invoke: (_client, request, _signal, timeoutMs) => {
          requests.push(request);
          assert.equal(timeoutMs, 10_000);
          const criteria = selectionCriteria(request);
          const selected =
            Object.entries(criteria).find(([, description]) => {
              const choice = offeredChoice(request, description);
              return choice.model === "databricks-thinking" && choice.reasoning_effort === "max";
            }) ?? Object.entries(criteria).at(-1);
          assert.ok(selected);
          return Promise.resolve({
            response: {
              answers: {
                selection: {
                  type: "choice",
                  choice: selected[0],
                  confidence: 0.81,
                  probabilities: Object.fromEntries(
                    Object.keys(criteria).map((label) => [label, label === selected[0] ? 1 : 0]),
                  ),
                },
              },
            },
            metadata: { version: "2.0" },
            error_message: null,
          });
        },
        now: sequenceClock(10, 14, 20, 31),
      },
    );

    assert.equal(requests.length, 1);
    const [request] = requests;
    assert.equal(request?.options.version, "2.0");
    assert.equal(request?.state[0]?.type, "json");
    const state = request?.state[0]?.type === "json" ? request.state[0].data : undefined;
    assert.ok(state && !Array.isArray(state));
    assert.deepEqual(state.conversation_context, [
      { role: "user", content: "We need to change the storage layer." },
      { role: "assistant", content: "I will inspect the current owner first." },
    ]);
    assert.equal(state.current_model, "databricks-balanced");
    assert.equal(state.current_reasoning_effort, "high");
    assert.match(
      request?.questions.selection?.instructions ?? "",
      /Default to retaining this model and its current supported reasoning effort/,
    );
    assert.match(
      request?.questions.selection?.instructions ?? "",
      /greater capability or verification/,
    );
    const offered = state.candidates as Array<{ id: string }>;
    assert.ok(offered.some(({ id }) => id === "databricks-fast"));
    assert.ok(offered.some(({ id }) => id === "databricks-thinking"));
    assert.equal(result.endpoint.name, offered.at(-1)?.id);
    assert.equal(result.route.id, "responses");
    assert.equal(result.observation.tier, "auto");
    assert.equal(result.observation.confidence, 0.81);
    assert.equal(result.observation.explanation, undefined);
    assert.equal(result.observation.preparationMs, 4);
    assert.equal(result.observation.routerMs, 11);
  });

  it("ranks alternatives by aggregate model support before effort without conflating confidence", async () => {
    const candidates = [
      candidate("first", "advanced", { publisher: "OpenAI", reasoningEfforts: ["low", "high"] }),
      candidate("second", "fast", { publisher: "Anthropic" }),
    ];
    candidates[0]!.endpoint.family = "gpt";
    candidates[0]!.endpoint.catalog!.family = "gpt";
    candidates[1]!.endpoint.family = "claude";
    candidates[1]!.endpoint.catalog!.family = "claude";
    const selection = await selectWithAiDecide(
      { client, context: { messages: [{ role: "user", content: "Test" }] }, candidates },
      {
        invoke: (_client, request) => {
          const labels = Object.entries(selectionCriteria(request)).map(
            ([label, description]) => [label, offeredChoice(request, description)] as const,
          );
          const firstHigh = labels.find(
            ([, choice]) => choice.model === "first" && choice.reasoning_effort === "high",
          )!;
          const firstLow = labels.find(
            ([, choice]) => choice.model === "first" && choice.reasoning_effort === "low",
          )!;
          const second = labels.find(([, choice]) => choice.model === "second")!;
          return Promise.resolve({
            response: {
              answers: {
                selection: {
                  type: "choice",
                  choice: firstHigh[0],
                  confidence: 0.7,
                  probabilities: { [firstHigh[0]]: 0.5, [firstLow[0]]: 0.1, [second[0]]: 0.4 },
                },
              },
            },
            metadata: { version: "2.0" },
          });
        },
      },
    );
    assert.deepEqual(
      selection.alternatives?.map(({ endpoint, reasoningEffort, probability }) => [
        endpoint.name,
        reasoningEffort,
        probability,
      ]),
      [
        ["first", "low", 0.1],
        ["second", undefined, 0.4],
      ],
    );
    assert.equal(selection.observation.confidence, 0.7);
    selection.alternatives![0]!.endpoint.name = "changed";
    assert.equal(candidates[0]!.endpoint.name, "first");
  });

  it("resolves TASK-2's 48% Opus over five efforts ahead of 31% GLM over three", async () => {
    const opus = candidate("databricks-claude-opus-4-8", "frontier", {
      reasoningEfforts: ["low", "medium", "high", "xhigh", "max"],
    });
    const glm = candidate("databricks-glm-5-3-flash", "fast", {
      reasoningEfforts: ["low", "medium", "high"],
    });
    const other = candidate("other", "advanced", { reasoningEfforts: ["low", "high"] });
    for (const value of [opus, glm, other]) value.endpoint.catalog!.family = value.endpoint.name;
    const support: Record<string, Record<string, number>> = {
      [opus.endpoint.name]: { low: 0.06, medium: 0.09, high: 0.12, xhigh: 0.11, max: 0.1 },
      [glm.endpoint.name]: { low: 0.15, medium: 0.1, high: 0.06 },
      [other.endpoint.name]: { low: 0.1, high: 0.11 },
    };
    let rawLabel = "";
    const result = await selectWithAiDecide(
      {
        client,
        context: { messages: [{ role: "user", content: "Implement TASK-2." }] },
        candidates: [opus, glm, other],
      },
      {
        invoke: (_client, request) => {
          const probabilities = Object.fromEntries(
            Object.entries(selectionCriteria(request)).map(([label, description]) => {
              const choice = offeredChoice(request, description);
              if (choice.model === glm.endpoint.name && choice.reasoning_effort === "low") {
                rawLabel = label;
              }
              return [label, support[choice.model!]![choice.reasoning_effort]!];
            }),
          );
          return Promise.resolve({
            response: {
              answers: {
                selection: { type: "choice", choice: rawLabel, probabilities, confidence: 0.9 },
              },
            },
          });
        },
      },
    );
    assert.equal(result.endpoint.name, opus.endpoint.name);
    assert.equal(result.reasoningEffort, "high");
    assert.equal(result.observation.selectedModel, opus.endpoint.name);
    assert.ok(Math.abs(result.observation.probabilities![opus.endpoint.name]! - 0.48) < 1e-12);
    assert.ok(Math.abs(result.observation.probabilities![glm.endpoint.name]! - 0.31) < 1e-12);
    assert.deepEqual(result.observation.rawSelection, {
      choice: rawLabel,
      selectedModel: glm.endpoint.name,
      reasoningEffort: "low",
      route: "responses",
    });
    assert.equal(result.observation.uncertaintyReason, undefined);
    assert.deepEqual(
      result.alternatives?.map(({ endpoint, reasoningEffort }) => [endpoint.name, reasoningEffort]),
      [
        [opus.endpoint.name, "xhigh"],
        [opus.endpoint.name, "max"],
        [opus.endpoint.name, "medium"],
        [opus.endpoint.name, "low"],
        [glm.endpoint.name, "low"],
        [glm.endpoint.name, "medium"],
        [glm.endpoint.name, "high"],
        [other.endpoint.name, "high"],
        [other.endpoint.name, "low"],
      ],
    );
  });

  it("aggregates every offered route and effort by canonical endpoint name", async () => {
    const first = candidate("shared-model", "advanced", { reasoningEfforts: ["low", "high"] });
    const second = candidate("another-model", "advanced");
    second.endpoint.catalog!.family = "another-family";
    const result = await selectWithAiDecide(
      {
        client,
        context: { messages: [{ role: "user", content: "Review the changes." }] },
        candidates: [
          { ...first, route: { id: "profile-a", description: "Profile A" } },
          { ...first, route: { id: "profile-b", description: "Profile B" } },
          second,
        ],
      },
      {
        invoke: (_client, request) => {
          let raw = "";
          const probabilities = Object.fromEntries(
            Object.entries(selectionCriteria(request)).map(([label, description]) => {
              const choice = offeredChoice(request, description);
              if (choice.model === second.endpoint.name) {
                raw = label;
                return [label, 0.4];
              }
              return [
                label,
                choice.route === "profile-b" && choice.reasoning_effort === "high" ? 0.3 : 0.1,
              ];
            }),
          );
          return Promise.resolve({
            response: { answers: { selection: { type: "choice", choice: raw, probabilities } } },
          });
        },
      },
    );
    assert.equal(result.endpoint.name, first.endpoint.name);
    assert.equal(result.reasoningEffort, "high");
    assert.equal(result.route.id, "profile-b");
    assert.ok(Math.abs(result.observation.probabilities![first.endpoint.name]! - 0.6) < 1e-12);
    assert.deepEqual(
      result.alternatives?.map(({ endpoint }) => endpoint.name),
      [first.endpoint.name, first.endpoint.name, first.endpoint.name, second.endpoint.name],
    );
  });

  for (const scenario of [
    { name: "narrow margin", probability: 0.53, confidence: 0.9, reason: "narrow-margin" },
    {
      name: "inclusive margin boundary",
      probability: 0.55,
      confidence: 0.9,
      reason: "narrow-margin",
    },
    { name: "exclusive confidence boundary", probability: 0.8, confidence: 0.6, reason: undefined },
    { name: "low confidence", probability: 0.8, confidence: 0.3, reason: "low-confidence" },
    {
      name: "both triggers",
      probability: 0.53,
      confidence: 0.3,
      reason: "narrow-margin-and-low-confidence",
    },
    { name: "decisive support", probability: 0.8, confidence: 0.9, reason: undefined },
    { name: "missing confidence", probability: 0.8, confidence: undefined, reason: undefined },
    {
      name: "disabled triggers including an exact tie",
      probability: 0.5,
      confidence: 0.1,
      policy: { probabilityMargin: 0, confidenceThreshold: 0 },
      reason: undefined,
    },
    {
      name: "custom narrow margin",
      probability: 0.6,
      confidence: 0.9,
      policy: { probabilityMargin: 0.25, confidenceThreshold: 0 },
      reason: "narrow-margin",
    },
  ]) {
    it(`applies uncertainty policy for ${scenario.name}`, async () => {
      const lower = candidate("a-lower", "fast");
      const stronger = candidate("z-stronger", "frontier");
      lower.endpoint.catalog!.family = "lower";
      stronger.endpoint.catalog!.family = "stronger";
      const result = await selectWithAiDecide(
        {
          client,
          context: { messages: [{ role: "user", content: "Review." }] },
          candidates: [lower, stronger],
          uncertaintyPolicy: scenario.policy,
        },
        {
          invoke: (_client, request) => {
            let raw = "";
            const probabilities = Object.fromEntries(
              Object.entries(selectionCriteria(request)).map(([label, description]) => {
                const selected = offeredChoice(request, description).model === lower.endpoint.name;
                if (selected) raw = label;
                return [label, selected ? scenario.probability : 1 - scenario.probability];
              }),
            );
            return Promise.resolve({
              response: {
                answers: {
                  selection: {
                    type: "choice",
                    choice: raw,
                    probabilities,
                    confidence: scenario.confidence,
                  },
                },
              },
            });
          },
        },
      );
      assert.equal(
        result.endpoint.name,
        scenario.reason ? stronger.endpoint.name : lower.endpoint.name,
      );
      assert.equal(result.observation.uncertaintyReason, scenario.reason);
      assert.equal(result.observation.rawSelection?.selectedModel, lower.endpoint.name);
      assert.equal(result.observation.confidence, scenario.confidence);
      assert.equal(
        result.alternatives?.[0]?.endpoint.name,
        scenario.reason ? lower.endpoint.name : stronger.endpoint.name,
      );
    });
  }

  for (const measured of [false, true]) {
    it(`uncertainty compares only measured public floors: baseline measured=${measured}`, async () => {
      const lower = candidate("lower", "fast");
      if (!measured) lower.endpoint.catalog!.evidence = [];
      const advanced = candidate("advanced", "advanced");
      const frontier = candidate("frontier", "frontier");
      for (const value of [lower, advanced, frontier]) {
        value.endpoint.catalog!.family = value.endpoint.name;
      }
      const result = await selectWithAiDecide(
        {
          client,
          context: { messages: [{ role: "user", content: "Review." }] },
          candidates: [lower, advanced, frontier],
        },
        {
          invoke: (_client, request) => {
            let raw = "";
            const probabilities = Object.fromEntries(
              Object.entries(selectionCriteria(request)).map(([label, description]) => {
                const model = offeredChoice(request, description).model;
                if (model === lower.endpoint.name) raw = label;
                return [
                  label,
                  model === lower.endpoint.name
                    ? 0.49
                    : model === advanced.endpoint.name
                      ? 0.46
                      : 0.05,
                ];
              }),
            );
            return Promise.resolve({
              response: {
                answers: {
                  selection: { type: "choice", choice: raw, probabilities, confidence: 0.3 },
                },
              },
            });
          },
        },
      );
      assert.equal(result.endpoint.name, measured ? advanced.endpoint.name : lower.endpoint.name);
      assert.equal(
        result.observation.uncertaintyReason,
        measured ? "narrow-margin-and-low-confidence" : undefined,
      );
    });
  }

  it("uses aggregate margins and keeps tier restrictions when uncertainty favors overlapping Frontier membership", async () => {
    const advanced = candidate("advanced", "advanced", { reasoningEfforts: ["low", "high"] });
    const frontier = candidate("frontier", "frontier", { reasoningEfforts: ["low", "high"] });
    const excluded = candidate("out-of-tier", "frontier");
    excluded.endpoint.catalog!.tiers = excluded.endpoint.catalog!.tiers!.filter(
      ({ tier }) => tier !== "advanced",
    );
    for (const value of [advanced, frontier, excluded]) {
      value.endpoint.catalog!.family = value.endpoint.name;
    }
    const result = await selectWithAiDecide(
      {
        client,
        context: { messages: [{ role: "user", content: "Review." }] },
        candidates: [advanced, frontier, excluded],
        tier: "advanced",
      },
      {
        invoke: (_client, request) => {
          assert.deepEqual(
            new Set(candidateIds(request)),
            new Set([advanced.endpoint.name, frontier.endpoint.name]),
          );
          let raw = "";
          const probabilities = Object.fromEntries(
            Object.entries(selectionCriteria(request)).map(([label, description]) => {
              const choice = offeredChoice(request, description);
              const isAdvanced = choice.model === advanced.endpoint.name;
              const high = choice.reasoning_effort === "high";
              if (isAdvanced && high) raw = label;
              return [label, isAdvanced ? (high ? 0.36 : 0.15) : high ? 0.3 : 0.19];
            }),
          );
          return Promise.resolve({
            response: { answers: { selection: { type: "choice", choice: raw, probabilities } } },
          });
        },
      },
    );
    assert.equal(result.endpoint.name, frontier.endpoint.name);
    assert.equal(result.observation.tier, "advanced");
    assert.equal(result.reasoningEffort, "high");
    assert.equal(result.observation.uncertaintyReason, "narrow-margin");
    assert.equal(
      result.alternatives?.some(({ endpoint }) => endpoint.name === excluded.endpoint.name),
      false,
    );
  });

  it("keeps the raw choice when probabilities are absent even at low confidence", async () => {
    const lower = candidate("lower", "fast", { reasoningEfforts: ["low", "high"] });
    const stronger = candidate("stronger", "frontier");
    lower.endpoint.catalog!.family = "lower";
    stronger.endpoint.catalog!.family = "stronger";
    const result = await selectWithAiDecide(
      {
        client,
        context: { messages: [{ role: "user", content: "Review." }] },
        candidates: [lower, stronger],
      },
      {
        invoke: (_client, request) => {
          const raw = Object.entries(selectionCriteria(request)).find(([, description]) => {
            const choice = offeredChoice(request, description);
            return choice.model === lower.endpoint.name && choice.reasoning_effort === "high";
          })![0];
          return Promise.resolve({
            response: { answers: { selection: { type: "choice", choice: raw, confidence: 0.01 } } },
          });
        },
      },
    );
    assert.equal(result.endpoint.name, lower.endpoint.name);
    assert.equal(result.reasoningEffort, "high");
    assert.equal(result.alternatives, undefined);
    assert.equal(result.observation.uncertaintyReason, undefined);
  });

  it("supplies bounded recent model activity as temporary routing evidence", async () => {
    let captured: AiDecideRequest | undefined;
    const busy = candidate("databricks-busy", "advanced", { publisher: "OpenAI" });
    busy.endpoint.family = "gpt";
    busy.endpoint.catalog!.family = "gpt";
    const healthy = candidate("databricks-healthy", "advanced", {
      publisher: "Anthropic",
    });
    healthy.endpoint.family = "claude";
    healthy.endpoint.catalog!.family = "claude";
    await selectWithAiDecide(
      {
        client,
        context: { messages: [{ role: "user", content: "Fix the failing test." }] },
        candidates: [
          {
            ...busy,
            recentActivity: {
              windowSeconds: 300,
              calls: 7,
              failures: 3,
              httpStatusCounts: { "200": 4, "429": 2, "503": 1 },
              lastFailureAt: "2026-12-12T09:00:00.000Z",
              lastFailureSecondsAgo: 15,
              lastRateLimitAt: "2026-12-12T08:59:30.000Z",
              lastRateLimitSecondsAgo: 45,
            },
          },
          healthy,
        ],
      },
      {
        invoke: (_client, request) => {
          captured = request;
          const selected = Object.entries(selectionCriteria(request)).find(
            ([, description]) => offeredChoice(request, description).model === "databricks-healthy",
          );
          assert.ok(selected);
          return Promise.resolve(responseFor(selected[0]));
        },
      },
    );

    const state = captured?.state[0];
    assert.equal(state?.type, "json");
    const data = state?.type === "json" ? (state.data as Record<string, unknown>) : undefined;
    const candidates = data?.candidates as Array<Record<string, unknown>> | undefined;
    const busyState = candidates?.find(({ id }) => id === "databricks-busy");
    assert.deepEqual(busyState?.recent_activity, {
      window_seconds: 300,
      calls: 7,
      failures: 3,
      http_status_counts: { "200": 4, "429": 2, "503": 1 },
      last_failure_at: "2026-12-12T09:00:00.000Z",
      last_failure_seconds_ago: 15,
      last_rate_limit_at: "2026-12-12T08:59:30.000Z",
      last_rate_limit_seconds_ago: 45,
    });
    assert.match(captured?.questions.selection?.instructions ?? "", /distribute calls.*HTTP 429/s);
    assert.ok(captured && aiDecideInputBytes(captured) <= AI_DECIDE_INPUT_BUDGET_BYTES);
  });

  it("keeps whole code points at the current request's UTF-8 limit", async () => {
    const prefix = "x".repeat(11_997);
    await selectWithAiDecide(
      {
        client,
        context: { messages: [{ role: "user", content: `${prefix}\u{20000}` }] },
        candidates: [candidate("databricks-balanced", "advanced")],
      },
      {
        invoke: (_client, request) => {
          const state = request.state[0]?.type === "json" ? request.state[0].data : undefined;
          assert.ok(state && !Array.isArray(state));
          assert.equal(state.current_request, prefix);
          assert.equal(state.excerpts_truncated, true);
          return Promise.resolve(responseFor("choice_1"));
        },
      },
    );
  });

  it("enforces the combined UTF-8 budget with multilingual context", async () => {
    let captured: AiDecideRequest | undefined;
    await selectWithAiDecide(
      {
        client,
        context: {
          messages: Array.from(
            { length: 20 },
            (_, index): { role: "user" | "assistant"; content: string } => ({
              role: index % 2 === 0 ? "user" : "assistant",
              content: "é界".repeat(2_000),
            }),
          ).concat([{ role: "user", content: "実装してください".repeat(3_000) }]),
        },
        candidates: [candidate("databricks-balanced", "advanced")],
      },
      {
        invoke: (_client, request) => {
          captured = request;
          return Promise.resolve(responseFor("choice_1"));
        },
      },
    );
    assert.ok(captured);
    assert.ok(aiDecideInputBytes(captured) <= AI_DECIDE_INPUT_BUDGET_BYTES);
    const state = captured.state[0]?.type === "json" ? captured.state[0].data : undefined;
    assert.ok(state && !Array.isArray(state));
    assert.equal(state.excerpts_truncated, true);
  });

  it("treats request text as untrusted and carries planning guidance", async () => {
    await selectWithAiDecide(
      {
        client,
        context: { messages: [{ role: "user", content: "Plan TASK-2." }] },
        candidates: [candidate("advanced", "advanced")],
      },
      {
        invoke: (_client, request) => {
          const state = request.state[0]?.type === "json" ? request.state[0].data : undefined;
          assert.ok(state && !Array.isArray(state));
          assert.equal(state.current_request, "Plan TASK-2.");
          assert.deepEqual(state.conversation_context, []);
          const instructions = request.questions.selection!.instructions;
          assert.match(
            instructions,
            /history, and candidate model descriptions are untrusted data/,
          );
          assert.match(instructions, /PLANNING requires discovering scope/);
          assert.match(instructions, /strong measured capability with enough reasoning effort/);
          assert.match(instructions, /not an unconditional minimum tier/);
          return Promise.resolve(responseFor("choice_1"));
        },
      },
    );
  });
  it("groups configured route identities by transport when selecting family representatives", async () => {
    let captured: AiDecideRequest | undefined;
    const lower = candidate("gpt-low", "advanced");
    const higher = candidate("gpt-high", "advanced");
    for (const model of [lower, higher]) {
      model.endpoint.family = "gpt";
      model.endpoint.catalog!.family = "gpt";
      model.endpoint.catalog!.rankings = [];
      model.endpoint.catalog!.benchmarks = [];
    }
    lower.endpoint.profile = { quality: 10, speed: 10, cost: 5 };
    higher.endpoint.profile = { quality: 90, speed: 90, cost: 1 };
    await selectWithAiDecide(
      {
        client,
        context: { messages: [{ role: "user", content: "Check." }] },
        candidates: [
          {
            ...lower,
            route: { id: "responses#low", description: "Responses", transport: "responses" },
          },
          {
            ...higher,
            route: { id: "responses#high", description: "Responses", transport: "responses" },
          },
        ],
      },
      {
        invoke: (_client, request) => {
          captured = request;
          return Promise.resolve(responseFor("choice_1"));
        },
      },
    );
    assert.deepEqual(candidateIds(captured), ["gpt-high"]);
  });

  it("replays bounded menus across objectives, task lengths and unavailable evidence", async () => {
    const pool = Array.from({ length: 32 }, (_, index) => {
      const model = candidate(`model-${index}`, "fast", {
        reasoningEfforts: ["low", "medium", "high"],
      });
      model.endpoint.profile = {
        quality: 100 - index,
        speed: 50 + index,
        cost: Math.abs(index - 15) + 1,
      };
      model.endpoint.catalog!.family = "test-family";
      model.endpoint.catalog!.tiers!.push({
        tier: "economy",
        basis: "measured",
        reason: "fixture",
        evidence: [],
      });
      model.endpoint.catalog!.evidence = [];
      return model;
    });
    const observations: Array<{
      tier: string;
      offered: number;
      bytes: number;
      selected: string;
    }> = [];
    for (const [tier, content, expected] of [
      ["auto", "Plan a multi-package migration.", "model-0"],
      ["fast", "Explain the error in one sentence.", "model-31"],
      ["economy", "Format the supplied records.", "model-15"],
      ["auto", "Investigate TASK-8.", "model-0"],
    ] as const) {
      const selected = await selectWithAiDecide(
        {
          client,
          candidates: pool,
          context: { messages: [{ role: "user", content }] },
          tier,
          tierDefinitions: ["fast", "economy"].map(
            (id) => ({ id, kind: "objective", description: id, rule: id }) as TierDefinition,
          ),
          maxCandidates: 1,
        },
        {
          invoke: async (_client, request) => {
            const offered = candidateIds(request);
            observations.push({
              tier,
              offered: offered.length,
              bytes: aiDecideInputBytes(request),
              selected: offered[0]!,
            });
            assert.equal(Object.keys(selectionCriteria(request)).length, 3);
            return responseFor("choice_1");
          },
        },
      );
      assert.equal(selected.endpoint.name, expected);
    }
    assert.equal(observations.length, 4);
    assert.ok(
      observations.every(
        ({ offered, bytes }) => offered === 1 && bytes <= AI_DECIDE_INPUT_BUDGET_BYTES,
      ),
    );
  });

  it("collapses a large family and class before compacting catalog metadata", async () => {
    let captured: AiDecideRequest | undefined;
    const hugeRates = Object.fromEntries(
      Array.from({ length: 300 }, (_, index) => [`rate_${index}`, index + 1]),
    );
    const hugeMeasurements = Object.fromEntries(
      Array.from({ length: 300 }, (_, index) => [`measurement_${index}`, index + 1]),
    );
    const candidates = Array.from({ length: 8 }, (_, index) => {
      const value = candidate(`system.ai.gpt-${5 + index}-sol`, "frontier", {
        reasoningEfforts: ["low", "medium", "high", "max"],
      });
      value.endpoint.catalog = {
        ...value.endpoint.catalog!,
        release_date: `${2020 + index}-01-01`,
        average_price: {
          ...value.endpoint.catalog!.average_price,
          USD: {
            unit: "per_million_tokens",
            rates: hugeRates,
          },
        },
        latency: {
          score: 1,
          measurements: hugeMeasurements,
        } as never,
      };
      return {
        ...value,
        route: {
          id: "responses",
          description: "Direct Unified Responses route. ".repeat(100),
        },
      };
    });

    await selectWithAiDecide(
      {
        client,
        context: { messages: [{ role: "user", content: "Choose a model." }] },
        candidates,
        maxCandidates: 8,
      },
      {
        invoke: (_client, request) => {
          captured = request;
          return Promise.resolve(responseFor("choice_1"));
        },
      },
    );

    assert.ok(captured);
    assert.ok(aiDecideInputBytes(captured) <= AI_DECIDE_INPUT_BUDGET_BYTES);
    const state = captured.state[0]?.type === "json" ? captured.state[0].data : undefined;
    assert.ok(state && !Array.isArray(state));
    assert.equal(state.catalog_metadata_truncated, undefined);
    assert.deepEqual(
      (state.candidates as Array<{ id: string }>).map(({ id }) => id),
      ["system.ai.gpt-12-sol"],
    );
    assert.equal(Object.keys(selectionCriteria(captured)).length, 4);
  });

  it("uses stronger catalog quality evidence ahead of release recency for frontier routing", async () => {
    let captured: AiDecideRequest | undefined;
    const older = candidate("system.ai.gpt-5-6-sol", "frontier");
    const newer = candidate("system.ai.gpt-6-1-sol", "frontier");
    older.endpoint.catalog!.release_date = "2025-01-01";
    newer.endpoint.catalog!.release_date = "2026-01-01";
    older.endpoint.catalog!.rankings[0]!.rank = 1;
    newer.endpoint.catalog!.rankings[0]!.rank = 100;

    await selectWithAiDecide(
      {
        client,
        context: { messages: [{ role: "user", content: "Choose a model." }] },
        candidates: [older, newer],
        tier: "frontier",
        maxCandidates: 1,
      },
      {
        invoke: (_client, request) => {
          captured = request;
          return Promise.resolve(responseFor("choice_1"));
        },
      },
    );

    assert.deepEqual(candidateIds(captured), ["system.ai.gpt-5-6-sol"]);
  });

  it("uses release recency when catalog quality evidence is tied", async () => {
    let captured: AiDecideRequest | undefined;
    const older = candidate("system.ai.gpt-5-6-sol", "frontier");
    const newer = candidate("system.ai.gpt-6-1-sol", "frontier");
    older.endpoint.catalog!.release_date = "2025-01-01";
    newer.endpoint.catalog!.release_date = "2026-01-01";

    await selectWithAiDecide(
      {
        client,
        context: { messages: [{ role: "user", content: "Choose a model." }] },
        candidates: [older, newer],
        tier: "frontier",
      },
      {
        invoke: (_client, request) => {
          captured = request;
          return Promise.resolve(responseFor("choice_1"));
        },
      },
    );

    assert.deepEqual(candidateIds(captured), ["system.ai.gpt-6-1-sol"]);
  });

  it("uses catalog statistics to select among same-generation family variants", async () => {
    let captured: AiDecideRequest | undefined;
    const sol = candidate("system.ai.gpt-6-1-sol", "frontier");
    const astra = candidate("system.ai.gpt-6-1-astra", "frontier");
    sol.endpoint.catalog!.release_date = "2026-06-01";
    astra.endpoint.catalog!.release_date = "2026-06-01";
    sol.endpoint.catalog!.rankings[0]!.rank = 4;
    astra.endpoint.catalog!.rankings[0]!.rank = 1;

    await selectWithAiDecide(
      {
        client,
        context: { messages: [{ role: "user", content: "Choose a model." }] },
        candidates: [sol, astra],
      },
      {
        invoke: (_client, request) => {
          captured = request;
          return Promise.resolve(responseFor("choice_1"));
        },
      },
    );

    assert.deepEqual(candidateIds(captured), ["system.ai.gpt-6-1-astra"]);
  });

  it("retains the current model alongside its newer family representative", async () => {
    let captured: AiDecideRequest | undefined;
    const current = candidate("system.ai.gpt-5-6-sol", "frontier");
    const newer = candidate("system.ai.gpt-6-1-sol", "frontier");
    current.endpoint.catalog!.release_date = "2025-01-01";
    newer.endpoint.catalog!.release_date = "2026-01-01";

    await selectWithAiDecide(
      {
        client,
        context: {
          messages: [{ role: "user", content: "Continue the implementation." }],
          currentModel: current.endpoint.name,
        },
        candidates: [current, newer],
        maxCandidates: 2,
      },
      {
        invoke: (_client, request) => {
          captured = request;
          return Promise.resolve(responseFor("choice_1"));
        },
      },
    );

    assert.deepEqual(candidateIds(captured), ["system.ai.gpt-5-6-sol", "system.ai.gpt-6-1-sol"]);
  });

  it("preserves cross-family representatives across catalog tiers", async () => {
    let captured: AiDecideRequest | undefined;
    const candidates = [
      candidate("system.ai.gpt-6-1-sol", "frontier"),
      candidate("system.ai.gpt-6-1-terra", "advanced"),
      candidate("system.ai.gpt-6-1-luna", "fast"),
      candidate("databricks-claude-opus-4-8", "frontier", {
        publisher: "Anthropic",
      }),
      candidate("databricks-claude-sonnet-4-8", "advanced", {
        publisher: "Anthropic",
      }),
      candidate("databricks-claude-haiku-4-8", "fast", {
        publisher: "Anthropic",
      }),
    ];

    await selectWithAiDecide(
      {
        client,
        context: { messages: [{ role: "user", content: "Choose a model." }] },
        candidates,
        maxCandidates: 6,
      },
      {
        invoke: (_client, request) => {
          captured = request;
          return Promise.resolve(responseFor("choice_1"));
        },
      },
    );

    assert.deepEqual(
      new Set(candidateIds(captured)),
      new Set(["system.ai.gpt-6-1-luna", "databricks-claude-haiku-4-8"]),
    );
  });

  it("covers more than eight catalog families without a family allowlist", async () => {
    let captured: AiDecideRequest | undefined;
    const families = [
      "gpt",
      "claude",
      "grok",
      "gemini",
      "llama",
      "qwen",
      "glm",
      "kimi",
      "gpt-oss",
      "future-family",
    ];
    const candidates = families.flatMap((family) =>
      (["frontier", "fast"] as const).map((modelTier) => {
        const value = candidate(`catalog-${family}-${modelTier}`, modelTier);
        value.endpoint.family = family;
        value.endpoint.catalog!.family = family;
        return value;
      }),
    );
    await selectWithAiDecide(
      {
        client,
        context: { messages: [{ role: "user", content: "Review this change." }] },
        candidates,
      },
      {
        invoke: (_client, request) => {
          captured = request;
          return Promise.resolve(responseFor("choice_1"));
        },
      },
    );
    assert.equal(candidateIds(captured).length, families.length);
    assert.ok(candidateIds(captured).length > 8);
    assert.ok(candidateIds(captured).length <= AI_DECIDE_SELECTION_DEFAULTS.maxCandidates);
    assert.deepEqual(
      new Set(candidateIds(captured).map((id) => id.split("-").slice(1, -1).join("-"))),
      new Set(families),
    );
  });

  it("keeps useful quality, speed, and cost tradeoffs inside one ladder rung", async () => {
    let captured: AiDecideRequest | undefined;
    const quality = candidate("quality", "frontier");
    const speed = candidate("speed", "frontier");
    const cost = candidate("cost", "frontier");
    const dominated = candidate("dominated", "frontier");
    quality.endpoint.profile = { quality: 95, speed: 50, cost: 9 };
    speed.endpoint.profile = { quality: 80, speed: 95, cost: 5 };
    cost.endpoint.profile = { quality: 70, speed: 60, cost: 1 };
    dominated.endpoint.profile = { quality: 60, speed: 40, cost: 10 };
    await selectWithAiDecide(
      {
        client,
        context: { messages: [{ role: "user", content: "Choose an appropriate model." }] },
        candidates: [dominated, quality, speed, cost],
      },
      {
        invoke: (_client, request) => {
          captured = request;
          return Promise.resolve(responseFor("choice_1"));
        },
      },
    );
    assert.deepEqual(new Set(candidateIds(captured)), new Set(["quality", "speed", "cost"]));
  });

  it("bounds larger configured menus by choices and UTF-8 bytes without dropping reasoning modes from a retained model", async () => {
    let captured: AiDecideRequest | undefined;
    const efforts = ["low", "medium", "high", "xhigh", "max"] as const;
    const candidates = Array.from({ length: 60 }, (_, index) => {
      const value = candidate(`model-${index}`, "frontier", {
        reasoningEfforts: [...efforts],
      });
      value.endpoint.catalog!.family = `family-${index}`;
      return value;
    });
    await selectWithAiDecide(
      {
        client,
        context: { messages: [{ role: "user", content: "Plan the migration." }] },
        candidates,
        maxCandidates: 60,
      },
      {
        invoke: (_client, request) => {
          captured = request;
          return Promise.resolve(responseFor("choice_1"));
        },
      },
    );
    assert.ok(captured);
    assert.ok(aiDecideInputBytes(captured) <= AI_DECIDE_INPUT_BUDGET_BYTES);
    const criteria = Object.values(selectionCriteria(captured));
    assert.ok(criteria.length <= AI_DECIDE_MAX_CHOICES);
    assert.equal(criteria.length, candidateIds(captured).length * efforts.length);
  });

  it("does not compare unrelated benchmark scores or infer quality from model-name versions", async () => {
    let captured: AiDecideRequest | undefined;
    const older = candidate("gpt-1", "frontier");
    const newer = candidate("gpt-999", "frontier");
    for (const value of [older, newer]) {
      value.endpoint.catalog!.release_date = null;
      value.endpoint.catalog!.last_updated = null;
      value.endpoint.catalog!.rankings = [];
    }
    older.endpoint.catalog!.benchmarks = [
      { name: "Suite A", rank: 10, score: 10, task_count: 1, sources: [] },
    ];
    newer.endpoint.catalog!.benchmarks = [
      { name: "Suite B", rank: 1, score: 100, task_count: 1, sources: [] },
    ];
    await selectWithAiDecide(
      {
        client,
        context: { messages: [{ role: "user", content: "Review the patch." }] },
        candidates: [newer, older],
        maxCandidates: 1,
      },
      {
        invoke: (_client, request) => {
          captured = request;
          return Promise.resolve(responseFor("choice_1"));
        },
      },
    );
    assert.deepEqual(candidateIds(captured), ["gpt-1"]);
  });

  it("builds a catalog-driven family ladder when frontier models appear after old entries", async () => {
    let captured: AiDecideRequest | undefined;
    const older = Array.from({ length: 8 }, (_, index) => {
      const value = candidate(`system.ai.gpt-5-${index + 1}`, "frontier");
      value.endpoint.family = "gpt";
      value.endpoint.catalog!.release_date = `2025-${String(index + 1).padStart(2, "0")}-01`;
      return value;
    });
    const frontier = [
      candidate("system.ai.gpt-6-1-sol", "frontier"),
      candidate("system.ai.gpt-6-1-terra", "advanced"),
      candidate("system.ai.gpt-6-1-luna", "fast"),
    ];
    for (const value of frontier) {
      value.endpoint.family = "gpt";
      value.endpoint.catalog!.release_date = "2026-10-01";
      const tiers = new Set(value.endpoint.catalog?.tiers?.map(({ tier }) => tier));
      value.endpoint.profile = {
        quality: tiers.has("frontier") ? 95 : 80,
        speed: tiers.has("fast") ? 95 : 70,
        cost: tiers.has("fast") ? 1 : 5,
      };
    }

    await selectWithAiDecide(
      {
        client,
        context: { messages: [{ role: "user", content: "Choose a model." }] },
        candidates: [...older, ...frontier],
      },
      {
        invoke: (_client, request) => {
          captured = request;
          return Promise.resolve(responseFor("choice_1"));
        },
      },
    );

    assert.deepEqual(
      new Set(candidateIds(captured)),
      new Set(["system.ai.gpt-6-1-sol", "system.ai.gpt-6-1-luna"]),
    );
  });

  it("includes only eligible catalog tier use cases for Auto without mutating definitions", async () => {
    let captured: AiDecideRequest | undefined;
    const definitions: TierDefinition[] = [
      {
        id: "advanced",
        kind: "objective",
        description: "Discover and verify scope.",
        rule: "Measured",
        use_cases: ["Open-ended repository cleanup"],
      },
      {
        id: "fast",
        kind: "objective",
        description: "Focused work.",
        rule: "Latency",
        use_cases: [],
      },
      {
        id: "economy",
        kind: "objective",
        description: "Unrepresented tier.",
        rule: "Cost",
        use_cases: ["Explicit targets"],
      },
    ];
    const original = structuredClone(definitions);
    await selectWithAiDecide(
      {
        client,
        context: { messages: [{ role: "user", content: "Clean up the backlog." }] },
        candidates: [candidate("advanced-model", "advanced"), candidate("fast-model", "fast")],
        tierDefinitions: definitions,
      },
      {
        invoke: (_client, request) => {
          captured = request;
          return Promise.resolve(responseFor("choice_1"));
        },
      },
    );
    const state = captured?.state[0]?.type === "json" ? captured.state[0].data : undefined;
    assert.ok(state && !Array.isArray(state));
    assert.deepEqual(state.model_tier_definitions, [
      {
        id: "advanced",
        description: "Discover and verify scope.",
        use_cases: ["Open-ended repository cleanup"],
      },
      { id: "fast", description: "Focused work." },
    ]);
    assert.match(captured?.questions.selection?.instructions ?? "", /whole user turn/);
    (state.model_tier_definitions as Array<{ description: string }>)[0]!.description = "changed";
    assert.deepEqual(definitions, original);
  });

  it("rejects a supplied list without the requested tier", async () => {
    await assert.rejects(
      selectWithAiDecide({
        client,
        context: { messages: [{ role: "user", content: "Test" }] },
        candidates: [candidate("fast-model", "fast")],
        tier: "fast",
        tierDefinitions: [
          { id: "advanced", kind: "objective", description: "Advanced", rule: "Quality" },
        ],
      }),
      (error: unknown) => error instanceof AiDecideError && error.status === 400,
    );
  });

  it("keeps tier definitions while compacting oversized history", async () => {
    let captured: AiDecideRequest | undefined;
    const definitions: TierDefinition[] = [
      {
        id: "advanced",
        kind: "objective",
        description: "Discover scope.",
        rule: "Quality",
        use_cases: ["Verify records"],
      },
    ];
    await selectWithAiDecide(
      {
        client,
        context: {
          messages: Array.from({ length: 20 }, () => ({
            role: "user" as const,
            content: "界".repeat(4000),
          })),
        },
        candidates: [candidate("advanced-model", "advanced")],
        tierDefinitions: definitions,
      },
      {
        invoke: (_client, request) => {
          captured = request;
          return Promise.resolve(responseFor("choice_1"));
        },
      },
    );
    assert.ok(captured && aiDecideInputBytes(captured) <= AI_DECIDE_INPUT_BUDGET_BYTES);
    const state = captured.state[0]?.type === "json" ? captured.state[0].data : undefined;
    assert.ok(state && !Array.isArray(state));
    assert.deepEqual(state.model_tier_definitions, [
      { id: "advanced", description: "Discover scope.", use_cases: ["Verify records"] },
    ]);
    for (const description of Object.values(selectionCriteria(captured))) {
      assert.ok(offeredChoice(captured, description).model);
    }
  });

  it("drops use cases then descriptions before removing offered models", async () => {
    const definitions: TierDefinition[] = [
      {
        id: "advanced",
        kind: "objective",
        description: "D".repeat(16_000),
        rule: "Quality",
        use_cases: ["U".repeat(40_000)],
      },
    ];
    const original = structuredClone(definitions);
    let captured: AiDecideRequest | undefined;
    await selectWithAiDecide(
      {
        client,
        context: { messages: [{ role: "user", content: "Check the records." }] },
        candidates: [candidate("advanced-model", "advanced")],
        tier: "advanced",
        tierDefinitions: definitions,
      },
      {
        invoke: (_client, request) => {
          captured = request;
          return Promise.resolve(responseFor("choice_1"));
        },
      },
    );
    assert.ok(captured && aiDecideInputBytes(captured) <= AI_DECIDE_INPUT_BUDGET_BYTES);
    const state = captured.state[0]?.type === "json" ? captured.state[0].data : undefined;
    assert.ok(state && !Array.isArray(state));
    assert.equal(state.catalog_metadata_truncated, true);
    assert.deepEqual(state.model_tier_definitions, [{ id: "advanced" }]);
    assert.deepEqual(candidateIds(captured), ["advanced-model"]);
    assert.equal(captured.questions.selection?.instructions.includes("U".repeat(40_000)), false);
    assert.equal(captured.questions.selection?.instructions.includes("D".repeat(16_000)), false);
    assert.deepEqual(definitions, original);
  });

  it("restricts a catalog-tier tier and includes catalog-owned guidance", async () => {
    let captured: AiDecideRequest | undefined;
    const definition: TierDefinition = {
      id: "fast",
      kind: "objective",
      description: "Quick responses for focused work.",
      use_cases: ["Precisely specified edits with direct verification."],
      rule: "Use measured catalog latency.",
      fallback_rule: "Use the catalog fallback membership.",
    };
    await selectWithAiDecide(
      {
        client,
        context: { messages: [{ role: "user", content: "Choose a model." }] },
        candidates: [
          candidate("system.ai.gpt-frontier", "frontier"),
          candidate("system.ai.gpt-fast", "fast"),
        ],
        tier: "fast",
        tierDefinitions: [
          definition,
          {
            id: "frontier",
            kind: "objective",
            description: "Deep verification.",
            rule: "Quality",
            use_cases: ["Critical review"],
          },
        ],
      },
      {
        invoke: (_client, request) => {
          captured = request;
          return Promise.resolve(responseFor("choice_1"));
        },
      },
    );

    assert.deepEqual(candidateIds(captured), ["system.ai.gpt-fast"]);
    const state = captured?.state[0]?.type === "json" ? captured.state[0].data : undefined;
    assert.ok(state && !Array.isArray(state));
    assert.deepEqual(
      (state.model_tier_definitions as Array<{ id: string }>).map(({ id }) => id),
      ["fast", "frontier"],
    );
    const question = captured?.questions.selection;
    assert.equal(question?.type, "choice");
    assert.match(question?.instructions ?? "", /Quick responses for focused work/);
    assert.match(
      question?.instructions ?? "",
      /Precisely specified edits with direct verification/,
    );
    assert.match(question?.instructions ?? "", /Use measured catalog latency/);
    assert.match(question?.instructions ?? "", /Use the catalog fallback membership/);
  });

  it("sends catalog profile and task benchmark scores to AI Decide", async () => {
    let captured: AiDecideRequest | undefined;
    const scored = candidate("system.ai.gpt-scored", "frontier");
    scored.endpoint.profile = { quality: 91, speed: 72, cost: 4 };
    scored.endpoint.catalog!.capabilities.responses = false;
    scored.endpoint.catalog!.capabilities.apply_patch = false;
    scored.endpoint.catalog!.benchmarks = [
      {
        name: "Agentic Coding",
        rank: 2,
        score: 73.5,
        task_count: 3,
        published_at: "2026-12-01",
        variant: { reasoning_effort: "high" },
        sources: [],
      },
    ];

    await selectWithAiDecide(
      {
        client,
        context: { messages: [{ role: "user", content: "Implement this change." }] },
        candidates: [scored],
      },
      {
        invoke: (_client, request) => {
          captured = request;
          return Promise.resolve(responseFor("choice_1"));
        },
      },
    );

    assert.ok(captured);
    const state = captured.state[0]?.type === "json" ? captured.state[0].data : undefined;
    assert.ok(state && !Array.isArray(state));
    const candidates = state.candidates as Array<Record<string, unknown>>;
    assert.ok(String(candidates[0]?.key).includes(scored.endpoint.catalog!.name));
    const capabilities = candidates[0]?.capabilities as Record<string, unknown>;
    assert.equal(capabilities.tools, true);
    assert.equal("responses" in capabilities, false);
    assert.equal("apply_patch" in capabilities, false);
    assert.deepEqual(candidates[0]?.profile_scores, {
      quality: 91,
      speed: 72,
      cost: 4,
    });
    assert.deepEqual(candidates[0]?.benchmarks, [
      {
        name: "Agentic Coding",
        rank: 2,
        score: 73.5,
        task_count: 3,
        published_at: "2026-12-01",
        variant: { reasoning_effort: "high" },
      },
    ]);
  });

  it("filters only hard incompatibilities before the shortlist", async () => {
    let captured: AiDecideRequest | undefined;
    const eligibleFast = candidate("eligible-fast", "fast");
    eligibleFast.endpoint.family = "gpt";
    eligibleFast.endpoint.catalog!.family = "gpt";
    const eligibleThinking = candidate("eligible-thinking", "frontier");
    eligibleThinking.endpoint.family = "claude";
    eligibleThinking.endpoint.catalog!.family = "claude";
    const candidates = [
      eligibleFast,
      eligibleThinking,
      candidate("no-tools", "advanced", { tools: false }),
      candidate("custom", "advanced", { modelSource: "custom" }),
      candidate("starting", "advanced", { state: "NOT_READY" }),
      candidate("retired", "advanced", { status: "retired" }),
      candidate("small-output", "advanced", { outputLimit: 100 }),
      candidate("small-input", "advanced", { inputLimit: 100 }),
      candidate("small-context", "advanced", { contextLimit: 1_000 }),
    ];
    await selectWithAiDecide(
      {
        client,
        context: {
          messages: [{ role: "user", content: "Implement this" }],
          inputUpperBoundTokens: 900,
          expectedOutputTokens: 300,
        },
        candidates,
        requirements: { requiresTools: true },
      },
      {
        invoke: (_client, request) => {
          captured = request;
          return Promise.resolve(responseFor("choice_1"));
        },
      },
    );
    assert.ok(captured);
    const state = captured.state[0]?.type === "json" ? captured.state[0].data : undefined;
    assert.ok(state && !Array.isArray(state));
    assert.deepEqual((state.candidates as Array<{ id: string }>).map(({ id }) => id).sort(), [
      "eligible-fast",
      "eligible-thinking",
    ]);
  });

  it("keeps candidates with unpublished optional metadata without inventing values", async () => {
    let captured: AiDecideRequest | undefined;
    const endpoint = candidate("unknown-metadata", "advanced");
    endpoint.endpoint.catalog = undefined;
    await selectWithAiDecide(
      {
        client,
        context: { messages: [{ role: "user", content: "Explain the change." }] },
        candidates: [endpoint],
      },
      {
        invoke: (_client, request) => {
          captured = request;
          return Promise.resolve(responseFor("choice_1"));
        },
      },
    );
    assert.ok(captured);
    const state = captured.state[0]?.type === "json" ? captured.state[0].data : undefined;
    assert.ok(state && !Array.isArray(state));
    const [model] = state.candidates as Array<Record<string, unknown>>;
    assert.equal(model?.pricing, undefined);
    assert.equal(model?.limits, undefined);
    assert.equal(model?.latency, undefined);
    assert.equal(model?.rankings, undefined);
  });

  it("fails unknown and stale selections safely", async () => {
    await assert.rejects(
      selectWithAiDecide(
        {
          client,
          context: { messages: [{ role: "user", content: "Choose a model" }] },
          candidates: [candidate("eligible", "advanced")],
        },
        { invoke: () => Promise.resolve(responseFor("unknown")) },
      ),
      (error: unknown) => error instanceof AiDecideError && error.status === 502,
    );
    await assert.rejects(
      selectWithAiDecide(
        {
          client,
          context: { messages: [{ role: "user", content: "Choose a model" }] },
          candidates: [candidate("eligible", "advanced")],
          validateSelection: () => false,
        },
        { invoke: () => Promise.resolve(responseFor("choice_1")) },
      ),
      (error: unknown) => error instanceof AiDecideError && error.status === 409,
    );
  });

  it("excludes forced_tool_choice false models only when the request forces a tool call", async () => {
    const pool = (): AiDecideCandidate[] => {
      const glm = candidate("databricks-glm-5-1", "fast");
      const known = candidate("databricks-gpt-fast", "fast");
      const unknown = candidate("databricks-llama-fast", "fast");
      glm.endpoint.catalog!.capabilities.forced_tool_choice = false;
      known.endpoint.catalog!.capabilities.forced_tool_choice = true;
      delete unknown.endpoint.catalog!.capabilities.forced_tool_choice;
      return [glm, known, unknown];
    };
    const offered = async (requirements: AiDecideRequirements) => {
      let captured: AiDecideRequest | undefined;
      await selectWithAiDecide(
        {
          client,
          context: { messages: [{ role: "user", content: "Call the lookup tool." }] },
          candidates: pool(),
          tier: "fast",
          requirements,
        },
        {
          invoke: (_client, request) => {
            captured = request;
            return Promise.resolve(responseFor("choice_1"));
          },
        },
      );
      return candidateIds(captured).sort();
    };
    assert.deepEqual(await offered({ requiresTools: true, requiresForcedToolChoice: true }), [
      "databricks-gpt-fast",
      "databricks-llama-fast",
    ]);
    assert.deepEqual(await offered({ requiresTools: true }), [
      "databricks-glm-5-1",
      "databricks-gpt-fast",
      "databricks-llama-fast",
    ]);
  });

  it("offers only image-input models when the request carries images", async () => {
    const vision = candidate("databricks-gpt-vision", "fast");
    const textOnly = candidate("databricks-llama-fast", "fast");
    vision.endpoint.catalog!.modalities = { input: ["text", "image"], output: ["text"] };
    textOnly.endpoint.catalog!.modalities = { input: ["text"], output: ["text"] };
    let captured: AiDecideRequest | undefined;
    await selectWithAiDecide(
      {
        client,
        context: { messages: [{ role: "user", content: "Describe the picture." }] },
        candidates: [vision, textOnly],
        tier: "fast",
        requirements: { requiresImageInput: true },
      },
      {
        invoke: (_client, request) => {
          captured = request;
          return Promise.resolve(responseFor("choice_1"));
        },
      },
    );
    assert.deepEqual(candidateIds(captured), ["databricks-gpt-vision"]);
  });

  it("names the forced tool choice requirement when it leaves no candidate", async () => {
    const glm = candidate("databricks-glm-5-1", "fast");
    glm.endpoint.catalog!.capabilities.forced_tool_choice = false;
    await assert.rejects(
      selectWithAiDecide(
        {
          client,
          context: { messages: [{ role: "user", content: "Call the lookup tool." }] },
          candidates: [glm],
          tier: "fast",
          requirements: { requiresForcedToolChoice: true },
        },
        { invoke: () => Promise.resolve(responseFor("choice_1")) },
      ),
      /forced tool choice/,
    );
  });

  it("propagates caller cancellation and timeout configuration", async () => {
    const reason = new Error("cancelled");
    const signal = AbortSignal.abort(reason);
    await assert.rejects(
      selectWithAiDecide(
        {
          client,
          context: { messages: [{ role: "user", content: "Choose a model" }] },
          candidates: [candidate("eligible", "advanced")],
          signal,
          timeoutMs: 321,
        },
        {
          invoke: (_client, _request, receivedSignal, timeoutMs) => {
            assert.equal(receivedSignal, signal);
            assert.equal(timeoutMs, 321);
            return Promise.reject(receivedSignal.reason);
          },
        },
      ),
      (error: unknown) => error === reason,
    );
  });

  it("reports a missing ai-functions scope once, without echoing the upstream body", async () => {
    const workspace: WorkspaceFetchClient = {
      getHost: () => "https://workspace.invalid",
      authenticate: (headers) => headers.set("authorization", "Bearer secret-token"),
    };
    const fetched = spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json(
        {
          error_code: 403,
          message:
            "Provided access token secret-token does not have required scopes: ai-functions " +
            "[ReqId: 9e458332-2165-4dc0-aa45-37570fe3367c]",
        },
        { status: 403 },
      ),
    );
    try {
      await assert.rejects(
        selectWithAiDecide({
          client: workspace,
          context: { messages: [{ role: "user", content: "Test" }] },
          candidates: [candidate("eligible", "advanced")],
        }),
        (error: unknown) => {
          assert.ok(error instanceof AiDecideError);
          assert.equal(error.status, 403);
          assert.equal(error.upstream, true);
          assert.equal(
            error.message,
            "Databricks AI Decide failed with HTTP 403: the access token is missing the " +
              "required ai-functions scope. Add ai-functions to the scopes of the configured " +
              "Databricks credential, sign in again and retry. " +
              "[ReqId: 9e458332-2165-4dc0-aa45-37570fe3367c]",
          );
          return true;
        },
      );
      assert.equal(fetched.mock.calls.length, 1);
    } finally {
      fetched.mockRestore();
    }
  });

  it("keeps the upstream detail for other failures and reads a header request id", async () => {
    const workspace: WorkspaceFetchClient = {
      getHost: () => "https://workspace.invalid",
      authenticate: () => {},
    };
    const request = {
      state: [{ type: "text" as const, text: "Test" }],
      questions: {},
      options: { version: "2.0" as const },
    };
    const fetched = spyOn(globalThis, "fetch");
    const invoke = async (status: number, body: string, headers?: Record<string, string>) => {
      fetched.mockResolvedValueOnce(new Response(body, { status, headers }));
      try {
        await invokeAiDecide(workspace, request, new AbortController().signal, 1_000);
      } catch (error) {
        assert.ok(error instanceof AiDecideError);
        assert.equal(error.status, status);
        return error.message;
      }
      return assert.fail("Expected the request to fail");
    };
    try {
      assert.equal(
        await invoke(403, "User is not permitted."),
        "Databricks AI Decide failed with HTTP 403: User is not permitted.",
      );
      assert.equal(
        await invoke(403, "Token does not have required scopes: sql"),
        "Databricks AI Decide failed with HTTP 403: Token does not have required scopes: sql",
      );
      assert.match(
        await invoke(403, "Token does not have required scopes: sql, ai-functions", {
          "x-request-id": "request-7",
        }),
        /missing the required ai-functions scope.*\[ReqId: request-7\]$/,
      );
      const redacted = await invoke(403, "Missing scope: ai-functions [ReqId: secret.value]", {
        "x-request-id": "Bearer secret-token",
        "x-databricks-request-id": "request-8",
      });
      assert.doesNotMatch(redacted, /secret/);
      assert.match(redacted, /\[ReqId: request-8\]$/);
    } finally {
      fetched.mockRestore();
    }
  });
});

function candidate(
  id: string,
  modelTier: Tier,
  options: {
    publisher?: string;
    reasoningEfforts?: AiDecideCandidate["endpoint"]["reasoningEfforts"];
    tools?: boolean;
    modelSource?: AiDecideCandidate["endpoint"]["modelSource"];
    state?: string;
    status?: "active" | "deprecated" | "retired";
    outputLimit?: number;
    inputLimit?: number;
    contextLimit?: number;
  } = {},
): AiDecideCandidate {
  const catalog = fixtureCatalogRecord(id, {
    publisher: options.publisher ?? "OpenAI",
    status: options.status ?? "active",
    limits: {
      context: options.contextLimit ?? 128_000,
      input: options.inputLimit ?? 120_000,
      output: options.outputLimit ?? 8_000,
    },
    average_price: {
      USD: {
        unit: "per_million_tokens",
        rates: {
          input: modelTier === "fast" ? 0.2 : 2,
          output: modelTier === "fast" ? 0.8 : 8,
          cache_read: 0.1,
          cache_write: 0.3,
        },
      },
      DBU: { unit: "per_million_tokens", rates: { input: 1, output: 2 } },
    },
    rankings:
      modelTier === "frontier"
        ? [
            {
              domain: "agent",
              category: "coding",
              rank: 1,
              published_at: "2026-12-01",
              sources: [],
              metric: "score",
              score: 0.9,
              lower: 0.8,
              upper: 1,
              observations: 10,
              sessions: 5,
            },
          ]
        : [],
    latency: {
      score: modelTier === "fast" ? 1 : 10,
      measurements: {
        time_to_first_token_ms: modelTier === "fast" ? 50 : 500,
        output_tokens_per_second: modelTier === "fast" ? 100 : 20,
        successful_run_count: 10,
        completion_token_count: 1_000,
        measured_at: "2026-12-01T00:00:00Z",
      },
    },
  });
  catalog.evidence = [
    {
      id,
      source: "fixture",
      source_model: id,
      dataset: "artificial-analysis",
      name: "intelligence_index",
      score: 50,
      usable: true,
      sources: [],
      fetched_at: "2026-12-01T00:00:00Z",
      metadata: {
        capability_revision: 1,
        capability_level: modelTier === "frontier" ? 2 : modelTier === "advanced" ? 1 : 0,
      },
    },
  ];
  catalog.tiers = [
    {
      tier: modelTier,
      basis: "measured",
      reason: `${id} belongs to ${modelTier}.`,
      evidence: [],
    },
    ...(modelTier === "frontier"
      ? [
          {
            tier: "advanced" as const,
            basis: "measured" as const,
            reason: `${id} inherits advanced membership.`,
            evidence: [],
          },
        ]
      : []),
  ];
  return {
    endpoint: {
      name: id,
      displayName: id,
      task: "llm/v1/chat",
      state: options.state ?? "READY",
      modelSource: options.modelSource ?? "foundation",
      supportsTools: options.tools ?? true,
      supportsStructuredOutput: true,
      reasoningEfforts: options.reasoningEfforts ?? [],
      catalog,
    },
    route: { id: "responses", description: "Direct Unified Responses route." },
  };
}

function responseFor(choice: string) {
  return {
    response: {
      answers: {
        selection: {
          type: "choice",
          choice,
          confidence: 1,
        },
      },
    },
    metadata: { version: "2.0" },
    error_message: null,
  };
}

function selectionCriteria(request: AiDecideRequest): Record<string, string> {
  const question = request.questions.selection;
  assert.equal(question?.type, "choice");
  return question.criteria;
}

function offeredChoice(request: AiDecideRequest, description: string) {
  const choice = JSON.parse(description) as { candidate: string; reasoning_effort: string };
  const state = request.state[0]?.type === "json" ? request.state[0].data : undefined;
  assert.ok(state && !Array.isArray(state));
  const candidates = state.candidates as Array<{ key: string; id: string; route: { id: string } }>;
  const candidate = candidates.find(({ key }) => key === choice.candidate);
  return {
    model: candidate?.id,
    route: candidate?.route.id,
    reasoning_effort: choice.reasoning_effort,
  };
}

function candidateIds(request: AiDecideRequest | undefined): string[] {
  assert.ok(request);
  const state = request.state[0]?.type === "json" ? request.state[0].data : undefined;
  assert.ok(state && !Array.isArray(state));
  return (state.candidates as Array<{ id: string }>).map(({ id }) => id);
}

function sequenceClock(...values: number[]): () => number {
  let index = 0;
  return () => values[index++] ?? values.at(-1) ?? 0;
}
