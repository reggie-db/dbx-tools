import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { UIMessage } from "ai";

import { messageText } from "../src/support/export.ts";
import { assistantTextSections, messageTextFromParts } from "../src/support/message-text.ts";

describe("message text", () => {
  it("keeps ordinary final text as an answer without guessing from wording", () => {
    assert.deepEqual(assistantTextSections([{ type: "text", text: "I'll look up the deck." }]), {
      answer: "I'll look up the deck.",
      commentary: "",
    });
  });

  it("separates pre-tool commentary from the answer and preserves commentary boundaries", () => {
    const tool = (id: string): UIMessage["parts"][number] => ({
      type: "dynamic-tool",
      toolCallId: id,
      toolName: "read_deck",
      state: "output-available",
      input: {},
      output: {},
    });
    assert.deepEqual(
      assistantTextSections([
        { type: "text", text: "I'll look up the deck." },
        tool("first"),
        { type: "reasoning", text: "Native reasoning stays separate." },
        { type: "text", text: "The deck has 48 slides. I'll pull the text." },
        tool("second"),
        { type: "text", text: "Here is the summary." },
      ]),
      {
        answer: "Here is the summary.",
        commentary: "I'll look up the deck.\n\nThe deck has 48 slides. I'll pull the text.",
      },
    );
  });

  it("concatenates adjacent text parts exactly", () => {
    const parts: UIMessage["parts"] = [
      { type: "text", text: "store." },
      { type: "text", text: "250 documents" },
    ];

    assert.equal(messageTextFromParts(parts), "store.250 documents");
  });

  it("separates text parts split by a tool call", () => {
    const parts: UIMessage["parts"] = [
      { type: "text", text: "I'll search for documents related to a store." },
      {
        type: "dynamic-tool",
        toolCallId: "tool-1",
        toolName: "search_legal_documents",
        state: "output-available",
        input: { query: "store" },
        output: { total: 250 },
      },
      { type: "text", text: '250 documents match "store".' },
    ];

    assert.equal(
      messageTextFromParts(parts),
      'I\'ll search for documents related to a store.\n\n250 documents match "store".',
    );
  });

  it("does not duplicate existing boundary whitespace", () => {
    const trailingWhitespace: UIMessage["parts"] = [
      { type: "text", text: "Checking the store.\n" },
      {
        type: "dynamic-tool",
        toolCallId: "tool-1",
        toolName: "search_legal_documents",
        state: "output-available",
        input: { query: "store" },
        output: { total: 250 },
      },
      { type: "text", text: "250 documents match." },
    ];
    const leadingWhitespace: UIMessage["parts"] = [
      { type: "text", text: "Checking the store." },
      {
        type: "dynamic-tool",
        toolCallId: "tool-2",
        toolName: "search_legal_documents",
        state: "output-available",
        input: { query: "store" },
        output: { total: 250 },
      },
      { type: "text", text: "\n250 documents match." },
    ];

    assert.equal(
      messageTextFromParts(trailingWhitespace),
      "Checking the store.\n250 documents match.",
    );
    assert.equal(
      messageTextFromParts(leadingWhitespace),
      "Checking the store.\n250 documents match.",
    );
  });

  it("uses the same boundaries for copied and exported message text", () => {
    const message: UIMessage = {
      id: "assistant-1",
      role: "assistant",
      parts: [
        { type: "text", text: "Checking the store." },
        {
          type: "dynamic-tool",
          toolCallId: "tool-1",
          toolName: "search_legal_documents",
          state: "output-available",
          input: { query: "store" },
          output: { total: 250 },
        },
        { type: "text", text: "250 documents match." },
      ],
    };

    assert.equal(messageText(message), "Checking the store.\n\n250 documents match.");
  });
});
