import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  adaptInferenceReasoning,
  applyReasoningEffort,
  learnAndAdaptReasoningRetry,
  requestedReasoningEffort,
} from "../src/reasoning-adapt.ts";
import { clampReasoningEffort } from "../src/reasoning-translation.ts";

describe("reasoning adaptation", () => {
  it("omits unsupported no-reasoning tokens before upstream", () => {
    const adapted = adaptInferenceReasoning("databricks-grok-4-6", {
      model: "databricks-grok-4-6",
      reasoning: { effort: "none" },
    });
    assert.equal(adapted.changed, true);
    assert.equal(adapted.wireEffort, undefined);
    assert.deepEqual(adapted.body, { model: "databricks-grok-4-6" });
  });

  it("clamps requests to the direct catalog reasoning ladder", () => {
    for (const [requested, expected] of [
      ["xhigh", "high"],
      ["max", "high"],
    ] as const) {
      const adapted = adaptInferenceReasoning("databricks-gpt-5-4", {
        model: "databricks-gpt-5-4",
        reasoning_effort: requested,
      });
      assert.equal(adapted.changed, true);
      assert.equal(adapted.wireEffort, expected);
      assert.equal(adapted.body.reasoning_effort, expected);
    }

    for (const requested of ["none", null, "not-a-level"]) {
      const adapted = adaptInferenceReasoning("databricks-gpt-5-4", {
        model: "databricks-gpt-5-4",
        reasoning_effort: requested,
      });
      assert.equal(adapted.changed, true);
      assert.equal(adapted.wireEffort, undefined);
      assert.equal("reasoning_effort" in adapted.body, false);
    }

    const absent = adaptInferenceReasoning("databricks-gpt-5-4", {
      model: "databricks-gpt-5-4",
    });
    assert.equal(absent.changed, false);
  });

  it("learns from a BAD_REQUEST body and retries once with a remapped effort", async () => {
    const error = {
      error_code: "BAD_REQUEST",
      message: JSON.stringify({
        message: JSON.stringify({
          error: {
            code: "unsupported_value",
            message:
              "Unsupported value: 'none' is not supported with this model. Supported values are: 'low', 'medium', 'high', and 'xhigh'.",
            param: "reasoning_effort",
            type: "invalid_request_error",
          },
        }),
      }),
    };
    const response = new Response(JSON.stringify(error), { status: 400 });
    const retry = await learnAndAdaptReasoningRetry({
      model: "databricks-custom-reasoner",
      body: {
        model: "databricks-custom-reasoner",
        reasoning_effort: "max",
      },
      response,
      previousWireEffort: "max",
    });
    assert.ok(retry);
    assert.equal(retry.reasoning_effort, "xhigh");

    const noRetry = await learnAndAdaptReasoningRetry({
      model: "databricks-custom-reasoner",
      body: {
        model: "databricks-custom-reasoner",
        reasoning_effort: "max",
      },
      response: new Response(JSON.stringify(error), { status: 400 }),
      previousWireEffort: "xhigh",
    });
    assert.equal(noRetry, undefined);
  });

  it("uses none only when a direct Chat tool error explicitly requires it", async () => {
    const retry = await learnAndAdaptReasoningRetry({
      model: "custom-chat-reasoner",
      body: {
        model: "custom-chat-reasoner",
        tools: [{ type: "function", function: { name: "lookup" } }],
        reasoning_effort: "high",
      },
      response: new Response(
        JSON.stringify({
          error: {
            message: "When function tools are present, reasoning_effort must be 'none'.",
          },
        }),
        { status: 400 },
      ),
      previousWireEffort: "high",
      allowChatToolNoneFallback: true,
    });

    assert.equal(retry?.reasoning_effort, "none");

    const rejected = await learnAndAdaptReasoningRetry({
      model: "custom-chat-reasoner",
      body: {
        model: "custom-chat-reasoner",
        tools: [{ type: "function", function: { name: "lookup" } }],
        reasoning_effort: "high",
      },
      response: new Response(
        JSON.stringify({
          error: { message: "reasoning_effort 'none' is not supported when tools are present." },
        }),
        { status: 400 },
      ),
      previousWireEffort: "high",
      allowChatToolNoneFallback: true,
    });
    assert.equal(rejected, undefined);
  });

  it("removes reasoning and retries when the model rejects the feature", async () => {
    const retry = await learnAndAdaptReasoningRetry({
      model: "system.ai.qwen3-next-80b-a3b-instruct",
      body: {
        model: "system.ai.qwen3-next-80b-a3b-instruct",
        reasoning: { effort: "max" },
        reasoning_effort: "max",
        temperature: 1,
      },
      response: new Response(
        JSON.stringify({
          error_code: "INVALID_PARAMETER_VALUE",
          message: "This model does not support 'reasoning' for the Open Responses API.",
        }),
        { status: 400 },
      ),
      previousWireEffort: "high",
    });
    assert.deepEqual(retry, {
      model: "system.ai.qwen3-next-80b-a3b-instruct",
      temperature: 1,
    });
  });

  it("removes encrypted reasoning history and retries the request", async () => {
    const retry = await learnAndAdaptReasoningRetry({
      model: "databricks-gpt-5-6-sol",
      body: {
        model: "databricks-gpt-5-6-sol",
        input: [
          { role: "user", type: "message", content: "first request" },
          {
            type: "reasoning",
            id: "reasoning-1",
            summary: [],
            encrypted_content: "model-bound-ciphertext",
          },
          { type: "function_call", call_id: "call-1", name: "search", arguments: "{}" },
          { type: "function_call_output", call_id: "call-1", output: "result" },
          { role: "user", type: "message", content: "continue" },
        ],
        reasoning: { effort: "high" },
      },
      response: new Response(
        JSON.stringify({
          error_code: "BAD_REQUEST",
          message: JSON.stringify({
            error: {
              code: "validation_error",
              message: "invalid encrypted reasoning",
              param: null,
              type: "invalid_request_error",
            },
          }),
        }),
        { status: 400 },
      ),
      previousWireEffort: "high",
    });

    assert.deepEqual(retry, {
      model: "databricks-gpt-5-6-sol",
      input: [
        { role: "user", type: "message", content: "first request" },
        { type: "function_call", call_id: "call-1", name: "search", arguments: "{}" },
        { type: "function_call_output", call_id: "call-1", output: "result" },
        { role: "user", type: "message", content: "continue" },
      ],
      reasoning: { effort: "high" },
    });
  });

  it("recognizes the upstream invalid encrypted content error", async () => {
    const retry = await learnAndAdaptReasoningRetry({
      model: "databricks-gpt-5-6-sol",
      body: {
        model: "databricks-gpt-5-6-sol",
        input: [
          { type: "reasoning", id: "reasoning-1", encrypted_content: "invalid" },
          { role: "user", type: "message", content: "continue" },
        ],
      },
      response: new Response(
        JSON.stringify({
          error_code: "BAD_REQUEST",
          message: JSON.stringify({
            error: {
              message:
                "The encrypted content for item reasoning-1 could not be verified. Reason: Encrypted content could not be decrypted or parsed.",
              type: "invalid_request_error",
              param: null,
              code: "invalid_encrypted_content",
            },
          }),
        }),
        { status: 400 },
      ),
    });

    assert.deepEqual(retry, {
      model: "databricks-gpt-5-6-sol",
      input: [{ role: "user", type: "message", content: "continue" }],
    });
  });

  it("does not retry non-reasoning failures", async () => {
    const response = new Response(JSON.stringify({ message: "rate limited" }), { status: 429 });
    const retry = await learnAndAdaptReasoningRetry({
      model: "databricks-grok-4-6",
      body: { model: "databricks-grok-4-6", reasoning_effort: "high" },
      response,
      previousWireEffort: "high",
    });
    assert.equal(retry, undefined);
  });
});

