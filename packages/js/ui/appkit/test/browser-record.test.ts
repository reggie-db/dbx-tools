import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MemoryFileSystem } from "@dbx-tools/shared-fs";
import { z } from "zod";
import {
  browserRecordPath,
  readBrowserRecord,
  updateBrowserRecord,
  writeBrowserRecord,
} from "../src/react/browser-record.ts";
import type { StorageLike } from "../src/react/storage.ts";

const schema = z.object({ version: z.literal(1), values: z.array(z.string()) }).strict();

function memoryStorage(): StorageLike & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
    removeItem: (key) => void values.delete(key),
  };
}

describe("browser records", () => {
  it("reads, validates, writes, and deletes filesystem records", async () => {
    const filesystem = new MemoryFileSystem();
    const path = browserRecordPath("example");
    assert.equal(
      await writeBrowserRecord({
        filesystem,
        path,
        schema,
        value: { version: 1, values: ["one"] },
      }),
      true,
    );
    assert.deepEqual(await readBrowserRecord({ filesystem, path, schema }), {
      version: 1,
      values: ["one"],
    });
    assert.equal(await writeBrowserRecord({ filesystem, path, schema, value: undefined }), true);
    assert.equal(await filesystem.exists(path), false);
  });

  it("applies overlapping updates in order and continues after a failed one", async () => {
    const filesystem = new MemoryFileSystem();
    const path = browserRecordPath("shared");
    const append = (value: string) =>
      updateBrowserRecord({
        filesystem,
        path,
        schema,
        update: (current) => ({ version: 1 as const, values: [...(current?.values ?? []), value] }),
      });
    const failed = updateBrowserRecord({
      filesystem,
      path,
      schema,
      update: () => {
        throw new Error("update failed");
      },
    });
    const updates = [append("one"), append("two")];
    assert.deepEqual(await readBrowserRecord({ filesystem, path, schema }), {
      version: 1,
      values: ["one", "two"],
    });
    await assert.rejects(failed, /update failed/);
    assert.deepEqual(await Promise.all(updates), [true, true]);
  });

  it("migrates valid legacy data only after a successful filesystem write", async () => {
    const filesystem = new MemoryFileSystem();
    const storage = memoryStorage();
    storage.setItem("legacy", JSON.stringify({ version: 1, values: ["old"] }));
    const path = browserRecordPath("legacy");
    assert.deepEqual(
      await readBrowserRecord({
        filesystem,
        path,
        schema,
        legacyKey: "legacy",
        legacyStorage: storage,
      }),
      { version: 1, values: ["old"] },
    );
    assert.equal(storage.getItem("legacy"), null);
    assert.equal(await filesystem.exists(path), true);
  });

  it("cleans malformed files and legacy values", async () => {
    const filesystem = new MemoryFileSystem();
    const storage = memoryStorage();
    const path = browserRecordPath("invalid");
    await filesystem.writeFile(path, "not-json");
    assert.equal(await readBrowserRecord({ filesystem, path, schema }), undefined);
    assert.equal(await filesystem.exists(path), false);
    storage.setItem("legacy", JSON.stringify({ version: 2 }));
    assert.equal(
      await readBrowserRecord({
        filesystem,
        path,
        schema,
        legacyKey: "legacy",
        legacyStorage: storage,
      }),
      undefined,
    );
    assert.equal(storage.getItem("legacy"), null);
  });

  it("retains valid legacy data when migration persistence fails", async () => {
    const storage = memoryStorage();
    storage.setItem("legacy", JSON.stringify({ version: 1, values: ["old"] }));
    const filesystem = new MemoryFileSystem({ readOnly: true });
    assert.deepEqual(
      await readBrowserRecord({
        filesystem,
        path: browserRecordPath("legacy"),
        schema,
        legacyKey: "legacy",
        legacyStorage: storage,
      }),
      { version: 1, values: ["old"] },
    );
    assert.notEqual(storage.getItem("legacy"), null);
  });

  it("degrades cleanly when browser storage is unavailable", async () => {
    assert.equal(
      await readBrowserRecord({
        filesystem: undefined,
        path: browserRecordPath("missing"),
        schema,
      }),
      undefined,
    );
    assert.equal(
      await writeBrowserRecord({
        filesystem: undefined,
        path: browserRecordPath("missing"),
        schema,
        value: { version: 1, values: ["one"] },
      }),
      false,
    );
  });
});
