import { isRecord } from "@dbx-tools/shared-core";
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

const DEFAULT_MAX_MESSAGES = 100;

/** Client-observed lifecycle timestamps stored with one browser-held message. */
const BrowserMessageTimestampsSchema = z
  .object({
    createdAt: z.iso.datetime().describe("ISO-8601 time when the message turn started."),
    completedAt: z.iso
      .datetime()
      .optional()
      .describe("ISO-8601 time when the assistant response completed."),
  })
  .passthrough()
  .describe("Browser-persisted message lifecycle timestamps.");

/** Client-observed lifecycle timestamps stored with one browser-held message. */
export type BrowserMessageTimestamps = z.infer<typeof BrowserMessageTimestampsSchema>;

const StoredBrowserMessageSchema = z
  .object({
    id: z.string().min(1).describe("AI SDK UI message identifier."),
    role: z.enum(["system", "user", "assistant"]).describe("AI SDK UI message author role."),
    metadata: z
      .unknown()
      .optional()
      .describe("Message lifecycle timestamps plus any transport-owned metadata."),
    parts: z.array(z.unknown()).describe("AI SDK UI message content parts."),
  })
  .passthrough()
  .describe("Browser-persisted AI SDK UI message.");

const StoredBrowserTranscriptSchema = z
  .object({
    version: z
      .union([z.literal(1), z.literal(2)])
      .describe("Browser transcript storage format version."),
    messages: z
      .array(StoredBrowserMessageSchema)
      .describe("Chronological AI SDK UI messages for one thread."),
  })
  .strict()
  .describe("Browser-persisted Mastra conversation transcript.");

/** Build the browser storage key for one resource-scoped Mastra thread. */
export function browserTranscriptStorageKey(
  basePath: string,
  agentId: string,
  threadId: string,
  resourceScope?: string,
): string {
  const prefix = `dbx-mastra-transcript:${basePath}:${agentId}:${encodeURIComponent(threadId)}`;
  return resourceScope ? `${prefix}:${encodeURIComponent(resourceScope)}` : prefix;
}

/** Restore a browser transcript, removing malformed data without failing the chat. */
export async function readStoredBrowserTranscript(
  key: string,
  filesystem: FileSystem | undefined = browserStorageFileSystem("auto"),
  legacyStorage: StorageLike | undefined = browserStorage("local"),
): Promise<UIMessage[]> {
  const parsed = await readBrowserRecord({
    filesystem,
    path: browserRecordPath(key),
    schema: StoredBrowserTranscriptSchema,
    legacyKey: key,
    legacyStorage,
  });
  return (parsed?.messages ?? []) as UIMessage[];
}

/** Read validated lifecycle timestamps from one UI message. */
export function readBrowserMessageTimestamps(
  message: Pick<UIMessage, "metadata">,
): BrowserMessageTimestamps | undefined {
  const parsed = BrowserMessageTimestampsSchema.safeParse(message.metadata);
  return parsed.success ? parsed.data : undefined;
}

/** Add lifecycle timestamps without discarding transport-owned message metadata. */
export function withBrowserMessageTimestamps(
  message: UIMessage,
  timestamps: BrowserMessageTimestamps,
): UIMessage {
  const existing = isRecord(message.metadata) ? message.metadata : {};
  const current = readBrowserMessageTimestamps(message);
  const next = BrowserMessageTimestampsSchema.parse({
    ...existing,
    ...timestamps,
    createdAt: current?.createdAt ?? timestamps.createdAt,
  });
  return { ...message, metadata: next };
}

/** Persist the newest browser-held messages for one thread on a best-effort basis. */
export async function storeBrowserTranscript(
  key: string,
  messages: readonly UIMessage[],
  maxMessages = DEFAULT_MAX_MESSAGES,
  filesystem: FileSystem | undefined = browserStorageFileSystem("auto"),
): Promise<void> {
  const limit = Number.isFinite(maxMessages)
    ? Math.max(1, Math.floor(maxMessages))
    : DEFAULT_MAX_MESSAGES;
  const record =
    messages.length > 0
      ? StoredBrowserTranscriptSchema.safeParse({
          version: 2,
          messages: messages.slice(-limit),
        })
      : undefined;
  if (record && !record.success) return;
  await writeBrowserRecord({
    filesystem,
    path: browserRecordPath(key),
    schema: StoredBrowserTranscriptSchema,
    value: record?.data,
  });
}
