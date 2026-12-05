/**
 * Caffeine-style loading cache with coherent stale refreshes.
 *
 * @module
 */

import { AsyncLocalStorage } from "node:async_hooks";

import { shorthandToMilliseconds, type GetOrSetFunctionOptions } from "cacheable";

import { log, toError } from "@dbx-tools/shared-core";

import {
  cacheKeys,
  closeCache,
  createCache,
  getOrSet,
  type CacheOptions,
  type GetOrSetOptions,
  type RefreshAfterWrite,
} from "./cache.ts";

const DEFAULT_MAX_LOADERS = 1_000;
const logger = log.logger("cache/loading");
const refreshContext = new AsyncLocalStorage<RefreshContext>();

interface RefreshContext {
  readonly cache: LoadingCache;
  readonly staged: ReadonlyMap<string, unknown>;
}

interface RegisteredLoader {
  readonly activeWindowMs: number;
  readonly load: () => Promise<unknown>;
  readonly nonBlocking?: boolean;
  readonly ttl?: GetOrSetFunctionOptions["ttl"];
  refreshAfterWriteMs: number;
  readonly refreshAfterWrite: RefreshAfterWrite<unknown>;
}

/** Options for a loading cache. */
export interface LoadingCacheOptions extends CacheOptions {
  /** Maximum loaders retained for scheduled refreshes. Defaults to `maxEntries` or 1,000. */
  readonly maxLoaders?: number;
}

/** Options for one loading-cache read. */
export interface LoadingCacheGetOrSetOptions<T = unknown> extends GetOrSetOptions<T> {
  /**
   * Keep refreshing the retained value while this loading cache was accessed within this window.
   * Requires `refreshAfterWrite`.
   */
  readonly activeWindow?: number | string;
}

/**
 * Cache values by key and retain their loaders for coherent stale refreshes.
 *
 * Without `activeWindow`, `refreshAfterWrite` keeps the normal access-triggered behavior from
 * {@link getOrSet}. With `activeWindow`, one timer refreshes retained loaders in insertion order,
 * serves the previous generation while loading, and publishes the new generation only after every
 * loader succeeds.
 */
export class LoadingCache {
  private readonly cache;
  private readonly loaders = new Map<string, RegisteredLoader>();
  private readonly maxLoaders: number;
  private lastActivityAt = Date.now();
  private refreshSnapshot?: ReadonlyMap<string, unknown>;
  private refreshTimer?: ReturnType<typeof setTimeout>;
  private refreshing?: Promise<void>;
  private closed = false;

  constructor(options: LoadingCacheOptions = {}) {
    const { maxLoaders, ...cacheOptions } = options;
    this.maxLoaders = positiveInteger(
      maxLoaders,
      cacheOptions.maxEntries ?? DEFAULT_MAX_LOADERS,
      "maxLoaders",
    );
    this.cache = createCache(cacheOptions);
  }

  /** Record activity that should keep scheduled refreshes alive. */
  touch(): void {
    this.assertOpen();
    this.lastActivityAt = Date.now();
  }

  /** Return a retained value or load it, optionally scheduling coherent stale refreshes. */
  async getOrSet<T>(
    key: string,
    load: () => T | Promise<T>,
    options: LoadingCacheGetOrSetOptions<T> = {},
  ): Promise<T | undefined> {
    this.touch();
    const context = refreshContext.getStore();
    if (context?.cache === this && context.staged.has(key)) {
      return context.staged.get(key) as T;
    }
    if (this.refreshSnapshot?.has(key)) return this.refreshSnapshot.get(key) as T;

    const { activeWindow, refreshAfterWrite, ...cacheOptions } = options;
    if (activeWindow !== undefined && refreshAfterWrite === undefined) {
      throw new TypeError("activeWindow requires refreshAfterWrite");
    }
    const scheduled = activeWindow !== undefined && refreshAfterWrite !== undefined;
    const value = await getOrSet(
      this.cache,
      key,
      () => Promise.resolve(load()),
      scheduled ? cacheOptions : options,
    );
    if (scheduled && value !== undefined) {
      this.register(key, load, cacheOptions, refreshAfterWrite, activeWindow, value);
    }
    return value;
  }

  /** Remove one retained value and stop refreshing its loader. */
  async invalidate(key: string): Promise<boolean> {
    this.loaders.delete(key);
    return this.cache.delete(key);
  }

  /** Return whether one value is currently retained. */
  has(key: string): Promise<boolean> {
    return this.cache.has(key);
  }

  /** Iterate keys currently retained by the bounded memory cache. */
  keys(): IterableIterator<string> {
    return cacheKeys(this.cache);
  }

