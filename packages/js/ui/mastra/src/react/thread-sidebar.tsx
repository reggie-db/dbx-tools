import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Input,
  Spinner,
  cn,
} from "@databricks/appkit-ui/react";
import { IconTooltipButton } from "@dbx-tools/ui/react";
import {
  EllipsisVerticalIcon,
  Loader2Icon,
  MessageSquarePlusIcon,
  PanelLeftIcon,
  PanelRightIcon,
  PencilIcon,
  SquareIcon,
  Trash2Icon,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { OverflowFadeText } from "./_overflow-fade-text.tsx";
import type { ThreadSummary } from "./types.ts";
import { relativeTime, threadTitle } from "../support/thread-labels.ts";

// Presentational conversation list. Renders the threads a resource owns
// so the user can switch between them, start a new one, rename one, and
// delete one. All state is owned by the caller (the `useMastraChat`
// driver) and fed in through props; this component only reports intent
// back out (rename is edited inline against local draft state here).

/** Props for {@link ThreadSidebar}. */
export interface ThreadSidebarProps {
  /** Threads to list, newest first. */
  threads: ThreadSummary[];
  /** Id of the active thread, rendered highlighted. */
  activeThreadId?: string;
  /** Thread ids with a generation still in flight in the background. */
  streamingThreadIds?: string[];
  /** True while the initial list loads (shows a spinner in place of the list). */
  isLoading?: boolean;
  /** Show selected-thread secondary context below its title. Defaults to true. */
  showActivePreview?: boolean;
  /** Switch to a thread. */
  onSelect: (threadId: string) => void;
  /** Start a fresh conversation. Hidden when omitted. */
  onNew?: () => void;
  /** Delete a thread after the row menu's second destructive selection. */
  onDelete?: (threadId: string) => void;
  /** Rename a thread. Per-row edit affordance (inline text field) hidden when omitted. */
  onRename?: (threadId: string, title: string) => void;
  /**
   * Cancel a thread's in-flight run. When provided, a streaming row (one in
   * {@link streamingThreadIds}) shows a stop button in place of its spinner
   * on hover, so a background run can be cancelled without switching to it.
   */
  onCancel?: (threadId: string) => void;
  /** Collapse the sidebar. Renders the hide button in the header when provided. */
  onHide?: () => void;
  /** Host controls rendered in the conversation-list header. */
  headerActions?: ReactNode;
  /**
   * Edge the sidebar is docked to. Only affects framing - which side carries
   * the divider, and which way the collapse icon points. Defaults to `left`.
   */
  side?: "left" | "right";
  /** Extra classes merged onto the sidebar root. */
  className?: string;
}

/**
 * Conversation sidebar: a "New chat" button over a scrollable list of
 * the caller's threads. Each row shows the thread title (or a
 * placeholder for an as-yet-untitled new thread) and a compact relative
 * last-activity hint on one line. An understated row menu owns stop, rename,
 * and two-step delete actions; rename still edits inline (commit on Enter /
 * blur, cancel on Escape). Pair with
 * {@link ThreadSidebarProps} from the `useMastraChat` driver, which owns
 * the data and selection.
 */
export const ThreadSidebar = ({
  threads,
  activeThreadId,
  streamingThreadIds = [],
  isLoading = false,
  showActivePreview = true,
  onSelect,
  onNew,
  onDelete,
  onRename,
  onCancel,
  onHide,
  headerActions,
  side = "left",
  className,
}: ThreadSidebarProps) => {
  // The collapse icon points at the edge the panel lives on, so the same
  // button reads as "tuck this away" on either side.
  const HideIcon = side === "right" ? PanelRightIcon : PanelLeftIcon;
  const [deleteThreadId, setDeleteThreadId] = useState<string | null>(null);
  // Thread id whose title is being edited inline, and the working draft
  // for that row's text field. Only ever one row edits at a time.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");

  // Enter edit mode for a row, seeding the draft with its current title
  // (blank for an as-yet-untitled thread).
  const startEdit = (thread: ThreadSummary) => {
    setEditingId(thread.id);
    setDraftTitle(thread.title?.trim() ?? "");
  };

  // Commit the draft, firing `onRename` only when it's non-empty and
  // actually changed, then leave edit mode. Called on Enter and on blur.
  const commitEdit = (threadId: string) => {
    const title = draftTitle.trim();
    setEditingId(null);
    if (!onRename || !title) return;
    const current = threads.find((t) => t.id === threadId)?.title?.trim() ?? "";
    if (title !== current) onRename(threadId, title);
  };

  return (
    <div
      className={cn(
        "flex h-full w-64 shrink-0 flex-col border-border bg-background",
        side === "right" ? "border-l" : "border-r",
        className,
      )}
    >
      {(onNew || headerActions || onHide) && (
        <div className="flex items-center gap-2 p-2">
          {onNew && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onNew}
              className="flex-1 justify-start gap-2"
            >
              <MessageSquarePlusIcon className="size-4" />
              New chat
            </Button>
          )}
          {headerActions ? (
            <div className={cn("shrink-0", !onNew && "ml-auto")}>{headerActions}</div>
          ) : null}
          {onHide && (
            <IconTooltipButton
              tooltip="Hide conversations"
              onClick={onHide}
              className={cn("size-8 shrink-0", !onNew && !headerActions && "ml-auto")}
            >
              <HideIcon className="size-4" />
            </IconTooltipButton>
          )}
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2 [scrollbar-gutter:stable]">
        {isLoading && threads.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-6 text-xs text-muted-foreground">
            <Spinner className="size-3" />
            <span>Loading conversations...</span>
          </div>
        ) : threads.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-muted-foreground">
            No conversations yet.
          </p>
        ) : (
          <ul className="flex flex-col gap-0.5">
            {threads.map((thread) => {
              const isActive = thread.id === activeThreadId;
              const isStreaming = streamingThreadIds.includes(thread.id);
              const isEditing = editingId === thread.id;
              const hasActions = Boolean((isStreaming && onCancel) || onRename || onDelete);
              const isConfirmingDelete = deleteThreadId === thread.id;
              if (isEditing) {
                return (
                  <li key={thread.id}>
                    <div className="px-2 py-1">
                      <Input
                        autoFocus
                        value={draftTitle}
                        aria-label="Conversation name"
                        onChange={(e) => setDraftTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            commitEdit(thread.id);
                          } else if (e.key === "Escape") {
                            e.preventDefault();
                            setEditingId(null);
                          }
                        }}
                        onBlur={() => commitEdit(thread.id)}
                        className="h-8 text-sm"
                      />
                    </div>
                  </li>
                );
              }
              return (
                <li key={thread.id}>
                  <div
                    data-slot="aui_thread-sidebar-row"
                    data-has-menu-actions={hasActions || undefined}
                    className={cn(
                      "group relative flex flex-col rounded-md px-2 py-1.5 text-sm",
                      "hover:bg-accent hover:text-accent-foreground",
                      "focus-within:bg-accent focus-within:text-accent-foreground",
                      isActive && "bg-accent text-accent-foreground",
                    )}
                  >
                    <div className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2">
                      <div className="flex min-w-0 items-center gap-2">
                        {isStreaming && !isActive ? (
                          <Loader2Icon
                            aria-label="Streaming"
                            className="size-3 shrink-0 animate-spin text-primary"
                          />
                        ) : null}
                        <button
                          type="button"
                          data-slot="aui_thread-sidebar-select"
                          onClick={() => onSelect(thread.id)}
                          aria-current={isActive ? "page" : undefined}
                          className="min-w-0 flex-1 cursor-pointer text-left"
                        >
                          <OverflowFadeText
                            data-slot="aui_thread-sidebar-title"
                            actionInset={hasActions ? 22 : 0}
                            className="block min-w-0 overflow-hidden whitespace-nowrap"
                          >
                            {threadTitle(thread)}
                          </OverflowFadeText>
                        </button>
                      </div>
                      {thread.updatedAt || hasActions ? (
                        <span className="relative flex shrink-0 items-center">
                          {hasActions ? (
                            <span
                              data-slot="aui_thread-sidebar-actions"
                              className="absolute inset-y-0 right-full flex items-center pr-0.5 opacity-0 transition-opacity"
                            >
                              <DropdownMenu
                                onOpenChange={(open) => {
                                  if (!open) {
                                    setDeleteThreadId((current) =>
                                      current === thread.id ? null : current,
                                    );
                                  }
                                }}
                              >
                                <DropdownMenuTrigger asChild>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    aria-label="Conversation actions"
                                    className="size-5 shrink-0 text-muted-foreground/70 hover:text-foreground"
                                  >
                                    <EllipsisVerticalIcon className="size-3" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                  {isStreaming && onCancel ? (
                                    <DropdownMenuItem onSelect={() => onCancel(thread.id)}>
                                      <SquareIcon className="fill-current" />
                                      Stop generating
                                    </DropdownMenuItem>
                                  ) : null}
                                  {onRename ? (
                                    <DropdownMenuItem onSelect={() => startEdit(thread)}>
                                      <PencilIcon />
                                      Rename conversation
                                    </DropdownMenuItem>
                                  ) : null}
                                  {onDelete ? (
                                    <DropdownMenuItem
                                      variant="destructive"
                                      onSelect={(event) => {
                                        if (!isConfirmingDelete) {
                                          event.preventDefault();
                                          setDeleteThreadId(thread.id);
                                          return;
                                        }
                                        setDeleteThreadId(null);
                                        onDelete(thread.id);
                                      }}
                                    >
                                      <Trash2Icon />
                                      {isConfirmingDelete
                                        ? "Confirm delete"
                                        : "Delete conversation"}
                                    </DropdownMenuItem>
                                  ) : null}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </span>
                          ) : null}
                          {thread.updatedAt ? (
                            <time
                              dateTime={thread.updatedAt}
                              className="relative shrink-0 text-xs tabular-nums text-muted-foreground"
                            >
                              {relativeTime(thread.updatedAt)}
                            </time>
                          ) : null}
                        </span>
                      ) : null}
                      {showActivePreview && isActive && thread.preview ? (
                        <OverflowFadeText
                          aria-hidden="true"
                          data-slot="aui_thread-sidebar-preview"
                          className="col-start-1 flex h-4 min-w-0 items-center overflow-hidden whitespace-nowrap text-xs leading-4 text-muted-foreground"
                        >
                          {thread.preview}
                        </OverflowFadeText>
                      ) : null}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
};
