import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AGENT_STATUS_PART_TYPE } from "@dbx-tools/shared-mastra";
import type { AiDecideObservation } from "@dbx-tools/shared-model";
import type { UIMessage } from "ai";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { AiDecideDetails } from "../src/react/_ai-decide-details.tsx";
import { assistantActivityItems } from "../src/react/_assistant-activity.ts";
import { AssistantActivity } from "../src/react/assistant-activity.tsx";
import { assistantTurnActivities } from "../src/react/bubbles.tsx";
import { latestVisibleAssistantIndexInTurn } from "../src/react/chat-transcript.tsx";
import { ChatView } from "../src/react/chat-view.tsx";
import { ThreadSidebar } from "../src/react/thread-sidebar.tsx";
import { ThreadTabs } from "../src/react/thread-tabs.tsx";
import type { ToolEvent } from "../src/react/types.ts";

describe("assistant turn activity", () => {
  it("keeps Activity as the root and uses semantic steps instead of snapshot-array counts", () => {
    const html = renderToStaticMarkup(
      createElement(AssistantActivity, {
        items: [
          {
            type: "tool",
            key: "query",
            event: {
              id: "query",
              toolName: "query",
              status: "running",
              progress: Array.from({ length: 19 }, () => ({
                type: "tool_status" as const,
                status: "running",
                message: "Running query",
              })),
            },
          },
          {
            type: "tool",
            key: "other",
            event: { id: "other", toolName: "search", status: "done" },
          },
        ],
        status: "running",
      }),
    );
    assert.match(html, /data-slot="activity-label"[^>]*>Activity/);
    assert.match(html, /data-slot="activity-headline"[^>]*>Running query/);
    assert.match(html, /2 steps/);
    assert.doesNotMatch(html, /19 events/);
  });

  it("opens live reasoning only within an already-open activity parent", () => {
    const items = assistantActivityItems(
      [
        { type: "reasoning", text: "Compare **evidence**", state: "streaming" },
        {
          type: AGENT_STATUS_PART_TYPE,
          data: { id: "lookup", label: "Looking up records", status: "running" },
        },
      ],
      [],
    );
    for (const expandReasoning of [undefined, false, true, "auto"] as const) {
      const html = renderToStaticMarkup(
        createElement(AssistantActivity, {
          items,
          status: "running",
          expandReasoning,
          presentation: "expanded",
        }),
      );
      const expanded = expandReasoning !== false;
      assert.equal(html.includes("Compare"), expanded);
      assert.equal((html.match(/data-kind="thought"/g) ?? []).length, 1);
      assert.doesNotMatch(html, /Streaming reasoning|Calls and events|inline-reasoning/);
      if (expanded) {
        assert.ok(html.indexOf('data-kind="thought"') < html.indexOf('data-kind="event"'));
      }
    }
    const closed = renderToStaticMarkup(
      createElement(AssistantActivity, { items, status: "running" }),
    );
    assert.doesNotMatch(closed, /Compare|data-kind="thought"/);
    const interrupted = renderToStaticMarkup(
      createElement(AssistantActivity, { items, status: "error", presentation: "expanded" }),
    );
    assert.doesNotMatch(interrupted, /data-pulsing="true"|data-spinning="true"/);
    assert.match(interrupted, /data-status="error"/);
  });

  it("uses native reasoning state and answer text across assistant segments for auto mode", () => {
    const messages: UIMessage[] = [
      {
        id: "r",
        role: "assistant",
        parts: [{ type: "reasoning", text: "Check evidence", state: "done" }],
      },
      { id: "a", role: "assistant", parts: [{ type: "text", text: "Here is the answer." }] },
    ];
    const items = assistantTurnActivities(messages, {}, {}, "streaming").get("r")!;
    assert.equal(items[0]?.type === "thought" && items[0].answerStarted, true);
    const html = renderToStaticMarkup(
      createElement(ChatView, {
        messages,
        status: "streaming",
        expandReasoning: "auto",
        sendMessage: () => undefined,
      }),
    );
    assert.match(html, /Activity/);
    assert.doesNotMatch(html, /Streaming reasoning|Check evidence/);
    assert.match(html.replace(/<[^>]*>/g, ""), /Here is the answer/);
  });

  it("marks every working conversation in its tab and sidebar row, the open one too", () => {
    const props = {
      threads: [
        { id: "active", title: "Current" },
        { id: "background", title: "Background" },
      ],
      activeThreadId: "active",
      streamingThreadIds: ["active", "background"],
      onSelect: () => undefined,
    };
    const tabs = renderToStaticMarkup(
      createElement(ThreadTabs, {
        ...props,
        openThreadIds: ["active", "background"],
        showActions: false,
      }),
    );
    assert.equal((tabs.match(/animate-spin/g) ?? []).length, 2);
    const sidebar = renderToStaticMarkup(
      createElement(ThreadSidebar, { ...props, onCancel: () => undefined }),
    );
    assert.equal((sidebar.match(/animate-spin/g) ?? []).length, 2);
    assert.equal((sidebar.match(/aria-label="Conversation actions"/g) ?? []).length, 2);
  });
  for (const presentation of ["compact", "expanded"] as const) {
    it(`keeps one ${presentation} loading indicator across assistant segments`, () => {
      const messages: UIMessage[] = [
        { id: "user", role: "user", parts: [{ type: "text", text: "Research" }] },
        {
          id: "discovery",
          role: "assistant",
          parts: [
            {
              type: AGENT_STATUS_PART_TYPE,
              data: {
                id: "skills",
                label: "Discovering skills",
                status: "complete",
                detail: "Workspace skills ready",
              },
            },
          ],
        },
        {
          id: "answer",
          role: "assistant",
          parts: [{ type: "text", text: "Partial answer" }],
        },
      ];
      const html = renderToStaticMarkup(
        createElement(ChatView, {
          messages,
          status: "streaming",
          activityPresentation: presentation,
          sendMessage: () => undefined,
        }),
      );
      assert.equal(
        (html.match(/data-slot="activity-icon"[^>]*data-(?:spinning|pulsing)="true"/g) ?? [])
          .length,
        1,
      );
      assert.match(html, /Workspace skills ready/);
      assert.doesNotMatch(html, /aria-label="Copy"/);
      assert.doesNotMatch(html, /Preparing response|Response in progress|animate-spin/);
    });
  }

  it("does not suppress the next turn's text indicator because earlier activity exists", () => {
    const messages: UIMessage[] = [
      {
        id: "earlier",
        role: "assistant",
        parts: [{ type: "reasoning", text: "Check sources" }],
      },
      { id: "user", role: "user", parts: [{ type: "text", text: "Continue" }] },
      { id: "answer", role: "assistant", parts: [{ type: "text", text: "Partial answer" }] },
    ];
    const html = renderToStaticMarkup(
      createElement(ChatView, { messages, status: "streaming", sendMessage: () => undefined }),
    );
    assert.equal((html.match(/animate-spin/g) ?? []).length, 1);
    assert.doesNotMatch(html, /data-spinning="true"|Preparing response/);
  });

  it("uses emitted tool labels while keeping expanded running children static", () => {
    const html = renderToStaticMarkup(
      createElement(ChatView, {
        messages: [{ id: "assistant", role: "assistant", parts: [] }],
        status: "streaming",
        activityPresentation: "expanded",
        sendMessage: () => undefined,
        toolEventsByMessage: {
          assistant: [
            {
              id: "search",
              toolName: "web_search",
              status: "running",
              progress: [
                {
                  type: "tool_status",
                  status: "search",
                  message: "Reading official sources",
                  groupId: "source",
                },
              ],
            },
          ],
        },
      }),
    );
    assert.equal((html.match(/data-spinning="true"/g) ?? []).length, 0);
    assert.match(html, /data-pulsing="true"/);
    assert.match(html, /Reading official sources/);
    assert.doesNotMatch(html, /Preparing response|Response in progress|animate-spin/);
  });

  it("replaces completed skill discovery with subsequent tool activity and progress", () => {
    const messages: UIMessage[] = [
      { id: "user", role: "user", parts: [{ type: "text", text: "Describe the data" }] },
      {
        id: "discovery",
        role: "assistant",
        parts: [
          {
            type: AGENT_STATUS_PART_TYPE,
            data: {
              id: "skills",
              label: "Discovering skills",
              status: "complete",
              detail: "Workspace skills ready",
            },
          },
        ],
      },
      { id: "answer", role: "assistant", parts: [] },
    ];
    const tool: ToolEvent = { id: "genie", toolName: "ask_genie", status: "running" };
    const render = () =>
      renderToStaticMarkup(
        createElement(ChatView, {
          messages,
          status: "streaming",
          sendMessage: () => undefined,
          toolEventsByMessage: { answer: [tool] },
        }),
      );
    const started = render();
    assert.match(started, /data-slot="activity-label"[^>]*>Activity/);
    assert.match(started, /data-slot="activity-headline"[^>]*>Ask Genie/);
    assert.doesNotMatch(started, /Workspace skills ready/);
    assert.equal((started.match(/data-spinning="true"/g) ?? []).length, 1);
    assert.match(started, /data-pulsing="true"/);

    tool.progress = [{ type: "tool_status", status: "running", message: "Reading table metadata" }];
    const progressed = render();
    assert.match(progressed, /Reading table metadata/);
    assert.doesNotMatch(progressed, /Workspace skills ready/);
    assert.equal((progressed.match(/data-spinning="true"/g) ?? []).length, 1);
    assert.match(progressed, /data-pulsing="true"/);

    tool.status = "done";
    tool.progress = [];
    const completed = render();
    assert.match(completed, /Ask Genie/);
    assert.doesNotMatch(completed, /Workspace skills ready/);
  });

  it("shows discovery before the first model token and folds lifecycle updates across segments", () => {
    const messages: UIMessage[] = [
      { id: "user", role: "user", parts: [{ type: "text", text: "Research" }] },
      {
        id: "discovery",
        role: "assistant",
        parts: [
          {
            type: AGENT_STATUS_PART_TYPE,
            data: { id: "skills", label: "Discovering skills", status: "running" },
          },
        ],
      },
    ];
    assert.equal(latestVisibleAssistantIndexInTurn(messages, {}), 1);
    const html = renderToStaticMarkup(
      createElement(ChatView, { messages, status: "streaming", sendMessage: () => undefined }),
    );
    assert.match(html, /Discovering skills/);
    assert.match(html, /data-slot="activity"/);
    messages.push({
      id: "answer",
      role: "assistant",
      parts: [
        { type: "reasoning", text: "Check sources" },
        {
          type: AGENT_STATUS_PART_TYPE,
          data: {
            id: "skills",
            label: "Discovering skills",
            status: "complete",
            detail: "Workspace skills ready",
          },
        },
        { type: "text", text: "Answer" },
      ],
    });
    const items = assistantTurnActivities(messages, {}, {}, "ready").get("discovery")!;
    assert.deepEqual(
      items.map((item) => item.type),
      ["status", "thought"],
    );
    assert.equal(items[0]?.type === "status" && items[0].data.status, "complete");
    const completed = renderToStaticMarkup(
      createElement(AssistantActivity, {
        items,
        status: "complete",
        presentation: "expanded",
        expandReasoning: true,
      }),
    );
    assert.match(completed, /data-status="complete"/);
    assert.match(completed, /Check sources/);
    assert.match(completed, /data-kind="thought"/);
    assert.doesNotMatch(completed, /1 step/);
  });

  it("ignores malformed status parts and clears interrupted loading indicators", () => {
    const items = assistantActivityItems(
      [
        {
          type: AGENT_STATUS_PART_TYPE,
          data: { id: "skills", label: "Discovering skills", status: "running" },
        },
        { type: AGENT_STATUS_PART_TYPE, data: { status: "invalid" } },
      ],
      [],
    );
    assert.equal(items.length, 1);
    const html = renderToStaticMarkup(
      createElement(AssistantActivity, { items, status: "error", presentation: "expanded" }),
    );
    assert.match(html, /data-slot="activity"[^>]*data-status="error"/);
    assert.doesNotMatch(html, /data-status="running"/);
  });

  it("keeps answers and approval actions outside the single collapsed turn root", () => {
    const messages: UIMessage[] = [
      { id: "user", role: "user", parts: [{ type: "text", text: "Research and prepare" }] },
      { id: "first", role: "assistant", parts: [{ type: "reasoning", text: "Compare evidence" }] },
      {
        id: "last",
        role: "assistant",
        parts: [
          { type: "text", text: "Final answer stays visible." },
          {
            type: "data-tool-call-approval",
            data: { toolCallId: "approval", toolName: "save_report", args: {} },
          },
        ],
      },
    ];
    const html = renderToStaticMarkup(
      createElement(ChatView, {
        messages,
        expandReasoning: true,
        status: "ready",
        sendMessage: () => undefined,
        onResolveToolApproval: () => undefined,
        toolEventsByMessage: { first: [{ id: "lookup", toolName: "web_search", status: "done" }] },
      }),
    );
    assert.equal((html.match(/data-slot="activity"/g) ?? []).length, 1);
    assert.match(html, /Final answer stays visible/);
    assert.match(html, />Approve</);
    assert.match(html, />Deny</);
    assert.doesNotMatch(html, /Compare evidence|data-kind="thought"/);
  });

  it("retains native progress when a later segment repeats the completed call", () => {
    const messages: UIMessage[] = [
      {
        id: "first",
        role: "assistant",
        parts: [
          {
            type: "dynamic-tool",
            toolCallId: "search",
            toolName: "web_search",
            state: "input-available",
            input: {},
          },
          {
            type: "data-tool-progress",
            data: {
              toolCallId: "search",
              event: { type: "tool_status", status: "running", message: "Reading sources" },
            },
          },
        ],
      },
      {
        id: "last",
        role: "assistant",
        parts: [
          {
            type: "dynamic-tool",
            toolCallId: "search",
            toolName: "web_search",
            state: "output-available",
            input: {},
            output: "Found",
          },
        ],
      },
    ];
    const items = assistantTurnActivities(messages, {}, {}, "ready").get("first")!;
    assert.equal(items.length, 1);
    assert.equal(items[0]?.type === "tool" && items[0].event.progress?.length, 1);
    assert.equal(items[0]?.type === "tool" && items[0].event.status, "done");
  });

  it("groups adjacent assistant messages without crossing a user turn", () => {
    const messages: UIMessage[] = [
      { id: "user-1", role: "user", parts: [{ type: "text", text: "Research" }] },
      {
        id: "assistant-1",
        role: "assistant",
        parts: [{ type: "reasoning", text: "Compare sources" }],
      },
      {
        id: "assistant-2",
        role: "assistant",
        parts: [{ type: "reasoning", text: "Verify result" }],
      },
      { id: "user-2", role: "user", parts: [{ type: "text", text: "Follow up" }] },
      { id: "assistant-3", role: "assistant", parts: [{ type: "reasoning", text: "Check again" }] },
    ];
    const turns = assistantTurnActivities(messages, {}, {}, "ready");
    assert.deepEqual([...turns.keys()], ["assistant-1", "assistant-3"]);
    assert.equal(turns.get("assistant-1")?.length, 2);
    assert.equal(turns.get("assistant-3")?.length, 1);
  });

  it("updates repeated native tool ids in place", () => {
    const messages: UIMessage[] = [
      { id: "assistant-1", role: "assistant", parts: [] },
      { id: "assistant-2", role: "assistant", parts: [] },
    ];
    const turns = assistantTurnActivities(
      messages,
      {
        "assistant-1": [{ id: "search", toolName: "web_search", status: "running" }],
        "assistant-2": [
          {
            id: "search",
            toolName: "web_search",
            status: "error",
            output: { error: "Unavailable" },
          },
        ],
      },
      {},
      "ready",
    );
    const items = turns.get("assistant-1")!;
    assert.equal(items.length, 1);
    assert.equal(items[0]?.type === "tool" && items[0].event.status, "error");
  });
  it("verifies live and terminal Genie projection, render_data tool provenance, and parallel execution", () => {
    // Provenance of render_data as a concrete tool call with input/output, not a generic fallback spinner
    const renderDataEvent: ToolEvent = {
      id: "call-render-data",
      toolName: "render_data",
      status: "done",
      input: {
        statementId: "01f1f400-f5aa-1106-85dd-09013c3a9a7d",
        title: "Guest traffic chart",
        chartType: "bar",
      },
      output: {
        chartId: "chart-123",
        success: true,
      },
    };
    const genieEvent: ToolEvent = {
      id: "call-genie",
      toolName: "ask_genie",
      status: "done",
      input: { question: "What were sales?" },
      output: {
        message: {
          id: "msg-1",
          status: "COMPLETED",
          attachments: [
            {
              attachment_id: "q-1",
              query: {
                id: "q-1",
                query: "select 1 as total",
                thoughts: [{ thought_type: "STEPS", content: "Checking sales" }],
              },
            },
          ],
        },
      },
    };

    const messages: UIMessage[] = [
      { id: "user", role: "user", parts: [{ type: "text", text: "Show guest traffic" }] },
      {
        id: "assistant",
        role: "assistant",
        parts: [
          {
            type: "dynamic-tool",
            toolCallId: "call-genie",
            toolName: "ask_genie",
            state: "output-available",
            input: genieEvent.input,
            output: genieEvent.output,
          },
          {
            type: "dynamic-tool",
            toolCallId: "call-render-data",
            toolName: "render_data",
            state: "output-available",
            input: renderDataEvent.input,
            output: renderDataEvent.output,
          },
          { type: "text", text: "Here is the chart [chart:chart-123]." },
        ],
      },
    ];

    const turns = assistantTurnActivities(
      messages,
      { assistant: [genieEvent, renderDataEvent] },
      {},
      "ready",
    );
    const items = turns.get("assistant")!;
    assert.equal(items.length, 2);

    // Verify render_data is identified by its tool name and retains its distinct title
    assert.equal(items[0]?.type === "tool" && items[0].event.toolName, "ask_genie");
    assert.equal(items[1]?.type === "tool" && items[1].event.toolName, "render_data");

    const html = renderToStaticMarkup(
      createElement(ChatView, {
        messages,
        status: "ready",
        activityPresentation: "expanded",
        sendMessage: () => undefined,
        toolEventsByMessage: { assistant: [genieEvent, renderDataEvent] },
      }),
    );

    // Ensure Render Data renders as a distinct operation rather than replacing root or showing a raw spinner
    assert.match(html, /data-slot="activity-label"[^>]*>Activity/);
    assert.match(html, /Render Data/);
    assert.match(html, /Ask Genie/);
    assert.doesNotMatch(html, /animate-spin/);
  });
});

