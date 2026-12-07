import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { UIMessage } from "ai";

import {
  genieOutputReasoningSections,
  genieReasoningText,
  mergeToolEvents,
  toolEventsFromParts,
} from "../src/support/tool-events.ts";

describe("native persisted tool events", () => {
  it("retains a presentation reference in historical tool output", () => {
    const output = {
      mode: "edit",
      revision: {
        presentation: { id: "architecture", revision: 4 },
      },
    };
    const parts: UIMessage["parts"] = [
      {
        type: "dynamic-tool",
        toolCallId: "presentation-open",
        toolName: "presentation_open",
        state: "output-available",
        input: { id: "architecture", mode: "edit" },
        output,
      },
    ];
    assert.deepEqual(toolEventsFromParts(parts)[0]?.output, output);
  });

  it("projects complete native dynamic-tool input and output", () => {
    const input = { storeId: "store-1" };
    const output = { rows: Array.from({ length: 500 }, (_, index) => ({ index })) };
    const parts: UIMessage["parts"] = [
      {
        type: "dynamic-tool",
        toolCallId: "tool-1",
        toolName: "lookup_store",
        state: "output-available",
        input,
        output,
      },
    ];

    assert.deepEqual(toolEventsFromParts(parts), [
      {
        id: "tool-1",
        toolName: "lookup_store",
        status: "done",
        input,
        output,
      },
    ]);
  });

  it("projects Mastra skill search and load calls into pill events", () => {
    const parts: UIMessage["parts"] = [
      {
        type: "dynamic-tool",
        toolCallId: "skill-search",
        toolName: "search_skills",
        state: "output-available",
        input: { query: "Databricks docs" },
        output: { skills: [{ name: "databricks-docs" }] },
      },
      {
        type: "dynamic-tool",
        toolCallId: "skill-load",
        toolName: "load_skill",
        state: "output-available",
        input: { name: "databricks-docs" },
        output: { loaded: true },
      },
    ];

    assert.deepEqual(
      toolEventsFromParts(parts).map(({ toolName, status }) => ({ toolName, status })),
      [
        { toolName: "search_skills", status: "done" },
        { toolName: "load_skill", status: "done" },
      ],
    );
  });

  it("attaches native Genie progress data parts to their tool call", () => {
    const parts = [
      {
        type: "dynamic-tool",
        toolCallId: "tool-1",
        toolName: "ask_genie",
        state: "input-available",
        input: { question: "How many orders?" },
      },
      {
        type: "data-genie-progress",
        data: {
          toolCallId: "tool-1",
          event: {
            type: "started",
            spaceId: "space-1",
            content: "How many orders?",
          },
        },
      },
    ] as unknown as UIMessage["parts"];

    assert.deepEqual(toolEventsFromParts(parts), [
      {
        id: "tool-1",
        toolName: "ask_genie",
        status: "running",
        input: { question: "How many orders?" },
        progress: [
          {
            type: "started",
            spaceId: "space-1",
            content: "How many orders?",
          },
        ],
      },
    ]);
  });

  it("attaches generic web-search progress data parts to their tool call", () => {
    const parts = [
      {
        type: "dynamic-tool",
        toolCallId: "tool-web",
        toolName: "web_search",
        state: "input-available",
        input: { query: "Latest Databricks updates" },
      },
      {
        type: "data-tool-progress",
        data: {
          toolCallId: "tool-web",
          event: {
            type: "tool_status",
            status: "searching",
            message: "Searching the web",
          },
        },
      },
    ] as unknown as UIMessage["parts"];

    assert.deepEqual(toolEventsFromParts(parts), [
      {
        id: "tool-web",
        toolName: "web_search",
        status: "running",
        input: { query: "Latest Databricks updates" },
        progress: [
          {
            type: "tool_status",
            status: "searching",
            message: "Searching the web",
          },
        ],
      },
    ]);
  });

  it("merges live progress over the persisted native event", () => {
    const persisted = [
      {
        id: "tool-1",
        toolName: "lookup_store",
        status: "done" as const,
        input: { storeId: "store-1" },
        output: { ok: true },
      },
    ];
    const progress = [
      { type: "question" as const, space_id: "space-1", content: "Looking up store" },
    ];

    assert.deepEqual(
      mergeToolEvents(persisted, [
        {
          id: "tool-1",
          toolName: "lookup_store",
          status: "done",
          progress,
        },
      ]),
      [{ ...persisted[0], progress }],
    );
  });

  it("keeps a persisted completed tool settled over stale live progress", () => {
    assert.deepEqual(
      mergeToolEvents(
        [
          {
            id: "tool-1",
            toolName: "lookup_store",
            status: "done",
            output: { ok: true },
          },
        ],
        [
          {
            id: "tool-1",
            toolName: "lookup_store",
            status: "running",
            progress: [{ type: "question", space_id: "space-1", content: "Looking up store" }],
          },
        ],
      ),
      [
        {
          id: "tool-1",
          toolName: "lookup_store",
          status: "done",
          output: { ok: true },
          progress: [{ type: "question", space_id: "space-1", content: "Looking up store" }],
        },
      ],
    );
  });

  it("settles running tools as done when the assistant turn finishes", () => {
    assert.deepEqual(
      mergeToolEvents(
        [{ id: "tool-running", toolName: "web_fetch", status: "running" }],
        undefined,
        "done",
      ),
      [{ id: "tool-running", toolName: "web_fetch", status: "done" }],
    );
  });

  it("settles running tools as errors when the assistant stream fails", () => {
    assert.deepEqual(
      mergeToolEvents(
        [
          {
            id: "tool-running",
            toolName: "web_fetch",
            status: "running",
            input: { url: "https://docs.databricks.com" },
          },
          {
            id: "tool-done",
            toolName: "search_skills",
            status: "done",
            output: { skills: [] },
          },
        ],
        undefined,
        "error",
      ),
      [
        {
          id: "tool-running",
          toolName: "web_fetch",
          status: "error",
          input: { url: "https://docs.databricks.com" },
          output: { error: "The assistant stream ended before this tool returned." },
        },
        {
          id: "tool-done",
          toolName: "search_skills",
          status: "done",
          output: { skills: [] },
        },
      ],
    );
  });

  it("collects Genie thinking for the assistant reasoning panel", () => {
    assert.equal(
      genieReasoningText([
        {
          id: "tool-1",
          toolName: "ask_genie",
          status: "running",
          progress: [
            {
              type: "thinking",
              space_id: "space-1",
              conversation_id: "conversation-1",
              message_id: "message-1",
              attachment_id: "attachment-1",
              thought_type: "THOUGHT_TYPE_DESCRIPTION",
              text: "Finding the relevant sales data.",
            },
            {
              type: "status",
              space_id: "space-1",
              conversation_id: "conversation-1",
              message_id: "message-1",
              status: "EXECUTING_QUERY",
            },
            {
              type: "text",
              space_id: "space-1",
              conversation_id: "conversation-1",
              message_id: "message-1",
              attachment_id: "answer-1",
              text: "Final intermediate answer.\n\n| store | sales |\n| --- | --- |\n| 1003 | 9407 |",
            },
            {
              type: "thinking",
              space_id: "space-1",
              conversation_id: "conversation-1",
              message_id: "message-1",
              attachment_id: "attachment-1",
              thought_type: "THOUGHT_TYPE_STEPS",
              text: "Comparing the current period with last quarter.",
            },
          ],
        },
      ]),
      "Finding the relevant sales data.\nComparing the current period with last quarter.",
    );
  });

  it("recovers reasoning from completed Genie message attachments", () => {
    assert.deepEqual(
      genieOutputReasoningSections({
        message: {
          id: "message-1",
          message_id: "message-1",
          space_id: "space-1",
          conversation_id: "conversation-1",
          content: "What were inside sales this week?",
          status: "COMPLETED",
          attachments: [
            {
              attachment_id: "query-1",
              attachment_type: "query",
              query: {
                id: "query-1",
                thoughts: [
                  {
                    thought_type: "THOUGHT_TYPE_STEPS",
                    content:
                      "I'm pulling Inside Sales PSPW for the current reporting week, which is the latest complete week in the data.",
                  },
                ],
              },
            },
          ],
        },
      }),
      [
        "I'm pulling Inside Sales PSPW for the current reporting week, which is the latest complete week in the data.",
      ],
    );
  });

  it("does not repeat reasoning present in both the live stream and completed output", () => {
    assert.equal(
      genieReasoningText([
        {
          id: "tool-1",
          toolName: "ask_genie",
          status: "done",
          progress: [
            {
              type: "thinking",
              space_id: "space-1",
              thought_type: "THOUGHT_TYPE_STEPS",
              text: "Checking the latest complete week.",
            },
          ],
          output: {
            message: {
              id: "message-1",
              space_id: "space-1",
              content: "What were inside sales this week?",
              status: "COMPLETED",
              attachments: [
                {
                  query: {
                    thoughts: [
                      {
                        thought_type: "THOUGHT_TYPE_STEPS",
                        content: "Checking the latest complete week.",
                      },
                    ],
                  },
                },
              ],
            },
          },
        },
      ]),
      "Checking the latest complete week.",
    );
  });

  it("drops markdown tables from Genie thinking text", () => {
    assert.equal(
      genieReasoningText([
        {
          id: "tool-1",
          toolName: "ask_genie",
          status: "running",
          progress: [
            {
              type: "thinking",
              space_id: "space-1",
              thought_type: "THOUGHT_TYPE_STEPS",
              text: "Sampling the view.\n\n| store | sales |\n| --- | --- |\n| 1003 | 9407 |\n\nBeer leads.",
            },
          ],
        },
      ]),
      "Sampling the view. Beer leads.",
    );
  });

  it("removes blank lines and keeps distinct thoughts compact", () => {
    assert.equal(
      genieReasoningText([
        {
          id: "tool-1",
          toolName: "ask_genie",
          status: "running",
          progress: [
            {
              type: "thinking",
              space_id: "space-1",
              thought_type: "THOUGHT_TYPE_STEPS",
              text: "First sentence.\n\n   \nSecond sentence.",
            },
            {
              type: "thinking",
              space_id: "space-1",
              thought_type: "THOUGHT_TYPE_STEPS",
              text: "\n\nAnother thought.\n",
            },
          ],
        },
      ]),
      "First sentence. Second sentence.\nAnother thought.",
    );
  });
});
