import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import {
  readStoredItem,
  removeStoredItem,
  writeStoredItem,
  type StorageLike,
} from "../src/react/storage.ts";

const memoryStorage = (): StorageLike => {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
    removeItem: (key) => void values.delete(key),
  };
};

describe("browser storage helpers", () => {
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
