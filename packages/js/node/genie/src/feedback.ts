/**
 * Genie message feedback for chat-mode and agent-mode conversations.
 *
 * @module
 */

import type { WorkspaceClient } from "@databricks/appkit";
import { createWorkspaceClient } from "@dbx-tools/appkit";
import { type ContextLike, toAbortSignal } from "@dbx-tools/databricks";
import {
  type GenieMessageFeedbackRequest,
  GenieMessageFeedbackRequestSchema,
} from "@dbx-tools/shared-genie";

/** Options for one identity-scoped Genie feedback write. */
export interface SendGenieMessageFeedbackOptions {
  /** Workspace client whose identity submits the feedback. */
  workspaceClient?: WorkspaceClient;
  /** External cancellation. */
  context?: ContextLike;
}

/** Send rating and optional comment directly to one Genie message. */
export async function sendGenieMessageFeedback(
  input: GenieMessageFeedbackRequest,
  options?: SendGenieMessageFeedbackOptions,
): Promise<void> {
  const request = GenieMessageFeedbackRequestSchema.parse(input);
  const client = options?.workspaceClient ?? (await createWorkspaceClient());
  await client.request({
    path: `/api/2.0/genie/spaces/${encodeURIComponent(request.space_id)}/conversations/${encodeURIComponent(request.conversation_id)}/messages/${encodeURIComponent(request.message_id)}/feedback`,
    method: "POST",
    body: JSON.stringify({
      rating: request.rating,
      ...(request.comment ? { comment: request.comment } : {}),
    }),
    headers: new Headers({ "content-type": "application/json" }),
    signal: toAbortSignal(options?.context),
  });
}
