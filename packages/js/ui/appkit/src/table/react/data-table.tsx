import {
  Button,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Input,
  cn,
} from "@databricks/appkit-ui/react";
import { deepEqual, log, toError, toLabel, toNumber } from "@dbx-tools/shared-core";
import {
  flexRender,
  functionalUpdate,
  getCoreRowModel,
  getFacetedRowModel,
  getFacetedUniqueValues,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  type Column,
  type ColumnDef,
  type ColumnFiltersState,
  type ColumnOrderState,
  type ColumnSizingState,
  type FilterFn,
  type OnChangeFn,
  type Row,
  type RowData,
  type SortingState,
  type Table,
  type TableOptions,
  type Updater,
  type VisibilityState,
} from "@tanstack/react-table";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronsUpDownIcon,
  Columns3Icon,
  FilterIcon,
  GripVerticalIcon,
  EraserIcon,
} from "lucide-react";
import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  clearDataTableState,
  dataTableBrowserStorage,
  dataTableBrowserFileSystem,
  defaultDataTablePersistedFields,
  mergeDataTableColumnOrder,
  readDataTableState,
  writeDataTableState,
  type DataTablePersistence,
  type DataTableStateSnapshot,
} from "./data-table-state.ts";

const logger = log.logger("client/data-table");

/** A choice shown in a multi-select header filter. */
export interface DataTableFilterOption {
  label: ReactNode;
  value: string;
}

/**
 * Header filter rendered for a column. Without a caller `filterFn`, `multi-select` matches
 * any selected option and `number` is an inclusive minimum.
 */
export type DataTableHeaderFilter =
  | { type: "multi-select"; options: readonly DataTableFilterOption[] }
  | { type: "number" | "text"; placeholder?: string }
  | { type: "date"; missingLabel?: string; undatedLabel?: string };

/** Inclusive calendar-date range plus optional missing/undated values (union). */
export interface DataTableDateFilterValue {
  from?: string;
  to?: string;
  includeMissing?: boolean;
  includeUndated?: boolean;
}

/** `null` is missing; an empty string is present with an unavailable date. */
export function matchesDataTableDateFilter(
  value: string | null,
  filter: DataTableDateFilterValue | undefined,
): boolean {
  if (!filter || !(filter.from || filter.to || filter.includeMissing || filter.includeUndated)) {
    return true;
  }
  if (value === null) return Boolean(filter.includeMissing);
  if (!value || !Number.isFinite(Date.parse(value))) return Boolean(filter.includeUndated);
  if (!filter.from && !filter.to) return false;
  const parsed = new Date(value);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? value
    : [
        parsed.getFullYear(),
        String(parsed.getMonth() + 1).padStart(2, "0"),
        String(parsed.getDate()).padStart(2, "0"),
      ].join("-");
  return (!filter.from || date >= filter.from) && (!filter.to || date <= filter.to);
}

/** Optional metadata understood by {@link DataTable}. */
export interface DataTableColumnMeta {
  /** Accessible and menu label when the header is not plain text. */
  label?: ReactNode;
  /** Header filter configuration colocated with a static column definition. */
  headerFilter?: DataTableHeaderFilter | false;
  /** Hide this column from the visibility menu. */
  hideFromColumnMenu?: boolean;
}

/** Initial controlled or uncontrolled table state. */
export type DataTableInitialState = Partial<DataTableStateSnapshot>;

/** Props for the reusable AppKit data table. */
export interface DataTableProps<TData extends RowData> {
  /** Stable identifier used for accessibility and the default persistence key. */
  id: string;
  /** Row records. */
  data: TData[];
  /** TanStack column definitions. */
  columns: ColumnDef<TData, unknown>[];
  /** Initial table state, applied before persisted state. */
  initialState?: DataTableInitialState;
  /** Persist state in local storage by default, session storage when selected, or disable it. */
  persistence?: DataTablePersistence | false;
  /** Header filters keyed by column id. These override column metadata. */
  headerFilters?: Readonly<Record<string, DataTableHeaderFilter | false | undefined>>;
  sorting?: SortingState;
  onSortingChange?: OnChangeFn<SortingState>;
  columnFilters?: ColumnFiltersState;
  onColumnFiltersChange?: OnChangeFn<ColumnFiltersState>;
  columnOrder?: ColumnOrderState;
  onColumnOrderChange?: OnChangeFn<ColumnOrderState>;
  columnSizing?: ColumnSizingState;
  onColumnSizingChange?: OnChangeFn<ColumnSizingState>;
  columnVisibility?: VisibilityState;
  onColumnVisibilityChange?: OnChangeFn<VisibilityState>;
  /** Default behavior and sizes shared by columns. */
  defaultColumn?: Partial<ColumnDef<TData, unknown>>;
  /** Stable row id resolver. */
  getRowId?: TableOptions<TData>["getRowId"];
  /**
   * Toolbar summary. Defaults to the filtered row count, or to the loaded count while more
   * rows exist than the table holds. Pass `null` to hide it.
   */
  summary?: ReactNode | ((table: Table<TData>) => ReactNode);
  /** Secondary toolbar state or provenance. */
  description?: ReactNode | ((table: Table<TData>) => ReactNode);
  /** Extra controls rendered before the standard column and reset controls. */
  toolbarActions?: ReactNode | ((table: Table<TData>) => ReactNode);
  ariaLabel?: string;
  empty?: ReactNode;
  loadingContent?: ReactNode;
  loading?: boolean;
  showColumnMenu?: boolean;
  showReset?: boolean;
  /** Place the existing view reset in the column menu; falls back to the toolbar without a column menu. */
  resetPlacement?: "toolbar" | "column-menu";
  /** Called after the built-in table state reset, for related search or route state. */
  onReset?: () => void;
  enableColumnReordering?: boolean;
  enableColumnResizing?: boolean;
  /** Render rows in batches as the scroll sentinel approaches the viewport. */
  lazy?: boolean;
  /** Rows rendered before the first lazy-scroll expansion. */
  initialRowCount?: number;
  /** Rows added for each lazy-scroll expansion. */
  rowBatchSize?: number;
  /**
   * Append the next page to `data`. Called as the user nears the last loaded row while
   * `hasMore` is true, and never again until the returned promise settles. A rejection
   * offers a retry.
   */
  onLoadMore?: () => Promise<unknown>;
  /** Whether rows exist beyond `data`. */
  hasMore?: boolean;
  /** Number of rows available to load, when known. Used by the default summary. */
  totalRows?: number;
  /** Return to the top when sorting, filters, or the rows change. Appended rows never do. */
  resetScrollOnStateChange?: boolean;
  onRowClick?: (value: TData, row: Row<TData>) => void;
  isRowSelected?: (value: TData, row: Row<TData>) => boolean;
  getRowClassName?: (value: TData, row: Row<TData>) => string | undefined;
  getColumnLabel?: (column: Column<TData, unknown>) => ReactNode;
  className?: string;
  style?: CSSProperties;
}