describe("applyReasoningEffort", () => {
  it("writes reasoning.effort for Responses and keeps other reasoning fields", () => {
    const body = applyReasoningEffort(
      { reasoning: { effort: "low", summary: "auto" }, reasoning_effort: "low" },
      "high",
      "openai-responses",
    );
    assert.deepEqual(body, { reasoning: { effort: "high", summary: "auto" } });
  });

  it("writes top-level reasoning_effort for Chat Completions", () => {
    const body = applyReasoningEffort({ reasoning: { effort: "low" } }, "high", "openai-chat");
    assert.deepEqual(body, { reasoning_effort: "high" });
  });

  it("writes output_config.effort for Anthropic Messages", () => {
    const body = applyReasoningEffort(
      { thinking: { type: "adaptive" }, output_config: { format: "json" } },
      "high",
      "anthropic-messages",
    );
    assert.deepEqual(body, {
      thinking: { type: "adaptive" },
      output_config: { format: "json", effort: "high" },
    });
  });

  it("turns Anthropic thinking off for none", () => {
    const body = applyReasoningEffort(
      { thinking: { type: "adaptive" }, output_config: { effort: "high" } },
      "none",
      "anthropic-messages",
    );
    assert.deepEqual(body, {});
  });
});

describe("clampReasoningEffort", () => {
  it("picks the nearest supported effort at or below the request, else the lowest", () => {
    for (const [requested, supported, expected] of [
      ["max", ["low", "medium", "high"], "high"],
      ["medium", ["low", "high"], "low"],
      ["high", ["high", "max"], "high"],
      ["high", ["xhigh", "max"], "xhigh"],
      ["low", ["none", "medium"], "none"],
      ["max", [], undefined],
    ] as const) {
      assert.equal(clampReasoningEffort(requested, supported), expected, `${requested}`);
    }
  });
});

