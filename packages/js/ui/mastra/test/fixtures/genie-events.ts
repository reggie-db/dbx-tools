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
