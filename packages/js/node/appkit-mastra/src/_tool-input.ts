/**
 * Complete the Mastra-to-AI-SDK UI boundary without inventing tool arguments.
 *
 * Mastra AI SDK 1.12.1 maps optional payload.args to required UI input, even
 * when undefined. Its converter has no invalid-input branch or configuration.
 * Keep this separate from model execution: recovered display input must never
 * cause a tool to execute.
 *
 * @module
 */

import { RATE_LIMITED_TEXT } from "@dbx-tools/shared-mastra";
import type { handleChatStream } from "@mastra/ai-sdk";

import { RESPONSE_FAILED_TEXT, TOOL_FAILED_TEXT } from "./_chat-errors.ts";

type ChatStream = Awaited<ReturnType<typeof handleChatStream>>;
type ChatStreamChunk = ChatStream extends ReadableStream<infer Chunk> ? Chunk : never;

/** Preserve real inputs and report missing or unparseable arguments as errors. */
export function buildToolInputTransform(): TransformStream<ChatStreamChunk, ChatStreamChunk> {
  const pending = new Map<string, string>();
  const rejected = new Set<string>();
  const endPending = (controller: TransformStreamDefaultController<ChatStreamChunk>) => {
    for (const toolCallId of pending.keys()) {
      controller.enqueue({
        type: "error",
        errorText: `Tool ${toolCallId} ended before arguments became available.`,
      });
    }
    pending.clear();
    rejected.clear();
  };

  return new TransformStream({
    transform(chunk, controller) {
      // The native serializer cannot tell a failed tool from a failed turn.
      if (
        chunk.type === "tool-output-error" &&
        (chunk.errorText === RESPONSE_FAILED_TEXT || chunk.errorText === RATE_LIMITED_TEXT)
      ) {
        chunk = { ...chunk, errorText: TOOL_FAILED_TEXT };
      }
      if (chunk.type === "tool-input-start") {
        pending.set(chunk.toolCallId, "");
        rejected.delete(chunk.toolCallId);
      } else if (chunk.type === "tool-input-delta") {
        pending.set(chunk.toolCallId, (pending.get(chunk.toolCallId) ?? "") + chunk.inputTextDelta);
      } else if (chunk.type === "tool-input-available") {
        const text = pending.get(chunk.toolCallId);
        pending.delete(chunk.toolCallId);
        // null, false, zero, strings and {} are all real, defined inputs.
        if (chunk.input !== undefined) {
          controller.enqueue(chunk);
          return;
        }
        if (text !== undefined && text.trim() !== "") {
          try {
            const input: unknown = JSON.parse(text);
            controller.enqueue({ ...chunk, input });
            return;
          } catch {
            rejected.add(chunk.toolCallId);
            controller.enqueue({
              ...chunk,
              type: "tool-input-error",
              input: text,
              errorText: "Tool arguments are not complete, valid JSON.",
            });
            return;
          }
        }
        rejected.add(chunk.toolCallId);
        // tool-input-error also requires real input. With none, use the native
        // stream error rather than fabricate {}, null, or an empty string.
        controller.enqueue({
          type: "error",
          errorText: `Tool ${chunk.toolName} (${chunk.toolCallId}) has ${
            Object.hasOwn(chunk, "input") ? "undefined" : "missing"
          } arguments.`,
        });
        return;
      } else if (
        (chunk.type === "tool-output-available" || chunk.type === "tool-output-error") &&
        rejected.has(chunk.toolCallId)
      ) {
        // No successful input state exists to attach an execution result to.
        // Preserve a native execution failure without an invalid tool transition.
        if (chunk.type === "tool-output-error") {
          controller.enqueue({ type: "error", errorText: chunk.errorText });
        }
        return;
      } else if (chunk.type === "finish-step" || chunk.type === "finish") {
        endPending(controller);
      }
      controller.enqueue(chunk);
    },
    flush: endPending,
  });
}