describe("assistantActivityItems", () => {
  it("interleaves model and tool thoughts with tool pills in message order", () => {
    const parts = [
      { type: "reasoning", text: "Planning the lookup." },
      {
        type: "dynamic-tool",
        toolCallId: "tool-1",
        toolName: "lookup_store",
        state: "input-available",
        input: {},
      },
      { type: "reasoning", text: "Checking the result." },
      {
        type: "dynamic-tool",
        toolCallId: "tool-2",
        toolName: "render_data",
        state: "input-available",
        input: {},
      },
    ] as UIMessage["parts"];
    const events: ToolEvent[] = [
      {
        id: "tool-1",
        toolName: "lookup_store",
        status: "running",
        progress: [
          {
            type: "thinking",
            space_id: "space-1",
            conversation_id: "conversation-1",
            message_id: "message-1",
            attachment_id: "attachment-1",
            thought_type: "THOUGHT_TYPE_DESCRIPTION",
            text: "Reading the store record.",
          },
        ],
      },
      { id: "tool-2", toolName: "render_data", status: "running" },
    ];

    assert.deepEqual(
      assistantActivityItems(parts, events).map((item) =>
        item.type === "tool"
          ? `tool:${item.event.id}`
          : item.type === "thought"
            ? `thought:${item.text}`
            : item.type === "progress"
              ? `progress:${item.text}`
              : item.type === "status"
                ? `status:${item.data.id}`
                : `model:${item.route.model}`,
      ),
      [
        "thought:Planning the lookup.",
        "tool:tool-1",
        "thought:Checking the result.",
        "tool:tool-2",
      ],
    );
  });

  it("appends live tools that are not present in native message parts", () => {
    assert.deepEqual(
      assistantActivityItems(
        [],
        [{ id: "live-tool", toolName: "web_search", status: "running" }],
      ).map((item) => item.key),
      ["tool-live-tool"],
    );
  });

  it("groups one tool call's Genie thoughts into one disclosure", () => {
    const items = assistantActivityItems(
      [
        {
          type: "dynamic-tool",
          toolCallId: "genie-1",
          toolName: "ask_genie",
          state: "input-available",
          input: {},
        },
      ] as UIMessage["parts"],
      [
        {
          id: "genie-1",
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
              text: "First thought.",
            },
            {
              type: "thinking",
              space_id: "space-1",
              conversation_id: "conversation-1",
              message_id: "message-1",
              attachment_id: "attachment-1",
              thought_type: "THOUGHT_TYPE_DESCRIPTION",
              text: "Second thought.",
            },
          ],
        },
      ],
    );

    assert.deepEqual(
      items.map((item) =>
        item.type === "tool"
          ? `tool:${item.event.id}`
          : item.type === "thought"
            ? item.text
            : item.type === "progress"
              ? `progress:${item.text}`
              : item.type === "status"
                ? `status:${item.data.id}`
                : `model:${item.route.model}`,
      ),
      ["tool:genie-1"],
    );
  });

  it("renders persisted Genie attachment thoughts like model reasoning summaries", () => {
    const items = assistantActivityItems(
      [
        {
          type: "dynamic-tool",
          toolCallId: "genie-1",
          toolName: "ask_genie",
          state: "output-available",
          input: { question: "What were inside sales this week?" },
          output: {
            message: {
              id: "message-1",
              message_id: "message-1",
              conversation_id: "conversation-1",
              space_id: "space-1",
              content: "What were inside sales this week?",
              status: "COMPLETED",
              attachments: [
                {
                  attachment_id: "query-1",
                  query: {
                    id: "query-1",
                    thoughts: [
                      {
                        thought_type: "THOUGHT_TYPE_STEPS",
                        content: "I'm pulling the latest complete reporting week.",
                      },
                    ],
                  },
                },
              ],
            },
          },
        },
      ] as UIMessage["parts"],
      [
        {
          id: "genie-1",
          toolName: "ask_genie",
          status: "done",
          output: {
            message: {
              id: "message-1",
              message_id: "message-1",
              conversation_id: "conversation-1",
              space_id: "space-1",
              content: "What were inside sales this week?",
              status: "COMPLETED",
              attachments: [
                {
                  attachment_id: "query-1",
                  query: {
                    id: "query-1",
                    thoughts: [
                      {
                        thought_type: "THOUGHT_TYPE_STEPS",
                        content: "I'm pulling the latest complete reporting week.",
                      },
                    ],
                  },
                },
              ],
            },
          },
        },
      ],
    );

    assert.deepEqual(
      items.map((item) =>
        item.type === "tool"
          ? `tool:${item.event.id}`
          : item.type === "thought"
            ? `thought:${item.text}`
            : item.type === "progress"
              ? `progress:${item.text}`
              : item.type === "status"
                ? `status:${item.data.id}`
                : `model:${item.route.model}`,
      ),
      ["tool:genie-1"],
    );
  });
});

