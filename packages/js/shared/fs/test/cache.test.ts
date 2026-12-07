import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  cache,
  type CacheValue,
  type FileSystemCache,
  type FileSystemCacheReadOptions,
} from "../src/fs.ts";
import { MemoryFileSystem } from "../src/memory-fs.ts";

class TestCache implements FileSystemCache {
  readonly invalidations: string[] = [];
  readonly loads: string[] = [];
  readonly readPolicies: Array<FileSystemCacheReadOptions | undefined> = [];
  private readonly values = new Map<string, CacheValue>();

  constructor(private readonly asyncKeys = false) {}

  read<T extends CacheValue>(
    key: string,
    load: () => T | Promise<T>,
    options?: FileSystemCacheReadOptions,
  ): T | Promise<T> {
    this.readPolicies.push(options);
    if (this.values.has(key)) return this.values.get(key) as T;
    this.loads.push(key);
    const value = load();
    if (value instanceof Promise) {
      return value.then((resolved) => {
        this.values.set(key, resolved);
        return resolved;
      });
    }
    this.values.set(key, value);
    return value;
  }

  invalidate(key: string): void {
    this.invalidations.push(key);
    this.values.delete(key);
  }

  keys(): Iterable<string> | AsyncIterable<string> {
    if (this.asyncKeys) {
      const keys = [...this.values.keys()];
      return (async function* () {
        yield* keys;
      })();
    }
    return this.values.keys();
  }
}

describe("cache()", () => {
  it("passes a path-specific freshness policy to the cache owner", async () => {
    const source = new MemoryFileSystem({ root: "/cached" });
    await source.writeFile("skills/example/SKILL.md", "skill one");
    const storage = new TestCache();
    const filesystem = cache(source, storage, {
      operations: ["readFile"],
      readOptions: (_operation, path) =>
        path.includes("/skills/") ? { ttlMs: 300_000, refreshAfterWriteMs: 240_000 } : undefined,
    });

    await filesystem.readFile("skills/example/SKILL.md", { encoding: "utf8" });
    assert.deepEqual(storage.readPolicies, [{ ttlMs: 300_000, refreshAfterWriteMs: 240_000 }]);
  });

  it("caches exists, readdir, and stat by default", async () => {
    const source = new MemoryFileSystem({ root: "/cached" });
    await source.writeFile("note.txt", "one");
    const storage = new TestCache();
    const filesystem = cache(source, storage);

    assert.equal(await filesystem.exists("note.txt"), true);
    assert.equal(await filesystem.exists("note.txt"), true);
    assert.equal((await filesystem.stat("note.txt")).size, 3);
    assert.equal((await filesystem.stat("note.txt")).size, 3);
    assert.equal((await filesystem.readdir(".")).length, 1);
    assert.equal((await filesystem.readdir(".")).length, 1);

    assert.equal(storage.loads.length, 3);
    assert.ok(storage.loads.every((key) => /^[a-z0-9]+_\//.test(key)));
    assert.ok(storage.loads.some((key) => key.endsWith("_/cached/note.txt")));
  });

  it("invalidates cached paths after mutations", async () => {
    const source = new MemoryFileSystem({ root: "/cached" });
    await source.writeFile("note.txt", "one");
    const storage = new TestCache(true);
    const first = cache(source, storage);
    const second = cache(source, storage);

    assert.equal((await first.stat("note.txt")).size, 3);
    assert.equal((await first.stat("note.txt")).size, 3);
    await second.writeFile("note.txt", "updated");
    assert.equal((await first.stat("note.txt")).size, 7);

    assert.equal(storage.loads.length, 2);
    assert.equal(storage.invalidations.length, 1);
  });

  it("invalidates ancestors and descendants for directory mutations", async () => {
    const source = new MemoryFileSystem({ root: "/cached" });
    await source.writeFile("old/nested/note.txt", "one");
    await source.writeFile("unrelated.txt", "keep");
    const storage = new TestCache();
    const filesystem = cache(source, storage);

    await filesystem.readdir(".");
    await filesystem.readdir("old");
    await filesystem.stat("old/nested/note.txt");
    await filesystem.stat("unrelated.txt");
    await filesystem.rmdir("old", { recursive: true });

    assert.ok(storage.invalidations.some((key) => key.endsWith("_/cached")));
    assert.ok(storage.invalidations.some((key) => key.endsWith("_/cached/old")));
    assert.ok(storage.invalidations.some((key) => key.endsWith("_/cached/old/nested/note.txt")));
    const remainingKeys: string[] = [];
    for await (const key of storage.keys()) remainingKeys.push(key);
    assert.ok(remainingKeys.some((key) => key.endsWith("_/cached/unrelated.txt")));
  });

  it("invalidates both directory trees when a directory is moved", async () => {
    const source = new MemoryFileSystem({ root: "/cached" });
    await source.writeFile("old/nested/note.txt", "one");
    await source.mkdir("new");
    source.moveFile = async () => {};
    const storage = new TestCache();
    const filesystem = cache(source, storage);

    await filesystem.stat("old/nested/note.txt");
    await filesystem.stat("new");
    await filesystem.moveFile("old", "new");

    assert.ok(storage.invalidations.some((key) => key.endsWith("_/cached/old/nested/note.txt")));
    assert.ok(storage.invalidations.some((key) => key.endsWith("_/cached/new")));
  });

  it("caches additional reads only when configured and delegates concrete members", async () => {
    const source = new MemoryFileSystem({ root: "/cached" });
    await source.writeFile("note.txt", "one");
    const storage = new TestCache();
    const filesystem = cache(source, storage, {
      operations: ["readFile"],
    });

    assert.equal(await filesystem.readFile("note.txt", { encoding: "utf8" }), "one");
    assert.equal(await filesystem.readFile("note.txt", { encoding: "utf8" }), "one");
    assert.equal(storage.loads.length, 1);
    await filesystem.stat("note.txt");
    await filesystem.stat("note.txt");
    assert.equal(storage.loads.length, 1);

    filesystem.clear();
    assert.equal(await filesystem.exists("note.txt"), false);
  });

  it("filters cache reads by operation and normalized path", async () => {
    const source = new MemoryFileSystem({ root: "/cached" });
    await source.writeFile("skills/example/SKILL.md", "skill one");
    await source.writeFile("notes/note.txt", "note one");
    const storage = new TestCache();
    const filesystem = cache(source, storage, {
      operations: ["readFile", "stat"],
      filter: (operation, path) => operation === "readFile" && path.startsWith("/cached/skills/"),
    });

    assert.equal(
      await filesystem.readFile("skills/example/SKILL.md", { encoding: "utf8" }),
      "skill one",
    );
    await source.writeFile("skills/example/SKILL.md", "skill two");
    assert.equal(
      await filesystem.readFile("skills/example/SKILL.md", { encoding: "utf8" }),
      "skill one",
    );

    assert.equal(await filesystem.readFile("notes/note.txt", { encoding: "utf8" }), "note one");
    await source.writeFile("notes/note.txt", "note two");
    assert.equal(await filesystem.readFile("notes/note.txt", { encoding: "utf8" }), "note two");
    await filesystem.stat("skills/example/SKILL.md");
    await filesystem.stat("skills/example/SKILL.md");
    assert.equal(storage.loads.length, 1);
    assert.ok(storage.loads[0]?.endsWith("_/cached/skills/example/SKILL.md"));
  });
});
