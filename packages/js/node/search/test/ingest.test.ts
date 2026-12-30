import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SearchDocument } from "@dbx-tools/shared-search";
import {
  documentSetHash,
  runDocumentIngest,
  SearchNotReadyError,
  type IngestState,
  type IngestStateStore,
  type IngestStatus,
} from "../src/ingest.ts";
import { SearchPlugin } from "../src/plugin.ts";

const DOCS: SearchDocument[] = [
  { id: "1", title: "One", text: "first document" },
  { id: "2", title: "Two", text: "second document" },
];

function memoryStore(initial?: IngestState): IngestStateStore & { state?: IngestState } {
  const store: IngestStateStore & { state?: IngestState } = {
    state: initial,
    async read() {
      return store.state;
    },
    async write(_index, state) {
      store.state = state;
    },
  };
  return store;
}

describe("documentSetHash", () => {
  it("ignores key order and document order", () => {
    const reordered = [
      { text: "second document", title: "Two", id: "2" },
      { id: "1", text: "first document", title: "One" },
    ] as SearchDocument[];
    assert.equal(documentSetHash(DOCS), documentSetHash(reordered));
  });

  it("changes when any document's content changes", () => {
    const edited = [DOCS[0]!, { ...DOCS[1]!, text: "edited" }];
    assert.notEqual(documentSetHash(DOCS), documentSetHash(edited));
    assert.notEqual(documentSetHash(DOCS), documentSetHash(DOCS.slice(0, 1)));
  });
});

describe("runDocumentIngest", () => {
  it("writes once, then skips an unchanged document set on the next run", async () => {
    const store = memoryStore();
    const writes: number[] = [];
    const write = async (documents: SearchDocument[]) => {
      writes.push(documents.length);
      return { index: "docs", count: documents.length };
    };
    const statuses: IngestStatus[] = [];
    const onStatus = (status: IngestStatus) => statuses.push(status);

    assert.equal(
      await runDocumentIngest({ index: "docs", documents: DOCS, store, write, onStatus }),
      true,
    );
    assert.equal(
      await runDocumentIngest({ index: "docs", documents: DOCS, store, write, onStatus }),
      false,
    );

    assert.deepEqual(writes, [2]);
    assert.equal(store.state?.hash, documentSetHash(DOCS));
    assert.deepEqual(statuses.at(-1), { state: "ready", count: 2, written: false });
    assert.equal(statuses[0]?.state, "ingesting");
  });

  it("records nothing when the write fails, so the next boot retries", async () => {
    const store = memoryStore();
    await assert.rejects(
      runDocumentIngest({
        index: "docs",
        documents: DOCS,
        store,
        write: async () => {
          throw new Error("endpoint unavailable");
        },
      }),
      /endpoint unavailable/,
    );
    assert.equal(store.state, undefined);
  });

  it("rewrites when the recorded hash belongs to different content", async () => {
    const store = memoryStore({ hash: "stale", count: 1, ingestedAt: "2026-01-01T00:00:00.000Z" });
    let writes = 0;
    const wrote = await runDocumentIngest({
      index: "docs",
      documents: DOCS,
      store,
      write: async () => {
        writes += 1;
        return undefined;
      },
    });
    assert.equal(wrote, true);
    assert.equal(writes, 1);
  });
});

describe("search readiness while ingest is pending", () => {
  it("rejects search tool calls with a not-ready error until ingest succeeds", async () => {
    const instance = new SearchPlugin({
      indexes: [{ name: "main.docs.idx", alias: "docs" }],
      ingest: { documents: DOCS },
    });
    Object.assign(instance, {
      resolveProviderBackend: () => ({
        supportsLifecycle: false,
        requiresUserContext: false,
        search: async (index: string, query: string) => ({ index, query, hits: [], count: 0 }),
      }),
    });
    await assert.rejects(
      instance.executeAgentTool("search", { query: "document" }),
      (error: unknown) => error instanceof SearchNotReadyError && error.status.state === "pending",
    );
  });

  it("starts the ingest once AppKit setup completes", async () => {
    const hooks = new Map<string, () => void>();
    const written = Promise.withResolvers<SearchDocument[]>();
    const instance = new SearchPlugin({
      index: "main.docs.lifecycle",
      ingest: { documents: DOCS },
    });
    Object.assign(instance, {
      context: { onLifecycle: (event: string, fn: () => void) => hooks.set(event, fn) },
      resolveProviderBackend: () => ({
        supportsLifecycle: false,
        requiresUserContext: false,
        search: async (index: string, query: string) => ({ index, query, hits: [], count: 0 }),
        addDocuments: async (_index: string, documents: SearchDocument[]) => {
          written.resolve(documents);
          // A failed write records no state file.
          throw new Error("write refused");
        },
      }),
    });
    await instance.setup();
    // AppKit emits only these two events, so the ingest must hang off one of them.
    assert.deepEqual([...hooks.keys()], ["setup:complete"]);
    hooks.get("setup:complete")!();
    assert.deepEqual(await written.promise, DOCS);
  });

  it("explains a failed ingest instead of returning empty results", () => {
    const error = new SearchNotReadyError({ state: "failed", error: "boom" });
    assert.match(error.message, /ingest failed: boom/);
  });
});