  /** Stop scheduled work, await an active refresh, and close the underlying cache. */
  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    this.refreshTimer = undefined;
    await this.refreshing;
    this.loaders.clear();
    await closeCache(this.cache);
  }

  private register<T>(
    key: string,
    load: () => T | Promise<T>,
    options: GetOrSetOptions<T>,
    refreshAfterWrite: RefreshAfterWrite<T>,
    activeWindow: number | string,
    value: T,
  ): void {
    this.loaders.set(key, {
      load: () => Promise.resolve(load()),
      refreshAfterWrite: refreshAfterWrite as RefreshAfterWrite<unknown>,
      refreshAfterWriteMs: resolveDuration(refreshAfterWrite, value, "refreshAfterWrite"),
      activeWindowMs: resolveDuration(activeWindow, undefined, "activeWindow"),
      ...(options.ttl === undefined ? {} : { ttl: options.ttl }),
      ...(options.nonBlocking === undefined ? {} : { nonBlocking: options.nonBlocking }),
    });
    if (this.loaders.size > this.maxLoaders) {
      const oldestKey = this.loaders.keys().next().value;
      if (oldestKey) this.loaders.delete(oldestKey);
    }
    this.scheduleRefresh();
  }

  private scheduleRefresh(): void {
    if (this.closed || this.refreshTimer || this.refreshing || this.loaders.size === 0) return;
    const intervalMs = Math.min(
      ...[...this.loaders.values()].map((entry) => entry.refreshAfterWriteMs),
    );
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = undefined;
      this.refreshing = this.refresh().finally(() => {
        this.refreshing = undefined;
        this.scheduleRefresh();
      });
    }, intervalMs);
    this.refreshTimer.unref?.();
  }

  private async refresh(): Promise<void> {
    const now = Date.now();
    const active: Array<readonly [string, RegisteredLoader]> = [];
    for (const [key, entry] of this.loaders) {
      if (now - this.lastActivityAt > entry.activeWindowMs || !(await this.cache.has(key))) {
        this.loaders.delete(key);
        continue;
      }
      active.push([key, entry]);
    }
    if (active.length === 0) return;

    const snapshot = new Map<string, unknown>();
    for (const [key] of active) {
      const value = await this.cache.get(key);
      if (value !== undefined) snapshot.set(key, value);
    }
    this.refreshSnapshot = snapshot;
    const staged = new Map<string, unknown>();
    try {
      let failed = false;
      await refreshContext.run({ cache: this, staged }, async () => {
        for (const [key, entry] of active) {
          if (this.loaders.get(key) !== entry) {
            failed = true;
            break;
          }
          try {
            const value = await entry.load();
            staged.set(key, value);
            entry.refreshAfterWriteMs = resolveDuration(
              entry.refreshAfterWrite,
              value,
              "refreshAfterWrite",
            );
          } catch (error) {
            failed = true;
            logger.warn("cache scheduled refresh failed", { key, error: toError(error) });
            break;
          }
        }
      });
      if (failed || active.some(([key, entry]) => this.loaders.get(key) !== entry) || this.closed) {
        return;
      }
      for (const [key, value] of staged) {
        const entry = this.loaders.get(key);
        if (!entry) return;
        await this.cache.set(key, value, {
          ...(entry.ttl === undefined ? {} : { ttl: entry.ttl }),
          ...(entry.nonBlocking === undefined ? {} : { nonBlocking: entry.nonBlocking }),
        });
      }
    } finally {
      if (this.refreshSnapshot === snapshot) this.refreshSnapshot = undefined;
    }
  }

  private assertOpen(): void {
    if (this.closed) throw new Error("Loading cache is closed");
  }
}

/** Create a Caffeine-style loading cache. */
export function createLoadingCache(options: LoadingCacheOptions = {}): LoadingCache {
  return new LoadingCache(options);
}

function resolveDuration<T>(
  configured: number | string | ((value: T) => number | string),
  value: T,
  name: string,
): number {
  const duration = typeof configured === "function" ? configured(value) : configured;
  const resolved = typeof duration === "number" ? duration : shorthandToMilliseconds(duration);
  if (resolved === undefined || !Number.isFinite(resolved) || resolved <= 0) {
    throw new RangeError(`${name} must resolve to a positive duration`);
  }
  return resolved;
}

function positiveInteger(value: number | undefined, fallback: number, name: string): number {
  const resolved = value ?? fallback;
  if (!Number.isInteger(resolved) || resolved <= 0) {
    throw new RangeError(`${name} must be a positive integer`);
  }
  return resolved;
}