/** The latest page request and the row count it started from. */
interface LoadAttempt {
  status: "failed" | "pending" | "settled";
  rowCount: number;
}

interface ColumnDropTarget {
  id: string;
  position: "after" | "before";
}

const interactiveSelector =
  "a, button, input, select, textarea, [role='button'], [contenteditable='true']";

function columnDefinitionId<TData extends RowData>(
  definition: ColumnDef<TData, unknown>,
): string | undefined {
  if ("id" in definition && typeof definition.id === "string") return definition.id;
  if ("accessorKey" in definition && typeof definition.accessorKey === "string") {
    return definition.accessorKey.replaceAll(".", "_");
  }
  return typeof definition.header === "string" ? definition.header : undefined;
}

function columnDefinitionIds<TData extends RowData>(
  columns: ColumnDef<TData, unknown>[],
): string[] {
  return columns.flatMap((definition) => {
    if ("columns" in definition && Array.isArray(definition.columns)) {
      return columnDefinitionIds(definition.columns as ColumnDef<TData, unknown>[]);
    }
    const id = columnDefinitionId(definition);
    return id ? [id] : [];
  });
}

/**
 * Match any selected option against a scalar cell or any entry of an array cell.
 * TanStack's `arrIncludesSome` matches substrings of string cells and throws on numbers.
 */
const matchesAnyOption: FilterFn<RowData> = (row, columnId, selected: readonly string[]) => {
  const value = row.getValue<unknown>(columnId);
  const entries: unknown[] = Array.isArray(value) ? value : [value];
  return (
    !selected.length ||
    entries.some(
      (entry) => entry !== null && entry !== undefined && selected.includes(String(entry)),
    )
  );
};
matchesAnyOption.resolveFilterValue = (value: unknown) =>
  Array.isArray(value) ? value.map(String) : [];
matchesAnyOption.autoRemove = (value: unknown) => !Array.isArray(value) || !value.length;

/**
 * Keep numeric cells at or above the entered number. TanStack's `inNumberRange` needs a
 * `[min, max]` pair and compares empty cells as zero.
 */
const atLeastNumber: FilterFn<RowData> = (row, columnId, minimum: number) => {
  if (Number.isNaN(minimum)) return true;
  const value = toNumber(row.getValue(columnId), { percent: false });
  return value !== undefined && value >= minimum;
};
atLeastNumber.resolveFilterValue = (value: unknown) => toNumber(value) ?? Number.NaN;
atLeastNumber.autoRemove = (value: unknown) => toNumber(value) === undefined;

/** Give leaf columns a filter function that understands their header filter's value. */
function withHeaderFilterFns<TData extends RowData>(
  columns: ColumnDef<TData, unknown>[],
  headerFilters: DataTableProps<TData>["headerFilters"],
): ColumnDef<TData, unknown>[] {
  return columns.map((definition) => {
    if ("columns" in definition && Array.isArray(definition.columns)) {
      return { ...definition, columns: withHeaderFilterFns(definition.columns, headerFilters) };
    }
    if (definition.filterFn !== undefined) return definition;
    const filter =
      headerFilters?.[columnDefinitionId(definition) ?? ""] ??
      (definition.meta as DataTableColumnMeta | undefined)?.headerFilter;
    if (!filter || (filter.type !== "multi-select" && filter.type !== "number")) return definition;
    const filterFn = filter.type === "multi-select" ? matchesAnyOption : atLeastNumber;
    return { ...definition, filterFn: filterFn as FilterFn<TData> };
  });
}

