/** Trusted trace identity persistence through native Mastra output processors. @module */
import { isRecord } from "@dbx-tools/shared-core";
import {
  MLFLOW_TRACE_PART_TYPE,
  MODEL_ROUTE_PART_TYPE,
  MODEL_USAGE_PART_TYPE,
  MlflowTracePartDataSchema,
} from "@dbx-tools/shared-mastra";
import type { handleChatStream } from "@mastra/ai-sdk";
import type { OutputProcessor } from "@mastra/core/processors";
import type { RequestContext } from "@mastra/core/request-context";

type NativeChatChunk =
  Awaited<ReturnType<typeof handleChatStream>> extends ReadableStream<infer Chunk> ? Chunk : never;

/** Server-owned turn identity; never accepted from browser request context. */
export const MASTRA_MLFLOW_TRACE_ID_KEY = "mastra__mlflow_trace_id";

/** Remove browser-supplied diagnostics before native message conversion or persistence. */
export function stripUntrustedTraceParts(messages: unknown): unknown {
  if (!Array.isArray(messages)) return messages;
  return messages.map((message: unknown) => {
    if (!isRecord(message)) return message;
    const strip = (parts: unknown[]) =>
      parts.filter(
        (part) =>
          !isRecord(part) ||
          (part.type !== MLFLOW_TRACE_PART_TYPE &&
            part.type !== MODEL_ROUTE_PART_TYPE &&
            part.type !== MODEL_USAGE_PART_TYPE),
      );
    return {
      ...message,
      ...(Array.isArray(message.parts) ? { parts: strip(message.parts) } : {}),
      ...(Array.isArray(message.content) ? { content: strip(message.content) } : {}),
      ...(isRecord(message.content) && Array.isArray(message.content.parts)
        ? { content: { ...message.content, parts: strip(message.content.parts) } }
        : {}),
    };
  });
}

/** Merge only the server-created trace into the final native assistant response. */
export function buildTraceMessageProcessor(): OutputProcessor {
  return {
    id: "mlflow-trace-identity",
    processOutputResult({ messageList, requestContext }) {
      const parsed = MlflowTracePartDataSchema.safeParse({
        traceId: requestContext?.getRaw(MASTRA_MLFLOW_TRACE_ID_KEY),
      });
      if (!parsed.success) return messageList;
      const message = [...messageList.get.response.db()]
        .reverse()
        .find((entry) => entry.role === "assistant");
      if (!message) return messageList;
      if (
        message.content.parts.some(
          (part) =>
            part.type === MLFLOW_TRACE_PART_TYPE &&
            "data" in part &&
            MlflowTracePartDataSchema.safeParse(part.data).data?.traceId === parsed.data.traceId,
        )
      ) {
        return messageList;
      }
      messageList.add(
        {
          id: message.id,
          role: "assistant",
          parts: [{ type: MLFLOW_TRACE_PART_TYPE, data: parsed.data }],
        },
        "response",
        { merge: true },
      );
      return messageList;
    },
  };
}

/** Deliver the durable copy before terminal completion without any network work. */
export function buildTraceMessageTransform(
  requestContext: RequestContext,
): TransformStream<NativeChatChunk, NativeChatChunk> {
  return new TransformStream({
    transform(chunk, controller) {
      if (chunk.type === "finish") {
        const parsed = MlflowTracePartDataSchema.safeParse({
          traceId: requestContext.getRaw(MASTRA_MLFLOW_TRACE_ID_KEY),
        });
        if (parsed.success) controller.enqueue({ type: MLFLOW_TRACE_PART_TYPE, data: parsed.data });
      }
      controller.enqueue(chunk);
    },
  });
}