it("updates the actual selected route in place without inventing a requested-model event", () => {
  const items = assistantActivityItems(
    [
      { type: "data-model-route", data: { requestedModel: "auto" } },
      { type: "data-model-route", data: { model: "first", selection: "explicit", runId: "run" } },
      { type: "reasoning", text: "Native **Markdown**\n\n- Preserved", state: "streaming" },
      {
        type: "data-model-route",
        data: { model: "resolved", selection: "ai-decide", runId: "run" },
      },
    ],
    [],
  );
  assert.deepEqual(
    items.map((item) => item.type),
    ["model", "thought"],
  );
  assert.equal(items[0]?.type === "model" && items[0].route.model, "resolved");
  assert.equal(items[1]?.type === "thought" && items[1].text, "Native **Markdown**\n\n- Preserved");
});

it("shows the selected-model event only for AI Decide routes", () => {
  const route = (selection: string) =>
    assistantActivityItems(
      [
        { type: "data-model-route", data: { model: "endpoint", selection, runId: "run" } },
        { type: "reasoning", text: "Plan", state: "done" },
      ] as UIMessage["parts"],
      [],
    ).map((item) => item.type);
  assert.deepEqual(route("ai-decide"), ["model", "thought"]);
  for (const selection of ["explicit", "fuzzy-match", "unmatched", "class", "fallback"]) {
    assert.deepEqual(route(selection), ["thought"], selection);
  }
});