function useManagedTableState<T>(
  controlled: T | undefined,
  initial: T,
  onChange: OnChangeFn<T> | undefined,
): readonly [T, OnChangeFn<T>] {
  const [uncontrolled, setUncontrolled] = useState(initial);
  const current = controlled ?? uncontrolled;
  const currentRef = useRef(current);
  currentRef.current = current;
  const update = useCallback(
    (updater: Updater<T>) => {
      const next = functionalUpdate(updater, currentRef.current);
      currentRef.current = next;
      if (controlled === undefined) setUncontrolled(next);
      onChange?.(next);
    },
    [controlled, onChange],
  );
  return [current, update] as const;
}

function columnMeta<TData extends RowData>(column: Column<TData, unknown>): DataTableColumnMeta {
  return (column.columnDef.meta ?? {}) as DataTableColumnMeta;
}

function defaultColumnLabel<TData extends RowData>(column: Column<TData, unknown>): ReactNode {
  const metaLabel = columnMeta(column).label;
  if (metaLabel !== undefined) return metaLabel;
  return typeof column.columnDef.header === "string" ? column.columnDef.header : toLabel(column.id);
}

function labelText(label: ReactNode, fallback: string): string {
  return typeof label === "string" || typeof label === "number" ? String(label) : fallback;
}

function renderToolbarValue<TData extends RowData>(
  value: ReactNode | ((table: Table<TData>) => ReactNode) | undefined,
  table: Table<TData>,
): ReactNode {
  return typeof value === "function" ? value(table) : value;
}

function defaultSummary(
  filteredCount: number,
  loadedCount: number,
  partial: boolean,
  total: number | undefined,
): string {
  if (!partial) return `${filteredCount} ${filteredCount === 1 ? "row" : "rows"}`;
  const loaded =
    total === undefined
      ? `${loadedCount} ${loadedCount === 1 ? "row" : "rows"} loaded`
      : `${loadedCount} of ${total} rows loaded`;
  return filteredCount === loadedCount ? loaded : `${filteredCount} matching, ${loaded}`;
}

