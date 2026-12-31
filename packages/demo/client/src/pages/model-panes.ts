import type { FileSystem } from "@dbx-tools/shared-fs";
import {
  browserRecordPath,
  browserStorage,
  browserStorageFileSystem,
  readBrowserRecord,
  writeBrowserRecord,
} from "@dbx-tools/ui/react";
import type { StorageLike } from "@dbx-tools/ui/react";
import { z } from "zod";

export const PaneDescriptorSchema = z
  .object({
    id: z.string().min(1).describe("Stable comparison-pane identifier."),
    threadId: z.string().min(1).describe("Stable browser-persisted chat thread identifier."),
    kind: z.enum(["mastra", "genie"]).describe("Comparison chat transport."),
    title: z.string().min(1).describe("Visible comparison-pane title."),
    initialModel: z.string().min(1).optional().describe("Initial Mastra model override."),
  })
  .strict()
  .describe("Browser-persisted Models demo chat pane.");

export type PaneDescriptor = z.infer<typeof PaneDescriptorSchema>;

const StoredPanesSchema = z
  .object({
    version: z.literal(1).describe("Models demo pane storage format version."),
    panes: z.array(PaneDescriptorSchema).describe("Ordered model comparison panes."),
  })
  .strict()
  .describe("Browser-persisted Models demo layout.");

export const PANES_STORAGE_KEY = "dbx-demo-model-panes";

export async function readStoredPanes(
  key: string | undefined,
  filesystem: FileSystem | undefined = browserStorageFileSystem("auto"),
  legacyStorage: StorageLike | undefined = browserStorage("local"),
): Promise<PaneDescriptor[] | undefined> {
  if (!key) return undefined;
  const record = await readBrowserRecord({
    filesystem,
    path: browserRecordPath(key),
    schema: StoredPanesSchema,
    legacyKey: key,
    legacyStorage,
  });
  return record?.panes;
}

export async function storePanes(
  key: string,
  panes: readonly PaneDescriptor[],
  filesystem: FileSystem | undefined = browserStorageFileSystem("auto"),
): Promise<void> {
  await writeBrowserRecord({
    filesystem,
    path: browserRecordPath(key),
    schema: StoredPanesSchema,
    value: { version: 1, panes: [...panes] },
  });
}
