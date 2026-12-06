import {
  Button,
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
  cn,
} from "@databricks/appkit-ui/react";
import { IconTooltipButton } from "@dbx-tools/ui/react";
import { HistoryIcon, Loader2Icon, PlusIcon, XIcon } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { centeredThreadTabScrollLeft } from "./_thread-tab-scroll.ts";
import { ThreadSidebar, type ThreadSidebarProps } from "./thread-sidebar.tsx";
import { threadTitle } from "../support/thread-labels.ts";

// Editor-style conversation tabs: the open conversations across the top of the
// chat, plus a "new chat" button and a history menu holding every other
// conversation. Used by the `top` thread placement, where a side panel would
// eat too much of a narrow chat.
//
// The history menu reuses `ThreadSidebar` verbatim inside a popover rather than
// reimplementing a list, so rename / delete / cancel / streaming behave exactly
// as they do in the docked placements.

/** Props for {@link ThreadTabs}. */
export interface ThreadTabsProps extends Omit<ThreadSidebarProps, "onHide" | "side"> {
  /**
   * Ids of the conversations open as tabs, left to right. Ids without a
   * matching {@link ThreadSidebarProps.threads} entry still render (a
   * brand-new conversation isn't in the server list yet).
   */
  openThreadIds: string[];
  /**
   * Take a conversation off the strip. The conversation itself is kept - use
   * {@link ThreadSidebarProps.onDelete} to remove it. Per-tab close
   * affordance hidden when omitted.
   */
  onCloseTab?: (threadId: string) => void;
  /** Close open tabs to one side of this tab without deleting conversations. */
  onCloseTabsToSide?: (threadId: string, side: "left" | "right") => void;
  /** Host actions appended after New and History. */
  actions?: ReactNode;
  /** Render New/History/actions in this row. Defaults to true. */
  showActions?: boolean;
  /** Replacement for the default plus icon. */
  newIcon?: ReactNode;
  /** Replacement for the default history icon. */
  historyIcon?: ReactNode;
  /** Host controls rendered immediately before History. */
  historyLeadingActions?: ReactNode;
}

/** New/history controls reused by the tab strip and persistent assistant header. */
export interface ThreadActionsProps extends Omit<
  ThreadSidebarProps,
  "onHide" | "side" | "className"
> {
  actions?: ReactNode;
  newIcon?: ReactNode;
  historyIcon?: ReactNode;
  historyLeadingActions?: ReactNode;
}

/** Render New and History controls, plus optional host actions, as one group. */
export const ThreadActions = ({
  actions,
  newIcon,
  historyIcon,
  historyLeadingActions,
  ...list
}: ThreadActionsProps) => {
  const { onSelect, onNew } = list;
  const [historyOpen, setHistoryOpen] = useState(false);
  return (
    <>
      {onNew && (
        <IconTooltipButton tooltip="New chat" onClick={onNew} className="shrink-0">
          {newIcon ?? <PlusIcon className="size-4" />}
        </IconTooltipButton>
      )}
      {historyLeadingActions}
      <Popover open={historyOpen} onOpenChange={setHistoryOpen} modal>
        <IconTooltipButton
          tooltip="Conversation history"
          className="shrink-0"
          wrapButton={(button) => <PopoverTrigger asChild>{button}</PopoverTrigger>}
        >
          {historyIcon ?? <HistoryIcon className="size-4" />}
        </IconTooltipButton>
        <PopoverContent
          align="end"
          aria-label="Conversation history"
          className="max-h-[calc(100dvh-1rem)] w-72 max-w-[calc(100vw-1rem)] overflow-hidden p-0"
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
          onFocusOutside={(event) => event.preventDefault()}
          onPointerDownOutside={(event) => {
            const target = event.target;
            if (
              target instanceof Element &&
              target.closest("[data-radix-popper-content-wrapper]")
            ) {
              event.preventDefault();
            }
          }}
        >
          <ThreadSidebar
            {...list}
            onSelect={(id) => {
              onSelect(id);
              setHistoryOpen(false);
            }}
            {...(onNew
              ? {
                  onNew: () => {
                    onNew();
                    setHistoryOpen(false);
                  },
                }
              : {})}
            className="h-96 max-h-[calc(100dvh-1rem)] w-full border-none"
          />
        </PopoverContent>
      </Popover>
      {actions}
    </>
  );
};

