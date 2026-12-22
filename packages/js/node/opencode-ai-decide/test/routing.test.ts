import assert from "node:assert/strict";

import { describe, it } from "node:test";
import type { TierDefinition } from "@dbx-tools/dbx-model-catalog/browser";
import { codeSelector, codeSelectors } from "@dbx-tools/opencode-model-provider/api";

import type { OpenCodeStoredMessage } from "../src/messages.ts";
import {
  CodeAffinitySchema,
  CODE_SELECTION_METADATA_KEY,
  CodeSelectionSchema,
  hasOutputSince,
  isAvailabilityFailure,
  isTopLevelToolSchemaFailure,
  outputCheckpoint,
  reuseAffinity,
  routingTurn,
  type CodeAffinity,
} from "../src/routing.ts";

const definitions: TierDefinition[] = [
  {
    id: "frontier",
    kind: "objective",
    description: "Highest capability.",
    rule: "Top quality cohort.",
  },
  {
    id: "fast",
    kind: "objective",
    description: "Quick responses.",
    rule: "Fast latency cohort.",
  },
];

const affinity: CodeAffinity = {
  selector: "auto",
  turn: "user-1",
  model: "databricks-gpt-test",
  reasoningEffort: "high",
};

describe("OpenCode routing affinity", () => {
  it("derives selector names from catalog group identifiers", () => {
    assert.deepEqual(
      codeSelectors(definitions).map(({ id, name }) => ({ id, name })),
      [
        { id: "auto", name: "AI Decide - Auto" },
        { id: "frontier", name: "AI Decide - Frontier" },
        { id: "fast", name: "AI Decide - Fast" },
      ],
    );
  });

  it("recognizes availability failures without substituting for validation, auth, or cancellation", () => {
    for (const status of [404, 408, 429, 500, 503, 599]) {
      assert.equal(
        isAvailabilityFailure({ type: "provider.invalid-request", status, message: "Failed." }),
        true,
      );
    }
    for (const type of [
      "provider.no-route",
      "provider.transport",
      "provider.timeout",
      "provider.internal",
    ]) {
      assert.equal(isAvailabilityFailure({ type, message: "Unavailable." }), true);
    }
    for (const error of [
      {
        type: "provider.auth",
        status: 403,
        message: "Endpoint system.ai.claude-haiku-5-5 has a rate limit set to 0.",
      },
      {
        type: "provider.invalid-request",
        status: 400,
        message:
          "tools.34.custom.input_schema: input_schema does not support oneOf, allOf, or anyOf at the top level",
      },
    ]) {
      assert.equal(isAvailabilityFailure(error), error.status === 403);
      assert.equal(isTopLevelToolSchemaFailure(error), error.status === 400);
    }
    for (const error of [
      { type: "provider.invalid-request", status: 400, message: "Invalid tools." },
      { type: "provider.auth", status: 403, message: "Unauthorized." },
      { type: "provider.auth", status: 503, message: "Authentication unavailable." },
      { type: "provider.content-filter", message: "Blocked." },
      { type: "provider.content-filter", status: 500, message: "Blocked." },
      { type: "aborted", message: "Cancelled." },
      { type: "aborted", status: 408, message: "Cancelled." },
    ]) {
      assert.equal(isAvailabilityFailure(error), false);
    }
  });

  it("distinguishes prior-step output from content streamed by the failed attempt", () => {
    const previous = {
      type: "assistant",
      id: "a1",
      content: [{ type: "text", text: "Prior answer" }],
    };
    const messages = [previous] as unknown as OpenCodeStoredMessage[];
    const checkpoint = outputCheckpoint(messages);
    assert.equal(hasOutputSince(messages, checkpoint), false);
    assert.equal(
      hasOutputSince(
        [
          ...messages,
          { type: "assistant", id: "a2", content: [] },
        ] as unknown as OpenCodeStoredMessage[],
        checkpoint,
      ),
      false,
    );
    previous.content[0]!.text += " changed";
    assert.equal(hasOutputSince(messages, checkpoint), true);
    assert.equal(
      hasOutputSince(
        [
          { type: "assistant", id: "a2", content: [{ type: "text", text: "Partial" }] },
        ] as unknown as OpenCodeStoredMessage[],
        checkpoint,
      ),
      true,
    );
  });

  it("owns the durable native-client selection metadata contract", () => {
    assert.equal(CODE_SELECTION_METADATA_KEY, "dbx-tools.ai-decide.selection");
    assert.deepEqual(
      CodeSelectionSchema.parse({
        kind: "ai-decide.model-selected",
        text: "AI Decide - Auto selected GPT Test (high).",
        selector: {
          id: "auto",
          name: "AI Decide - Auto",
          objective: "automatic",
        },
        turn: "user-1",
        model: {
          providerID: "databricks",
          id: "primary/databricks-gpt-test",
          name: "GPT Test",
          variant: "high",
        },
      }),
      {
        kind: "ai-decide.model-selected",
        text: "AI Decide - Auto selected GPT Test (high).",
        selector: {
          id: "auto",
          name: "AI Decide - Auto",
          objective: "automatic",
        },
        turn: "user-1",
        model: {
          providerID: "databricks",
          id: "primary/databricks-gpt-test",
          name: "GPT Test",
          variant: "high",
        },
      },
    );
  });

  it("validates persisted affinity with the shared decision and effort contracts", () => {
    const stored = {
      ...affinity,
      observation: {
        selectedModel: affinity.model,
        objective: "automatic",
        route: affinity.model,
        preparationMs: 0,
        routerMs: 0,
      },
    };
    assert.deepEqual(CodeAffinitySchema.parse(stored), stored);
    assert.equal(
      CodeAffinitySchema.safeParse({ ...affinity, reasoningEffort: "unsupported" }).success,
      false,
    );
    assert.equal(
      CodeAffinitySchema.safeParse({
        ...stored,
        observation: { ...stored.observation, objective: "unsupported" },
      }).success,
      false,
    );
    assert.equal(CodeAffinitySchema.safeParse({ ...stored, unexpected: true }).success, false);
  });

  it("reuses affinity according to session, turn, adaptive, and step modes", () => {
    assert.equal(reuseAffinity(affinity, "auto", "user-2", "session"), affinity);
    assert.equal(reuseAffinity(affinity, "auto", "user-1", "turn"), affinity);
    assert.equal(reuseAffinity(affinity, "auto", "user-1", "adaptive"), affinity);
    assert.equal(reuseAffinity(affinity, "auto", "user-2", "turn"), undefined);
    assert.equal(reuseAffinity(affinity, "auto", "user-2", "adaptive"), undefined);
    assert.equal(reuseAffinity(affinity, "auto", "user-1", "step"), undefined);
    assert.equal(reuseAffinity(affinity, "advanced", "user-1", "session"), undefined);
  });

  it("uses the latest persisted user message as the clean turn boundary", () => {
    const messages = [
      user("user-1", "First request"),
      user("user-2", "Continue with the migration"),
    ] satisfies OpenCodeStoredMessage[];
    assert.equal(routingTurn(messages), "user-2");
    assert.equal(routingTurn([]), "no-user");
  });

  it("maps dynamic selectors to catalog-owned objectives", () => {
    assert.equal(codeSelector("auto", definitions)?.objective, "automatic");
    assert.equal(codeSelector("frontier", definitions)?.objective, "frontier");
    assert.equal(codeSelector("fast", definitions)?.objective, "fast");
    assert.equal(codeSelector("unknown", definitions), undefined);
  });
});

function user(id: string, text: string): OpenCodeStoredMessage {
  return {
    id,
    type: "user",
    time: { created: 1 },
    text,
  };
}
