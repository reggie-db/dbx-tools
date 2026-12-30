import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { forcedToolChoiceNote } from "@dbx-tools/model-protocol";

import { emulateForcedToolChoice, forcedToolChoice } from "../src/forced-tool-choice.ts";

describe("forced tool choice emulation", () => {
  it("decodes what each protocol's forced choice requires", () => {
    assert.deepEqual(forcedToolChoice("required"), {});
    assert.deepEqual(forcedToolChoice({ type: "any" }), {});
    assert.deepEqual(forcedToolChoice({ type: "tool", name: "lookup" }), { tool: "lookup" });
    assert.deepEqual(forcedToolChoice({ type: "function", name: "lookup" }), { tool: "lookup" });
    assert.deepEqual(forcedToolChoice({ type: "function", function: { name: "lookup" } }), {
      tool: "lookup",
    });
    assert.deepEqual(
      forcedToolChoice({
        type: "allowed_tools",
        mode: "required",
        tools: [{ type: "function", name: "a" }],
      }),
      { allowed: ["a"] },
    );
    assert.deepEqual(
      forcedToolChoice({
        type: "allowed_tools",
        allowed_tools: { mode: "required", tools: [{ type: "function", function: { name: "b" } }] },
      }),
      { allowed: ["b"] },
    );
    for (const choice of [
      "auto",
      "none",
      { type: "auto" },
      { type: "allowed_tools", mode: "auto" },
    ]) {
      assert.equal(forcedToolChoice(choice), undefined);
    }
  });

  it("adds the note to the final Anthropic user turn and keeps parallel-tool control", () => {
    const tools = [{ name: "lookup", input_schema: { type: "object" } }];
    const body = {
      tools,
      tool_choice: { type: "tool", name: "lookup", disable_parallel_tool_use: true },
      messages: [{ role: "user", content: "Hi" }],
    };
    const emulated = emulateForcedToolChoice(body, "anthropic-messages");
    assert.deepEqual(emulated.tool_choice, { type: "auto", disable_parallel_tool_use: true });
    assert.equal(emulated.tools, tools);
    assert.deepEqual(emulated.messages, [
      {
        role: "user",
        content: [
          { type: "text", text: "Hi" },
          { type: "text", text: forcedToolChoiceNote({ tool: "lookup" }) },
        ],
      },
    ]);
  });

  it("appends a user turn after an Anthropic assistant turn", () => {
    const emulated = emulateForcedToolChoice(
      { tool_choice: { type: "any" }, messages: [{ role: "assistant", content: "Sure" }] },
      "anthropic-messages",
    );
    assert.deepEqual((emulated.messages as unknown[]).at(-1), {
      role: "user",
      content: [{ type: "text", text: forcedToolChoiceNote({}) }],
    });
  });

  it("appends a user item to Responses input and keeps allowed_tools", () => {
    const emulated = emulateForcedToolChoice(
      {
        input: "Hi",
        tool_choice: {
          type: "allowed_tools",
          mode: "required",
          tools: [{ type: "function", name: "a" }],
        },
      },
      "openai-responses",
    );
    assert.deepEqual(emulated.tool_choice, {
      type: "allowed_tools",
      mode: "auto",
      tools: [{ type: "function", name: "a" }],
    });
    assert.deepEqual(emulated.input, [
      { type: "message", role: "user", content: [{ type: "input_text", text: "Hi" }] },
      {
        type: "message",
        role: "user",
        content: [{ type: "input_text", text: forcedToolChoiceNote({ allowed: ["a"] }) }],
      },
    ]);
  });

  it("appends a Chat user message and leaves unforced requests unchanged", () => {
    const emulated = emulateForcedToolChoice(
      { tool_choice: "required", messages: [{ role: "user", content: "Hi" }] },
      "openai-chat",
    );
    assert.equal(emulated.tool_choice, "auto");
    assert.deepEqual((emulated.messages as unknown[]).at(-1), {
      role: "user",
      content: forcedToolChoiceNote({}),
    });
    const auto = { tool_choice: "auto", messages: [] };
    assert.equal(emulateForcedToolChoice(auto, "openai-chat"), auto);
  });
});
