import { ReauthSuspendPayloadSchema } from "@dbx-tools/shared-core";

/** Whether a suspension waits for the user's current credential. */
export const isReauthSuspension = (suspendPayload: unknown): boolean =>
  ReauthSuspendPayloadSchema.safeParse(suspendPayload).success;

/** Whether a streamed message part is an unanswered credential suspension. */
export function isPendingReauthPart(part: { type: string; data?: unknown }): boolean {
  if (part.type !== "data-tool-call-suspended") return false;
  const data = part.data as { suspendPayload?: unknown; resumed?: unknown } | undefined;
  return data?.resumed !== true && isReauthSuspension(data?.suspendPayload);
}