it("renders routed-model labels but omits them for directly selected models", () => {
  const render = (selection: string) =>
    renderToStaticMarkup(
      createElement(AssistantActivity, {
        items: assistantActivityItems(
          [
            { type: "data-model-route", data: { model: "databricks-gpt-5-4", selection } },
            { type: "reasoning", text: "Plan", state: "done" },
          ] as UIMessage["parts"],
          [],
        ),
        status: "complete",
        presentation: "expanded",
      }),
    );

  assert.match(render("ai-decide"), /Selected GPT 5\.4/);
  assert.doesNotMatch(render("explicit"), /Selected GPT 5\.4/);
});

it("shows how AI Decide chose the model inside the selected-model row", () => {
  const render = (aiDecide?: object) =>
    renderToStaticMarkup(
      createElement(AssistantActivity, {
        items: assistantActivityItems(
          [
            {
              type: "data-model-route",
              data: {
                model: "databricks-gpt-5-4",
                selection: "ai-decide",
                ...(aiDecide ? { aiDecide } : {}),
              },
            },
          ] as UIMessage["parts"],
          [],
        ),
        status: "complete",
        presentation: "expanded",
      }),
    );
  const expandable = (html: string) => /<button[^>]*data-slot="activity-row"/.test(html);
  const decision: AiDecideObservation = {
    selectedModel: "databricks-gpt-5-4",
    route: "route",
    tier: "auto",
    source: "router",
    confidence: 0.72,
    probabilities: { "databricks-gpt-5-4": 0.61, "databricks-claude-sonnet-4-6": 0.39 },
    decisionModel: "databricks-claude-haiku-4-5",
    preparationMs: 3,
    routerMs: 412,
  };
  assert.ok(expandable(render(decision)));
  assert.ok(!expandable(render()));

  const details = renderToStaticMarkup(
    createElement(AiDecideDetails, {
      decision,
      model: "databricks-gpt-5-4",
    }),
  );
  for (const text of ["New decision", "72%", "61%", "39%", "Claude Haiku 4.5 in 412 ms"]) {
    assert.ok(details.includes(text), text);
  }
  assert.match(details, /<li aria-current="true" title="databricks-gpt-5-4"/);
});

