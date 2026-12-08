import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import { cacheKeys, flushCache, projectCache } from "@dbx-tools/cache";
import { FilesCacheManager } from "../src/files-cache.ts";

const scope = {
  host: "https://workspace.example.com",
  workspaceId: "123",
};

describe("FilesCacheManager", () => {
  it("isolates values by user and invalidates active users across one workspace", async () => {
    const manager = new FilesCacheManager({ invalidationBatchMs: 60_000 });
    const first = await manager.forScope({ ...scope, userKey: "one" });
    const second = await manager.forScope({ ...scope, userKey: "two" });
    let firstLoads = 0;
    let secondLoads = 0;

    assert.equal(
      await first.read("same-key", () => {
        firstLoads += 1;
        return "first";
      }),
      "first",
    );
    assert.equal(
      await second.read("same-key", () => {
        secondLoads += 1;
        return "second";
      }),
      "second",
    );
    first.invalidate("same-key");
    await manager.flush();

    assert.equal(
      await first.read("same-key", () => {
        firstLoads += 1;
        return "first-new";
      }),
      "first-new",
    );
    assert.equal(
      await second.read("same-key", () => {
        secondLoads += 1;
        return "second-new";
      }),
      "second-new",
    );
    assert.deepEqual({ firstLoads, secondLoads }, { firstLoads: 2, secondLoads: 2 });
    await manager.close();
  });

  it("serves repeated reads from the process-local memory cache", async () => {
    const manager = new FilesCacheManager();
    const cache = await manager.forScope({ ...scope, userKey: "one" });
    let loads = 0;

    await cache.read("key", () => {
      loads += 1;
      return "value";
    });
    await cache.read("key", () => {
      loads += 1;
      return "other";
    });
    await manager.flush();

    assert.equal(loads, 1);
    await manager.close();
  });

  it("retains filesystem sources by user and actual mounted paths", async () => {
    const manager = new FilesCacheManager();
    let loads = 0;
    const load = () => ({ instance: ++loads });
    const first = await manager.forFileSystem(
      { ...scope, userKey: "one" },
      { paths: ["/Workspace/.assistant", "/Workspace/Users/one"] },
      load,
    );
    const repeated = await manager.forFileSystem(
      { ...scope, userKey: "one" },
      { paths: ["/Workspace/.assistant/", "/Workspace/Users/one"] },
      load,
    );
    const otherPath = await manager.forFileSystem(
      { ...scope, userKey: "one" },
      { paths: ["/Workspace/.assistant"] },
      load,
    );
    const otherPolicy = await manager.forFileSystem(
      { ...scope, userKey: "one" },
      { paths: ["/Workspace/.assistant", "/Workspace/Users/one"], key: "policy-two" },
      load,
    );
    const otherUser = await manager.forFileSystem(
      { ...scope, userKey: "two" },
      { paths: ["/Workspace/.assistant", "/Workspace/Users/one"] },
      load,
    );

    assert.equal(first, repeated);
    assert.notEqual(first, otherPath);
    assert.notEqual(first, otherPolicy);
    assert.notEqual(first, otherUser);
    assert.equal(loads, 4);
    await manager.close();
  });

  it("restores opted-in filesystem values with portable types after restart", async () => {
    const cacheDir = await mkdtemp(join(tmpdir(), "dbx-tools-files-cache-"));
    const input = {
      string: "skill content",
      boolean: true,
      bytes: Uint8Array.from([0, 1, 2, 255]),
      entries: [
        { name: "SKILL.md", type: "file" as const, size: 42 },
        { name: "assets", type: "directory" as const },
      ],
      stat: {
        name: "SKILL.md",
        path: "example/SKILL.md",
        type: "file" as const,
        size: 42,
        createdAt: new Date("2026-12-01T12:00:00.000Z"),
        modifiedAt: new Date("2026-12-02T12:00:00.000Z"),
      },
    };
    try {
      const first = new FilesCacheManager({ persist: true, cacheDir });
      const firstCache = await first.forScope({ ...scope, userKey: "one" });
      for (const [key, value] of Object.entries(input)) {
        assert.deepEqual(
          await firstCache.read(key, () => value, { persist: true, ttlMs: 60_000 }),
          value,
        );
      }
      await first.close();

      const second = new FilesCacheManager({ persist: true, cacheDir });
      const secondCache = await second.forScope({ ...scope, userKey: "one" });
      let sourceLoads = 0;
      const restored = Object.fromEntries(
        await Promise.all(
          Object.keys(input).map(async (key) => [
            key,
            await secondCache.read(
              key,
              () => {
                sourceLoads += 1;
                throw new Error("source should not load");
              },
              { persist: true, ttlMs: 60_000 },
            ),
          ]),
        ),
      );

      assert.equal(sourceLoads, 0);
      assert.deepEqual(restored.string, input.string);
      assert.deepEqual(restored.boolean, input.boolean);
      assert.deepEqual(restored.bytes, input.bytes);
      assert.deepEqual(restored.entries, input.entries);
      assert.deepEqual(restored.stat, input.stat);
      assert.ok((restored.stat as typeof input.stat).createdAt instanceof Date);
      assert.ok((restored.stat as typeof input.stat).modifiedAt instanceof Date);
      await second.close();
    } finally {
      await rm(cacheDir, { recursive: true, force: true });
    }
  });

  it("hashes disk keys and isolates authorization scopes", async () => {
    const cacheDir = await mkdtemp(join(tmpdir(), "dbx-tools-files-scope-"));
    try {
      const first = new FilesCacheManager({ persist: true, cacheDir });
      const firstCache = await first.forScope({ ...scope, userKey: "raw-user@example.com" });
      await firstCache.read("/Workspace/private/SKILL.md", () => "first", {
        persist: true,
      });
      const disk = projectCache("appkit-files", { cacheDir });
      const keys = [...cacheKeys(disk)];
      assert.equal(keys.length, 1);
      assert.match(keys[0] ?? "", /^keyv:[a-f0-9]{64}$/);
      assert.doesNotMatch(keys[0] ?? "", /raw-user|Workspace|SKILL/);
      await first.close();

      const second = new FilesCacheManager({ persist: true, cacheDir });
      const secondCache = await second.forScope({ ...scope, userKey: "different-user" });
      let loads = 0;
      assert.equal(
        await secondCache.read(
          "/Workspace/private/SKILL.md",
          () => {
            loads += 1;
            return "second";
          },
          { persist: true },
        ),
        "second",
      );
      assert.equal(loads, 1);
      await second.close();
    } finally {
      await rm(cacheDir, { recursive: true, force: true });
    }
  });

  it("discards invalid and expired disk envelopes", async () => {
    const cacheDir = await mkdtemp(join(tmpdir(), "dbx-tools-files-invalid-"));
    try {
      for (const replacement of [
        { version: 999, expiresAt: Date.now() + 60_000, value: { type: "string", value: "bad" } },
        { version: 1, expiresAt: Date.now() - 1, value: { type: "string", value: "expired" } },
      ]) {
        const first = new FilesCacheManager({ persist: true, cacheDir });
        const cache = await first.forScope({ ...scope, userKey: "one" });
        await cache.read("skill", () => "fresh", { persist: true, ttlMs: 60_000 });
        const disk = projectCache("appkit-files", { cacheDir });
        const diskKey = [...cacheKeys(disk)][0];
        assert.ok(diskKey);
        await disk.set(diskKey, replacement, { ttl: 60_000 });
        await flushCache(disk);
        await first.close();

        const second = new FilesCacheManager({ persist: true, cacheDir });
        const secondCache = await second.forScope({ ...scope, userKey: "one" });
        let loads = 0;
        assert.equal(
          await secondCache.read(
            "skill",
            () => {
              loads += 1;
              return "reloaded";
            },
            { persist: true, ttlMs: 60_000 },
          ),
          "reloaded",
        );
        assert.equal(loads, 1);
        await second.close();
      }
    } finally {
      await rm(cacheDir, { recursive: true, force: true });
    }
  });

  it("removes exact disk entries during invalidation", async () => {
    const cacheDir = await mkdtemp(join(tmpdir(), "dbx-tools-files-invalidate-"));
    try {
      const first = new FilesCacheManager({ persist: true, cacheDir });
      const cache = await first.forScope({ ...scope, userKey: "one" });
      await cache.read("skill", () => "before", { persist: true });
      await cache.invalidate("skill");
      await first.flush();
      await first.close();

      const second = new FilesCacheManager({ persist: true, cacheDir });
      const secondCache = await second.forScope({ ...scope, userKey: "one" });
      let loads = 0;
      assert.equal(
        await secondCache.read(
          "skill",
          () => {
            loads += 1;
            return "after";
          },
          { persist: true },
        ),
        "after",
      );
      assert.equal(loads, 1);
      await second.close();
    } finally {
      await rm(cacheDir, { recursive: true, force: true });
    }
  });

  it("keeps default production caches memory-only", async () => {
    const cacheDir = await mkdtemp(join(tmpdir(), "dbx-tools-files-production-"));
    const previousNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      const first = new FilesCacheManager({ cacheDir });
      const cache = await first.forScope({ ...scope, userKey: "one" });
      await cache.read("skill", () => "memory", { persist: true });
      await first.close();

      const second = new FilesCacheManager({ cacheDir });
      const secondCache = await second.forScope({ ...scope, userKey: "one" });
      let loads = 0;
      assert.equal(
        await secondCache.read(
          "skill",
          () => {
            loads += 1;
            return "source";
          },
          { persist: true },
        ),
        "source",
      );
      assert.equal(loads, 1);
      await second.close();
    } finally {
      if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previousNodeEnv;
      await rm(cacheDir, { recursive: true, force: true });
    }
  });

  it("continues from memory when disk serialization fails", async () => {
    const cacheDir = await mkdtemp(join(tmpdir(), "dbx-tools-files-failure-"));
    const manager = new FilesCacheManager({ persist: true, cacheDir });
    const cache = await manager.forScope({ ...scope, userKey: "one" });
    const unserializable = [
      { name: "SKILL.md", type: "file" as const, metadata: { unsupported: 1n } },
    ];
    let loads = 0;
    assert.deepEqual(
      await cache.read(
        "skill",
        () => {
          loads += 1;
          return unserializable;
        },
        { persist: true },
      ),
      unserializable,
    );
    assert.deepEqual(
      await cache.read("skill", () => [{ name: "other", type: "file" }], { persist: true }),
      unserializable,
    );
    assert.equal(loads, 1);
    await manager.close();
    await rm(cacheDir, { recursive: true, force: true });
  });
});
