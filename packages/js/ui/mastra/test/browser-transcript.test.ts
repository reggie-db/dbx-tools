import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MemoryFileSystem } from "@dbx-tools/shared-fs";
import { MODEL_USAGE_PART_TYPE } from "@dbx-tools/shared-mastra";
import type { UIMessage } from "ai";
import {
  browserTranscriptStorageKey,
  readBrowserMessageTimestamps,
  readStoredBrowserTranscript,
  storeBrowserTranscript,
  withBrowserMessageTimestamps,
} from "../src/support/browser-transcript.ts";

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  };
}

describe("browser transcript persistence", () => {
  it("namespaces and restores a resource-scoped thread", async () => {
    const storage = memoryStorage();
    const filesystem = new MemoryFileSystem();
    const key = browserTranscriptStorageKey(
      "/api/mastra",
      "models",
      "thread/one",
      "reggie.pierce+test@databricks.com",
    );
    assert.equal(
      key,
      "dbx-mastra-transcript:/api/mastra:models:thread%2Fone:reggie.pierce%2Btest%40databricks.com",
    );
    const messages: UIMessage[] = [
      { id: "user", role: "user" as const, parts: [{ type: "text", text: "hello" }] },
      {
        id: "assistant",
        role: "assistant" as const,
        parts: [{ type: "text", text: "Hi" }],
      },
    ];
    await storeBrowserTranscript(key, messages, 100, filesystem);
    assert.deepEqual(await readStoredBrowserTranscript(key, filesystem, storage), messages);
  });

  it("keeps the newest bounded messages and clears an empty transcript", async () => {
    const storage = memoryStorage();
    const filesystem = new MemoryFileSystem();
    await storeBrowserTranscript(
      "thread",
      [
        { id: "one", role: "user", parts: [] },
        { id: "two", role: "assistant", parts: [] },
        { id: "three", role: "user", parts: [] },
      ],
      2,
      filesystem,
    );
    assert.deepEqual(
      (await readStoredBrowserTranscript("thread", filesystem, storage)).map(({ id }) => id),
      ["two", "three"],
    );
    await storeBrowserTranscript("thread", [], 2, filesystem);
    assert.deepEqual(await readStoredBrowserTranscript("thread", filesystem, storage), []);
  });

  it("stores message timestamps and persistent model usage with the conversation", async () => {
    const storage = memoryStorage();
    const filesystem = new MemoryFileSystem();
    const createdAt = "2026-10-31T14:00:00.000Z";
    const completedAt = "2026-10-31T14:00:01.250Z";
    const assistant = withBrowserMessageTimestamps(
      {
        id: "assistant",
        role: "assistant",
        parts: [
          { type: "text", text: "Done" },
          {
            type: MODEL_USAGE_PART_TYPE,
            data: {
              runId: "run-1",
              model: "databricks-gpt-test",
              selection: "explicit",
              usage: { inputTokens: 8, outputTokens: 2, totalTokens: 10 },
            },
          },
        ],
      },
      { createdAt, completedAt },
    );

    await storeBrowserTranscript("thread", [assistant], 100, filesystem);

    const restored = await readStoredBrowserTranscript("thread", filesystem, storage);
    assert.deepEqual(readBrowserMessageTimestamps(restored[0]!), { createdAt, completedAt });
    assert.deepEqual(restored[0]?.parts[1], assistant.parts[1]);
    assert.equal(storage.getItem("thread"), null);
  });

  it("keeps transport metadata while adding timestamps", () => {
    const message = withBrowserMessageTimestamps(
      {
        id: "assistant",
        role: "assistant",
        metadata: { traceId: "trace-1" },
        parts: [],
      },
      { createdAt: "2026-10-31T14:00:00.000Z" },
    );

    assert.deepEqual(message.metadata, {
      traceId: "trace-1",
      createdAt: "2026-10-31T14:00:00.000Z",
    });
  });

  it("drops malformed storage without throwing", async () => {
    const storage = memoryStorage();
    const filesystem = new MemoryFileSystem();
    storage.setItem("thread", "not-json");
    assert.deepEqual(await readStoredBrowserTranscript("thread", filesystem, storage), []);
    assert.equal(storage.getItem("thread"), null);
  });
});
