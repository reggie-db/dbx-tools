import { Alert, AlertDescription, Button, cn } from "@databricks/appkit-ui/react";
import type { SlidesDeck } from "@dbx-tools/shared-slides";
import {
  ItemList,
  ResponsivePopover,
  type ItemListAction,
  type ItemListItem,
} from "@dbx-tools/ui/react";
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  CopyIcon,
  RotateCcwIcon,
  Trash2Icon,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import type { CoverCache } from "./_cover-client.ts";
import { DeckCover } from "./_deck-cover.tsx";
import { formatDeckMeta } from "./_format.ts";
import { useSlides } from "./slides-provider.tsx";
import { SlidesSaveStatus } from "./slides-save-status.tsx";

/** Props for {@link SlidesDeckPicker}. */
export interface SlidesDeckPickerProps {
  /** Show the editor's save state beside the trigger. Defaults to true. */
  showSaveState?: boolean;
  /** Class merged onto the root. */
  className?: string;
}

interface DeckRow extends ItemListItem {
  deck: SlidesDeck;
}

const NEW_DECK_NAME = "Untitled presentation";

const toRow = (deck: SlidesDeck, coverPath: string | undefined, covers: CoverCache): DeckRow => ({
  id: deck.id,
  title: deck.title,
  description: formatDeckMeta(deck),
  leading: <DeckCover deck={deck} basePath={coverPath} cache={covers} />,
  deck,
});

/**
 * The deck switcher. The trigger is the open deck's title; its panel lists, searches,
 * creates, renames, copies, trashes, restores, and permanently removes decks through
 * {@link SlidesProvider}. When the embedded service keeps its own file actions, the
 * panel only switches decks.
 */
export function SlidesDeckPicker({ showSaveState = true, className }: SlidesDeckPickerProps) {
  const slides = useSlides();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"decks" | "trash">("decks");
  const host = slides.hostFileActions;
  const trashView = view === "trash" && host;
  const [covers] = useState<CoverCache>(() => new Map());
  const coverPath = slides.config.covers ? slides.config.basePath : undefined;

  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (next) {
      // Edits in the open deck and by agents change covers, counts and times.
      void slides.refresh();
    } else {
      setView("decks");
      slides.dismissNotice();
      slides.dismissActionError();
    }
  };

  const deckActions = (): readonly ItemListAction<DeckRow>[] => [
    {
      id: "copy",
      label: "Make a copy",
      icon: <CopyIcon />,
      onSelect: (item) => void slides.copy(item.deck),
    },
    {
      id: "trash",
      label: "Move to trash",
      icon: <Trash2Icon />,
      destructive: true,
      onSelect: (item) => void slides.trash(item.deck),
    },
  ];

  const trashActions = (): readonly ItemListAction<DeckRow>[] => [
    {
      id: "restore",
      label: "Restore",
      icon: <RotateCcwIcon />,
      onSelect: (item) => void slides.restore(item.deck),
    },
    {
      id: "remove",
      label: "Delete forever",
      confirmLabel: "Confirm delete forever",
      icon: <Trash2Icon />,
      destructive: true,
      onSelect: (item) => void slides.remove(item.deck),
    },
  ];

  const notice: ReactNode = slides.notice ? (
    <div role="status" className="flex items-center justify-between gap-2 text-sm">
      <span className="min-w-0 truncate">{slides.notice.text}</span>
      {slides.notice.undo ? (
        <Button type="button" size="sm" variant="ghost" onClick={slides.notice.undo}>
          Undo
        </Button>
      ) : null}
    </div>
  ) : null;

  const blocked = slides.blockedDeckId ? (
    <Alert variant="destructive" className="m-2 w-auto">
      <AlertDescription className="gap-2">
        <span>
          Changes to &ldquo;{slides.selected?.title}&rdquo; have not saved, so it is still open.
        </span>
        <span className="flex gap-2">
          <Button type="button" size="sm" onClick={() => void slides.retryBlocked()}>
            Retry save
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={slides.dismissBlocked}>
            Stay here
          </Button>
        </span>
      </AlertDescription>
    </Alert>
  ) : null;

  const failed = slides.actionError ? (
    <Alert variant="destructive" className="m-2 w-auto">
      <AlertDescription className="gap-2">
        <span>{slides.actionError}</span>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="self-start"
          onClick={slides.dismissActionError}
        >
          Dismiss
        </Button>
      </AlertDescription>
    </Alert>
  ) : null;

  return (
    <div className={cn("flex min-w-0 items-center gap-2", className)}>
      <ResponsivePopover
        open={open}
        onOpenChange={changeOpen}
        label="Presentations"
        trigger={
          <Button
            type="button"
            variant="ghost"
            aria-haspopup="dialog"
            disabled={slides.loading && slides.decks.length === 0}
            className="h-11 min-w-0 max-w-full justify-start gap-2 px-2 font-semibold md:h-9"
          >
            <span className="truncate">
              {slides.selected?.title ??
                (slides.loading ? "Loading slides..." : "Choose a presentation")}
            </span>
            <ChevronDownIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          </Button>
        }
      >
        <div className="flex max-h-[min(32rem,70dvh)] min-h-0 flex-col">
          {blocked}
          {failed}
          {trashView ? (
            <>
              <div className="flex items-center gap-1 border-b border-border p-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Back to presentations"
                  className="size-8"
                  onClick={() => setView("decks")}
                >
                  <ChevronLeftIcon className="size-4" />
                </Button>
                <span className="text-sm font-semibold">Trash</span>
              </div>
              <ItemList
                label="Trashed presentations"
                items={slides.trashed.map((deck) => toRow(deck, coverPath, covers))}
                pendingId={slides.busyId}
                actions={trashActions}
                searchable={false}
                empty="Trash is empty."
                notice={notice}
              />
            </>
          ) : (
            <>
              <ItemList
                label="Presentations"
                searchPlaceholder="Search presentations"
                items={slides.decks.map((deck) => toRow(deck, coverPath, covers))}
                activeId={slides.selected?.id}
                pendingId={slides.busyId}
                onSelect={async (row) => {
                  if (await slides.select(row.id)) changeOpen(false);
                }}
                onRename={host ? (row, name) => void slides.rename(row.deck, name) : undefined}
                actions={host ? deckActions : undefined}
                onCreate={host ? (name) => void slides.create(name) : undefined}
                createLabel="New presentation"
                createDefaultName={NEW_DECK_NAME}
                empty="No presentations yet."
                notice={notice}
              />
              {host && slides.trashed.length > 0 ? (
                <div className="shrink-0 border-t border-border p-1">
                  <button
                    type="button"
                    onClick={() => setView("trash")}
                    className="flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent focus-visible:bg-accent"
                  >
                    <Trash2Icon aria-hidden="true" className="size-4 text-muted-foreground" />
                    Trash
                    <span className="ml-auto text-xs text-muted-foreground">
                      {slides.trashed.length}
                    </span>
                  </button>
                </div>
              ) : null}
            </>
          )}
        </div>
      </ResponsivePopover>
      {showSaveState ? <SlidesSaveStatus /> : null}
    </div>
  );
}
