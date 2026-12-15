import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import type { WorkspaceClient } from "@databricks/appkit";
import type { TierDefinition } from "@dbx-tools/dbx-model-catalog/browser";
import type { AiDecideRequest } from "@dbx-tools/model";
import type { ServingEndpointSummary } from "@dbx-tools/shared-model";

import type { ProbeStore } from "../src/_probe-cache.ts";
import { aiDecideCandidates, AiDecideRouterService } from "../src/ai-decide.ts";

describe("AiDecideRouterService", () => {
  it("normalizes gateway context and delegates exactly one shared selector call", async () => {
    const requests: AiDecideRequest[] = [];
    const service = new AiDecideRouterService((_client, request) => {
      requests.push(request);
      return Promise.resolve(responseFor("choice_1"));
    });

    const result = await service.select(
      {
        source: "gateway",
        protocol: "openai-chat",
        body: {
          messages: [
            { role: "system", content: "Answer accurately." },
            { role: "user", content: "Design a safe migration." },
            { role: "assistant", content: "I will inspect the current implementation." },
            { role: "user", content: "Implement it with rollback tests." },
          ],
          authorization: "do-not-send",
          tools: [{ function: { arguments: "do-not-send" } }],
          max_output_tokens: 2_000,
        },
      },
      aiDecideCandidates(
        [endpoint("fast", "advanced"), endpoint("thinking", "advanced")],
        "gateway",
        "Gateway transport.",
      ),
      {} as WorkspaceClient,
      { objective: "advanced", requirements: { requiresTools: true } },
    );

    assert.equal(requests.length, 1);
    const request = requests[0]!;
    const state = request.state[0]?.type === "json" ? request.state[0].data : undefined;
    assert.ok(state && !Array.isArray(state));
    assert.equal(state.current_request, "Implement it with rollback tests.");
    assert.equal(JSON.stringify(state).includes("do-not-send"), false);
    assert.equal(state.objective, "advanced");
    assert.equal(
      (state.requirements as { expected_output_tokens?: number }).expected_output_tokens,
      2_000,
    );
    assert.equal(result.endpoint.name, "fast");
    assert.equal(result.observation.objective, "advanced");
  });

  for (const objective of ["automatic", "fast"] as const) {
    it(`forwards catalog task guidance and use cases for ${objective} selection`, async () => {
      const definitions: readonly TierDefinition[] = [
        {
          id: "fast",
          kind: "objective",
          description: "Low-latency tasks with straightforward requirements.",
          use_cases: ["Answer a short factual question."],
          rule: "Published speed evidence qualifies this group.",
        },
        {
          id: "frontier",
          kind: "objective",
          description: "Tasks requiring the strongest applicable reasoning evidence.",
          use_cases: ["Review a cross-package security migration."],
          rule: "Published capability evidence qualifies this group.",
        },
      ];
      const requests: AiDecideRequest[] = [];
      const service = new AiDecideRouterService((_client, request) => {
        requests.push(request);
        return Promise.resolve(responseFor("choice_1"));
      });
      try {
        await service.select(
          {
            source: "messages",
            messages: [{ role: "user", content: "Explain this function." }],
          },
          aiDecideCandidates(
            [endpoint("fast", "fast"), endpoint("thinking", "frontier")],
            "gateway",
            "Gateway transport.",
          ),
          {} as WorkspaceClient,
          { objective, modelGroupDefinitions: definitions },
        );

        assert.equal(requests.length, 1);
        const request = JSON.stringify(requests[0]);
        const expected = definitions.filter(
          (definition) => objective === "automatic" || definition.id === objective,
        );
        for (const definition of expected) {
          assert.ok(request.includes(definition.description));
          for (const useCase of definition.use_cases ?? []) assert.ok(request.includes(useCase));
        }
      } finally {
        service.dispose();
      }
    });
  }

  it("uses protocol decoders only for the disposable projection and preserves source bodies", async () => {
    const observed: string[] = [];
    const service = new AiDecideRouterService((_client, request) => {
      const state = request.state[0]?.type === "json" ? request.state[0].data : undefined;
      assert.ok(state && !Array.isArray(state));
      observed.push(String(state.current_request));
      return Promise.resolve(responseFor("choice_1"));
    });
    const cases = [
      {
        protocol: "openai-chat" as const,
        body: {
          messages: [{ role: "user", content: "Chat request" }],
          metadata: { retained: true },
        },
      },
      {
        protocol: "anthropic-messages" as const,
        body: {
          system: [{ type: "text", text: "Use the repository conventions." }],
          messages: [
            {
              role: "assistant",
              content: [
                {
                  type: "tool_use",
                  id: "tool-1",
                  name: "inspect",
                  input: { path: "src/index.ts" },
                },
              ],
            },
            {
              role: "user",
              content: [
                {
                  type: "tool_result",
                  tool_use_id: "tool-1",
                  content: [{ type: "text", text: "export const value = 1;" }],
                },
                { type: "text", text: "Claude request" },
              ],
            },
          ],
          metadata: { retained: true },
        },
      },
      {
        protocol: "openai-responses" as const,
        body: {
          instructions: "Use the repository conventions.",
          input: [
            { type: "reasoning", summary: [{ type: "summary_text", text: "Plan" }] },
            {
              type: "message",
              role: "user",
              content: [{ type: "input_text", text: "Responses request" }],
            },
          ],
          metadata: { retained: true },
        },
      },
    ];
    for (const value of cases) {
      const before = structuredClone(value.body);
      await service.select(
        { source: "gateway", protocol: value.protocol, body: value.body },
        aiDecideCandidates([endpoint("fast", "fast")], "gateway", "Gateway transport."),
        {} as WorkspaceClient,
      );
      assert.deepEqual(value.body, before);
    }
    assert.deepEqual(observed, ["Chat request", "Claude request", "Responses request"]);
  });

  it("accepts already-decoded AI SDK messages without protocol conversion", async () => {
    let currentRequest = "";
    const service = new AiDecideRouterService((_client, request) => {
      const state = request.state[0]?.type === "json" ? request.state[0].data : undefined;
      assert.ok(state && !Array.isArray(state));
      currentRequest = String(state.current_request);
      return Promise.resolve(responseFor("choice_1"));
    });
    await service.select(
      {
        source: "messages",
        messages: [{ role: "user", content: "OpenCode request" }],
      },
      aiDecideCandidates([endpoint("fast", "fast")], "opencode", "Native OpenCode route."),
      {} as WorkspaceClient,
    );
    assert.equal(currentRequest, "OpenCode request");
  });

  it("reuses an identity-scoped successful availability probe", async () => {
    const values = new Map<string, unknown>();
    const probeStore: ProbeStore = {
      get: (key) => Promise.resolve(values.get(key)),
      set: (key, value) => {
        values.set(key, value);
        return Promise.resolve();
      },
    };
    let calls = 0;
    const invoke = () => {
      calls += 1;
      return Promise.resolve(responseFor("choice_1"));
    };
    const candidates = aiDecideCandidates(
      [endpoint("fast", "fast"), endpoint("thinking", "frontier")],
      "gateway",
      "Gateway transport.",
    );
    const client = {} as WorkspaceClient;
    const first = new AiDecideRouterService(invoke, probeStore);
    const second = new AiDecideRouterService(invoke, probeStore);

    assert.equal(await first.isEnabled(candidates, client), true);
    assert.equal(await second.isEnabled(candidates, client), true);
    assert.equal(calls, 1);
    first.dispose();
    second.dispose();
  });
});

function endpoint(
  name: string,
  modelGroup: "frontier" | "advanced" | "fast" | "economy",
): ServingEndpointSummary {
  return {
    name,
    displayName: name,
    task: "llm/v1/chat",
    state: "READY",
    modelSource: "foundation",
    supportsTools: true,
    supportsStructuredOutput: true,
    catalog: {
      id: name,
      name,
      publisher: "Test",
      description: name,
      type: "chat",
      status: "active",
      aliases: [],
      tasks: ["llm/v1/chat"],
      use_cases: [],
      notices: [],
      modalities: { input: ["text"], output: ["text"] },
      capabilities: {
        tools: true,
        structured_output: true,
        responses: false,
        apply_patch: false,
        web_search: false,
      },
      availability: {},
      price: {},
      average_price: {},
      rankings: [],
      benchmarks: [],
      sources: {},
      tiers: [
        {
          tier: modelGroup,
          basis: "measured",
          reason: `${name} belongs to ${modelGroup}.`,
          evidence: [],
        },
      ],
    },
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
