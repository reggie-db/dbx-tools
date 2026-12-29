import type { FileSystem } from "@dbx-tools/shared-fs";
import {
  browserStorage,
  browserStorageFileSystem,
  browserRecordPath,
  readBrowserRecord,
  writeBrowserRecord,
  type StorageLike,
} from "@dbx-tools/ui/react";
import { z } from "zod";
import type { ThreadSummary } from "../react/types.ts";

// Which conversations are open as tabs in the `top` thread placement, kept as
// pure functions so the tab strip's bookkeeping is testable without a DOM.
//
// A tab is an OPEN conversation, not the conversation itself: closing a tab
// only takes it off the strip (the thread stays in history and in the list the
// history menu shows), while deleting a thread removes it everywhere. The open
// set is persisted independently from history and reconciled against the live
// thread list so a reload restores actual tabs without resurrecting a deleted
// conversation.

const StoredThreadTabsSchema = z
  .object({
    version: z.literal(1).describe("Open conversation tab storage format version."),
    threadIds: z
      .array(z.string().min(1))
      .describe("Ordered ids of conversations explicitly open as tabs."),
  })
  .strict()
  .describe("Browser-persisted open Mastra conversation tabs.");

/** Build the browser storage key for one Mastra agent's open tabs. */
export function threadTabsStorageKey(
  basePath: string,
  agentId: string,
  resourceScope?: string,
): string {
  const prefix = `dbx-mastra-tabs:${basePath}:${agentId}`;
  return resourceScope ? `${prefix}:${encodeURIComponent(resourceScope)}` : prefix;
}

/** Read the ordered open tab ids, dropping malformed browser storage. */
export async function readStoredThreadTabs(
  key: string,
  filesystem: FileSystem | undefined = browserStorageFileSystem("auto"),
  legacyStorage: StorageLike | undefined = browserStorage("local"),
): Promise<string[]> {
  const parsed = await readBrowserRecord({
    filesystem,
    path: browserRecordPath(key),
    schema: StoredThreadTabsSchema,
    legacyKey: key,
    legacyStorage,
  });
  return [...new Set(parsed?.threadIds ?? [])];
}

/** Persist the ordered open tab ids independently from conversation history. */
export async function storeThreadTabs(
  key: string,
  threadIds: readonly string[],
  filesystem: FileSystem | undefined = browserStorageFileSystem("auto"),
): Promise<void> {
  const uniqueThreadIds = [...new Set(threadIds)];
  await writeBrowserRecord({
    filesystem,
    path: browserRecordPath(key),
    schema: StoredThreadTabsSchema,
    value: uniqueThreadIds.length > 0 ? { version: 1, threadIds: uniqueThreadIds } : undefined,
  });
}

/**
 * Reconcile the open tabs against the current thread list and selection:
 * drop tabs whose conversation no longer exists and always keep a tab for the
 * active thread (a brand-new one isn't in the server list yet, so it's kept on
 * the strength of being active alone). History entries never become tabs until
 * the user selects them.
 *
 * Returns `openIds` itself when nothing changed, so a caller can drive this
 * from an effect without looping on a fresh array every render.
 */
export function syncThreadTabs(
  openIds: string[],
  threads: ThreadSummary[] | undefined,
  activeThreadId?: string,
): string[] {
  // A failed list is unknown. Only a successful load can confirm a deletion.
  const known = threads && new Set(threads.map((thread) => thread.id));
  let next = known ? openIds.filter((id) => known.has(id) || id === activeThreadId) : openIds;
  if (activeThreadId && !next.includes(activeThreadId)) next = [...next, activeThreadId];
  const unchanged = next.length === openIds.length && next.every((id, i) => id === openIds[i]);
  return unchanged ? openIds : next;
}

/** Take a conversation off the strip, leaving the rest in order. */
export function closeThreadTab(openIds: string[], id: string): string[] {
  return openIds.filter((tab) => tab !== id);
}

/** Close the tabs on one side of `id`, keeping that tab and the opposite side. */
export function closeThreadTabsToSide(
  openIds: string[],
  id: string,
  side: "left" | "right",
): string[] {
  const index = openIds.indexOf(id);
  if (index === -1) return openIds;
  return side === "left" ? openIds.slice(index) : openIds.slice(0, index + 1);
}

/**
 * Which tab to activate after closing `id`: the one to its right, else its
 * left neighbour, else `undefined` when it was the only tab open (the caller
 * then starts a fresh conversation rather than leaving nothing selected).
 */
export function nextActiveThreadTab(openIds: string[], id: string): string | undefined {
  const index = openIds.indexOf(id);
  if (index === -1) return undefined;
  if (index + 1 < openIds.length) return openIds[index + 1];
  if (index > 0) return openIds[index - 1];
  return undefined;
}
