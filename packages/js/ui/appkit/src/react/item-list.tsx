/** Shared searchable list of named items with row actions, inline rename, and creation. */

import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Spinner,
  cn,
} from "@databricks/appkit-ui/react";
import { CheckIcon, EllipsisVerticalIcon, PencilIcon, PlusIcon, SearchIcon } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useRef, useState } from "react";
import { ConfirmMenuItem } from "./confirm-menu-item.tsx";
import { InlineRenameInput } from "./inline-rename.tsx";

/** Minimum shape of an item an {@link ItemList} can show. */
export interface ItemListItem {
  /** Stable identifier. */
  id: string;
  /** Name shown on the first line and edited by rename. */
  title: string;
  /** Second line, such as a count or a time. */
  description?: ReactNode;
  /** Leading visual, such as a thumbnail or swatch. */
  leading?: ReactNode;
}

/** One entry in a row's action menu. */
export interface ItemListAction<T extends ItemListItem> {
  /** Stable identifier. */
  id: string;
  /** Menu label. */
  label: string;
  /** Leading icon. */
  icon?: ReactNode;
  /** Style the entry as destructive. */
  destructive?: boolean;
  /** Require a second selection and show this label on it. */
  confirmLabel?: string;
  /** Run the action for the row. */
  onSelect: (item: T) => void;
}

/** Props for {@link ItemList}. */
export interface ItemListProps<T extends ItemListItem> {
  /** Items in display order. */
  items: readonly T[];
  /** Accessible name of the list. */
  label: string;
  /** Item marked as current. */
  activeId?: string;
  /** Item with work in flight. Shows a spinner and blocks its row. */
  pendingId?: string;
  /** Select an item. Rows are inert when omitted. */
  onSelect?: (item: T) => void;
  /** Rename an item. Adds a Rename entry and the F2 shortcut when provided. */
  onRename?: (item: T, name: string) => void;
  /** Extra menu entries for a row, after Rename. */
  actions?: (item: T) => readonly ItemListAction<T>[];
  /** Create an item from a name. Shows the create row when provided. */
  onCreate?: (name: string) => void;
  /** Label of the create row. */
  createLabel?: string;
  /** Name the create field starts with. */
  createDefaultName?: string;
  /** Show the search field. Defaults to true. */
  searchable?: boolean;
  /** Placeholder of the search field. */
  searchPlaceholder?: string;
  /** Shown instead of the list when there are no items. */
  empty?: ReactNode;
  /** Pinned below the list, such as an undo message. */
  notice?: ReactNode;
  /** Class merged onto the root. */
  className?: string;
}

/** Whether an item matches a search query by title. */
export function matchesItemQuery(item: ItemListItem, query: string): boolean {
  const needle = query.trim().toLowerCase();
  return !needle || item.title.toLowerCase().includes(needle);
}

/**
 * Searchable list for choosing, creating, renaming, and acting on named items. It owns
 * only transient interaction state: the query, the row being renamed, and the create
 * field. Data and side effects stay with the caller, so the same list serves decks,
 * brands, conversations, or any other named collection.
 */
