import { Sheet, SheetContent, SheetTitle, TooltipProvider, cn } from "@databricks/appkit-ui/react";
import { IconTooltipButton, useElementSize } from "@dbx-tools/ui/react";
import { PanelLeftIcon, PanelRightIcon } from "lucide-react";
import React, { useEffect, useRef, useState } from "react";
import { ThreadSidebar, type ThreadSidebarProps } from "./thread-sidebar.tsx";
import { ThreadTabs } from "./thread-tabs.tsx";
import type { ChatViewProps } from "./types.ts";
import {
  closeThreadTab,
  closeThreadTabsToSide,
  nextActiveThreadTab,
  readStoredThreadTabs,
  storeThreadTabs,
  syncThreadTabs,
} from "../support/thread-tabs.ts";

const SIDE_PANEL_MIN_WIDTH_PX = 768;

type ChatThreadLayoutProps = {
  children: React.ReactNode;
  className: ChatViewProps["className"];
  threads: ChatViewProps["threads"];
  threadPlacement: NonNullable<ChatViewProps["threadPlacement"]>;
  renderHeader?: ChatViewProps["renderHeader"];
  threadTabsStorageKey: ChatViewProps["threadTabsStorageKey"];
  threadBarActions: ChatViewProps["threadBarActions"];
  threadHistoryLeadingActions: ChatViewProps["threadHistoryLeadingActions"];
  threadSidebarHeaderActions: ChatViewProps["threadSidebarHeaderActions"];
  showThreadBarActions: NonNullable<ChatViewProps["showThreadBarActions"]>;
  threadNewIcon: ChatViewProps["threadNewIcon"];
  threadHistoryIcon: ChatViewProps["threadHistoryIcon"];
  activeThreadId: ChatViewProps["activeThreadId"];
  streamingThreadIds: NonNullable<ChatViewProps["streamingThreadIds"]>;
  isLoadingThreads: NonNullable<ChatViewProps["isLoadingThreads"]>;
  onSelectThread: ChatViewProps["onSelectThread"];
  onNewThread: ChatViewProps["onNewThread"];
  onDeleteThread: ChatViewProps["onDeleteThread"];
  onRenameThread: ChatViewProps["onRenameThread"];
  onCancelThread: ChatViewProps["onCancelThread"];
  sidebarOpen: ChatViewProps["sidebarOpen"];
  onToggleSidebar: ChatViewProps["onToggleSidebar"];
};

type ThreadDrawerProps = {
  list: Omit<ThreadSidebarProps, "onHide" | "side" | "className">;
  side: "left" | "right";
  onClose: () => void;
  onSelectThread: NonNullable<ChatViewProps["onSelectThread"]>;
  onNewThread: ChatViewProps["onNewThread"];
};

const ThreadDrawer = ({ list, side, onClose, onSelectThread, onNewThread }: ThreadDrawerProps) => (
  <Sheet
    open
    onOpenChange={(open) => {
      if (!open) onClose();
    }}
  >
    <SheetContent
      side={side}
      aria-describedby={undefined}
      className="w-[85vw] max-w-xs p-0 [&>button]:hidden"
    >
      <SheetTitle className="sr-only">Conversations</SheetTitle>
      <ThreadSidebar
        {...list}
        onHide={onClose}
        side={side}
        onSelect={(id) => {
          onSelectThread(id);
          onClose();
        }}
        {...(onNewThread
          ? {
              onNew: () => {
                onNewThread();
                onClose();
              },
            }
          : {})}
        className="h-full w-full min-w-0"
      />
    </SheetContent>
  </Sheet>
);

