import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";

import { FilesCacheManager } from "../src/files-cache.ts";

const scope = {
  host: "https://workspace.example.com",
  workspaceId: "123",
};

describe("FilesCacheManager", () => {
  it("refreshes active skill reads and stops after the scope goes idle", async () => {
    mock.timers.enable({ apis: ["Date", "setTimeout"] });
    const manager = new FilesCacheManager();
    try {
      const cache = await manager.forScope({ ...scope, userKey: "one" });
      const options = {
        ttlMs: 900_000,
        refreshAfterWriteMs: 300_000,
        activeWindowMs: 600_000,
      };
      let loads = 0;
      const load = () => `skill-${++loads}`;
      assert.equal(await cache.read("skill", load, options), "skill-1");

      mock.timers.tick(300_000);
      await new Promise<void>((resolve) => setImmediate(resolve));
      assert.equal(loads, 2);

      mock.timers.tick(240_000);
      await manager.forScope({ ...scope, userKey: "one" });
      mock.timers.tick(60_000);
      await new Promise<void>((resolve) => setImmediate(resolve));
      assert.equal(loads, 3);

      mock.timers.tick(300_000);
      await new Promise<void>((resolve) => setImmediate(resolve));
      assert.equal(loads, 4);
      mock.timers.tick(300_000);
      await new Promise<void>((resolve) => setImmediate(resolve));
      assert.equal(loads, 4);
    } finally {
      await manager.close();
      mock.timers.reset();
    }
  });

  it("keeps a two minute initial skill read warm for use ten minutes later", async () => {
    mock.timers.enable({ apis: ["Date", "setTimeout"] });
    const manager = new FilesCacheManager();
    try {
      const cache = await manager.forScope({ ...scope, userKey: "one" });
      const options = {
        ttlMs: 900_000,
        refreshAfterWriteMs: 300_000,
        activeWindowMs: 600_000,
      };
      let completeInitial!: (value: string) => void;
      let loads = 0;
      const load = () => {
        loads += 1;
        return loads === 1
          ? new Promise<string>((resolve) => {
              completeInitial = resolve;
            })
          : `skill-${loads}`;
      };
      const initial = cache.read("skill", load, options);
      await new Promise<void>((resolve) => setImmediate(resolve));
      mock.timers.tick(120_000);
      completeInitial("skill-1");
      assert.equal(await initial, "skill-1");

      mock.timers.tick(300_000);
      await new Promise<void>((resolve) => setImmediate(resolve));
      assert.equal(loads, 2);
      mock.timers.tick(180_000);
      assert.equal(await cache.read("skill", load, options), "skill-2");
      assert.equal(loads, 2);
    } finally {
      await manager.close();
      mock.timers.reset();
    }
  });

  it("stops scheduled refreshes after invalidation or shutdown", async () => {
    mock.timers.enable({ apis: ["Date", "setTimeout"] });
    const manager = new FilesCacheManager();
    try {
      const cache = await manager.forScope({ ...scope, userKey: "one" });
      const options = {
        ttlMs: 900_000,
        refreshAfterWriteMs: 300_000,
        activeWindowMs: 600_000,
      };
      let loads = 0;
      const load = () => `skill-${++loads}`;
      await cache.read("skill", load, options);
      cache.invalidate("skill");
      await manager.flush();
      mock.timers.tick(300_000);
      await new Promise<void>((resolve) => setImmediate(resolve));
      assert.equal(loads, 1);

      await cache.read("skill", load, options);
      await manager.close();
      mock.timers.tick(1_200_000);
      await new Promise<void>((resolve) => setImmediate(resolve));
      assert.equal(loads, 2);
    } finally {
      await manager.close();
      mock.timers.reset();
    }
  });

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
});
