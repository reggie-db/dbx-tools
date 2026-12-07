/** Browser-safe contracts for the Genie One Responses API. */

import { z } from "zod";

import {
  GenieAgentContentSchema,
  GenieAgentModeEventSchema,
  GenieAgentOutputItemSchema,
  GenieAgentResponseSchema,
} from "./agent-mode.ts";

/** Workspace-relative root of the Genie One API. */
export const GENIE_ONE_API_PATH = "/api/2.0/genie/one";

/** Identifier accepted when continuing a Genie One conversation. */
export const GenieOneConversationIdSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,128}$/)
  .describe(
    "Opaque Genie One conversation ID, containing up to 128 ASCII letters, digits, hyphens, or underscores.",
  );

/** Text-only subset of the upstream create-response request. */
export const GenieOneRequestSchema = z
  .strictObject({
    input: z
      .string()
      .refine(
        (value) => value.trim().length > 0 && new TextEncoder().encode(value).length <= 25_000,
      )
      .describe("Nonblank question, limited to 25,000 UTF-8 bytes."),
    conversation_id: GenieOneConversationIdSchema.optional().describe(
      "Conversation to continue; omit to start a new one.",
    ),
    warehouse_id: z
      .string()
      .min(1)
      .optional()
      .describe("SQL warehouse to use; omitted lets Genie One choose."),
    user_timezone: z
      .string()
      .refine((value) => {
        if (new TextEncoder().encode(value).length > 255) return false;
        try {
          new Intl.DateTimeFormat("en", { timeZone: value });
          return true;
        } catch {
          return false;
        }
      })
      .optional()
      .describe("IANA time zone for interpreting relative dates."),
  })
  .describe(
    "One Genie One question. Visualization payloads and additional request fields are unsupported.",
  );

/** Validated Genie One create-response input. */
export type GenieOneRequest = z.infer<typeof GenieOneRequestSchema>;

/** Identifiers used to retrieve an accepted response without repeating the question. */
export const GenieOneGetResponseRequestSchema = z
  .strictObject({
    conversation_id: GenieOneConversationIdSchema.describe("Conversation containing the response."),
    response_id: z.string().min(1).describe("Opaque response ID from response.created."),
  })
  .describe("Retrieve an existing Genie One response using its accepted identifiers.");

/** Validated identifiers for stored-response retrieval. */
export type GenieOneGetResponseRequest = z.infer<typeof GenieOneGetResponseRequestSchema>;

/** Metadata-only response used to check access without submitting a question. */
export const GenieOneConversationsSchema = z
  .object({
    conversations: z
      .array(
        z
          .object({
            conversation_id: GenieOneConversationIdSchema.describe(
              "Conversation owned by the caller.",
            ),
            title: z.string().describe("Current conversation title."),
            create_time: z.string().optional().describe("Creation time as an RFC 3339 timestamp."),
            update_time: z
              .string()
              .optional()
              .describe("Last update time as an RFC 3339 timestamp."),
            status: GenieAgentResponseSchema.shape.status
              .optional()
              .describe("Latest response state, when available."),
          })
          .loose(),
      )
      .describe("The caller's most recently updated Genie One conversations."),
    next_page_token: z.string().optional().describe("Opaque token for another page."),
  })
  .loose()
  .describe("Genie One conversation metadata page; timestamps differ from Genie space history.");

/** Source citation attached to one output text part. */
export const GenieOneCitationSchema = z
  .object({
    type: z.literal("asset").describe("Public source citation discriminator."),
    title: z.string().describe("Display name of the cited source."),
    asset_type: z.string().describe("Kind of source, such as TABLE, NOTEBOOK, or WEB."),
    identifier: z.string().describe("Public asset identifier, volume path, or source URL."),
    index: z
      .number()
      .int()
      .positive()
      .describe("One-based citation number referenced by the answer; not an array offset."),
  })
  .loose()
  .describe("Public Genie One source reference, preserving additive upstream fields.");

