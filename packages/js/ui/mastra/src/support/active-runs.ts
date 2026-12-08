import type { FileSystem } from "@dbx-tools/shared-fs";
import {
  browserStorage,
  browserStorageFileSystem,
  browserRecordPath,
  readBrowserRecord,
  writeBrowserRecord,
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
  return resourceScope ? `${prefix}:${encodeURIComponent(resourceScope)}` : prefix;
};

/** Read current non-stale background runs, deleting malformed storage. */
export async function readStoredActiveRuns(
  key: string,
  filesystem: FileSystem | undefined = browserStorageFileSystem("auto"),
  legacyStorage: StorageLike | undefined = browserStorage("local"),
  now = Date.now(),
): Promise<StoredActiveRun[]> {
  const parsed = await readBrowserRecord({
    filesystem,
    path: browserRecordPath(key),
    schema: StoredActiveRunFileSchema,
    legacyKey: key,
    legacyStorage,
  });
  if (!parsed) return [];
  const parsedRuns: StoredActiveRun[] = parsed.runs.map((run) => ({
    ...run,
    userMessage: run.userMessage as UIMessage,
  }));
  const runs = parsedRuns.filter((run) => now - run.startedAt <= ACTIVE_RUN_MAX_AGE_MS);
  if (runs.length !== parsed.runs.length) {
    await writeStoredActiveRuns(key, runs, filesystem);
  }
  return runs;
}

/** Add or replace one reload-recoverable background run. */
export async function storeActiveRun(
  key: string,
  run: StoredActiveRun,
  filesystem: FileSystem | undefined = browserStorageFileSystem("auto"),
  legacyStorage: StorageLike | undefined = browserStorage("local"),
): Promise<void> {
  const runs = (await readStoredActiveRuns(key, filesystem, legacyStorage)).filter(
    (candidate) => candidate.runId !== run.runId,
  );
  await writeStoredActiveRuns(key, [...runs, run], filesystem);
}

/** Remove one terminal or explicitly aborted background run. */
export async function removeStoredActiveRun(
  key: string,
  runId: string,
  filesystem: FileSystem | undefined = browserStorageFileSystem("auto"),
  legacyStorage: StorageLike | undefined = browserStorage("local"),
): Promise<void> {
  const runs = (await readStoredActiveRuns(key, filesystem, legacyStorage)).filter(
    (run) => run.runId !== runId,
  );
  await writeStoredActiveRuns(key, runs, filesystem);
}

async function writeStoredActiveRuns(
  key: string,
  runs: StoredActiveRun[],
  filesystem: FileSystem | undefined,
): Promise<void> {
  const record =
    runs.length > 0 ? StoredActiveRunFileSchema.safeParse({ version: 1, runs }) : undefined;
  if (record && !record.success) return;
  await writeBrowserRecord({
    filesystem,
    path: browserRecordPath(key),
    schema: StoredActiveRunFileSchema,
    value: record?.data,
  });
}