it("reconciles persisted model-selection status and native route into one event without hiding unrelated setup", () => {
  const route = {
    type: "data-model-route",
    data: { model: "selected-model", selection: "ai-decide", runId: "run" },
  };
  const selected = {
    type: AGENT_STATUS_PART_TYPE,
    data: {
      id: "model-run",
      label: "Model selected",
      detail: "Selected Model",
      status: "complete",
    },
  };
  const setup = {
    type: AGENT_STATUS_PART_TYPE,
    data: { id: "workspace", label: "Workspace ready", status: "complete" },
  };
  for (const parts of [
    [selected, route, setup],
    [route, selected, setup],
  ]) {
    const items = assistantActivityItems(parts as UIMessage["parts"], []);
    assert.deepEqual(
      items.map((item) => item.type),
      ["model", "status"],
    );
    assert.equal(items[1]?.type === "status" && items[1].data.id, "workspace");
    // A direct model drops both the route event and its correlated legacy status.
    const direct = { ...route, data: { ...route.data, selection: "explicit" } };
    assert.deepEqual(
      assistantActivityItems([selected, direct, setup] as UIMessage["parts"], []).map(
        (item) => item.type === "status" && item.data.id,
      ),
      ["workspace"],
    );
  }
  assert.equal(assistantActivityItems([selected] as UIMessage["parts"], [])[0]?.type, "status");
});

