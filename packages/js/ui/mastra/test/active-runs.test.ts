import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MemoryFileSystem } from "@dbx-tools/shared-fs";
import {
  activeRunsForThread,
  activeRunStorageKey,
  readStoredActiveRuns,
  removeStoredActiveRun,
  storeActiveRun,
} from "../src/support/active-runs.ts";

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  };
}

describe("active background run persistence", () => {
  it("isolates embedded chat recovery to its requested thread", () => {
    const runs = [
      {
        threadId: "one",
        runId: "run-one",
        assistantId: "assistant-one",
        userMessage: { id: "user-one", role: "user" as const, parts: [] },
        startedAt: 1_000,
      },
      {
        threadId: "two",
        runId: "run-two",
        assistantId: "assistant-two",
        userMessage: { id: "user-two", role: "user" as const, parts: [] },
        startedAt: 1_000,
      },
    ];

    assert.deepEqual(
      activeRunsForThread(runs, "two").map((run) => run.runId),
      ["run-two"],
    );
    assert.deepEqual(
      activeRunsForThread(runs).map((run) => run.runId),
      ["run-one", "run-two"],
    );
  });

  it("namespaces, restores, and clears reload recovery metadata", async () => {
    const storage = memoryStorage();
    const filesystem = new MemoryFileSystem();
    const key = activeRunStorageKey("/api/mastra", "support");
    assert.equal(key, "dbx-mastra-active-runs:/api/mastra:support");
    assert.equal(
      activeRunStorageKey("/api/mastra", "support", "reggie.pierce+test@databricks.com"),
      "dbx-mastra-active-runs:/api/mastra:support:reggie.pierce%2Btest%40databricks.com",
    );
    await storeActiveRun(
      key,
      {
        threadId: "thread",
        runId: "run",
        assistantId: "assistant",
        userMessage: { id: "user", role: "user", parts: [{ type: "text", text: "hello" }] },
        startedAt: 1_000,
      },
      filesystem,
      storage,
    );
    assert.deepEqual(
      (await readStoredActiveRuns(key, filesystem, storage, 2_000)).map((run) => run.runId),
      ["run"],
    );
    await removeStoredActiveRun(key, "run", filesystem, storage);
    assert.deepEqual(await readStoredActiveRuns(key, filesystem, storage, 2_000), []);
  });

  it("keeps every run when several chats start and finish together", async () => {
    const storage = memoryStorage();
    const filesystem = new MemoryFileSystem();
    const key = "panes";
    const run = (runId: string) => ({
      threadId: `thread-${runId}`,
      runId,
      assistantId: `assistant-${runId}`,
      userMessage: { id: `user-${runId}`, role: "user" as const, parts: [] },
      startedAt: 1_000,
    });
    const stored = async () =>
      (await readStoredActiveRuns(key, filesystem, storage, 2_000)).map(({ runId }) => runId);
    const now = Date.now();
    await Promise.all(
      ["a", "b", "c"].map((id) =>
        storeActiveRun(key, { ...run(id), startedAt: now }, filesystem, storage),
      ),
    );
    assert.deepEqual(await stored(), ["a", "b", "c"]);
    await Promise.all(["a", "c"].map((id) => removeStoredActiveRun(key, id, filesystem, storage)));
    assert.deepEqual(await stored(), ["b"]);
  });

  it("drops stale or malformed recovery metadata without throwing", async () => {
    const storage = memoryStorage();
    const filesystem = new MemoryFileSystem();
    const key = "runs";
    storage.setItem(key, "not-json");
    assert.deepEqual(await readStoredActiveRuns(key, filesystem, storage), []);
    await storeActiveRun(
      key,
      {
        threadId: "thread",
        runId: "stale",
        assistantId: "assistant",
        userMessage: { id: "user", role: "user", parts: [] },
        startedAt: 0,
      },
      filesystem,
      storage,
    );
    assert.deepEqual(
      await readStoredActiveRuns(key, filesystem, storage, 24 * 60 * 60 * 1_000 + 1),
      [],
    );
  });
});
