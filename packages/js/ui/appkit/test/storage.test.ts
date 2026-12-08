import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import {
  browserStorage,
  browserStorageFileSystem,
  readStoredItem,
  removeStoredItem,
  writeStoredItem,
  type StorageLike,
} from "../src/react/storage.ts";

class MemoryStorage implements Storage {
  readonly values = new Map<string, string>();

  get length(): number {
    return this.values.size;
  }

  clear(): void {
    this.values.clear();
  }

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.values.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

const memoryStorage = (): StorageLike => {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
    removeItem: (key) => void values.delete(key),
  };
};

describe("browser storage helpers", () => {
  it("selects local, session, and local-first automatic storage", async () => {
    const local = new MemoryStorage();
    const session = new MemoryStorage();
    const host = { localStorage: local, sessionStorage: session };
    assert.equal(browserStorage("local", host), local);
    assert.equal(browserStorage("session", host), session);
    assert.equal(browserStorage("auto", host), local);
    const filesystem = browserStorageFileSystem("auto", host);
    await filesystem?.writeFile("selected.txt", "local");
    assert.equal(local.length > 0, true);
    assert.equal(session.length, 0);
  });

  it("falls back to session storage and remains unavailable without a browser", () => {
    const session = new MemoryStorage();
    const blockedLocal = new MemoryStorage();
    Object.defineProperty(blockedLocal, "length", {
      get: () => {
        throw new Error("blocked");
      },
    });
    assert.equal(
      browserStorage("auto", { localStorage: blockedLocal, sessionStorage: session }),
      session,
    );
    assert.equal(browserStorage("auto", undefined), undefined);
  });

  it("falls back without rereading a denied local storage getter", async () => {
    const session = new MemoryStorage();
    let localReads = 0;
    const host = {
      get localStorage(): Storage {
        localReads += 1;
        throw Object.assign(new Error("denied"), { name: "SecurityError" });
      },
      sessionStorage: session,
    };
    const filesystem = browserStorageFileSystem("auto", host);
    await filesystem?.writeFile("selected.txt", "session");
    assert.equal(localReads, 1);
    assert.equal(session.length > 0, true);
  });

  it("reads, writes, and removes values", () => {
    const storage = memoryStorage();
    assert.equal(readStoredItem("key", storage), undefined);
    assert.equal(writeStoredItem("key", "value", storage), true);
    assert.equal(readStoredItem("key", storage), "value");
    assert.equal(removeStoredItem("key", storage), true);
    assert.equal(readStoredItem("key", storage), undefined);
  });

  it("contains storage failures", () => {
    const storage: StorageLike = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("full");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    };
    assert.equal(readStoredItem("key", storage), undefined);
    assert.equal(writeStoredItem("key", "value", storage), false);
    assert.equal(removeStoredItem("key", storage), false);
  });
});
