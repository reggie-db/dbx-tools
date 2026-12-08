import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MemoryFileSystem } from "@dbx-tools/shared-fs";
import type { ThreadSummary } from "../src/react/types.ts";
import {
  closeThreadTab,
  closeThreadTabsToSide,
  nextActiveThreadTab,
  readStoredThreadTabs,
  storeThreadTabs,
  syncThreadTabs,
  threadTabsStorageKey,
} from "../src/support/thread-tabs.ts";

const thread = (id: string): ThreadSummary => ({ id, title: id });

const memoryStorage = () => {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  };
};

describe("syncThreadTabs", () => {
  it("keeps history separate from explicitly open tabs", () => {
    const threads = [thread("a"), thread("b"), thread("c")];
    assert.deepEqual(syncThreadTabs([], threads, undefined), []);
  });

  it("keeps the active thread even when the server list has not caught up", () => {
    // A brand-new conversation is client-minted, so it only exists as the
    // selection until the first turn materializes it server-side.
    assert.deepEqual(syncThreadTabs([], [thread("a")], "new"), ["new"]);
  });

  it("drops tabs whose conversation was deleted", () => {
    assert.deepEqual(syncThreadTabs(["a", "b", "c"], [thread("a"), thread("c")], "a"), ["a", "c"]);
  });

  it("returns the same array when nothing changed", () => {
    const open = ["a", "b"];
    const threads = [thread("a"), thread("b")];
    assert.equal(syncThreadTabs(open, threads, "b"), open);
  });

  it("keeps the strip empty after every tab is explicitly closed", () => {
    assert.deepEqual(syncThreadTabs([], [thread("a"), thread("b")], undefined), []);
  });

  it("opens only the new active chat after the last tab is closed", () => {
    assert.deepEqual(syncThreadTabs([], [thread("a"), thread("b")], "new"), ["new"]);
  });
});

describe("thread tab persistence", () => {
  it("namespaces open tabs by mount, agent, and resource", () => {
    assert.equal(
      threadTabsStorageKey("/api/mastra", "support", "person@example.com"),
      "dbx-mastra-tabs:/api/mastra:support:person%40example.com",
    );
  });

  it("restores ordered open tabs separately from history", async () => {
    const storage = memoryStorage();
    const filesystem = new MemoryFileSystem();
    const key = threadTabsStorageKey("/api/mastra", "support");
    await storeThreadTabs(key, ["third", "first", "third"], filesystem);
    assert.deepEqual(await readStoredThreadTabs(key, filesystem, storage), ["third", "first"]);
    await storeThreadTabs(key, [], filesystem);
    assert.deepEqual(await readStoredThreadTabs(key, filesystem, storage), []);
  });

  it("drops malformed persisted tabs without throwing", async () => {
    const storage = memoryStorage();
    const filesystem = new MemoryFileSystem();
    storage.setItem("tabs", "not-json");
    assert.deepEqual(await readStoredThreadTabs("tabs", filesystem, storage), []);
    assert.equal(storage.getItem("tabs"), null);
  });
});

describe("closeThreadTab", () => {
  it("removes one tab and leaves the rest in order", () => {
    assert.deepEqual(closeThreadTab(["a", "b", "c"], "b"), ["a", "c"]);
  });

  it("ignores an unknown id", () => {
    assert.deepEqual(closeThreadTab(["a"], "zzz"), ["a"]);
  });
});

describe("closeThreadTabsToSide", () => {
  it("keeps the selected tab and closes only tabs to the chosen side", () => {
    const open = ["a", "b", "c", "d"];
    assert.deepEqual(closeThreadTabsToSide(open, "c", "left"), ["c", "d"]);
    assert.deepEqual(closeThreadTabsToSide(open, "b", "right"), ["a", "b"]);
  });

  it("leaves the strip unchanged when the tab is missing", () => {
    const open = ["a", "b"];
    assert.equal(closeThreadTabsToSide(open, "missing", "left"), open);
  });
});

describe("nextActiveThreadTab", () => {
  it("prefers the tab to the right", () => {
    assert.equal(nextActiveThreadTab(["a", "b", "c"], "b"), "c");
  });

  it("falls back to the tab on the left for the last tab", () => {
    assert.equal(nextActiveThreadTab(["a", "b"], "b"), "a");
  });

  it("has no successor for the only tab", () => {
    assert.equal(nextActiveThreadTab(["a"], "a"), undefined);
  });

  it("has no successor for an id that is not open", () => {
    assert.equal(nextActiveThreadTab(["a", "b"], "zzz"), undefined);
  });
});