export function ItemList<T extends ItemListItem>({
  items,
  label,
  activeId,
  pendingId,
  onSelect,
  onRename,
  actions,
  onCreate,
  createLabel = "New",
  createDefaultName = "",
  searchable = true,
  searchPlaceholder = "Search",
  empty,
  notice,
  className,
}: ItemListProps<T>) {
  const [query, setQuery] = useState("");
  const [renamingId, setRenamingId] = useState<string>();
  const [creating, setCreating] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  const visible = items.filter((item) => matchesItemQuery(item, query));
  const searching = query.trim() !== "";

  const focusRow = (index: number) => {
    const rows = listRef.current?.querySelectorAll<HTMLElement>("[data-slot=item-list-select]");
    rows?.[Math.max(0, Math.min(rows.length - 1, index))]?.focus();
  };
  const rowIndex = (element: EventTarget) => {
    const rows = [
      ...(listRef.current?.querySelectorAll<HTMLElement>("[data-slot=item-list-select]") ?? []),
    ];
    return rows.indexOf(element as HTMLElement);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const index = rowIndex(event.target);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusRow(index + 1);
    } else if (event.key === "ArrowUp" && index >= 0) {
      event.preventDefault();
      if (index === 0) {
        (
          event.currentTarget.querySelector("[data-slot=item-list-search]") as HTMLElement | null
        )?.focus();
      } else {
        focusRow(index - 1);
      }
    } else if (event.key === "F2" && onRename && index >= 0) {
      event.preventDefault();
      setRenamingId(visible[index]?.id);
    }
  };

  return (
    <div
      data-slot="item-list"
      className={cn("flex min-h-0 flex-col", className)}
      onKeyDown={onKeyDown}
    >
      {searchable ? (
        <label className="mx-2 mt-2 flex h-8 shrink-0 items-center gap-2 rounded-md bg-muted px-2 text-muted-foreground">
          <SearchIcon className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="sr-only">{searchPlaceholder}</span>
          <input
            data-slot="item-list-search"
            value={query}
            placeholder={searchPlaceholder}
            onChange={(event) => setQuery(event.currentTarget.value)}
            className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
          />
        </label>
      ) : null}
      <ul
        ref={listRef}
        aria-label={label}
        className="mt-1 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto p-1 [scrollbar-gutter:stable]"
      >
        {onCreate && !searching ? (
          <li>
            {creating ? (
              <div className="flex items-center gap-3 px-2 py-1">
                <InlineRenameInput
                  value={createDefaultName}
                  label={createLabel}
                  allowUnchanged
                  onCommit={(name) => {
                    setCreating(false);
                    onCreate(name);
                  }}
                  onCancel={() => setCreating(false)}
                  className="flex-1"
                />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setCreating(true)}
                className="flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left text-sm font-medium hover:bg-accent focus-visible:bg-accent"
              >
                <span className="grid h-6 w-9 shrink-0 place-items-center rounded border border-dashed border-border text-muted-foreground">
                  <PlusIcon className="size-3.5" />
                </span>
                {createLabel}
              </button>
            )}
          </li>
        ) : null}
        {items.length === 0 && !creating ? (
          <li className="px-3 py-6 text-center text-sm text-muted-foreground">{empty}</li>
        ) : visible.length === 0 ? (
          <li className="flex flex-col items-center gap-2 px-3 py-6 text-center text-sm text-muted-foreground">
            <span>No matches for &ldquo;{query.trim()}&rdquo;.</span>
            <Button type="button" size="sm" variant="outline" onClick={() => setQuery("")}>
              Clear search
            </Button>
          </li>
        ) : (
          visible.map((item) => {
            if (renamingId === item.id && onRename) {
              return (
                <li key={item.id}>
                  <div className="flex items-center gap-3 px-2 py-1">
                    {item.leading}
                    <InlineRenameInput
                      value={item.title}
                      label={`Name of ${item.title}`}
                      onCommit={(name) => {
                        setRenamingId(undefined);
                        onRename(item, name);
                      }}
                      onCancel={() => setRenamingId(undefined)}
                      className="flex-1"
                    />
                  </div>
                </li>
              );
            }
            const extra = actions?.(item) ?? [];
            const hasMenu = Boolean(onRename) || extra.length > 0;
            const active = item.id === activeId;
            const pending = item.id === pendingId;
            return (
              <li key={item.id}>
                <div
                  data-slot="item-list-row"
                  className={cn(
                    "group relative flex items-center rounded-md hover:bg-accent focus-within:bg-accent",
                    active && "bg-accent/60",
                  )}
                >
                  <button
                    type="button"
                    data-slot="item-list-select"
                    disabled={!onSelect || pending}
                    aria-current={active ? "true" : undefined}
                    onClick={() => onSelect?.(item)}
                    className="flex min-w-0 flex-1 items-center gap-3 rounded-md px-2 py-1.5 text-left disabled:cursor-default"
                  >
                    {item.leading}
                    <span className="min-w-0 flex-1">
                      <span className={cn("block truncate text-sm", active && "font-semibold")}>
                        {item.title}
                      </span>
                      {item.description ? (
                        <span className="block truncate text-xs text-muted-foreground">
                          {item.description}
                        </span>
                      ) : null}
                    </span>
                    {pending ? (
                      <Spinner aria-label="Working" className="size-3.5 shrink-0" />
                    ) : active ? (
                      <CheckIcon aria-label="Current" className="mr-1 size-4 shrink-0" />
                    ) : null}
                  </button>
                  {hasMenu ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Actions for ${item.title}`}
                          disabled={pending}
                          className="mr-1 size-7 shrink-0 text-muted-foreground opacity-0 hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:opacity-100"
                        >
                          <EllipsisVerticalIcon className="size-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {onRename ? (
                          <DropdownMenuItem onSelect={() => setRenamingId(item.id)}>
                            <PencilIcon />
                            Rename
                          </DropdownMenuItem>
                        ) : null}
                        {onRename && extra.length > 0 ? <DropdownMenuSeparator /> : null}
                        {extra.map((action) =>
                          action.confirmLabel ? (
                            <ConfirmMenuItem
                              key={action.id}
                              label={action.label}
                              confirmLabel={action.confirmLabel}
                              icon={action.icon}
                              onConfirm={() => action.onSelect(item)}
                            />
                          ) : (
                            <DropdownMenuItem
                              key={action.id}
                              variant={action.destructive ? "destructive" : "default"}
                              onSelect={() => action.onSelect(item)}
                            >
                              {action.icon}
                              {action.label}
                            </DropdownMenuItem>
                          ),
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : null}
                </div>
              </li>
            );
          })
        )}
      </ul>
      {notice ? <div className="shrink-0 border-t border-border p-2">{notice}</div> : null}
    </div>
  );
}
