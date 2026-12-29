import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { UIMessage } from "ai";

import { mergeToolEvents, toolEventsFromParts } from "../src/support/tool-events.ts";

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

  it("cancels unfinished tools rather than claiming success when the assistant turn finishes", () => {
    assert.deepEqual(
      mergeToolEvents(
        [{ id: "tool-running", toolName: "web_fetch", status: "running" }],
        undefined,
        "done",
      ),
      [{ id: "tool-running", toolName: "web_fetch", status: "cancelled" }],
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
});

describe("nested calls", () => {
  it("builds a tree in which progress belongs to the call that made it", () => {
    const progress = (toolCallId: string, event: object) =>
      ({ type: "data-tool-progress", data: { toolCallId, event } }) as const;
    const [root, ...rest] = toolEventsFromParts([
      {
        type: "tool-agent-brand_generator",
        toolCallId: "root",
        state: "input-available",
        input: { prompt: "Go" },
      },
      progress("root", {
        type: "tool_call",
        id: "brand",
        toolName: "generate_brand",
        status: "running",
        input: { name: "Acme" },
      }),
      progress("brand", { type: "tool_call", id: "s", toolName: "search", status: "running" }),
      progress("s", { type: "tool_status", status: "running", message: "Searching" }),
      progress("brand", { type: "tool_call", id: "s", toolName: "search", status: "done" }),
      progress("missing", { type: "tool_call", id: "x", toolName: "lost", status: "done" }),
    ] as unknown as Parameters<typeof toolEventsFromParts>[0]);
    assert.equal(rest.length, 0);
    assert.equal(root?.progress, undefined);
    const brand = root?.children?.[0];
    assert.deepEqual(
      [brand?.toolName, brand?.status, brand?.input],
      ["generate_brand", "running", { name: "Acme" }],
    );
    assert.equal(brand?.children?.length, 1);
    const stage = brand?.children?.[0];
    assert.deepEqual(
      [stage?.toolName, stage?.status, stage?.progress?.length],
      ["search", "done", 1],
    );
  });
});
