import type { FileSystem } from "@dbx-tools/shared-fs";
import {
  browserRecordPath,
  browserStorageFileSystem,
  readBrowserRecord,
  updateBrowserRecord,
} from "@dbx-tools/ui/react";
import { z } from "zod";

/** Genie lists at most the newest 100 conversations, so older ids have no effect. */
const MAX_CONVERSATIONS = 200;

const StoredGenieConversationsSchema = z
  .object({
    version: z.literal(1).describe("Browser-held Genie conversation storage format version."),
    conversationIds: z
      .array(z.string().min(1))
      .describe("Genie conversations whose transcript this browser holds, oldest first."),
  })
  .strict()
  .describe("Genie conversations started by browser-history chats.");

/** Genie conversations that belong to browser-history chats, not the conversation list. */
export interface GenieConversationStore {
  list(): Promise<ReadonlySet<string>>;
  add(conversationId: string): Promise<void>;
  remove(conversationId: string): Promise<void>;
}

/** Build the browser storage key for one Genie space's browser-held conversations. */
export const genieConversationsStorageKey = (basePath: string, alias: string): string =>
  `dbx-mastra-genie-conversations:${basePath}:${alias}`;

/** Keep one Genie space's browser-held conversation ids in browser storage. */
export function browserGenieConversations(
  key: string,
  filesystem: FileSystem | undefined = browserStorageFileSystem("auto"),
): GenieConversationStore {
  const record = {
    filesystem,
    path: browserRecordPath(key),
    schema: StoredGenieConversationsSchema,
  };
  const update = async (change: (ids: string[]) => string[]): Promise<void> => {
    await updateBrowserRecord({
      ...record,
      update: (current) => {
        const conversationIds = change(current?.conversationIds ?? []).slice(-MAX_CONVERSATIONS);
        return conversationIds.length > 0 ? { version: 1 as const, conversationIds } : undefined;
      },
    });
  };
  return {
    list: async () => new Set((await readBrowserRecord(record))?.conversationIds),
    add: (id) => update((ids) => (ids.includes(id) ? ids : [...ids, id])),
    remove: (id) => update((ids) => ids.filter((candidate) => candidate !== id)),
  };
}
