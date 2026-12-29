/**
 * Shared helper for publishing tool progress through Mastra's native
 * `ctx.writer.custom()` data-part surface.
 *
 * Failures are logged at `warn` (a persistently-closed writer is
 * the most likely culprit when events go missing client-side) but
 * swallowed so a cancelled request or a client that navigated
 * away can't crash a tool mid-flight.
 *
 * @module
 */

import { toError, type Logger } from "@dbx-tools/shared-core";
import {
  GENIE_PROGRESS_PART_TYPE,
  TOOL_PROGRESS_PART_TYPE,
  type ToolProgressEvent,
} from "@dbx-tools/shared-mastra";
import type { ToolExecutionContext } from "@mastra/core/tools";

/**
 * Best-effort native custom progress write. No-op when the writer or owning
 * tool call id is unavailable;
 * caught errors are logged via `log.warn("writer:error", ...)`
 * along with any caller-supplied `context` fields (e.g. a
 * `chartId` or `messageId`) so the warning is greppable per
 * resource.
 *
 * Returns when the write resolves or rejects; never throws.
 */
export async function safeWriteProgress(
  log: Logger,
  writer: Pick<NonNullable<ToolExecutionContext["writer"]>, "custom"> | undefined,
  toolCallId: string | undefined,
  event: ToolProgressEvent,
  context: Record<string, unknown> = {},
  partId?: string,
): Promise<void> {
  if (!writer || !toolCallId) {
    log.debug("writer:no-writer", context);
    return;
  }
  try {
    await writer.custom({
      type:
        event.type === "tool_status" || event.type === "tool_call"
          ? TOOL_PROGRESS_PART_TYPE
          : GENIE_PROGRESS_PART_TYPE,
      data: { toolCallId, event },
      ...(partId ? { id: partId } : {}),
    });
    log.debug("writer:ok", context);
  } catch (err) {
    log.warn("writer:error", {
      ...context,
      error: toError(err),
    });
  }
}
