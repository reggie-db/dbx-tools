import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseOpts } from "@dbx-tools/shared-core";

import {
  AI_DECIDE_SERVICE_ID,
  AiDecideObservationSchema,
  AiDecideUncertaintyPolicySchema,
} from "../src/ai-decide.ts";
import { ReasoningEffortSchema } from "../src/contracts.ts";
import { ModelTokenUsageSchema } from "../src/events.ts";

describe("AI Decide policy and observation contracts", () => {
  it("owns uncertainty defaults, numeric configuration, bounds, and disabling", () => {
    assert.deepEqual(AiDecideUncertaintyPolicySchema.parse({}), {
      probabilityMargin: 0.1,
      confidenceThreshold: 0.6,
    });
    assert.deepEqual(
      AiDecideUncertaintyPolicySchema.parse({ probabilityMargin: "0", confidenceThreshold: "0" }),
      { probabilityMargin: 0, confidenceThreshold: 0 },
    );
    for (const field of ["probabilityMargin", "confidenceThreshold"] as const) {
      for (const value of [-0.01, 1.01, Number.NaN, Number.POSITIVE_INFINITY, "invalid"]) {
        assert.equal(AiDecideUncertaintyPolicySchema.safeParse({ [field]: value }).success, false);
      }
    }
    assert.equal(AiDecideUncertaintyPolicySchema.safeParse({ unknown: 1 }).success, false);
  });

  it("resolves configured values through the owning schema's environment metadata", () => {
    const { probabilityMargin, confidenceThreshold } = AiDecideUncertaintyPolicySchema.shape;
    assert.equal(probabilityMargin.meta()?.env, "AI_DECIDE_UNCERTAINTY_MARGIN");
    assert.equal(confidenceThreshold.meta()?.env, "AI_DECIDE_UNCERTAINTY_CONFIDENCE_THRESHOLD");
    assert.deepEqual(
      parseOpts(AiDecideUncertaintyPolicySchema, null, {
        [String(probabilityMargin.meta()?.env)]: "0.2",
        [String(confidenceThreshold.meta()?.env)]: "0.75",
      }),
      { probabilityMargin: 0.2, confidenceThreshold: 0.75 },
    );
  });

  it("preserves raw and resolved selections through the serialized observation boundary", () => {
    const observation = {
      selectedModel: "opus",
      reasoningEffort: "high",
      route: "profile-b",
      tier: "auto",
      decisionService: AI_DECIDE_SERVICE_ID,
      decisionModel: "decision-backend",
      usage: { inputTokens: 0, outputTokens: 2, totalTokens: 2 },
      rawSelection: {
        choice: "choice_3",
        selectedModel: "glm",
        reasoningEffort: "low",
        route: "profile-a",
      },
      uncertaintyReason: "narrow-margin-and-low-confidence",
      confidence: 0.4,
      probabilities: { opus: 0.49, glm: 0.51 },
      preparationMs: 1,
      routerMs: 2,
    };
    assert.deepEqual(AiDecideObservationSchema.parse(observation), observation);
    assert.equal(AiDecideObservationSchema.shape.reasoningEffort.unwrap(), ReasoningEffortSchema);
    assert.equal(AiDecideObservationSchema.shape.usage.unwrap(), ModelTokenUsageSchema);
    assert.equal(
      AiDecideObservationSchema.safeParse({ ...observation, decisionModel: "bad\nheader" }).success,
      false,
    );
    assert.equal(
      AiDecideObservationSchema.safeParse({ ...observation, usage: { inputTokens: -1 } }).success,
      false,
    );
    assert.equal(
      AiDecideObservationSchema.shape.rawSelection.unwrap().shape.reasoningEffort.unwrap(),
      ReasoningEffortSchema,
    );
    assert.equal(
      AiDecideObservationSchema.safeParse({ ...observation, uncertaintyReason: "unsupported" })
        .success,
      false,
    );
    assert.equal(
      AiDecideObservationSchema.safeParse({
        ...observation,
        rawSelection: { ...observation.rawSelection, reasoningEffort: "unsupported" },
      }).success,
      false,
    );
    assert.equal(
      AiDecideObservationSchema.safeParse({
        ...observation,
        rawSelection: { ...observation.rawSelection, unknown: true },
      }).success,
      false,
    );
    assert.equal(
      AiDecideObservationSchema.safeParse({
        ...observation,
        rawSelection: undefined,
        uncertaintyReason: undefined,
      }).success,
      true,
    );
  });
});
