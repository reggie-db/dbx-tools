import { log, toError } from "@dbx-tools/shared-core";
import { useBrand } from "@dbx-tools/ui/branding/react";
import type { UIMessage } from "ai";
import { useCallback, useMemo, useState } from "react";
import type { ThreadSessionReader } from "./chat-sessions.ts";
import type { EmbedResolver, ExportFormat } from "../support/export.ts";
import type { MastraMemoryThread, MastraPluginClient } from "../support/mastra-client.ts";
import {
  DEFAULT_THREAD_SESSION_KEY,
  isSessionRunning,
  rawEventsTurn,
} from "../support/thread-sessions.ts";

const logger = log.logger("ui-mastra/chat");
const loadChatExport = () => import("../support/export.ts");

/** Export the selected thread or a single turn without owning any conversation state. */
export function useChatExport(
  mastraClient: MastraPluginClient,
  agentId: string,
  threads: readonly MastraMemoryThread[],
  activeKey: string,
  getSession: ThreadSessionReader,
) {
  const threadId = activeKey === DEFAULT_THREAD_SESSION_KEY ? undefined : activeKey;
  const resolver = useMemo<EmbedResolver>(
    () => ({
      chart: (id) => mastraClient.chart(id),
      statement: (id) => mastraClient.statement(id),
      visualization: (id) => mastraClient.visualization(id),
    }),
    [mastraClient],
  );
  const { context, resolveAsset } = useBrand();
  const brand = useMemo(
    () => ({
      logoDataUrl: resolveAsset(context.assets.logo.light),
      primary: context.colors.primary,
      accent: context.colors.accent,
      foreground: context.colors.foreground,
      fontSans: context.typography.sans,
    }),
    [context, resolveAsset],
  );
  const resourceId = useMemo(() => threads.find((t) => t.resourceId)?.resourceId, [threads]);
  const userLabel = resourceId ? `User (${resourceId})` : "User";
  const exportDocument = useCallback(
    async (format: ExportFormat, message?: UIMessage) => {
      try {
        const { exportChat } = await loadChatExport();
        await exportChat({
          messages: message ? [message] : getSession(activeKey).messages,
          format,
          resolver,
          ...(message
            ? { title: "Message", filename: "message" }
            : { title: threads.find((t) => t.id === activeKey)?.title || "Conversation" }),
          userLabel,
          brand,
        });
      } catch (error) {
        logger.error(message ? "message export error" : "conversation export error", {
          format,
          error: toError(error),
        });
      }
    },
    [activeKey, brand, getSession, resolver, threads, userLabel],
  );
  const exportMessage = useCallback(
    (message: UIMessage, format: ExportFormat) => exportDocument(format, message),
    [exportDocument],
  );
  const [rawExportFailure, setRawExportFailure] = useState<{ threadId: string; message: string }>();
  const [rawExportingThreadId, setRawExportingThreadId] = useState<string>();
  const canExportRawEvents = useCallback(
    (message: UIMessage) => {
      if (!mastraClient.backgroundTurns) return false;
      const session = getSession(activeKey);
      const turn = rawEventsTurn(session, message);
      return Boolean(turn && !(isSessionRunning(session) && turn.runId === session.runId));
    },
    [activeKey, getSession, mastraClient.backgroundTurns],
  );
  const checkRawEventsAvailable = useCallback(
    async (message: UIMessage | undefined, signal: AbortSignal) => {
      if (!mastraClient.backgroundTurns) return false;
      const turn = rawEventsTurn(getSession(activeKey), message);
      if (!turn) return false;
      return mastraClient.agentReplayAvailable({ agentId, runId: turn.runId, threadId, signal });
    },
    [activeKey, agentId, getSession, mastraClient, threadId],
  );
  const exportRawEvents = useCallback(
    async (message?: UIMessage) => {
      if (!mastraClient.backgroundTurns) return;
      const turn = rawEventsTurn(getSession(activeKey), message);
      if (!turn) return;
      setRawExportFailure(undefined);
      setRawExportingThreadId(activeKey);
      try {
        const { exportRawTurnEvents, readRawTurnEvents } = await loadChatExport();
        const replay = await mastraClient.observeAgentStream({
          agentId,
          runId: turn.runId,
          threadId,
          snapshot: true,
        });
        const events = await readRawTurnEvents(replay.stream);
        exportRawTurnEvents(
          turn.messageId,
          turn.userInput,
          events,
          getSession(activeKey).runs[turn.runId]?.requestedModel,
        );
      } catch (error) {
        const failure = toError(error);
        logger.error("raw turn export error", { error: failure });
        setRawExportFailure({ threadId: activeKey, message: failure.message });
      } finally {
        setRawExportingThreadId(undefined);
      }
    },
    [activeKey, agentId, getSession, mastraClient, threadId],
  );
  return {
    onExportConversation: exportDocument,
    onExportMessage: exportMessage,
    ...(mastraClient.backgroundTurns
      ? {
          onExportRawEvents: exportRawEvents,
          canExportRawEvents,
          checkRawEventsAvailable,
          ...(rawEventsTurn(getSession(activeKey))
            ? { onExportFailedTurnRawEvents: () => exportRawEvents() }
            : {}),
          ...(rawExportFailure?.threadId === activeKey
            ? { rawEventsExportError: rawExportFailure.message }
            : {}),
          rawEventsExporting: rawExportingThreadId === activeKey,
        }
      : {}),
  };
}