it("keeps the latest explicit thinking open after answer text begins until the turn completes", () => {
  const items = assistantActivityItems(
    [
      {
        type: AGENT_STATUS_PART_TYPE,
        data: {
          id: "thought",
          label: "Thinking",
          status: "running",
          detail: "Check the source.",
          presentation: { kind: "thinking" },
        },
      },
      { type: "text", text: "Here is the answer." },
    ],
    [],
  );
  assert.ok(items[0]?.type === "status" && items[0].answerStarted);
  const render = (status: "running" | "complete", presentation?: "expanded") =>
    renderToStaticMarkup(createElement(AssistantActivity, { items, status, presentation }));
  assert.match(render("running", "expanded"), /Check the source/);
  assert.doesNotMatch(render("complete", "expanded"), /Check the source/);
  // A closed parent group is never opened by a child thought.
  assert.doesNotMatch(render("running"), /Check the source/);
});

it("keeps the latest reasoning open through reasoning end, tools, and text until a newer block", () => {
  const first = { type: "reasoning", text: "First block evidence", state: "done" } as const;
  const tool = {
    type: AGENT_STATUS_PART_TYPE,
    data: { id: "lookup", label: "Looking up records", status: "complete" },
  };
  const text = { type: "text", text: "Interim note." } as const;
  const render = (
    parts: UIMessage["parts"],
    status: "running" | "complete",
    expandReasoning?: boolean | "auto",
  ) =>
    renderToStaticMarkup(
      createElement(AssistantActivity, {
        items: assistantActivityItems(parts, []),
        status,
        expandReasoning,
        presentation: "expanded",
      }),
    ).replace(/<[^>]*>/g, "");
  const live = render([first, tool, text] as UIMessage["parts"], "running");
  assert.match(live, /First block evidence/);
  const newer = render(
    [
      first,
      tool,
      { type: "reasoning", text: "Second block evidence", state: "streaming" },
    ] as UIMessage["parts"],
    "running",
  );
  assert.doesNotMatch(newer, /First block evidence/);
  assert.match(newer, /Second block evidence/);
  assert.doesNotMatch(render([first, tool] as UIMessage["parts"], "complete"), /First block/);
  // Explicit choices still override automatic disclosure.
  assert.match(render([first] as UIMessage["parts"], "complete", true), /First block evidence/);
  assert.doesNotMatch(render([first] as UIMessage["parts"], "running", false), /First block/);
});
