import {
  Button,
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
  cn,
} from "@databricks/appkit-ui/react";
import { IconTooltipButton } from "@dbx-tools/ui/react";
import {
  EllipsisVerticalIcon,
  HistoryIcon,
  Loader2Icon,
  PlusIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { OverflowFadeText } from "./_overflow-fade-text.tsx";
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

interface ThreadTabMenuItemsProps {
  showClose: boolean;
  showDelete: boolean;
  confirmDelete: boolean;
  showLeft: boolean;
  showRight: boolean;
  onClose: () => void;
  onDelete: (event: Event) => void;
  onCloseLeft: () => void;
  onCloseRight: () => void;
  item: typeof ContextMenuItem | typeof DropdownMenuItem;
  separator: typeof ContextMenuSeparator | typeof DropdownMenuSeparator;
}

const ThreadTabMenuItems = ({
  showClose,
  showDelete,
  confirmDelete,
  showLeft,
  showRight,
  onClose,
  onDelete,
  onCloseLeft,
  onCloseRight,
  item: Item,
  separator: Separator,
}: ThreadTabMenuItemsProps) => (
  <>
    {showClose ? <Item onSelect={onClose}>Close tab</Item> : null}
    {showClose && (showDelete || showLeft || showRight) ? <Separator /> : null}
    {showDelete ? (
      <Item variant="destructive" onSelect={onDelete}>
        <Trash2Icon />
        {confirmDelete ? "Confirm delete" : "Delete conversation"}
      </Item>
    ) : null}
    {showDelete && (showLeft || showRight) ? <Separator /> : null}
    {showLeft ? <Item onSelect={onCloseLeft}>Close tabs to the left</Item> : null}
    {showRight ? <Item onSelect={onCloseRight}>Close tabs to the right</Item> : null}
  </>
);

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
          className="max-h-[calc(100dvh-1rem)] w-96 max-w-[calc(100vw-1rem)] overflow-hidden border-0 p-0 shadow-lg"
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
  const { threads, activeThreadId, streamingThreadIds = [], onSelect, onDelete } = list;
  const tabStripRef = useRef<HTMLDivElement | null>(null);
  const activeTabRef = useRef<HTMLDivElement | null>(null);
  const tabScrollDragRef = useRef<{
    pointerId: number;
    startX: number;
    startScrollLeft: number;
    availableTrackWidth: number;
    maxScrollLeft: number;
  } | null>(null);
  const [tabOverflow, setTabOverflow] = useState({
    left: false,
    right: false,
    scrollLeft: 0,
    clientWidth: 0,
    scrollWidth: 0,
  });
  const [deleteThreadId, setDeleteThreadId] = useState<string | null>(null);

  useEffect(() => {
    const container = tabStripRef.current;
    if (!container) return;
    const updateOverflow = () => {
      const maxScrollLeft = Math.max(0, container.scrollWidth - container.clientWidth);
      const next = {
        left: container.scrollLeft > 1,
        right: container.scrollLeft < maxScrollLeft - 1,
        scrollLeft: container.scrollLeft,
        clientWidth: container.clientWidth,
        scrollWidth: container.scrollWidth,
      };
      setTabOverflow((current) =>
        current.left === next.left &&
        current.right === next.right &&
        current.scrollLeft === next.scrollLeft &&
        current.clientWidth === next.clientWidth &&
        current.scrollWidth === next.scrollWidth
          ? current
          : next,
      );
    };
    const updateLayout = () => {
      updateOverflow();
      const activeTab = activeTabRef.current;
      if (!activeTab) return;
      const containerRect = container.getBoundingClientRect();
      const tabRect = activeTab.getBoundingClientRect();
      if (tabRect.left >= containerRect.left && tabRect.right <= containerRect.right) return;
      container.scrollTo({
        left: centeredThreadTabScrollLeft({
          currentScrollLeft: container.scrollLeft,
          viewportWidth: container.clientWidth,
          scrollWidth: container.scrollWidth,
          tabLeft: tabRect.left - containerRect.left,
          tabWidth: tabRect.width,
        }),
        behavior: "auto",
      });
    };
    const resizeObserver = new ResizeObserver(updateLayout);
    resizeObserver.observe(container);
    for (const tab of container.children) resizeObserver.observe(tab);
    container.addEventListener("scroll", updateOverflow, { passive: true });
    updateLayout();
    return () => {
      resizeObserver.disconnect();
      container.removeEventListener("scroll", updateOverflow);
    };
  }, [activeThreadId, openThreadIds]);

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

  const maxTabScrollLeft = Math.max(0, tabOverflow.scrollWidth - tabOverflow.clientWidth);
  const tabScrollProgress = maxTabScrollLeft
    ? Math.min(1, Math.max(0, tabOverflow.scrollLeft / maxTabScrollLeft))
    : 0;
  const tabScrollThumbWidth = tabOverflow.scrollWidth
    ? Math.min(100, Math.max(12, (tabOverflow.clientWidth / tabOverflow.scrollWidth) * 100))
    : 100;
  const tabScrollThumbLeft = tabScrollProgress * (100 - tabScrollThumbWidth);

  const handleTabScrollKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const container = tabStripRef.current;
    if (!container) return;
    const step = Math.max(80, Math.round(container.clientWidth * 0.6));
    const target =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? maxTabScrollLeft
          : event.key === "ArrowLeft" || event.key === "PageUp"
            ? container.scrollLeft - step
            : event.key === "ArrowRight" || event.key === "PageDown"
              ? container.scrollLeft + step
              : undefined;
    if (target === undefined) return;
    event.preventDefault();
    container.scrollTo({ left: target, behavior: "smooth" });
  };

  const handleTabScrollPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const container = tabStripRef.current;
    const track = event.currentTarget.parentElement;
    if (!container || !track) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    tabScrollDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startScrollLeft: container.scrollLeft,
      availableTrackWidth: Math.max(1, track.clientWidth - event.currentTarget.clientWidth),
      maxScrollLeft: Math.max(0, container.scrollWidth - container.clientWidth),
    };
  };

  const handleTabScrollPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const container = tabStripRef.current;
    const drag = tabScrollDragRef.current;
    if (!container || !drag || drag.pointerId !== event.pointerId) return;
    container.scrollLeft =
      drag.startScrollLeft +
      ((event.clientX - drag.startX) / drag.availableTrackWidth) * drag.maxScrollLeft;
  };

  const endTabScrollDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (tabScrollDragRef.current?.pointerId !== event.pointerId) return;
    tabScrollDragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    // The divider spans the whole chat width while the strip's contents stay
    // in the same centered column as the transcript and composer.
    <div
      data-slot="aui_thread-tabs"
      className={cn("w-full border-b border-border bg-muted/40 text-xs", className)}
    >
      <div className="mx-auto flex w-full max-w-4xl items-center gap-0.5 px-1.5 py-1 md:px-2">
        <div data-slot="aui_thread-tab-scroll-region" className="relative min-w-0 flex-1">
          <div
            ref={tabStripRef}
            data-slot="aui_thread-tab-list"
            data-overflow-left={tabOverflow.left || undefined}
            data-overflow-right={tabOverflow.right || undefined}
            className="flex w-full min-w-0 touch-pan-x items-center gap-0.5 overflow-x-auto overscroll-x-contain"
          >
            {openThreadIds.map((id, index) => {
              const thread = threads.find((t) => t.id === id) ?? { id };
              const isActive = id === activeThreadId;
              const isStreaming = streamingThreadIds.includes(id);
              const title = threadTitle(thread);
              const canCloseLeft = Boolean(onCloseTabsToSide) && index > 0;
              const canCloseRight = Boolean(onCloseTabsToSide) && index < openThreadIds.length - 1;
              const hasSideActions = canCloseLeft || canCloseRight;
              const hasMenuActions = Boolean(onDelete) || hasSideActions;
              const hasTabActions = Boolean(onCloseTab) || hasMenuActions;
              const tabActionInset =
                (onCloseTab ? 18 : 0) + (hasMenuActions ? 18 : 0) + (hasTabActions ? 2 : 0);
              const isConfirmingDelete = deleteThreadId === id;
              const handleDelete = (event: Event) => {
                if (!isConfirmingDelete) {
                  event.preventDefault();
                  setDeleteThreadId(id);
                  return;
                }
                setDeleteThreadId(null);
                onDelete?.(id);
              };
              const closeButton = onCloseTab && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => onCloseTab(id)}
                  aria-label="Close tab"
                  className="size-[18px] shrink-0"
                >
                  <XIcon className="size-3" />
                </Button>
              );
              const tab = (
                <div
                  key={id}
                  ref={isActive ? activeTabRef : undefined}
                  data-slot="aui_thread-tab"
                  data-active={isActive}
                  data-has-tab-actions={hasTabActions || undefined}
                  data-has-menu-actions={hasMenuActions || undefined}
                  className={cn(
                    "relative flex h-7 max-w-[12rem] shrink-0 items-center overflow-hidden rounded-[5px] border border-transparent text-muted-foreground",
                    "hover:bg-background/60 hover:text-foreground",
                    isActive && "border-border bg-background text-foreground shadow-sm",
                  )}
                >
                  <button
                    type="button"
                    data-slot="aui_thread-tab-select"
                    onClick={() => onSelect(id)}
                    className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-1.5 py-0 pl-2 pr-2 text-left"
                    style={
                      isActive && hasTabActions
                        ? { paddingRight: `${tabActionInset + 4}px` }
                        : undefined
                    }
                    aria-current={isActive ? "page" : undefined}
                  >
                    {isStreaming && !isActive && (
                      <Loader2Icon
                        aria-label="Streaming"
                        className="size-3 shrink-0 animate-spin text-primary"
                      />
                    )}
                    <OverflowFadeText
                      data-slot="aui_thread-tab-title"
                      actionInset={!isActive && hasTabActions ? tabActionInset : 0}
                      className="min-w-0 flex-1 overflow-hidden whitespace-nowrap"
                    >
                      {title}
                    </OverflowFadeText>
                  </button>
                  {closeButton || hasMenuActions ? (
                    <div
                      data-slot="aui_thread-tab-actions"
                      className="absolute inset-y-0 right-0 z-10 flex items-center gap-0 pr-0.5 transition-opacity"
                    >
                      {hasMenuActions ? (
                        <DropdownMenu
                          onOpenChange={(open) => {
                            if (!open) {
                              setDeleteThreadId((current) => (current === id ? null : current));
                            }
                          }}
                        >
                          <DropdownMenuTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label="Tab actions"
                              className="size-[18px] shrink-0"
                            >
                              <EllipsisVerticalIcon className="size-3" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <ThreadTabMenuItems
                              showClose={false}
                              showDelete={Boolean(onDelete)}
                              confirmDelete={isConfirmingDelete}
                              showLeft={canCloseLeft}
                              showRight={canCloseRight}
                              onClose={() => onCloseTab?.(id)}
                              onDelete={handleDelete}
                              onCloseLeft={() => onCloseTabsToSide?.(id, "left")}
                              onCloseRight={() => onCloseTabsToSide?.(id, "right")}
                              item={DropdownMenuItem}
                              separator={DropdownMenuSeparator}
                            />
                          </DropdownMenuContent>
                        </DropdownMenu>
                      ) : null}
                      {closeButton}
                    </div>
                  ) : null}
                </div>
              );
              return hasTabActions ? (
                <ContextMenu
                  key={id}
                  onOpenChange={(open) => {
                    if (!open) {
                      setDeleteThreadId((current) => (current === id ? null : current));
                    }
                  }}
                >
                  <ContextMenuTrigger asChild>{tab}</ContextMenuTrigger>
                  <ContextMenuContent>
                    <ThreadTabMenuItems
                      showClose={Boolean(onCloseTab)}
                      showDelete={Boolean(onDelete)}
                      confirmDelete={isConfirmingDelete}
                      showLeft={canCloseLeft}
                      showRight={canCloseRight}
                      onClose={() => onCloseTab?.(id)}
                      onDelete={handleDelete}
                      onCloseLeft={() => onCloseTabsToSide?.(id, "left")}
                      onCloseRight={() => onCloseTabsToSide?.(id, "right")}
                      item={ContextMenuItem}
                      separator={ContextMenuSeparator}
                    />
                  </ContextMenuContent>
                </ContextMenu>
              ) : (
                tab
              );
            })}
          </div>
          {maxTabScrollLeft > 0 ? (
            <div
              data-slot="aui_thread-tab-scroll-track"
              className="absolute inset-x-0 -bottom-1 h-2 cursor-pointer touch-none"
              onPointerDown={(event) => {
                if (event.target !== event.currentTarget) return;
                const container = tabStripRef.current;
                if (!container) return;
                const bounds = event.currentTarget.getBoundingClientRect();
                const thumbWidth = bounds.width * (tabScrollThumbWidth / 100);
                const availableTrackWidth = Math.max(1, bounds.width - thumbWidth);
                const targetLeft = Math.min(
                  availableTrackWidth,
                  Math.max(0, event.clientX - bounds.left - thumbWidth / 2),
                );
                container.scrollTo({
                  left: (targetLeft / availableTrackWidth) * maxTabScrollLeft,
                  behavior: "smooth",
                });
              }}
            >
              <div
                data-slot="aui_thread-tab-scroll-thumb"
                role="scrollbar"
                aria-label="Scroll conversation tabs"
                aria-orientation="horizontal"
                aria-valuemin={0}
                aria-valuemax={Math.round(maxTabScrollLeft)}
                aria-valuenow={Math.round(tabOverflow.scrollLeft)}
                tabIndex={0}
                className="absolute top-1/2 h-0.5 -translate-y-1/2 cursor-grab rounded-full bg-muted-foreground/35 outline-none transition-[height,background-color] hover:h-1 hover:bg-muted-foreground/55 focus-visible:h-1 focus-visible:bg-muted-foreground/55 focus-visible:ring-1 focus-visible:ring-ring active:cursor-grabbing"
                style={{ left: `${tabScrollThumbLeft}%`, width: `${tabScrollThumbWidth}%` }}
                onKeyDown={handleTabScrollKeyDown}
                onPointerDown={handleTabScrollPointerDown}
                onPointerMove={handleTabScrollPointerMove}
                onPointerUp={endTabScrollDrag}
                onPointerCancel={endTabScrollDrag}
              />
            </div>
          ) : null}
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
