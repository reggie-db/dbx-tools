import { log, toError } from "@dbx-tools/shared-core";
import { GenieMessageSchema } from "@dbx-tools/shared-genie";
import { MlflowTracePartDataSchema, type FeedbackDestination } from "@dbx-tools/shared-mastra";
import type { UIMessage } from "ai";
import { useCallback, useRef } from "react";
import type { ThreadSessionUpdater } from "./chat-sessions.ts";
import type { FeedbackSubmission, MessageFeedback } from "./types.ts";
import type { MastraPluginClient } from "../support/mastra-client.ts";
import { toolEventsFromParts } from "../support/tool-events.ts";

const logger = log.logger("ui-mastra/chat");

interface UseChatFeedbackOptions {
  activeKey: string;
  feedbackByMessage: Record<string, MessageFeedback>;
  feedbackModes: readonly FeedbackDestination[];
  mastraClient: MastraPluginClient;
  updateSession: ThreadSessionUpdater;
}

/** Genie message target recovered from one completed ask_genie tool result. */
export interface GenieFeedbackTarget {
  spaceId: string;
  conversationId: string;
  messageId: string;
}

/** Per-message feedback destination and optional Genie identity. */
export type MessageFeedbackDestination =
  { mode: "mlflow"; traceId: string } | ({ mode: "genie" } & GenieFeedbackTarget);

/** Read the latest Genie target from an assistant message's tool results. */
export function genieFeedbackTarget(message: UIMessage): GenieFeedbackTarget | undefined {
  for (const event of [...toolEventsFromParts(message.parts)].reverse()) {
    if (!event.toolName.startsWith("ask_genie")) continue;
    const output =
      typeof event.output === "object" && event.output !== null && "message" in event.output
        ? event.output.message
        : undefined;
    const parsed = GenieMessageSchema.safeParse(output);
    if (!parsed.success) continue;
    const genieMessage = parsed.data;
    const messageId = genieMessage.message_id ?? genieMessage.id;
    if (genieMessage.space_id && genieMessage.conversation_id && messageId) {
      return {
        spaceId: genieMessage.space_id,
        conversationId: genieMessage.conversation_id,
        messageId,
      };
    }
  }
  return undefined;
}

/** Select every enabled destination owned by one assistant response. */
export function messageFeedbackDestinations(
  message: UIMessage,
  feedbackModes: readonly FeedbackDestination[],
  traceId?: string,
): MessageFeedbackDestination[] {
  const destinations: MessageFeedbackDestination[] = [];
  if (traceId && feedbackModes.includes("mlflow")) {
    destinations.push({ mode: "mlflow", traceId });
  }
  const genieTarget = feedbackModes.includes("genie") ? genieFeedbackTarget(message) : undefined;
  if (genieTarget) destinations.push({ mode: "genie", ...genieTarget });
  return destinations;
}

/** Build the Databricks MLflow detail URL for one captured UC trace. */
export function mlflowTraceUrl(
  experimentUrl: string,
  traceId?: string,
  tracePrefix?: string,
): string | undefined {
  const parsed = MlflowTracePartDataSchema.safeParse({ traceId });
  if (!parsed.success) return undefined;
  const resolvedTraceId = parsed.data.traceId;
  let url: URL;
  try {
    url = new URL(experimentUrl);
    if (url.protocol !== "https:" || url.username || url.password) return undefined;
  } catch {
    return undefined;
  }
  const organizationId = url.searchParams.get("o");
  url.pathname = `${url.pathname.replace(/\/+$/, "")}/traces`;
  url.search = "";
  if (organizationId) url.searchParams.set("o", organizationId);
  url.searchParams.set("selectedEvaluationId", resolvedTraceId);
  const resolvedTracePrefix = tracePrefix
    ?.trim()
    .replace(/^trace:\/+/, "")
    .replace(/^\/+|\/+$/g, "");
  if (resolvedTracePrefix) {
    url.searchParams.set(
      "traceId",
      `trace:/${resolvedTracePrefix}/${resolvedTraceId.replace(/^tr-/, "")}`,
    );
  }
  url.hash = "";
  return url.toString();
}

/** Submit feedback independently to every available destination for the assistant message. */
export function useChatFeedback({
  activeKey,
  feedbackByMessage,
  feedbackModes,
  mastraClient,
  updateSession,
}: UseChatFeedbackOptions) {
  const feedbackByMessageRef = useRef<Record<string, MessageFeedback>>({});
  feedbackByMessageRef.current = feedbackByMessage;

  return useCallback(
    async (message: UIMessage, submission: FeedbackSubmission) => {
      const traceId = feedbackByMessageRef.current[message.id]?.traceId;
      const destinations = messageFeedbackDestinations(message, feedbackModes, traceId);
      if (destinations.length === 0) return;

      if (submission.value) {
        updateSession(activeKey, (session) => ({
          ...session,
          feedbackByMessage: {
            ...session.feedbackByMessage,
            [message.id]: {
              ...(traceId ? { traceId } : {}),
              value: submission.value,
            },
          },
        }));
      }
      await Promise.all(
        destinations.map(async (destination) => {
          try {
            let result;
            if (destination.mode === "genie") {
              const value = submission.value ?? feedbackByMessageRef.current[message.id]?.value;
              result = await mastraClient.feedback({
                mode: "genie",
                spaceId: destination.spaceId,
                conversationId: destination.conversationId,
                messageId: destination.messageId,
                rating:
                  value === "up" ? "POSITIVE" : value === "down" ? "NEGATIVE" : "NONE",
                ...(submission.comment ? { comment: submission.comment } : {}),
              });
            } else {
              result = await mastraClient.feedback({
                mode: "mlflow",
                traceId: destination.traceId,
                ...(submission.value !== undefined ? { value: submission.value === "up" } : {}),
                ...(submission.comment ? { comment: submission.comment } : {}),
              });
            }
            if (!result.ok) {
              logger.warn("feedback not recorded", {
                feedbackMode: destination.mode,
                ...(traceId ? { traceId } : {}),
              });
            }
          } catch (error) {
            logger.error("feedback error", {
              feedbackMode: destination.mode,
              ...(traceId ? { traceId } : {}),
              error: toError(error),
            });
          }
        }),
      );
    },
    [activeKey, feedbackModes, mastraClient, updateSession],
  );
}
