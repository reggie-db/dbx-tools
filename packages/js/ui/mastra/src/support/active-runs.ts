import type { FileSystem } from "@dbx-tools/shared-fs";
import {
  browserStorage,
  browserStorageFileSystem,
  browserRecordPath,
  readBrowserRecord,
  scopedStorageKey,
  updateBrowserRecord,
  type StorageLike,
} from "@dbx-tools/ui/react";
import type { UIMessage } from "ai";
import { z } from "zod";

const ACTIVE_RUN_MAX_AGE_MS = 24 * 60 * 60 * 1_000;

const StoredActiveRunSchema = z
  .object({
    threadId: z.string().min(1).describe("Mastra thread receiving the background turn."),
    runId: z.string().min(1).describe("Mastra background run identifier."),
    assistantId: z.string().min(1).describe("Client assistant message identifier."),
    userMessage: z
      .object({
        id: z.string().min(1),
        role: z.literal("user"),
        parts: z.array(z.unknown()),
      })
      .passthrough()
      .describe("Submitted user message restored before stream replay."),
    startedAt: z.number().int().nonnegative().describe("Client epoch time when the run started."),
  })
  .strict()
  .describe("Reload-recoverable Mastra background run metadata.");

/** Reload-recoverable metadata for one active Mastra background run. */
export type StoredActiveRun = Omit<z.infer<typeof StoredActiveRunSchema>, "userMessage"> & {
  userMessage: UIMessage;
};

/** Limit recovery to the fixed thread owned by an embedded chat instance. */
export function activeRunsForThread(
  runs: readonly StoredActiveRun[],
  threadId?: string,
): StoredActiveRun[] {
  return threadId ? runs.filter((run) => run.threadId === threadId) : [...runs];
}

const StoredActiveRunFileSchema = z
  .object({
    version: z.literal(1).describe("Active run storage format version."),
    runs: z.array(StoredActiveRunSchema).describe("Background runs awaiting terminal completion."),
  })
  .strict()
  .describe("Browser-persisted Mastra background run registry.");

/** Build the browser storage key for one Mastra agent's active runs. */
export const activeRunStorageKey = (
  basePath: string,
  agentId: string,
  resourceScope?: string,
): string => {
  const prefix = `dbx-mastra-active-runs:${basePath}:${agentId}`;
  return scopedStorageKey(prefix, resourceScope);
};

/** Read current non-stale background runs, deleting malformed storage. */
export async function readStoredActiveRuns(
  key: string,
  filesystem: FileSystem | undefined = browserStorageFileSystem("auto"),
  legacyStorage: StorageLike | undefined = browserStorage("local"),
  now = Date.now(),
): Promise<StoredActiveRun[]> {
  const parsed = await readBrowserRecord(activeRunRecord(key, filesystem, legacyStorage));
  return currentRuns(parsed?.runs ?? [], now).map((run) => ({
    ...run,
    userMessage: run.userMessage as UIMessage,
  }));
}

/** Add or replace one reload-recoverable background run. */
export async function storeActiveRun(
  key: string,
  run: StoredActiveRun,
  filesystem: FileSystem | undefined = browserStorageFileSystem("auto"),
  legacyStorage: StorageLike | undefined = browserStorage("local"),
): Promise<void> {
  const added = StoredActiveRunSchema.safeParse(run);
  if (!added.success) return;
  await updateStoredActiveRuns(key, filesystem, legacyStorage, (runs) => [
    ...runs.filter((candidate) => candidate.runId !== run.runId),
    added.data,
  ]);
}

/** Remove one terminal or explicitly aborted background run. */
export async function removeStoredActiveRun(
  key: string,
  runId: string,
  filesystem: FileSystem | undefined = browserStorageFileSystem("auto"),
  legacyStorage: StorageLike | undefined = browserStorage("local"),
): Promise<void> {
  await updateStoredActiveRuns(key, filesystem, legacyStorage, (runs) =>
    runs.filter((run) => run.runId !== runId),
  );
}

type StoredRun = z.infer<typeof StoredActiveRunSchema>;

const currentRuns = (runs: readonly StoredRun[], now: number): StoredRun[] =>
  runs.filter((run) => now - run.startedAt <= ACTIVE_RUN_MAX_AGE_MS);

const activeRunRecord = (
  key: string,
  filesystem: FileSystem | undefined,
  legacyStorage: StorageLike | undefined,
) => ({
  filesystem,
  path: browserRecordPath(key),
  schema: StoredActiveRunFileSchema,
  legacyKey: key,
  legacyStorage,
});

// Chats for the same agent share one record, so changes must not overwrite each other.
async function updateStoredActiveRuns(
  key: string,
  filesystem: FileSystem | undefined,
  legacyStorage: StorageLike | undefined,
  change: (runs: StoredRun[]) => StoredRun[],
): Promise<void> {
  await updateBrowserRecord({
    ...activeRunRecord(key, filesystem, legacyStorage),
    update: (current) => {
      const runs = change(currentRuns(current?.runs ?? [], Date.now()));
      return runs.length > 0 ? { version: 1 as const, runs } : undefined;
    },
  });
}