/** Internal responsive shell that owns conversation navigation surfaces. */
export const ChatThreadLayout = ({
  children,
  className,
  threads,
  threadPlacement,
  renderHeader,
  threadTabsStorageKey,
  threadBarActions,
  threadHistoryLeadingActions,
  threadSidebarHeaderActions,
  showThreadBarActions,
  threadNewIcon,
  threadHistoryIcon,
  activeThreadId,
  streamingThreadIds,
  isLoadingThreads,
  onSelectThread,
  onNewThread,
  onDeleteThread,
  onRenameThread,
  onCancelThread,
  sidebarOpen: sidebarOpenProp,
  onToggleSidebar,
}: ChatThreadLayoutProps) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const { width } = useElementSize(rootRef);
  const isNarrow =
    width > 0
      ? width < SIDE_PANEL_MIN_WIDTH_PX
      : typeof window !== "undefined" && window.innerWidth < SIDE_PANEL_MIN_WIDTH_PX;
  const showThreads = Boolean(threads && onSelectThread) && threadPlacement !== "disabled";
  const placement = threadPlacement === "auto" ? "left" : threadPlacement;
  const tabbedThreads = showThreads && placement === "top";
  const dockedSide = placement === "right" ? "right" : "left";
  const dockedThreads = showThreads && (placement === "left" || placement === "right");

  const [internalSidebarOpen, setInternalSidebarOpen] = useState(true);
  const inlineSidebarOpen = sidebarOpenProp ?? internalSidebarOpen;
  const toggleInlineSidebar = () => {
    if (onToggleSidebar) onToggleSidebar();
    else setInternalSidebarOpen((open) => !open);
  };

  const [drawerOpen, setDrawerOpen] = useState(false);
  useEffect(() => {
    if (!isNarrow) setDrawerOpen(false);
  }, [isNarrow]);

  const sidebarOpen = isNarrow ? drawerOpen : inlineSidebarOpen;
  const toggleSidebar = () => {
    if (isNarrow) setDrawerOpen((open) => !open);
    else toggleInlineSidebar();
  };
  const showSidebarToggle = dockedThreads && (isNarrow || !inlineSidebarOpen);
  const SidebarToggleIcon = dockedSide === "right" ? PanelRightIcon : PanelLeftIcon;

  const threadListProps: Omit<ThreadSidebarProps, "onHide" | "side" | "className"> = {
    threads: threads ?? [],
    ...(activeThreadId ? { activeThreadId } : {}),
    streamingThreadIds,
    isLoading: isLoadingThreads,
    showActivePreview: true,
    onSelect: (id) => onSelectThread?.(id),
    ...(onNewThread ? { onNew: onNewThread } : {}),
    ...(onDeleteThread ? { onDelete: onDeleteThread } : {}),
    ...(onRenameThread ? { onRename: onRenameThread } : {}),
    ...(onCancelThread ? { onCancel: onCancelThread } : {}),
    ...(threadSidebarHeaderActions ? { headerActions: threadSidebarHeaderActions } : {}),
  };
  const threadTabListProps: Omit<ThreadSidebarProps, "onHide" | "side" | "className"> = {
    threads: threadListProps.threads,
    ...(threadListProps.activeThreadId ? { activeThreadId: threadListProps.activeThreadId } : {}),
    streamingThreadIds: threadListProps.streamingThreadIds,
    isLoading: threadListProps.isLoading,
    showActivePreview: false,
    onSelect: threadListProps.onSelect,
    ...(threadListProps.onNew ? { onNew: threadListProps.onNew } : {}),
    ...(threadListProps.onDelete ? { onDelete: threadListProps.onDelete } : {}),
    ...(threadListProps.onRename ? { onRename: threadListProps.onRename } : {}),
    ...(threadListProps.onCancel ? { onCancel: threadListProps.onCancel } : {}),
  };

  const [openTabIds, setOpenTabIds] = useState<string[]>([]);
  const hydratedTabStorageKeyRef = useRef<string | undefined>(undefined);
  const [hydratedTabStorageKey, setHydratedTabStorageKey] = useState<string | undefined>();
  const [reconciledTabStorageKey, setReconciledTabStorageKey] = useState<string | undefined>();

  useEffect(() => {
    if (
      !tabbedThreads ||
      !threadTabsStorageKey ||
      hydratedTabStorageKeyRef.current === threadTabsStorageKey
    ) {
      return;
    }
    setReconciledTabStorageKey(undefined);
    let cancelled = false;
    void readStoredThreadTabs(threadTabsStorageKey).then((stored) => {
      if (cancelled) return;
      hydratedTabStorageKeyRef.current = threadTabsStorageKey;
      setOpenTabIds(stored);
      setHydratedTabStorageKey(threadTabsStorageKey);
    });
    return () => {
      cancelled = true;
    };
  }, [tabbedThreads, threadTabsStorageKey]);

  useEffect(() => {
    if (
      !tabbedThreads ||
      isLoadingThreads ||
      (threadTabsStorageKey && hydratedTabStorageKey !== threadTabsStorageKey)
    ) {
      return;
    }
    setOpenTabIds((previous) => syncThreadTabs(previous, threads ?? [], activeThreadId));
    setReconciledTabStorageKey(threadTabsStorageKey ?? "session");
  }, [
    tabbedThreads,
    threads,
    activeThreadId,
    isLoadingThreads,
    threadTabsStorageKey,
    hydratedTabStorageKey,
  ]);

  useEffect(() => {
    if (
      !tabbedThreads ||
      !threadTabsStorageKey ||
      reconciledTabStorageKey !== threadTabsStorageKey
    ) {
      return;
    }
    void storeThreadTabs(threadTabsStorageKey, openTabIds);
  }, [tabbedThreads, threadTabsStorageKey, reconciledTabStorageKey, openTabIds]);

  const closeTab = (threadId: string) => {
    const fallback = nextActiveThreadTab(openTabIds, threadId);
    setOpenTabIds((previous) => closeThreadTab(previous, threadId));
    if (threadId !== activeThreadId) return;
    if (fallback) onSelectThread?.(fallback);
    else onNewThread?.();
  };

  const closeTabsToSide = (threadId: string, side: "left" | "right") => {
    const remaining = closeThreadTabsToSide(openTabIds, threadId, side);
    setOpenTabIds(remaining);
    if (activeThreadId && !remaining.includes(activeThreadId)) onSelectThread?.(threadId);
  };
  const sidebarToggle = showSidebarToggle ? (
    <IconTooltipButton
      tooltip={sidebarOpen ? "Hide conversations" : "Show conversations"}
      size="icon-sm"
      onClick={toggleSidebar}
    >
      <SidebarToggleIcon className="size-4" />
    </IconTooltipButton>
  ) : null;
  const renderedHeader = renderHeader?.(sidebarToggle, { isNarrow }) ?? null;

  return (
    <TooltipProvider delayDuration={200}>
      <div
        ref={rootRef}
        data-slot="aui_thread-frame"
        className={cn("flex h-full min-h-0 min-w-0 flex-col", className)}
      >
        {renderedHeader}
        <div
          className={cn(
            "flex min-h-0 min-w-0 flex-1",
            dockedThreads && dockedSide === "right" && "flex-row-reverse",
          )}
        >
          {dockedThreads &&
            (isNarrow
              ? drawerOpen &&
                onSelectThread && (
                  <ThreadDrawer
                    list={threadListProps}
                    side={dockedSide}
                    onClose={toggleSidebar}
                    onSelectThread={onSelectThread}
                    onNewThread={onNewThread}
                  />
                )
              : inlineSidebarOpen && (
                  <ThreadSidebar {...threadListProps} onHide={toggleSidebar} side={dockedSide} />
                ))}
          <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col">
            {tabbedThreads && (
              <ThreadTabs
                {...threadTabListProps}
                openThreadIds={openTabIds}
                onCloseTab={closeTab}
                onCloseTabsToSide={closeTabsToSide}
                actions={threadBarActions}
                showActions={showThreadBarActions}
                newIcon={threadNewIcon}
                historyIcon={threadHistoryIcon}
                historyLeadingActions={threadHistoryLeadingActions}
              />
            )}
            {sidebarToggle && !renderedHeader && (
              <div
                className={cn(
                  "mx-auto flex w-full max-w-4xl items-center gap-2 px-3 pb-2 pt-1 text-xs text-muted-foreground md:gap-3 md:px-6",
                  dockedSide === "right" && "justify-end",
                )}
              >
                {sidebarToggle}
              </div>
            )}
            {children}
          </div>
        </div>
      </div>
    </TooltipProvider>
  );
};
