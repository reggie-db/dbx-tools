import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  SmartRouterExplanationSchema,
  SmartRouterObservationSchema,
  SmartRouterRequestSchema,
  SmartRouterResponseSchema,
  SmartRouterValidateRequestSchema,
} from "../src/smart-router.ts";

const explanation = {
  summary: "Picked the fast model.",
  selectedModel: "system.ai.gpt-fast",
  models: [{ id: "system.ai.gpt-fast", reason: "Fits.", selected: true, considered: true }],
};

describe("Smart Router request contract", () => {
  it("accepts a policy config under route_selector and rejects unknown fields", () => {
    const request = {
      route_options: [{ model: "system.ai.gpt-fast", harness: "claude" }],
      task: { prompt: "Route this." },
      route_selector: {
        router_name: "stable",
        config: {
          smart_router: {
            policy_version: "2026-12-01",
            latest_user_instruction: "Use the fast model.",
            attachment_context: { files: [] },
          },
        },
      },
    };
    assert.equal(SmartRouterRequestSchema.safeParse(request).success, true);
    assert.equal(
      SmartRouterRequestSchema.safeParse({
        ...request,
        route_selector: { ...request.route_selector, config: { smart_router: { bogus: 1 } } },
      }).success,
      false,
    );
  });

  it("keeps the validate body to the menu and router name", () => {
    const body = {
      route_options: [{ model: "system.ai.gpt-fast", harness: "codex" }],
      route_selector: { router_name: "stable" },
    };
    assert.equal(SmartRouterValidateRequestSchema.safeParse(body).success, true);
    assert.equal(
      SmartRouterValidateRequestSchema.safeParse({ ...body, task: { prompt: "x" } }).success,
      false,
    );
  });
});

describe("Smart Router response contract", () => {
  it("drops invalid known params instead of failing the response", () => {
    const parsed = SmartRouterResponseSchema.parse({
      route_selection: [
        {
          route_option: { model: "system.ai.gpt-fast" },
          params: { router_version: 7, task_tier: "High", task_profile: "bad", extra: "kept" },
        },
      ],
      rationale: 42,
    });
    const params = parsed.route_selection?.[0]?.params;
    assert.equal(params?.router_version, undefined);
    assert.equal(params?.task_tier, "High");
    assert.equal(params?.task_profile, undefined);
    assert.equal(params?.extra, "kept");
    assert.equal(parsed.rationale, undefined);
  });

  it("allows a missing selection so the client can report it as a fixed failure", () => {
    assert.equal(SmartRouterResponseSchema.safeParse({}).success, true);
  });
});

describe("Smart Router explanation and observation contracts", () => {
  it("enforces the explanation limits", () => {
    assert.equal(SmartRouterExplanationSchema.safeParse(explanation).success, true);
    assert.equal(
      SmartRouterExplanationSchema.safeParse({ ...explanation, summary: "x".repeat(2001) }).success,
      false,
    );
    assert.equal(
      SmartRouterExplanationSchema.safeParse({
        ...explanation,
        components: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`c${i}`, 1])),
      }).success,
      false,
    );
  });

  it("accepts router, pin, and fallback observations with a fixed failure", () => {
    const base = {
      selectedModel: "fast",
      routeModel: "system.ai.gpt-fast",
      harness: "codex",
      routerName: "stable",
    };
    assert.equal(SmartRouterObservationSchema.safeParse({ ...base, source: "pin" }).success, true);
    assert.equal(
      SmartRouterObservationSchema.safeParse({
        ...base,
        source: "fallback",
        failure: "router request timed out",
      }).success,
      true,
    );
    assert.equal(
      SmartRouterObservationSchema.safeParse({ ...base, source: "cache" }).success,
      false,
    );
    assert.equal(
      SmartRouterObservationSchema.safeParse({
        ...base,
        source: "router",
        reasoningEffort: "ultra",
      }).success,
      false,
    );
  });
});
