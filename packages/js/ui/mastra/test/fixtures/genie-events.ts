import type { GenieMessage } from "@dbx-tools/shared-genie";
import type { ToolEvent } from "../../src/react/types.ts";

/** Sanitized native poll/diff snapshots, including cumulative thought and rewritten SQL. */
export const genieMessage = (
  messageId = "message-1",
  status: GenieMessage["status"] = "COMPLETED",
): GenieMessage => ({
  id: messageId,
  message_id: messageId,
  space_id: "space-1",
  conversation_id: "conversation-1",
  content: "How many orders?",
  status,
  attachments: [
    {
      attachment_id: "query-1",
      query: {
        query: "select 2 as total",
        thoughts: [
          {
            thought_type: "THOUGHT_TYPE_STEPS",
            content: "Check **orders**.\n\n- Use complete periods.",
          },
        ],
      },
    },
    { attachment_id: "answer-1", text: { content: "Two orders." } },
  ],
});
export const genieSnapshotEvent = (): ToolEvent => ({
  id: "genie-call",
  toolName: "ask_genie",
  status: "done",
  progress: [
    { type: "question", space_id: "space-1", message_id: "message-1", content: "How many orders?" },
    {
      type: "thinking",
      space_id: "space-1",
      message_id: "message-1",
      attachment_id: "query-1",
      thought_type: "THOUGHT_TYPE_STEPS",
      text: "Check **orders**.",
    },
    {
      type: "query",
      space_id: "space-1",
      message_id: "message-1",
      attachment_id: "query-1",
      sql: "select 1 as total",
    },
    ...Array.from({ length: 15 }, () => ({
      type: "message" as const,
      space_id: "space-1",
      message_id: "message-1",
      message: genieMessage(),
    })),
    {
      type: "result",
      space_id: "space-1",
      message_id: "message-1",
      status: "COMPLETED",
      message: genieMessage(),
    },
  ],
  output: { message: genieMessage() },
});

/** Agent Mode cumulative snapshots: distinct thought/query ids and native statement-linked results. */
export const agentModeGenieEvent = (): ToolEvent => {
  const message: GenieMessage = {
    id: "message-agent",
    message_id: "message-agent",
    space_id: "space-1",
    conversation_id: "conversation-1",
    content: "Weekly sales?",
    status: "COMPLETED",
    attachments: [
      {
        attachment_id: "thought-1",
        attachment_type: "query",
        operation_status: "completed",
        query: {
          thoughts: [{ thought_type: "THOUGHT_TYPE_STEPS", content: "Find complete weeks." }],
        },
      },
      {
        attachment_id: "query-1",
        attachment_type: "query",
        operation_status: "completed",
        query: { query: "SELECT week, sales FROM sales", statement_id: "statement-1" },
      },
      {
        attachment_id: "query-output-1",
        attachment_type: "text",
        operation_status: "completed",
        text: {
          content: "| week | sales |\n| --- | --- |\n| 2026-01-04 | 1200.50 |",
          query_attachment_id: "query-1",
          metadata: { statement_id: "statement-1", status: "available" },
        },
      },
      {
        attachment_id: "answer-1",
        attachment_type: "text",
        text: { content: "Sales increased during the last week." },
      },
      {
        attachment_id: "answer-1",
        attachment_type: "text",
        text: {
          content: "| week | sales |\n| --- | --- |\n| 2026-01-04 | 1200.50 |",
          metadata: {
            sql: "SELECT week, sales FROM sales",
            preview_rows: [["2026-01-04", "1200.50"]],
            columns: [
              { name: "week", type: "DATE" },
              { name: "sales", type: "DOUBLE" },
            ],
            total_row_count: 1,
            status: "available",
          },
        },
      },
    ],
  };
  return {
    id: "call-agent",
    toolName: "ask_genie",
    status: "done",
    input: { question: message.content },
    progress: [
      {
        type: "question",
        space_id: "space-1",
        message_id: "message-agent",
        content: message.content,
      },
      {
        type: "thinking",
        space_id: "space-1",
        message_id: "message-agent",
        attachment_id: "thought-1",
        thought_type: "THOUGHT_TYPE_STEPS",
        text: "Find complete weeks.",
      },
      {
        type: "status",
        space_id: "space-1",
        message_id: "message-agent",
        status: "EXECUTING_QUERY",
      },
      {
        type: "query",
        space_id: "space-1",
        message_id: "message-agent",
        attachment_id: "query-1",
        sql: "SELECT week, sales FROM sales",
      },
      {
        type: "statement",
        space_id: "space-1",
        message_id: "message-agent",
        attachment_id: "query-1",
        statement_id: "statement-1",
      },
      {
        type: "text",
        space_id: "space-1",
        message_id: "message-agent",
        attachment_id: "query-output-1",
        text: "| week | sales |",
      },
      { type: "message", space_id: "space-1", message_id: "message-agent", message },
      { type: "status", space_id: "space-1", message_id: "message-agent", status: "COMPLETED" },
      {
        type: "result",
        space_id: "space-1",
        message_id: "message-agent",
        status: "COMPLETED",
        message,
      },
    ],
    output: { message },
  };
};
