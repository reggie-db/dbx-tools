import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import type { WorkspaceFetchClient } from "@dbx-tools/auth-fetch";
import type { ModelGroup, TierDefinition } from "@dbx-tools/dbx-model-catalog/browser";
import { experimental_decide } from "ai";
import {
  AI_DECIDE_INPUT_BUDGET_BYTES,
  AI_DECIDE_MAX_CHOICES,
  DEFAULT_AI_DECIDE_MAX_CANDIDATES,
  AiDecideError,
  aiDecideInputBytes,
  createDatabricksDecisionModel,
  selectWithAiDecide,
  type AiDecideCandidate,
  type AiDecideRequest,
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

  it("sends one v2 request across catalog groups and validates the selected combination", async () => {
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
        objective: "automatic",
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
    assert.equal(result.observation.objective, "automatic");
    assert.equal(result.observation.confidence, 0.81);
    assert.equal(result.observation.explanation, undefined);
    assert.equal(result.observation.preparationMs, 4);
    assert.equal(result.observation.routerMs, 11);
  });

  it("retains the service's ranked model and effort choices without conflating confidence", async () => {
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
        ["second", undefined, 0.4],
        ["first", "low", 0.1],
      ],
    );
    assert.equal(selection.observation.confidence, 0.7);
    selection.alternatives![0]!.endpoint.name = "changed";
    assert.equal(candidates[1]!.endpoint.name, "second");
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
        objective: "frontier",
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
        objective: "frontier",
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

  it("preserves cross-family representatives across catalog groups", async () => {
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
      (["frontier", "fast"] as const).map((modelGroup) => {
        const value = candidate(`catalog-${family}-${modelGroup}`, modelGroup);
        value.endpoint.family = family;
        value.endpoint.catalog!.family = family;
        return value;
      }),
    );
    await selectWithAiDecide(
      {
        client,
        context: { routingMessages: [{ role: "user", content: "Review this change." }] },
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
    assert.ok(candidateIds(captured).length <= DEFAULT_AI_DECIDE_MAX_CANDIDATES);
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
        context: { routingMessages: [{ role: "user", content: "Choose an appropriate model." }] },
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
        context: { routingMessages: [{ role: "user", content: "Plan the migration." }] },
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
        context: { routingMessages: [{ role: "user", content: "Review the patch." }] },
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
      const groups = new Set(value.endpoint.catalog?.tiers?.map(({ tier }) => tier));
      value.endpoint.profile = {
        quality: groups.has("frontier") ? 95 : 80,
        speed: groups.has("fast") ? 95 : 70,
        cost: groups.has("fast") ? 1 : 5,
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

  it("includes only eligible catalog group use cases for Auto without mutating definitions", async () => {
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
        description: "Unrepresented group.",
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
        modelGroupDefinitions: definitions,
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
    assert.deepEqual(state.model_group_definitions, [
      {
        id: "advanced",
        description: "Discover and verify scope.",
        use_cases: ["Open-ended repository cleanup"],
      },
      { id: "fast", description: "Focused work." },
    ]);
    assert.match(captured?.questions.selection?.instructions ?? "", /whole user turn/);
    (state.model_group_definitions as Array<{ description: string }>)[0]!.description = "changed";
    assert.deepEqual(definitions, original);
  });

  it("rejects a supplied list without the requested group", async () => {
    await assert.rejects(
      selectWithAiDecide({
        client,
        context: { messages: [{ role: "user", content: "Test" }] },
        candidates: [candidate("fast-model", "fast")],
        objective: "fast",
        modelGroupDefinitions: [
          { id: "advanced", kind: "objective", description: "Advanced", rule: "Quality" },
        ],
      }),
      (error: unknown) => error instanceof AiDecideError && error.status === 400,
    );
  });

  it("keeps group definitions while compacting oversized history", async () => {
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
        modelGroupDefinitions: definitions,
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
    assert.deepEqual(state.model_group_definitions, [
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
        objective: "advanced",
        modelGroupDefinitions: definitions,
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
    assert.deepEqual(state.model_group_definitions, [{ id: "advanced" }]);
    assert.deepEqual(candidateIds(captured), ["advanced-model"]);
    assert.equal(captured.questions.selection?.instructions.includes("U".repeat(40_000)), false);
    assert.equal(captured.questions.selection?.instructions.includes("D".repeat(16_000)), false);
    assert.deepEqual(definitions, original);
  });

  it("restricts a catalog-group objective and includes catalog-owned guidance", async () => {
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
        objective: "fast",
        modelGroupDefinitions: [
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
      (state.model_group_definitions as Array<{ id: string }>).map(({ id }) => id),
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
});

function candidate(
  id: string,
  modelGroup: ModelGroup,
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
          input: modelGroup === "fast" ? 0.2 : 2,
          output: modelGroup === "fast" ? 0.8 : 8,
          cache_read: 0.1,
          cache_write: 0.3,
        },
      },
      DBU: { unit: "per_million_tokens", rates: { input: 1, output: 2 } },
    },
    rankings:
      modelGroup === "frontier"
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
      score: modelGroup === "fast" ? 1 : 10,
      measurements: {
        time_to_first_token_ms: modelGroup === "fast" ? 50 : 500,
        output_tokens_per_second: modelGroup === "fast" ? 100 : 20,
        successful_run_count: 10,
        completion_token_count: 1_000,
        measured_at: "2026-12-01T00:00:00Z",
      },
    },
  });
  catalog.tiers = [
    {
      tier: modelGroup,
      basis: "measured",
      reason: `${id} belongs to ${modelGroup}.`,
      evidence: [],
    },
    ...(modelGroup === "frontier"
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
  const candidates = state.candidates as Array<{ key: string; id: string }>;
  return {
    model: candidates.find(({ key }) => key === choice.candidate)?.id,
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
