import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, mock } from "node:test";

import { projectCache } from "../src/cache.ts";
import { createLoadingCache } from "../src/loading-cache.ts";

const options = {
  ttl: 900_000,
  refreshAfterWrite: 300_000,
  activeWindow: 600_000,
} as const;

describe("LoadingCache", () => {
  it("refreshes active values and stops after the cache goes idle", async () => {
    mock.timers.enable({ apis: ["Date", "setTimeout"] });
    const cache = createLoadingCache();
    try {
      let loads = 0;
      const load = () => `skill-${++loads}`;
      assert.equal(await cache.getOrSet("skill", load, options), "skill-1");

      mock.timers.tick(300_000);
      await immediate();
      assert.equal(loads, 2);

      mock.timers.tick(240_000);
      cache.touch();
      mock.timers.tick(60_000);
      await immediate();
      assert.equal(loads, 3);

      mock.timers.tick(300_000);
      await immediate();
      assert.equal(loads, 4);
      mock.timers.tick(300_000);
      await immediate();
      assert.equal(loads, 4);
    } finally {
      await cache.close();
      mock.timers.reset();
    }
  });

  it("starts refresh age after a slow initial load completes", async () => {
    mock.timers.enable({ apis: ["Date", "setTimeout"] });
    const cache = createLoadingCache();
    try {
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
      const initial = cache.getOrSet("skill", load, options);
      await immediate();
      mock.timers.tick(120_000);
      completeInitial("skill-1");
      assert.equal(await initial, "skill-1");

      mock.timers.tick(300_000);
      await immediate();
      assert.equal(loads, 2);
      mock.timers.tick(180_000);
      assert.equal(await cache.getOrSet("skill", load, options), "skill-2");
      assert.equal(loads, 2);
    } finally {
      await cache.close();
      mock.timers.reset();
    }
  });

  it("refreshes dependent values in insertion order", async () => {
    mock.timers.enable({ apis: ["Date", "setTimeout"] });
    const cache = createLoadingCache();
    try {
      let source = "old";
      const readInner = () => cache.getOrSet("filesystem", () => source, options);
      const readCatalog = () => cache.getOrSet("skill-paths", readInner, options);

      assert.equal(await readCatalog(), "old");
      source = "fresh";
      mock.timers.tick(300_000);
      await immediate();

      assert.equal(await readCatalog(), "fresh");
    } finally {
      await cache.close();
      mock.timers.reset();
    }
  });

  it("returns stale values immediately while a coherent refresh runs", async () => {
    mock.timers.enable({ apis: ["Date", "setTimeout"] });
    const cache = createLoadingCache();
    try {
      let refreshing = false;
      let completeRefresh!: (value: string) => void;
      const readInner = () =>
        cache.getOrSet(
          "filesystem",
          () =>
            refreshing
              ? new Promise<string>((resolve) => {
                  completeRefresh = resolve;
                })
              : "old",
          options,
        );
      const readCatalog = () => cache.getOrSet("skill-paths", readInner, options);

      assert.equal(await readCatalog(), "old");
      refreshing = true;
      mock.timers.tick(300_000);
      await immediate();

      assert.equal(
        await Promise.race([
          readCatalog(),
          new Promise<string>((resolve) => setImmediate(() => resolve("blocked"))),
        ]),
        "old",
      );

      completeRefresh("fresh");
      await immediate();
      assert.equal(await readCatalog(), "fresh");
    } finally {
      await cache.close();
      mock.timers.reset();
    }
  });

  it("keeps the previous generation when one scheduled loader fails", async () => {
    mock.timers.enable({ apis: ["Date", "setTimeout"] });
    const cache = createLoadingCache();
    try {
      let generation = 1;
      let failCatalog = false;
      const readInner = () =>
        cache.getOrSet("filesystem", () => `filesystem-${generation}`, options);
      const readCatalog = () =>
        cache.getOrSet(
          "skill-paths",
          async () => {
            if (failCatalog) throw new Error("offline");
            return `${await readInner()}:catalog-${generation}`;
          },
          options,
        );

      assert.equal(await readCatalog(), "filesystem-1:catalog-1");
      generation = 2;
      failCatalog = true;
      mock.timers.tick(300_000);
      await immediate();
      assert.equal(await readInner(), "filesystem-1");
      assert.equal(await readCatalog(), "filesystem-1:catalog-1");
    } finally {
      await cache.close();
      mock.timers.reset();
    }
  });

  it("invalidates both the active snapshot and the cached-on-error fallback", async () => {
    const cache = createLoadingCache();
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<string>();
    const settings = { ...options, returnCachedOnError: true, throwErrors: true };
    try {
      await cache.getOrSet("skill", () => "old", settings);
      await cache.getOrSet(
        "skill",
        () => {
          entered.resolve();
          return release.promise;
        },
        settings,
      );
      const refreshing = cache.refresh();
      await entered.promise;
      await cache.invalidate("skill");
      await assert.rejects(
        cache.getOrSet(
          "skill",
          async () => {
            throw new Error("reload failed");
          },
          settings,
        ),
        /reload failed/,
      );
      release.resolve("outdated");
      await refreshing;
      assert.equal(await cache.has("skill"), false);
    } finally {
      release.resolve("outdated");
      await cache.close();
    }
  });

  it("stops scheduled refreshes after invalidation or shutdown", async () => {
    mock.timers.enable({ apis: ["Date", "setTimeout"] });
    const cache = createLoadingCache();
    try {
      let loads = 0;
      const load = () => `skill-${++loads}`;
      await cache.getOrSet("skill", load, options);
      await cache.invalidate("skill");
      mock.timers.tick(300_000);
      await immediate();
      assert.equal(loads, 1);

      await cache.getOrSet("skill", load, options);
      await cache.close();
      mock.timers.tick(1_200_000);
      await immediate();
      assert.equal(loads, 2);
    } finally {
      await cache.close();
      mock.timers.reset();
    }
  });

  it("refreshes an idle value on the access that reads it", async () => {
    mock.timers.enable({ apis: ["Date", "setTimeout"] });
    const cache = createLoadingCache();
    try {
      let loads = 0;
      const load = () => `skill-${++loads}`;
      const longLived = { ...options, ttl: 86_400_000 };
      await cache.getOrSet("skill", load, longLived);
      mock.timers.tick(1_200_000);
      await immediate();
      assert.equal(loads, 1);

      assert.equal(await cache.getOrSet("skill", load, longLived), "skill-1");
      await immediate();
      assert.equal(await cache.getOrSet("skill", load, longLived), "skill-2");
      assert.equal(loads, 2);
    } finally {
      await cache.close();
      mock.timers.reset();
    }
  });

  it("restores a persisted value, then refreshes it with the previous value", async () => {
    const cacheDir = await mkdtemp(join(tmpdir(), "dbx-loading-cache-"));
    const stored = { cacheDir, projectName: "example", diskWriteDelayMs: 0 };
    const persisted = { ttl: 86_400_000, refreshAfterWrite: 300_000, activeWindow: 600_000 };
    const now = Date.now();
    const clock = mock.method(Date, "now", () => now);
    try {
      const first = createLoadingCache({ cache: projectCache("restart", stored) });
      await first.getOrSet("models", () => "saved", persisted);
      await first.close();

      clock.mock.mockImplementation(() => now + 600_000);
      const second = createLoadingCache({ cache: projectCache("restart", stored) });
      const previous: unknown[] = [];
      const load = (value?: string) => {
        previous.push(value);
        return "updated";
      };
      assert.equal(await second.getOrSet("models", load, persisted), "saved");
      await second.refresh();
      assert.equal(await second.getOrSet("models", load, persisted), "updated");
      assert.deepEqual(previous, ["saved"]);
      await second.close();
    } finally {
      clock.mock.restore();
      await rm(cacheDir, { recursive: true, force: true });
    }
  });

  it("coalesces explicit refreshes and publishes despite reads while the loader is pending", async () => {
    const cache = createLoadingCache();
    let release!: (value: string) => void;
    let signalStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      signalStarted = resolve;
    });
    const pending = new Promise<string>((resolve) => {
      release = resolve;
    });
    let refreshLoads = 0;
    const refresh = () => {
      refreshLoads += 1;
      signalStarted();
      return pending;
    };
    try {
      assert.equal(await cache.getOrSet("skill", () => "saved", options), "saved");
      assert.equal(await cache.getOrSet("skill", refresh, options), "saved");
      const first = cache.refresh();
      const second = cache.refresh();
      assert.equal(first, second);
      await started;
      assert.equal(await cache.getOrSet("skill", refresh, options), "saved");
      release("updated");
      await first;
      assert.equal(await cache.getOrSet("skill", refresh, options), "updated");
      assert.equal(refreshLoads, 1);
    } finally {
      release?.("updated");
      await cache.close();
    }
  });
});

function immediate(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}