describe("reasoning effort protocol matrix", () => {
  const PROTOCOLS = ["openai-chat", "openai-responses", "anthropic-messages"] as const;
  const EFFORTS = ["none", "minimal", "low", "medium", "high", "xhigh", "max"] as const;
  // A body that carries a stale control in every protocol's field.
  const STALE = {
    model: "m",
    reasoning_effort: "low",
    reasoning: { effort: "low", summary: "auto" },
    output_config: { effort: "low", format: "json" },
    thinking: { type: "adaptive" },
  } as const;
  const FIELD = {
    "openai-chat": "reasoning_effort",
    "openai-responses": "reasoning",
    "anthropic-messages": "output_config",
  } as const;

  for (const protocol of PROTOCOLS) {
    for (const effort of EFFORTS) {
      it(`${protocol} × ${effort} writes one control and reads back`, () => {
        const body = applyReasoningEffort(STALE, effort, protocol);
        const anthropicOff = protocol === "anthropic-messages" && effort === "none";
        assert.equal(requestedReasoningEffort(body), anthropicOff ? undefined : effort);
        assert.equal(body.model, "m");
        assert.deepEqual(
          (body.output_config as Record<string, unknown> | undefined)?.format,
          "json",
          "unrelated output_config fields survive",
        );
        for (const [other, field] of Object.entries(FIELD)) {
          if (other === protocol || field === "output_config") continue;
          assert.equal(field in body, false, `${protocol} leaves no ${field}`);
        }
        if (protocol !== "anthropic-messages") {
          assert.equal("effort" in (body.output_config as Record<string, unknown>), false);
        }
        if (protocol === "openai-responses") {
          assert.equal((body.reasoning as Record<string, unknown>).summary, "auto");
        }
        assert.equal("thinking" in body, protocol === "anthropic-messages" && !anthropicOff);
      });
    }
  }

  it("leaves the body untouched without an effort", () => {
    for (const protocol of PROTOCOLS) {
      assert.equal(applyReasoningEffort(STALE, undefined, protocol), STALE);
    }
  });
});