/** Genie One text part, extending the shared Responses content contract. */
export const GenieOneContentSchema = GenieAgentContentSchema.extend({
  type: z.literal("output_text").describe("Public assistant text discriminator."),
  text: z.string().describe("Markdown answer or progress text, including any result tables."),
  annotations: z
    .array(GenieOneCitationSchema)
    .describe("Source references used in this text part."),
}).describe("Public Genie One output text with citations.");

/** Public assistant message; never internal reasoning, tool calls, or visualization bytes. */
export const GenieOneOutputItemSchema = GenieAgentOutputItemSchema.extend({
  type: z.literal("message").describe("Public assistant message discriminator."),
  role: z.literal("assistant").describe("Author of a response output item."),
  phase: z.enum(["commentary", "final_answer"]).describe("Progress commentary or final answer."),
  content: z.array(GenieOneContentSchema).describe("Ordered Markdown text parts and citations."),
  create_time: z.string().optional().describe("Message creation time as an RFC 3339 timestamp."),
  complete_time: z
    .string()
    .optional()
    .describe("Message completion time as an RFC 3339 timestamp."),
}).describe("Complete Genie One message snapshot replacing the previous output_index item.");

/** Genie One response, extending the shared Responses lifecycle contract. */
export const GenieOneResponseSchema = GenieAgentResponseSchema.extend({
  id: z
    .string()
    .min(1)
    .describe("Opaque response ID, available as soon as the question is accepted."),
  status: z
    .enum(["in_progress", "completed", "failed", "incomplete"])
    .describe("Current response lifecycle state."),
  conversation_id: GenieOneConversationIdSchema.describe(
    "Conversation that owns the accepted response.",
  ),
  output: z.array(GenieOneOutputItemSchema).describe("Public assistant messages in output order."),
  create_time: z.string().optional().describe("Response creation time as an RFC 3339 timestamp."),
  previous_response_id: z
    .string()
    .optional()
    .describe("Preceding response in this conversation, when present."),
  error: z
    .object({
      type: z.string().describe("Stable public failure category."),
      message: z.string().describe("Sanitized customer-facing failure description."),
      code: z.string().optional().describe("Stable Genie One error code, when available."),
      retryable: z.boolean().optional().describe("Whether asking the question again may succeed."),
    })
    .loose()
    .optional()
    .describe("Sanitized failure details after the question was accepted."),
}).describe(
  "Accepted or stored Genie One response, including terminal failures and source citations.",
);

/** Validated public Genie One response. */
export type GenieOneResponse = z.infer<typeof GenieOneResponseSchema>;

/** Native Genie One SSE events composed from the shared Responses event envelope. */
export const GenieOneEventSchema = z
  .discriminatedUnion("type", [
    GenieAgentModeEventSchema.omit({ item: true, output_index: true }).extend({
      type: z
        .enum(["response.created", "response.completed", "response.failed", "response.incomplete"])
        .describe("Response acceptance or terminal lifecycle event."),
      response: GenieOneResponseSchema.describe("Complete response snapshot."),
    }),
    GenieAgentModeEventSchema.omit({ response: true }).extend({
      type: z
        .enum([
          "response.output_item.added",
          "response.output_item.updated",
          "response.output_item.done",
        ])
        .describe("Public message snapshot event."),
      output_index: z
        .number()
        .int()
        .nonnegative()
        .describe("Zero-based position replaced by this full message snapshot."),
      item: GenieOneOutputItemSchema.describe("Complete replacement message, not a text delta."),
    }),
  ])
  .describe("Genie One public progress and response lifecycle events.");

/** Validated Genie One SSE event. */
export type GenieOneEvent = z.infer<typeof GenieOneEventSchema>;

/** Build the stored-response endpoint without interpreting opaque identifiers. */
export function genieOneResponsePath(request: GenieOneGetResponseRequest): string {
  return `${GENIE_ONE_API_PATH}/conversations/${encodeURIComponent(request.conversation_id)}/responses/${encodeURIComponent(request.response_id)}`;
}
