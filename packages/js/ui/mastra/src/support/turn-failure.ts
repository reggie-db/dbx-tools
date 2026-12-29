/** Failed-turn detection from Mastra's saved message parts. @module */
import { errorContext, isRecord } from "@dbx-tools/shared-core";
import { RATE_LIMITED_TEXT } from "@dbx-tools/shared-mastra";
import type { UIMessage } from "ai";

/**
 * Safe description of the failure Mastra saved on a response, or undefined when
 * the response did not fail. The saved provider error is never shown.
 */
export function turnFailureText(message: UIMessage): string | undefined {
  for (const part of message.parts as readonly unknown[]) {
    if (!isRecord(part) || part.type !== "error") continue;
    return errorContext(part.error).statusCode === 429
      ? RATE_LIMITED_TEXT
      : "The response could not be completed.";
  }
  return undefined;
}

/**
 * Mark a response the browser saw fail, matching the shape Mastra saves, so it
 * stays failed after a later turn starts and before history is reloaded.
 */
export function withTurnFailure(message: UIMessage, error: Error): UIMessage {
  if (turnFailureText(message)) return message;
  const failure = {
    type: "error",
    error: error.message === RATE_LIMITED_TEXT ? { statusCode: 429 } : {},
  } as unknown as UIMessage["parts"][number];
  return { ...message, parts: [...message.parts, failure] };
}
