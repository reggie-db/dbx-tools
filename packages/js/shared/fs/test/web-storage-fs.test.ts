import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FileSystemError } from "../src/base-fs.ts";
import { WebStorageFileSystem, type WebStorageLike } from "../src/web-storage-fs.ts";

class MemoryWebStorage implements WebStorageLike {
  readonly values = new Map<string, string>();
  failRead: Error | undefined;
  failWrite: Error | undefined;

  get length(): number {
    return this.values.size;
  }

  key(index: number): string | null {
    return [...this.values.keys()][index] ?? null;
  }

  getItem(key: string): string | null {
    if (this.failRead) throw this.failRead;
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    if (this.failWrite) throw this.failWrite;
    this.values.set(key, value);
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }
}

describe("WebStorageFileSystem", () => {
  it("round trips text, binary files, empty directories, and timestamps", async () => {
    const storage = new MemoryWebStorage();
    const first = new WebStorageFileSystem({ storage, namespace: "tests" });
    await first.writeFile("notes/hello.txt", "hello");
    await first.writeFile("data.bin", new Uint8Array([0, 1, 127, 255]));
    await first.mkdir("empty");

    const second = new WebStorageFileSystem({ storage, namespace: "tests" });
    assert.equal(await second.readFile("notes/hello.txt", { encoding: "utf8" }), "hello");
    assert.deepEqual(await second.readFile("data.bin"), new Uint8Array([0, 1, 127, 255]));
    assert.deepEqual(await second.readdir("/"), [
      { name: "data.bin", type: "file", size: 4 },
      { name: "empty", type: "directory" },
      { name: "notes", type: "directory" },
    ]);
    assert.equal((await second.stat("notes/hello.txt")).createdAt instanceof Date, true);
  });

  it("isolates namespaces and leaves unrelated keys unchanged", async () => {
    const storage = new MemoryWebStorage();
    storage.setItem("unrelated", "keep");
    const first = new WebStorageFileSystem({ storage, namespace: "first" });
    const second = new WebStorageFileSystem({ storage, namespace: "second" });
    await first.writeFile("value.txt", "first");
    assert.equal(await second.exists("value.txt"), false);
    await first.deleteFile("value.txt");
    assert.equal(storage.getItem("unrelated"), "keep");
  });

  it("observes writes and removals from another instance", async () => {
    const storage = new MemoryWebStorage();
    const first = new WebStorageFileSystem({ storage, namespace: "shared" });
    const second = new WebStorageFileSystem({ storage, namespace: "shared" });
    await first.writeFile("shared.txt", "now");
    assert.equal(await second.readFile("shared.txt", { encoding: "utf8" }), "now");
    await first.deleteFile("shared.txt");
    assert.equal(await second.exists("shared.txt"), false);
  });

  it("normalizes malformed records and quota failures", async () => {
    const storage = new MemoryWebStorage();
    const filesystem = new WebStorageFileSystem({ storage, namespace: "errors" });
    await filesystem.init();
    const entryKey = [...storage.values.keys()].find((key) => key.includes("%2Fbrowser"));
    assert.ok(entryKey);
    storage.setItem(entryKey, "not-json");
    await assert.rejects(
      () => filesystem.stat("/"),
      (error: unknown) => error instanceof FileSystemError && error.code === "IO_ERROR",
    );

    const quota = new Error("full");
    quota.name = "QuotaExceededError";
    const writable = new MemoryWebStorage();
    const quotaFilesystem = new WebStorageFileSystem({ storage: writable, namespace: "quota" });
    await quotaFilesystem.writeFile("value.txt", "old");
    writable.failWrite = quota;
    await assert.rejects(
      () => quotaFilesystem.writeFile("value.txt", "new"),
      (error: unknown) => error instanceof FileSystemError && error.code === "IO_ERROR",
    );
    writable.failWrite = undefined;
    assert.equal(await quotaFilesystem.readFile("value.txt", { encoding: "utf8" }), "old");
  });

  it("normalizes denied storage reads", async () => {
    const storage = new MemoryWebStorage();
    const denied = new Error("denied");
    denied.name = "SecurityError";
    storage.failRead = denied;
    const filesystem = new WebStorageFileSystem({ storage, namespace: "denied" });
    await assert.rejects(
      () => filesystem.stat("/"),
      (error: unknown) => error instanceof FileSystemError && error.code === "PERMISSION_DENIED",
    );
  });

  it("requires only injected storage and no browser globals", async () => {
    const filesystem = new WebStorageFileSystem({
      storage: new MemoryWebStorage(),
      namespace: "injected",
    });
    await filesystem.writeFile("ssr.txt", "ready");
    assert.equal(await filesystem.readFile("ssr.txt", { encoding: "utf8" }), "ready");
  });
});
