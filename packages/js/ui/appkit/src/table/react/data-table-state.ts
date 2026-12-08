import type { FileSystem } from "@dbx-tools/shared-fs";
import type { ColumnOrderState } from "@tanstack/react-table";
import { z } from "zod";
import {
  browserRecordPath,
  readBrowserRecord,
  writeBrowserRecord,
} from "../../react/browser-record.ts";
import {
  browserStorage,
  browserStorageFileSystem,
  type BrowserStorageKind,
  type StorageLike,
} from "../../react/storage.ts";

/** Browser storage used for persisted table state. */
export type DataTableStorage = BrowserStorageKind;

/** Table state fields that can be persisted between visits. */
export type DataTablePersistedField = keyof DataTableStateSnapshot;

const columnFilterSchema = z
  .object({
    id: z.string().describe("Column identifier."),
    value: z.unknown().describe("Column-specific filter value retained from JSON storage."),
  })
  .refine((entry) => "value" in entry)
  .describe("One persisted column filter with a present value.");

const columnSortSchema = z
  .object({
    id: z.string().describe("Column identifier."),
    desc: z.boolean().describe("Whether to sort in descending order."),
  })
  .describe("One persisted column sort.");

/** Validated table persistence boundary; invalid individual entries are discarded. */
export const DataTableStateSnapshotSchema = z
  .object({
    columnFilters: z
      .array(columnFilterSchema.optional().catch(undefined))
      .transform((entries) => entries.filter((entry) => entry !== undefined))
      .describe("Saved column filters, excluding malformed entries."),
    columnOrder: z
      .array(z.string().optional().catch(undefined))
      .transform((entries) => entries.filter((entry) => entry !== undefined))
      .describe("Saved column identifiers in display order."),
    columnSizing: z
      .record(z.string(), z.number().positive().optional().catch(undefined))
      .transform((entries) =>
        Object.fromEntries<number>(
          Object.entries(entries).filter(
            (entry): entry is [string, number] => entry[1] !== undefined,
          ),
        ),
      )
      .describe("Positive finite widths indexed by column identifier."),
    columnVisibility: z
      .record(z.string(), z.boolean().optional().catch(undefined))
      .transform((entries) =>
        Object.fromEntries<boolean>(
          Object.entries(entries).filter(
            (entry): entry is [string, boolean] => entry[1] !== undefined,
          ),
        ),
      )
      .describe("Saved visibility indexed by column identifier."),
    sorting: z
      .array(columnSortSchema.optional().catch(undefined))
      .transform((entries) => entries.filter((entry) => entry !== undefined))
      .describe("Saved sort priority, excluding malformed entries."),
  })
  .describe("JSON-persisted table state; unknown snapshot and entry keys are discarded.");

/** Persisted table state inferred from its boundary schema. */
export type DataTableStateSnapshot = z.infer<typeof DataTableStateSnapshotSchema>;

const partialSnapshotSchema = DataTableStateSnapshotSchema.partial().extend({
  columnFilters: DataTableStateSnapshotSchema.shape.columnFilters.optional().catch(undefined),
  columnOrder: DataTableStateSnapshotSchema.shape.columnOrder.optional().catch(undefined),
  columnSizing: DataTableStateSnapshotSchema.shape.columnSizing.optional().catch(undefined),
  columnVisibility: DataTableStateSnapshotSchema.shape.columnVisibility.optional().catch(undefined),
  sorting: DataTableStateSnapshotSchema.shape.sorting.optional().catch(undefined),
});

/** Browser persistence configuration. Local storage and all fields are the defaults. */
export interface DataTablePersistence {
  /** Override the generated `dbx-tools.data-table.<id>.v1` key. */
  key?: string;
  /** Select local or tab-scoped session storage. */
  storage?: DataTableStorage;
  /** Limit which state fields are saved. */
  include?: readonly DataTablePersistedField[];
}

/** Default set of table fields saved between visits. */
export const defaultDataTablePersistedFields: readonly DataTablePersistedField[] =
  DataTableStateSnapshotSchema.keyof().options;

/** Read and validate a persisted table snapshot. */
export async function readDataTableState(
  filesystem: FileSystem | undefined,
  key: string,
  legacyStorage: StorageLike | undefined = browserStorage("local"),
): Promise<Partial<DataTableStateSnapshot>> {
  const snapshot = await readBrowserRecord({
    filesystem,
    path: browserRecordPath(key),
    schema: partialSnapshotSchema,
    legacyKey: key,
    legacyStorage,
  });
  if (!snapshot) return {};
  return Object.fromEntries(Object.entries(snapshot).filter((entry) => entry[1] !== undefined));
}

/** Keep saved column order for known columns and append newly introduced columns. */
export function mergeDataTableColumnOrder(
  saved: ColumnOrderState,
  available: ColumnOrderState,
): ColumnOrderState {
  const known = [...new Set(saved.filter((id) => available.includes(id)))];
  return [...known, ...available.filter((id) => !known.includes(id))];
}

/** Write selected table fields without breaking interaction when storage is unavailable. */
export async function writeDataTableState(
  filesystem: FileSystem | undefined,
  key: string,
  value: DataTableStateSnapshot,
  include: readonly DataTablePersistedField[],
): Promise<void> {
  await writeBrowserRecord({
    filesystem,
    path: browserRecordPath(key),
    schema: partialSnapshotSchema,
    value: Object.fromEntries(include.map((field) => [field, value[field]])),
  });
}

/** Remove one table snapshot without affecting live table state. */
export async function clearDataTableState(
  filesystem: FileSystem | undefined,
  key: string,
): Promise<void> {
  await writeBrowserRecord({
    filesystem,
    path: browserRecordPath(key),
    schema: partialSnapshotSchema,
    value: undefined,
  });
}

/** Resolve browser storage without throwing in SSR or privacy-restricted contexts. */
export const dataTableBrowserStorage = (kind: DataTableStorage): Storage | undefined =>
  browserStorage(kind);

/** Resolve the browser filesystem selected for table persistence. */
export const dataTableBrowserFileSystem = (kind: DataTableStorage): FileSystem | undefined =>
  browserStorageFileSystem(kind);