function HeaderFilter<TData extends RowData>({
  column,
  filter,
  label,
}: {
  column: Column<TData, unknown>;
  filter: DataTableHeaderFilter;
  label: ReactNode;
}) {
  if (!column.getCanFilter()) return null;
  const current = column.getFilterValue();
  const selected = Array.isArray(current) ? current.map(String) : [];
  const textLabel = labelText(label, column.id);
  const placeholder =
    filter.type === "multi-select" || filter.type === "date"
      ? undefined
      : (filter.placeholder ??
        `${column.columnDef.filterFn === atLeastNumber ? "Minimum" : "Filter"} ${textLabel.toLocaleLowerCase()}`);

  const dateFilter = (current ?? {}) as DataTableDateFilterValue;
  const setDate = (next: DataTableDateFilterValue) =>
    column.setFilterValue(
      next.from || next.to || next.includeMissing || next.includeUndated ? next : undefined,
    );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            "dbx-data-table__filter-trigger",
            column.getIsFiltered() && "dbx-data-table__filter-trigger--active",
          )}
          aria-label={`Filter ${textLabel}`}
          title={`Filter ${textLabel}`}
        >
          <FilterIcon aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="dbx-data-table__filter-menu"
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        <div className="flex items-center justify-between gap-2">
          <DropdownMenuLabel>Filter {label}</DropdownMenuLabel>
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Reset ${textLabel} filter`}
            title={`Reset ${textLabel} filter`}
            disabled={!column.getIsFiltered()}
            onClick={() => column.setFilterValue(undefined)}
          >
            <EraserIcon aria-hidden="true" className="size-4" />
          </Button>
        </div>
        <DropdownMenuSeparator />
        {filter.type === "date" ? (
          <div
            className="dbx-data-table__filter-control"
            onKeyDown={(event) => event.stopPropagation()}
          >
            {(["from", "to"] as const).map((bound) => (
              <label key={bound} className="block text-sm">
                {bound === "from" ? "From" : "Through"}
                <Input
                  type="date"
                  aria-label={`${textLabel} ${bound === "from" ? "from" : "through"}`}
                  value={dateFilter[bound] ?? ""}
                  onChange={(event) =>
                    setDate({ ...dateFilter, [bound]: event.target.value || undefined })
                  }
                />
              </label>
            ))}
            {filter.missingLabel ? (
              <DropdownMenuCheckboxItem
                checked={Boolean(dateFilter.includeMissing)}
                onSelect={(event) => event.preventDefault()}
                onCheckedChange={(checked) =>
                  setDate({ ...dateFilter, includeMissing: Boolean(checked) })
                }
              >
                {filter.missingLabel}
              </DropdownMenuCheckboxItem>
            ) : null}
            {filter.undatedLabel ? (
              <DropdownMenuCheckboxItem
                checked={Boolean(dateFilter.includeUndated)}
                onSelect={(event) => event.preventDefault()}
                onCheckedChange={(checked) =>
                  setDate({ ...dateFilter, includeUndated: Boolean(checked) })
                }
              >
                {filter.undatedLabel}
              </DropdownMenuCheckboxItem>
            ) : null}
          </div>
        ) : filter.type === "multi-select" ? (
          <div className="dbx-data-table__filter-options">
            {filter.options.map((option) => (
              <DropdownMenuCheckboxItem
                key={option.value}
                checked={selected.includes(option.value)}
                onSelect={(event) => event.preventDefault()}
                onCheckedChange={(checked) => {
                  const next = checked
                    ? [...selected, option.value]
                    : selected.filter((value) => value !== option.value);
                  column.setFilterValue(next.length ? next : undefined);
                }}
              >
                {option.label}
              </DropdownMenuCheckboxItem>
            ))}
          </div>
        ) : (
          <div
            className="dbx-data-table__filter-control"
            onKeyDown={(event) => event.stopPropagation()}
          >
            <Input
              autoFocus
              inputMode={filter.type === "number" ? "decimal" : "search"}
              min={filter.type === "number" ? 0 : undefined}
              type={filter.type === "number" ? "number" : "search"}
              value={String(current ?? "")}
              onChange={(event) => column.setFilterValue(event.target.value || undefined)}
              placeholder={placeholder}
              aria-label={placeholder}
            />
          </div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * AppKit data table with persisted preferences, lazy row batching,
 * sortable and filterable headers, column visibility, reordering, and resizing.
 */
export function DataTable<TData extends RowData>({
  id,
  data,
  columns,
  initialState: requestedInitialState = {},
  persistence = {},
  headerFilters,
  sorting: controlledSorting,
  onSortingChange,
  columnFilters: controlledColumnFilters,
  onColumnFiltersChange,
  columnOrder: controlledColumnOrder,
  onColumnOrderChange,
  columnSizing: controlledColumnSizing,
  onColumnSizingChange,
  columnVisibility: controlledColumnVisibility,
  onColumnVisibilityChange,
  defaultColumn,
  getRowId,
  summary,
  description,
  toolbarActions,
  ariaLabel = "Data table",
  empty = "No matching rows.",
  loadingContent = "Loading rows.",
  loading = false,
  showColumnMenu = true,
  showReset = true,
  resetPlacement = "toolbar",
  onReset,
  enableColumnReordering = true,
  enableColumnResizing = true,
  lazy = true,
  initialRowCount = 50,
  rowBatchSize = 50,
  onLoadMore,
  hasMore = false,
  totalRows,
  resetScrollOnStateChange = true,
  onRowClick,
  isRowSelected,
  getRowClassName,
  getColumnLabel = defaultColumnLabel,
  className,
  style,
}: DataTableProps<TData>) {
  const availableColumnIds = useMemo(() => columnDefinitionIds(columns), [columns]);
  const persistenceKey =
    persistence === false ? undefined : (persistence.key ?? `dbx-tools.data-table.${id}.v1`);
  const persistenceStorage = persistence === false ? undefined : (persistence.storage ?? "local");
  const persistenceFields =
    persistence === false ? [] : (persistence.include ?? defaultDataTablePersistedFields);
  const [resolvedInitialState] = useState<DataTableStateSnapshot>(() => ({
    sorting: requestedInitialState.sorting ?? [],
    columnFilters: requestedInitialState.columnFilters ?? [],
    columnOrder: mergeDataTableColumnOrder(
      requestedInitialState.columnOrder ?? availableColumnIds,
      availableColumnIds,
    ),
    columnSizing: requestedInitialState.columnSizing ?? {},
    columnVisibility: requestedInitialState.columnVisibility ?? {},
  }));
  const [sorting, setSorting] = useManagedTableState(
    controlledSorting,
    resolvedInitialState.sorting,
    onSortingChange,
  );
  const [columnFilters, setColumnFilters] = useManagedTableState(
    controlledColumnFilters,
    resolvedInitialState.columnFilters,
    onColumnFiltersChange,
  );
  const [columnOrder, setColumnOrder] = useManagedTableState(
    controlledColumnOrder,
    resolvedInitialState.columnOrder,
    onColumnOrderChange,
  );
  const [columnSizing, setColumnSizing] = useManagedTableState(
    controlledColumnSizing,
    resolvedInitialState.columnSizing,
    onColumnSizingChange,
  );
  const [columnVisibility, setColumnVisibility] = useManagedTableState(
    controlledColumnVisibility,
    resolvedInitialState.columnVisibility,
    onColumnVisibilityChange,
  );
  const [draggedColumnId, setDraggedColumnId] = useState<string | null>(null);
  const [columnDropTarget, setColumnDropTarget] = useState<ColumnDropTarget | null>(null);
  const [visibleRowCount, setVisibleRowCount] = useState(initialRowCount);
  const [loadAttempt, setLoadAttempt] = useState<LoadAttempt>();
  // Keeps a used Load more button mounted after the last page, so it does not drop focus.
  const [usedLoadButton, setUsedLoadButton] = useState(false);
  const [hydratedPersistenceKey, setHydratedPersistenceKey] = useState<string>();
  const scrollRef = useRef<HTMLDivElement>(null);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const loadInFlightRef = useRef(false);
  const persistenceHydrationRef = useRef({
    availableColumnIds,
    controlledColumnFilters,
    controlledColumnOrder,
    controlledColumnSizing,
    controlledColumnVisibility,
    controlledSorting,
    initialColumnSizing: resolvedInitialState.columnSizing,
    initialColumnVisibility: resolvedInitialState.columnVisibility,
    setColumnFilters,
    setColumnOrder,
    setColumnSizing,
    setColumnVisibility,
    setSorting,
  });
  persistenceHydrationRef.current = {
    availableColumnIds,
    controlledColumnFilters,
    controlledColumnOrder,
    controlledColumnSizing,
    controlledColumnVisibility,
    controlledSorting,
    initialColumnSizing: resolvedInitialState.columnSizing,
    initialColumnVisibility: resolvedInitialState.columnVisibility,
    setColumnFilters,
    setColumnOrder,
    setColumnSizing,
    setColumnVisibility,
    setSorting,
  };

  useEffect(() => {
    setHydratedPersistenceKey(undefined);
    if (!persistenceKey) return;
    let cancelled = false;
    void readDataTableState(
      dataTableBrowserFileSystem(persistenceStorage ?? "local"),
      persistenceKey,
      dataTableBrowserStorage("local"),
    ).then((saved) => {
      if (cancelled) return;
      const hydration = persistenceHydrationRef.current;
      if (hydration.controlledSorting === undefined && saved.sorting) {
        hydration.setSorting(saved.sorting);
      }
      if (hydration.controlledColumnFilters === undefined && saved.columnFilters) {
        hydration.setColumnFilters(saved.columnFilters);
      }
      if (hydration.controlledColumnOrder === undefined && saved.columnOrder) {
        hydration.setColumnOrder(
          mergeDataTableColumnOrder(saved.columnOrder, hydration.availableColumnIds),
        );
      }
      if (hydration.controlledColumnSizing === undefined && saved.columnSizing) {
        hydration.setColumnSizing({ ...hydration.initialColumnSizing, ...saved.columnSizing });
      }
      if (hydration.controlledColumnVisibility === undefined && saved.columnVisibility) {
        hydration.setColumnVisibility({
          ...hydration.initialColumnVisibility,
          ...saved.columnVisibility,
        });
      }
      setHydratedPersistenceKey(persistenceKey);
    });
    return () => {
      cancelled = true;
    };
  }, [persistenceKey, persistenceStorage]);

  useEffect(() => {
    const next = mergeDataTableColumnOrder(columnOrder, availableColumnIds);
    if (
      next.length === columnOrder.length &&
      next.every((value, index) => value === columnOrder[index])
    ) {
      return;
    }
    setColumnOrder(next);
  }, [availableColumnIds, columnOrder, setColumnOrder]);

  useEffect(() => {
    if (!persistenceKey || hydratedPersistenceKey !== persistenceKey) return;
    void writeDataTableState(
      dataTableBrowserFileSystem(persistenceStorage ?? "local"),
      persistenceKey,
      { sorting, columnFilters, columnOrder, columnSizing, columnVisibility },
      persistenceFields,
    );
  }, [
    columnFilters,
    columnOrder,
    columnSizing,
    columnVisibility,
    persistenceFields,
    persistenceKey,
    persistenceStorage,
    hydratedPersistenceKey,
    sorting,
  ]);

  const resolvedColumns = useMemo(
    () =>
      defaultColumn?.filterFn === undefined ? withHeaderFilterFns(columns, headerFilters) : columns,
    [columns, defaultColumn?.filterFn, headerFilters],
  );

  const table = useReactTable({
    data,
    columns: resolvedColumns,
    state: { sorting, columnFilters, columnOrder, columnSizing, columnVisibility },
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onColumnOrderChange: setColumnOrder,
    onColumnSizingChange: setColumnSizing,
    onColumnVisibilityChange: setColumnVisibility,
    columnResizeMode: "onChange",
    enableColumnResizing,
    defaultColumn: { minSize: 80, size: 150, maxSize: 560, ...defaultColumn },
    getRowId,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFacetedRowModel: getFacetedRowModel(),
    getFacetedUniqueValues: getFacetedUniqueValues(),
  });
  const rows = table.getRowModel().rows;
  const loadedRows = table.getCoreRowModel().rows;
  const view = {
    columnFilters,
    firstRow: loadedRows[0],
    initialRowCount,
    lastRow: loadedRows.at(-1),
    loadedCount: loadedRows.length,
    rowCount: rows.length,
    sorting,
  };
  const viewRef = useRef<typeof view>(undefined);
  const viewVersionRef = useRef(0);
  useEffect(() => {
    const previous = viewRef.current;
    viewRef.current = view;
    if (previous) {
      const isSameRow = (before: Row<TData> | undefined, after: Row<TData> | undefined) =>
        before?.original === after?.original ||
        (getRowId !== undefined && before?.id === after?.id);
      const appended =
        view.loadedCount > previous.loadedCount &&
        (previous.loadedCount === 0 ||
          (isSameRow(previous.firstRow, view.firstRow) &&
            isSameRow(previous.lastRow, loadedRows[previous.loadedCount - 1])));
      if (
        (view.rowCount === previous.rowCount || appended) &&
        initialRowCount === previous.initialRowCount &&
        deepEqual(columnFilters, previous.columnFilters) &&
        deepEqual(sorting, previous.sorting)
      ) {
        return;
      }
    }
    viewVersionRef.current += 1;
    setLoadAttempt((current) => (current?.status === "pending" ? current : undefined));
    setUsedLoadButton(false);
    setVisibleRowCount(initialRowCount);
    if (resetScrollOnStateChange) scrollRef.current?.scrollTo({ top: 0 });
  });

  useEffect(() => {
    // Replacing the rows forgets how the last page ended, even when the row count is the same.
    // A pending request is kept, so `loading` that also covers paging cannot cause a retry loop.
    if (loading) setLoadAttempt((current) => (current?.status === "pending" ? current : undefined));
  }, [loading]);

  const loadingMore = loadAttempt?.status === "pending";
  const canLoadMore = hasMore && onLoadMore !== undefined && !loading && !loadingMore;
  // A page that failed or added no visible rows waits for the button, so an empty page or a
  // filter that hides every new row cannot request the whole result.
  const autoLoadMore = canLoadMore && (!loadAttempt || rows.length > loadAttempt.rowCount);
  const loadFailed = loadAttempt?.status === "failed";
  const revealMore = lazy && visibleRowCount < rows.length;
  const loadMore = async () => {
    if (!canLoadMore || loadInFlightRef.current) return;
    loadInFlightRef.current = true;
    const viewVersion = viewVersionRef.current;
    const rowCount = rows.length;
    let status: LoadAttempt["status"] = "settled";
    setLoadAttempt({ status: "pending", rowCount });
    try {
      await onLoadMore();
    } catch (error) {
      status = "failed";
      logger.error("loading more rows failed", { id, error: toError(error) });
    }
    loadInFlightRef.current = false;
    setLoadAttempt(viewVersion === viewVersionRef.current ? { status, rowCount } : undefined);
  };
  const loadMoreCallbackRef = useRef(loadMore);
  loadMoreCallbackRef.current = loadMore;
  useEffect(() => {
    if (!revealMore && !autoLoadMore) return;
    const root = scrollRef.current;
    const sentinel = loadMoreRef.current;
    if (!root || !sentinel || typeof IntersectionObserver === "undefined") {
      setVisibleRowCount(rows.length);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        if (revealMore) {
          setVisibleRowCount((current) => Math.min(rows.length, current + rowBatchSize));
        } else {
          void loadMoreCallbackRef.current();
        }
      },
      { root, rootMargin: "400px 0px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [autoLoadMore, revealMore, rowBatchSize, rows.length, visibleRowCount]);

  const reorderColumn = useCallback(
    (sourceId: string, targetId: string, position: ColumnDropTarget["position"]) => {
      if (sourceId === targetId) return;
      setColumnOrder((current) => {
        const next = mergeDataTableColumnOrder(current, availableColumnIds);
        const sourceIndex = next.indexOf(sourceId);
        const targetIndex = next.indexOf(targetId);
        if (sourceIndex < 0 || targetIndex < 0) return current;
        const [source] = next.splice(sourceIndex, 1);
        if (!source) return current;
        const adjustedTargetIndex = sourceIndex < targetIndex ? targetIndex - 1 : targetIndex;
        next.splice(adjustedTargetIndex + (position === "after" ? 1 : 0), 0, source);
        return next;
      });
    },
    [availableColumnIds, setColumnOrder],
  );
  const moveVisibleColumn = useCallback(
    (columnId: string, offset: -1 | 1) => {
      const ids = table.getVisibleLeafColumns().map((column) => column.id);
      const target = ids[ids.indexOf(columnId) + offset];
      if (target) reorderColumn(columnId, target, offset === -1 ? "before" : "after");
    },
    [reorderColumn, table],
  );
  const startColumnDrag = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>, sourceId: string) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      const pointerId = event.pointerId;
      const startX = event.clientX;
      const startY = event.clientY;
      let active = false;
      let target: ColumnDropTarget | null = null;
      event.currentTarget.focus();
      const clear = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", finish);
        window.removeEventListener("pointercancel", cancel);
        setDraggedColumnId(null);
        setColumnDropTarget(null);
      };
      const move = (pointerEvent: PointerEvent) => {
        if (pointerEvent.pointerId !== pointerId) return;
        if (
          !active &&
          Math.hypot(pointerEvent.clientX - startX, pointerEvent.clientY - startY) < 4
        ) {
          return;
        }
        active = true;
        pointerEvent.preventDefault();
        setDraggedColumnId(sourceId);
        const header = document
          .elementFromPoint(pointerEvent.clientX, pointerEvent.clientY)
          ?.closest<HTMLElement>("[role='columnheader'][data-column-id]");
        const targetId = header?.dataset.columnId;
        if (!header || !targetId || targetId === sourceId) {
          target = null;
          setColumnDropTarget(null);
          return;
        }
        const bounds = header.getBoundingClientRect();
        target = {
          id: targetId,
          position: pointerEvent.clientX < bounds.left + bounds.width / 2 ? "before" : "after",
        };
        setColumnDropTarget(target);
      };
      const finish = (pointerEvent: PointerEvent) => {
        if (pointerEvent.pointerId !== pointerId) return;
        if (active && target) reorderColumn(sourceId, target.id, target.position);
        clear();
      };
      const cancel = (pointerEvent: PointerEvent) => {
        if (pointerEvent.pointerId === pointerId) clear();
      };
      window.addEventListener("pointermove", move, { passive: false });
      window.addEventListener("pointerup", finish);
      window.addEventListener("pointercancel", cancel);
    },
    [reorderColumn],
  );

  const reset = useCallback(() => {
    if (persistenceKey) {
      void clearDataTableState(
        dataTableBrowserFileSystem(persistenceStorage ?? "local"),
        persistenceKey,
      );
    }
    setSorting(requestedInitialState.sorting ?? []);
    setColumnFilters(requestedInitialState.columnFilters ?? []);
    setColumnOrder(
      mergeDataTableColumnOrder(
        requestedInitialState.columnOrder ?? availableColumnIds,
        availableColumnIds,
      ),
    );
    setColumnSizing(requestedInitialState.columnSizing ?? {});
    setColumnVisibility(requestedInitialState.columnVisibility ?? {});
    onReset?.();
  }, [
    availableColumnIds,
    persistenceKey,
    persistenceStorage,
    onReset,
    requestedInitialState,
    setColumnFilters,
    setColumnOrder,
    setColumnSizing,
    setColumnVisibility,
    setSorting,
  ]);

  const menuColumns = useMemo(() => {
    const index = new Map(columnOrder.map((columnId, position) => [columnId, position]));
    return table
      .getAllLeafColumns()
      .filter((column) => !columnMeta(column).hideFromColumnMenu)
      .sort(
        (left, right) =>
          (index.get(left.id) ?? Number.MAX_SAFE_INTEGER) -
          (index.get(right.id) ?? Number.MAX_SAFE_INTEGER),
      );
  }, [columnOrder, table]);
  const visibleRows = lazy ? rows.slice(0, visibleRowCount) : rows;
  const tableWidth = `max(100%, ${table.getTotalSize()}px)`;
  const filteredCount = table.getFilteredRowModel().rows.length;
  const loadedCount = loadedRows.length;
  const knownTotal = totalRows !== undefined && totalRows > loadedCount ? totalRows : undefined;
  const partial = hasMore || knownTotal !== undefined;
  // -1 tells assistive technology that the number of rows is unknown.
  const reportedRowCount = !partial
    ? rows.length
    : filteredCount === loadedCount && knownTotal !== undefined
      ? knownTotal
      : -1;
  const requestedSummary = renderToolbarValue(summary, table);
  const summaryContent =
    requestedSummary === undefined
      ? defaultSummary(filteredCount, loadedCount, partial, knownTotal)
      : requestedSummary;
  const descriptionContent = renderToolbarValue(description, table);

  const renderRow = (row: Row<TData>) => {
    const selected = isRowSelected?.(row.original, row) ?? false;
    return (
      <div
        key={row.id}
        data-selected={selected || undefined}
        className={cn(
          "dbx-data-table__row",
          onRowClick && "dbx-data-table__row--interactive",
          getRowClassName?.(row.original, row),
        )}
        role="row"
        tabIndex={onRowClick ? 0 : undefined}
        aria-selected={isRowSelected ? selected : undefined}
        onClick={
          onRowClick
            ? (event) => {
                if (event.target instanceof Element && event.target.closest(interactiveSelector)) {
                  return;
                }
                onRowClick(row.original, row);
              }
            : undefined
        }
        onKeyDown={
          onRowClick
            ? (event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                if (
                  event.target instanceof Element &&
                  event.target.closest(interactiveSelector) !== event.currentTarget
                ) {
                  return;
                }
                event.preventDefault();
                onRowClick(row.original, row);
              }
            : undefined
        }
      >
        {row.getVisibleCells().map((cell) => (
          <div
            className="dbx-data-table__cell"
            data-column-id={cell.column.id}
            key={cell.id}
            role="cell"
            style={{ flexBasis: cell.column.getSize(), width: cell.column.getSize() }}
          >
            {flexRender(cell.column.columnDef.cell, cell.getContext())}
          </div>
        ))}
      </div>
    );
  };

  return (
    <section
      id={id}
      className={cn("dbx-data-table", className)}
      style={{ height: "100%", ...style }}
      aria-label={ariaLabel}
      aria-busy={loading}
      aria-live="polite"
    >
      <div className="dbx-data-table__toolbar">
        <div className="dbx-data-table__summary">
          {summaryContent === null || summaryContent === false ? null : (
            <strong>{summaryContent}</strong>
          )}
          {descriptionContent === undefined || descriptionContent === null ? null : (
            <span>{descriptionContent}</span>
          )}
        </div>
        <div className="dbx-data-table__actions">
          {renderToolbarValue(toolbarActions, table)}
          {showColumnMenu ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" aria-label="Columns">
                  <Columns3Icon aria-hidden="true" /> Columns
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="dbx-data-table__column-menu">
                <DropdownMenuLabel>Columns</DropdownMenuLabel>
                {showReset && resetPlacement === "column-menu" ? (
                  <DropdownMenuItem
                    onSelect={reset}
                    className="min-h-10"
                    title="Reset table filters, sorting, and layout"
                  >
                    <EraserIcon aria-hidden="true" /> Reset
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuSeparator />
                {menuColumns.map((column) => (
                  <DropdownMenuCheckboxItem
                    key={column.id}
                    checked={column.getIsVisible()}
                    disabled={!column.getCanHide()}
                    onSelect={(event) => event.preventDefault()}
                    onCheckedChange={(checked) => column.toggleVisibility(Boolean(checked))}
                  >
                    {getColumnLabel(column)}
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
          {showReset && (resetPlacement === "toolbar" || !showColumnMenu) ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={reset}
              aria-label="Reset table"
              title="Reset table filters and layout"
            >
              <EraserIcon aria-hidden="true" /> Reset
            </Button>
          ) : null}
        </div>
      </div>
      <div className="dbx-data-table__viewport" ref={scrollRef}>
        <div
          className="dbx-data-table__table"
          role="table"
          aria-rowcount={reportedRowCount}
          style={{ width: tableWidth }}
        >
          <div className="dbx-data-table__header" role="rowgroup">
            {table.getHeaderGroups().map((group) => (
              <div className="dbx-data-table__header-row" role="row" key={group.id}>
                {group.headers.map((header) => {
                  const column = header.column;
                  const sorted = column.getIsSorted();
                  const label = getColumnLabel(column);
                  const text = labelText(label, column.id);
                  const filter = headerFilters?.[column.id] ?? columnMeta(column).headerFilter;
                  return (
                    <div
                      className="dbx-data-table__header-cell"
                      data-column-id={column.id}
                      data-dragging={draggedColumnId === column.id || undefined}
                      data-drop-position={
                        columnDropTarget?.id === column.id ? columnDropTarget.position : undefined
                      }
                      key={header.id}
                      role="columnheader"
                      aria-sort={
                        sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : "none"
                      }
                      style={{ flexBasis: header.getSize(), width: header.getSize() }}
                    >
                      {header.isPlaceholder ? null : (
                        <div className="dbx-data-table__header-control">
                          {enableColumnReordering ? (
                            <button
                              type="button"
                              className="dbx-data-table__drag-handle"
                              aria-label={`Reorder ${text} column. Drag or use Left and Right Arrow keys.`}
                              title="Drag to reorder; use Left and Right Arrow keys"
                              onPointerDown={(event) => startColumnDrag(event, column.id)}
                              onKeyDown={(event) => {
                                if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
                                event.preventDefault();
                                moveVisibleColumn(column.id, event.key === "ArrowLeft" ? -1 : 1);
                              }}
                            >
                              <GripVerticalIcon aria-hidden="true" />
                            </button>
                          ) : null}
                          {column.getCanSort() ? (
                            <button
                              type="button"
                              className="dbx-data-table__sort"
                              onClick={column.getToggleSortingHandler()}
                            >
                              {flexRender(column.columnDef.header, header.getContext())}
                              {sorted === "asc" ? (
                                <ArrowUpIcon aria-hidden="true" />
                              ) : sorted === "desc" ? (
                                <ArrowDownIcon aria-hidden="true" />
                              ) : (
                                <ChevronsUpDownIcon
                                  aria-hidden="true"
                                  className="dbx-data-table__sort-idle"
                                />
                              )}
                            </button>
                          ) : (
                            <span className="dbx-data-table__header-label">
                              {flexRender(column.columnDef.header, header.getContext())}
                            </span>
                          )}
                          {filter ? (
                            <HeaderFilter column={column} filter={filter} label={label} />
                          ) : null}
                        </div>
                      )}
                      {enableColumnResizing && header.column.getCanResize() ? (
                        <button
                          type="button"
                          className={cn(
                            "dbx-data-table__resizer",
                            header.column.getIsResizing() && "dbx-data-table__resizer--active",
                          )}
                          aria-label={`Resize ${text}; double-click to reset width`}
                          title="Drag to resize; double-click to reset width"
                          onClick={(event) => event.stopPropagation()}
                          onDoubleClick={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            header.column.resetSize();
                          }}
                          onMouseDown={header.getResizeHandler()}
                          onTouchStart={header.getResizeHandler()}
                        />
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          <div className="dbx-data-table__body" role="rowgroup">
            {visibleRows.map((row) => renderRow(row))}
            {revealMore || autoLoadMore ? (
              <div className="dbx-data-table__sentinel" ref={loadMoreRef} aria-hidden="true" />
            ) : null}
            {rows.length === 0 && !(loadFailed && loadedRows.length === 0) ? (
              <div className="dbx-data-table__empty" role="status">
                {loading || loadingMore || autoLoadMore ? loadingContent : empty}
              </div>
            ) : null}
          </div>
        </div>
        {onLoadMore && (hasMore || usedLoadButton) ? (
          <div className="dbx-data-table__more">
            {loadFailed ? <span>Could not load more rows.</span> : null}
            <Button
              variant="ghost"
              size="sm"
              aria-disabled={!canLoadMore}
              onClick={() => {
                setUsedLoadButton(true);
                void loadMore();
              }}
            >
              {loadingMore
                ? "Loading more rows"
                : !hasMore
                  ? "All rows loaded"
                  : loadFailed
                    ? "Retry"
                    : "Load more rows"}
            </Button>
          </div>
        ) : null}
      </div>
    </section>
  );
}

export type {
  ColumnDef,
  ColumnFiltersState,
  ColumnOrderState,
  ColumnSizingState,
  OnChangeFn,
  SortingState,
  VisibilityState,
};
