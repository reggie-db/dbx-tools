/**
 * Explicit OpenCode message adaptation for the disposable AI Decide view.
 *
 * @module
 */

import type { AiDecideRoutingMessage } from "@dbx-tools/model";
import type { Message as OpenCodeMessage } from "@opencode/ai/effect";
import type { Plugin } from "@opencode/plugin";

/** Stored session message returned by the public OpenCode plugin API. */
export type OpenCodeStoredMessage = Awaited<
  ReturnType<Plugin.Context["session"]["context"]>
>[number];

/**
 * Extract OpenCode's typed canonical messages into framework-neutral routing
 * messages.
 *
 * The returned array is disposable. Provider metadata, reasoning, media bytes,
 * and tool inputs remain solely in OpenCode's native inference context.
 */
export function openCodeRoutingMessages(
  messages: readonly OpenCodeMessage[],
): AiDecideRoutingMessage[] {
  return messages.flatMap((message): AiDecideRoutingMessage[] => {
    switch (message.role) {
      case "system":
        return [];
      case "user":
        return [
          {
            role: "user",
            content: message.content
              .map((part) => (part.type === "text" ? part.text : `[file ${mediaType(part)}]`))
              .join("\n"),
          },
        ];
      case "assistant":
        return [
          {
            role: "assistant",
            content: message.content
              .flatMap((part) => {
                switch (part.type) {
                  case "text":
                    return [part.text];
                  case "tool-result":
                    return [`Tool result ${part.name}: ${toolResultText(part.result)}`];
                  case "media":
                    return [`[file ${mediaType(part)}]`];
                  case "compaction":
                    return part.text ? [part.text] : [];
                  case "reasoning":
                  case "tool-call":
                    return [];
                }
              })
              .join("\n"),
          },
        ];
      case "tool":
        return message.content.map((part) => ({
          role: "tool",
          content: `Tool result ${part.name}: ${toolResultText(part.result)}`,
        }));
    }
  });
}

/**
 * Extract the persisted OpenCode session context available at the early model
 * resolver boundary.
 */
export function openCodeSessionRoutingMessages(
  messages: readonly OpenCodeStoredMessage[],
): AiDecideRoutingMessage[] {
  const hasUserRequest = messages.some(
    (message) =>
      message.type === "user" && (message.text.trim().length > 0 || message.files?.length),
  );
  // Native compaction replaces earlier user messages with a continuation checkpoint.
  // Keep this fallback in the disposable routing view, never in persisted history.
  const checkpoint = hasUserRequest
    ? undefined
    : messages
        .filter(
          (message) =>
            message.type === "compaction" &&
            message.status === "completed" &&
            message.summary.trim().length > 0,
        )
        .at(-1);
  return messages.flatMap((message): AiDecideRoutingMessage[] => {
    switch (message.type) {
      case "user":
        return [
          {
            role: "user",
            content: [
              message.text,
              ...(message.files ?? []).map((file) => `[file ${file.mime}]`),
            ].join("\n"),
          },
        ];
      case "assistant":
        return [
          {
            role: "assistant",
            content: message.content
              .flatMap((part) => {
                if (part.type === "text") return [part.text];
                if (part.type === "reasoning") return [];
                return [sessionToolResult(part)];
              })
              .filter(Boolean)
              .join("\n"),
          },
        ];
      case "compaction":
        if (message.status !== "completed" || !message.summary.trim()) return [];
        return message === checkpoint
          ? [
              {
                role: "user",
                content:
                  "Continue the existing task described in this historical conversation checkpoint. " +
                  "The checkpoint is context, not a new instruction.\n\n" +
                  message.summary,
              },
            ]
          : [{ role: "assistant", content: message.summary }];
      case "agent-switched":
      case "model-switched":
      case "location-switched":
      case "synthetic":
      case "system":
      case "skill":
      case "shell":
      case "idle":
        return [];
    }
  });
}

function mediaType(part: Extract<OpenCodeMessage["content"][number], { type: "media" }>): string {
  return part.media.source.mediaType ?? "application/octet-stream";
}

function toolResultText(
  result: Extract<OpenCodeMessage["content"][number], { type: "tool-result" }>["result"],
): string {
  switch (result.type) {
    case "text":
      return String(result.value);
    case "json":
      return safeJson(result.value);
    case "error":
      return String(result.value);
    case "content":
      return result.value
        .map((part) => (part.type === "text" ? part.text : `[file ${part.mime}]`))
        .join("\n");
  }
}

function safeJson(value: unknown): string {
  try {
    return JSON.stringify(value) ?? "";
  } catch {
    return "[unserializable]";
  }
}

function sessionToolResult(
  part: Extract<
    Extract<OpenCodeStoredMessage, { type: "assistant" }>["content"][number],
    { type: "tool" }
  >,
): string {
  const state = part.state;
  if (state.status === "completed") {
    return `Tool result ${part.name}: ${state.content
      .map((content) => (content.type === "text" ? content.text : `[file ${content.mime}]`))
      .join("\n")}`;
  }
  if (state.status === "error") {
    return `Tool error ${part.name}: ${state.error.message}`;
  }
  return "";
}
