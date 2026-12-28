# @dbx-tools/cache

Cache Node.js and Bun values in bounded memory with optional project-scoped
disk or Keyv-compatible persistence. Foreground writes don't wait for
persistence, and shutdown can drain tracked writes.

## Cache project data

```ts
import { closeCache, getOrSet, projectCache } from "@dbx-tools/cache";

const cache = projectCache("models", { ttl: "5m" });
const models = await getOrSet(cache, "catalog", loadModels, {
  returnCachedOnError: true,
});

await closeCache(cache);
```

`projectCache` reuses the same named cache within the process. Call `closeCache`
during application shutdown to flush pending disk writes.

## Refresh hot values without blocking

Set `refreshAfterWrite` when callers should keep receiving the current value
while one asynchronous reload updates it. The duration can depend on the cached
value:

```ts
const enabled = await getOrSet(cache, "smart-router", probeSmartRouter, {
  ttl: "2h",
  refreshAfterWrite: (value) => (value ? "5m" : "30s"),
});
```

The first miss blocks for the loader. After `refreshAfterWrite`, the next access
returns the cached value immediately and starts one coalesced background refresh.
Unused entries are not refreshed, and `ttl` remains the hard expiration. A
failed background refresh keeps the previous value. `closeCache()` waits for
active refreshes before disconnecting persistence.

## Keep active values refreshed coherently

Use `createLoadingCache` when loaders should continue refreshing while the cache remains active,
including when a framework retains the loaded object and stops asking for its source keys:

```ts
import { createLoadingCache } from "@dbx-tools/cache";

const cache = createLoadingCache({ ttl: "1h" });
const catalog = await cache.getOrSet("catalog", loadCatalog, {
  refreshAfterWrite: "5m",
  activeWindow: "10m",
});
```

Reads keep returning the current generation while a refresh runs. Registered loaders refresh in
insertion order, so a later loader can read a newly staged dependency from the same loading cache.
The cache publishes the staged generation only after every loader succeeds; a failed refresh keeps
the previous generation. Call `touch()` when activity occurs outside `getOrSet`, `invalidate()` when
the source changes, and `close()` during shutdown. Call `refresh()` to request
one immediate background generation; concurrent calls share the same refresh.
An access after the refresh interval also starts a refresh without waiting for
the next scheduled timer. A scheduled refresh passes the current value to the
loader, so a partial failure can keep the parts that did not reload.

Pass a project cache to keep values across restarts. A restored value keeps its
original age: it is returned immediately, and an old one starts a refresh.

```ts
const models = createLoadingCache({ cache: projectCache("models") });
```

## Create a memory-only cache

Use `createCache` without persistence levels when values should remain local to
the current process:

```ts
import { closeCache, createCache } from "@dbx-tools/cache";

const cache = createCache({ maxEntries: 250, ttl: "30s" });
await cache.set("health", { status: "ready" });

await closeCache(cache);
```

Pass ordered Keyv-compatible `levels` to `createCache` when an application needs
custom persistence. The package does not depend on AppKit;
`@dbx-tools/appkit` adapts it to AppKit's storage contract.
The package owns its Keyv runtime, so consumers do not install or pin Keyv to
align cache constructors.

## Limits

The memory level is process-local and isn't a cross-replica coordination
mechanism. Call `closeCache()` during shutdown when later levels must receive
pending writes. Use a shared Keyv-compatible level or an owning framework's
distributed cache when replicas must read the same persisted values.