/**
 * Tab strip for the `top` thread placement. Each open conversation is a tab
 * showing its title, a spinner while it streams in the background, and a close
 * affordance; a trailing `+` starts a fresh conversation and a history button
 * opens the full conversation list (a {@link ThreadSidebar} in a popover) so
 * anything not currently tabbed is one click away. The active tab is centered
 * when the selection changes, including conversations opened from history.
 */
export const ThreadTabs = ({
  openThreadIds,
  onCloseTab,
  onCloseTabsToSide,
  actions,
  showActions = true,
  newIcon,
  historyIcon,
  historyLeadingActions,
  className,
  ...list
}: ThreadTabsProps) => {
  const { threads, activeThreadId, streamingThreadIds = [], onSelect } = list;
  const tabStripRef = useRef<HTMLDivElement | null>(null);
  const activeTabRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const container = tabStripRef.current;
    const activeTab = activeTabRef.current;
    if (!container || !activeTab) return;
    const containerRect = container.getBoundingClientRect();
    const tabRect = activeTab.getBoundingClientRect();
    container.scrollTo({
      left: centeredThreadTabScrollLeft({
        currentScrollLeft: container.scrollLeft,
        viewportWidth: container.clientWidth,
        scrollWidth: container.scrollWidth,
        tabLeft: tabRect.left - containerRect.left,
        tabWidth: tabRect.width,
      }),
      behavior: "smooth",
    });
  }, [activeThreadId, openThreadIds]);

  return (
    // The divider spans the whole chat width while the strip's contents stay
    // in the same centered column as the transcript and composer.
    <div
      data-slot="aui_thread-tabs"
      className={cn("w-full border-b border-border text-xs", className)}
    >
      <div className="mx-auto flex w-full max-w-4xl items-center gap-1 px-2 py-1 md:px-4">
        <div ref={tabStripRef} className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          {openThreadIds.map((id, index) => {
            const thread = threads.find((t) => t.id === id) ?? { id };
            const isActive = id === activeThreadId;
            const isStreaming = streamingThreadIds.includes(id);
            const title = threadTitle(thread);
            const closeButton = onCloseTab && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => onCloseTab(id)}
                aria-label="Close tab"
                className={cn(
                  "mr-1 size-[24px] shrink-0",
                  // The active tab always shows its close button; the rest
                  // reveal one on hover / keyboard focus.
                  !isActive &&
                    "opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100",
                )}
              >
                <XIcon className="size-3" />
              </Button>
            );
            return (
              <div
                key={id}
                ref={isActive ? activeTabRef : undefined}
                className={cn(
                  "group flex max-w-[12rem] shrink-0 items-center rounded-md border border-transparent",
                  "hover:bg-accent hover:text-accent-foreground",
                  isActive && "border-border bg-accent text-accent-foreground",
                )}
              >
                <button
                  type="button"
                  onClick={() => onSelect(id)}
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 px-2 py-1 text-left"
                  aria-current={isActive ? "page" : undefined}
                >
                  {isStreaming && !isActive && (
                    <Loader2Icon
                      aria-label="Streaming"
                      className="size-3 shrink-0 animate-spin text-primary"
                    />
                  )}
                  <span className="truncate">{title}</span>
                </button>
                {onCloseTabsToSide && closeButton ? (
                  <ContextMenu>
                    <ContextMenuTrigger asChild>{closeButton}</ContextMenuTrigger>
                    <ContextMenuContent>
                      <ContextMenuItem
                        disabled={index === 0}
                        onSelect={() => onCloseTabsToSide(id, "left")}
                      >
                        Close tabs to the left
                      </ContextMenuItem>
                      <ContextMenuItem
                        disabled={index === openThreadIds.length - 1}
                        onSelect={() => onCloseTabsToSide(id, "right")}
                      >
                        Close tabs to the right
                      </ContextMenuItem>
                    </ContextMenuContent>
                  </ContextMenu>
                ) : (
                  closeButton
                )}
              </div>
            );
          })}
        </div>
        {showActions ? (
          <ThreadActions
            {...list}
            actions={actions}
            newIcon={newIcon}
            historyIcon={historyIcon}
            historyLeadingActions={historyLeadingActions}
          />
        ) : null}
      </div>
    </div>
  );
};
