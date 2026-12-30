import { useState } from "react";
import { ChatLinkSafetyProvider } from "./_link-safety.tsx";
import { ChatComposer } from "./chat-composer.tsx";
import { ChatThreadLayout } from "./chat-thread-layout.tsx";
import { ChatTranscript, useChatTranscriptController } from "./chat-transcript.tsx";
import { collectSuggestions } from "./suggestions.ts";
import { isActiveChatStatus, type ChatViewProps } from "./types.ts";

/**
 * Controlled chat facade for hosts that own message and transport state.
 *
 * Rendering responsibilities are delegated to focused internal thread,
 * transcript, and composer components while this public prop contract remains
 * stable.
 */
export const ChatView = ({
  messages,
  status,
  error,
  sendMessage,
  queuedSteers = [],
  onSendSteerNow,
  onRemoveSteer,
  onReorderSteers,
  regenerate,
  onStop,
  className,
  showComposer = true,
  suggestions = [],
  emptyState,
  followUpSuggestions = "none",
  followUpSuggestionLimit = 3,
  showSelectedModel = false,
  onLinkClick,
  activityPresentation = "compact",
  expandReasoning = "auto",
  resultTitle,
  metrics,
  toolEventsByMessage = {},
  models,
  model,
  onModelChange,
  reasoningEffort,
  onReasoningEffortChange,
  defaultModelName,
  defaultModelId,
  defaultModelLoading = false,
  workspaceLabel,
  composerActions,
  modelSelectorActions,
  composerLeadingActions,
  allowAttachments = true,
  onLoadMore,
  isLoadingMore = false,
  hasMore = false,
  isLoadingHistory = false,
  onResolveToolApproval,
  summarizeApproval,
  pendingApprovalsByMessage = {},
  onClear,
  threads,
  threadPlacement = "auto",
  renderHeader,
  threadTabsStorageKey,
  threadBarActions,
  threadHistoryLeadingActions,
  threadSidebarHeaderActions,
  showThreadBarActions = true,
  threadNewIcon,
  threadHistoryIcon,
  activeThreadId,
  streamingThreadIds = [],
  isLoadingThreads = false,
  threadsError,
  onRetryThreads,
  onSelectThread,
  onNewThread,
  onDeleteThread,
  onRenameThread,
  onCancelThread,
  sidebarOpen,
  onToggleSidebar,
  onExportConversation,
  onExportMessage,
  onExportRawEvents,
  canExportRawEvents,
  checkRawEventsAvailable,
  onExportFailedTurnRawEvents,
  rawEventsExportError,
  rawEventsExporting = false,
  feedbackByMessage = {},
  feedbackModes = [],
  onFeedback,
  mlflowExperimentUrl,
  mlflowTracePrefix,
  diagnosticDestination,
}: ChatViewProps) => {
  const [composerFocusRequest, setComposerFocusRequest] = useState(0);
  const transcript = useChatTranscriptController({
    messages,
    toolEventsByMessage,
    onLoadMore,
    isLoadingMore,
    hasMore,
    isLoadingHistory,
  });
  const latestMessage = messages[messages.length - 1];
  const latestAssistant = latestMessage?.role === "assistant" ? latestMessage : undefined;
  const running = isActiveChatStatus(status);
  const followUpQuestions =
    latestAssistant && !running
      ? collectSuggestions(
          toolEventsByMessage[latestAssistant.id],
          latestAssistant,
          followUpSuggestions,
          followUpSuggestionLimit,
        )
      : [];
  const startNewThread = onNewThread
    ? () => {
        onNewThread();
        setComposerFocusRequest((request) => request + 1);
      }
    : undefined;

  return (
    <ChatThreadLayout
      className={className}
      threads={threads}
      threadPlacement={threadPlacement}
      renderHeader={renderHeader}
      threadTabsStorageKey={threadTabsStorageKey}
      threadBarActions={threadBarActions}
      threadHistoryLeadingActions={threadHistoryLeadingActions}
      threadSidebarHeaderActions={threadSidebarHeaderActions}
      showThreadBarActions={showThreadBarActions}
      threadNewIcon={threadNewIcon}
      threadHistoryIcon={threadHistoryIcon}
      activeThreadId={activeThreadId}
      streamingThreadIds={streamingThreadIds}
      isLoadingThreads={isLoadingThreads}
      threadsError={threadsError}
      onRetryThreads={onRetryThreads}
      onSelectThread={onSelectThread}
      onNewThread={startNewThread}
      onDeleteThread={onDeleteThread}
      onRenameThread={onRenameThread}
      onCancelThread={onCancelThread}
      sidebarOpen={sidebarOpen}
      onToggleSidebar={onToggleSidebar}
    >
      <ChatLinkSafetyProvider onLinkClick={onLinkClick}>
        <ChatTranscript
          controller={transcript}
          messages={messages}
          status={status}
          error={error}
          suggestions={suggestions}
          emptyState={emptyState}
          followUpQuestions={followUpQuestions}
          showSelectedModel={showSelectedModel}
          activityPresentation={activityPresentation}
          expandReasoning={expandReasoning}
          resultTitle={resultTitle}
          metrics={metrics}
          onSelectSuggestion={(text) => sendMessage({ text })}
          toolEventsByMessage={toolEventsByMessage}
          regenerate={regenerate}
          isLoadingMore={isLoadingMore}
          isLoadingHistory={isLoadingHistory}
          onResolveToolApproval={onResolveToolApproval}
          summarizeApproval={summarizeApproval}
          pendingApprovalsByMessage={pendingApprovalsByMessage}
          onExportMessage={onExportMessage}
          onExportRawEvents={onExportRawEvents}
          canExportRawEvents={canExportRawEvents}
          checkRawEventsAvailable={checkRawEventsAvailable}
          onExportFailedTurnRawEvents={onExportFailedTurnRawEvents}
          rawEventsExportError={rawEventsExportError}
          rawEventsExporting={rawEventsExporting}
          feedbackByMessage={feedbackByMessage}
          feedbackModes={feedbackModes}
          onFeedback={onFeedback}
          mlflowExperimentUrl={mlflowExperimentUrl}
          mlflowTracePrefix={mlflowTracePrefix}
          diagnosticDestination={diagnosticDestination}
        />
      </ChatLinkSafetyProvider>
      {showComposer ? (
        <ChatComposer
          focusRequest={composerFocusRequest}
          status={status}
          sendMessage={sendMessage}
          queuedSteers={queuedSteers}
          onSendSteerNow={onSendSteerNow}
          onRemoveSteer={onRemoveSteer}
          onReorderSteers={onReorderSteers}
          onStop={onStop}
          models={models}
          model={model}
          onModelChange={onModelChange}
          reasoningEffort={reasoningEffort}
          onReasoningEffortChange={onReasoningEffortChange}
          defaultModelName={defaultModelName}
          defaultModelId={defaultModelId}
          defaultModelLoading={defaultModelLoading}
          workspaceLabel={workspaceLabel}
          composerActions={composerActions}
          modelSelectorActions={modelSelectorActions}
          composerLeadingActions={composerLeadingActions}
          allowAttachments={allowAttachments}
          isLoadingHistory={isLoadingHistory}
          onClear={onClear}
          onExportConversation={onExportConversation}
          onResumeFollow={transcript.resumeFollow}
        />
      ) : null}
    </ChatThreadLayout>
  );
};
