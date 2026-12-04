/**
 * Hash-gated document ingest for {@link SearchPlugin}. A document set is written
 * only when its content hash differs from the hash recorded by the last
 * successful ingest of the same index, so an unchanged restart issues no writes.
 *
 * The recorded hash lives in a small JSON file under a state directory. Lakebase
 * could hold it in a table, but the native Vector Search provider has no
 * metadata facility, so one local store serves both backends.
 *
 * @module
 */

import { createHash } from "node:crypto";
import { join } from "node:path";
import { readJsonFile, root, writeJsonFile } from "@dbx-tools/core";
import type { SearchDocument } from "@dbx-tools/shared-search";
import { z } from "zod";

/** Subdirectory of the project's `.tmp` folder that holds ingest state. */
export const INGEST_STATE_DIRECTORY = join(".tmp", "search-ingest");

/** Persisted record of the last successful ingest for one index. */
export const IngestStateSchema = z.object({
  hash: z.string().describe("SHA-256 of the canonical document set that was written."),
  count: z.number().int().describe("Number of documents in that set."),
  ingestedAt: z.string().describe("ISO-8601 time the write completed."),
});
/** Last successful ingest for one index, as validated by {@link IngestStateSchema}. */
export type IngestState = z.infer<typeof IngestStateSchema>;

/** Where ingest reads and records state; the default is a JSON file per index. */
export interface IngestStateStore {
  read(index: string): Promise<IngestState | undefined>;
  write(index: string, state: IngestState): Promise<void>;
}

/** Lifecycle of an ingest run as the search feature sees it. */
export type IngestStatus =
  | { state: "pending" }
  | { state: "ingesting"; count: number }
  | { state: "ready"; count: number; written: boolean }
  | { state: "failed"; error: string };

/**
 * Stable SHA-256 over a document set. Keys are sorted per document and the
 * documents are sorted by their canonical JSON, so reordering or re-keying
 * unchanged content does not change the hash.
 */
export function documentSetHash(documents: readonly SearchDocument[]): string {
  const canonical = documents.map((doc) => canonicalJson(doc)).sort();
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`);
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** The default store: one JSON file per index under the project's `.tmp` state directory. */
export function fileIngestStateStore(directory = defaultStateDirectory()): IngestStateStore {
  const pathFor = (index: string) =>
    join(directory, `${index.replace(/[^A-Za-z0-9_.-]/g, "_")}.json`);
  return {
    async read(index) {
      try {
        const parsed = IngestStateSchema.safeParse(await readJsonFile(pathFor(index)));
        return parsed.success ? parsed.data : undefined;
      } catch {
        return undefined;
      }
    },
    async write(index, state) {
      await writeJsonFile(pathFor(index), state, { createDirectory: true, atomic: true });
    },
  };
}

function defaultStateDirectory(): string {
  return join(root() ?? process.cwd(), INGEST_STATE_DIRECTORY);
}

/** Options for one hash-gated ingest run. */
export interface RunDocumentIngestOptions {
  index: string;
  documents: readonly SearchDocument[];
  /** Writes the documents to the backend; resolves when they are accepted. */
  write: (documents: SearchDocument[], signal?: AbortSignal) => Promise<unknown>;
  store: IngestStateStore;
  signal?: AbortSignal;
  /** Receives every status transition, for the plugin's readiness gate. */
  onStatus?: (status: IngestStatus) => void;
}

/**
 * Write `documents` unless the store already records the same content for
 * `index`. Returns whether a write happened. A failed write records nothing, so
 * the next boot retries it.
 */
export async function runDocumentIngest(options: RunDocumentIngestOptions): Promise<boolean> {
  const { index, documents, store, signal, onStatus } = options;
  const hash = documentSetHash(documents);
  const recorded = await store.read(index);
  if (recorded?.hash === hash) {
    onStatus?.({ state: "ready", count: documents.length, written: false });
    return false;
  }
  onStatus?.({ state: "ingesting", count: documents.length });
  signal?.throwIfAborted();
  await options.write([...documents], signal);
  await store.write(index, {
    hash,
    count: documents.length,
    ingestedAt: new Date().toISOString(),
  });
  onStatus?.({ state: "ready", count: documents.length, written: true });
  return true;
}

/** Thrown by search operations that depend on an ingest which has not succeeded yet. */
export class SearchNotReadyError extends Error {
  readonly status: IngestStatus;

  constructor(status: IngestStatus) {
    super(
      status.state === "failed"
        ? `search: document ingest failed: ${status.error}`
        : `search: document ingest has not finished (${status.state}); try again shortly`,
    );
    this.name = "SearchNotReadyError";
    this.status = status;
  }
}
