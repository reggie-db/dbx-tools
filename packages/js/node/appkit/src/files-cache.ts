/**
 * AppKit-global filesystem cache with user-isolated process-local values.
 *
 * @module
 */

import { createHash } from "node:crypto";
import { Plugin, toPlugin, type BasePluginConfig, type PluginManifest } from "@databricks/appkit";
import {
  cacheKeys,
  closeCache,
  createCache,
  createLoadingCache,
  deleteCachedValue,
  flushCache,
  projectCache,
  type LoadingCache,
} from "@dbx-tools/cache";
import { log, toError, toStableKey } from "@dbx-tools/shared-core";
import {
  type CacheValue,
  type FileEntry,
  type FileStat,
  type FileSystemCache,
  type FileSystemCacheReadOptions,
  normalizeRoot,
} from "@dbx-tools/shared-fs";
import { z } from "zod";

const DEFAULT_TTL_MS = 60_000;
const DEFAULT_INVALIDATION_BATCH_MS = 25;
const DEFAULT_MAX_ENTRIES = 1_000;
const DEFAULT_MAX_SCOPES = 256;
const FILES_CACHE_DISK_SCOPE = "appkit-files";
const FILES_CACHE_DISK_VERSION = 1;
const logger = log.logger("files-cache");

const fileEntryTypeSchema = z
  .enum(["file", "directory", "symbolic-link", "other"])
  .describe("Portable filesystem entry kind.");

const persistedFileEntrySchema = z
  .object({
    name: z.string().describe("Portable directory entry name."),
    type: fileEntryTypeSchema,
    size: z.number().nonnegative().optional().describe("Optional entry size in bytes."),
    metadata: z
      .record(z.string(), z.unknown())
      .optional()
      .describe("Optional provider metadata retained for the directory entry."),
  })
  .strict()
  .describe("Portable directory entry stored in the development files cache.");

const persistedFileStatSchema = persistedFileEntrySchema
  .extend({
    path: z.string().describe("Path relative to the filesystem root."),
    createdAt: z.iso.datetime().optional().describe("Optional creation time in ISO format."),
    modifiedAt: z.iso.datetime().optional().describe("Optional modification time in ISO format."),
    accessedAt: z.iso.datetime().optional().describe("Optional access time in ISO format."),
    mimeType: z.string().optional().describe("Optional MIME type."),
  })
  .strict()
  .describe("Portable file stat stored in the development files cache.");

const persistedFilesCacheValueSchema = z
  .discriminatedUnion("type", [
    z
      .object({ type: z.literal("boolean"), value: z.boolean() })
      .strict()
      .describe("Persisted boolean filesystem cache value."),
    z
      .object({ type: z.literal("string"), value: z.string() })
      .strict()
      .describe("Persisted string filesystem cache value."),
    z
      .object({ type: z.literal("bytes"), value: z.string() })
      .strict()
      .describe("Persisted base64 filesystem cache bytes."),
    z
      .object({ type: z.literal("entries"), value: z.array(persistedFileEntrySchema) })
      .strict()
      .describe("Persisted filesystem directory entries."),
    z
      .object({ type: z.literal("stat"), value: persistedFileStatSchema })
      .strict()
      .describe("Persisted filesystem stat."),
  ])
  .describe("Versioned filesystem value supported by the development disk cache.");

/** Validated disk envelope for one development filesystem cache value. */
export const PersistedFilesCacheEnvelopeSchema = z
  .object({
    version: z.literal(FILES_CACHE_DISK_VERSION).describe("Disk envelope format version."),
    expiresAt: z
      .number()
      .int()
      .positive()
      .describe("Freshness deadline in milliseconds; older development values remain readable."),
    value: persistedFilesCacheValueSchema,
  })
  .strict()
  .describe("Development-only persisted filesystem cache envelope.");

/** Development filesystem cache envelope. */
export type PersistedFilesCacheEnvelope = z.infer<typeof PersistedFilesCacheEnvelopeSchema>;

interface ScopeState {
  cache: FileSystemCache;
  entries: LoadingCache;
  group: GroupState;
  scope: ResolvedFilesCacheScope;
  sources: Map<string, Promise<object>>;
}

interface GroupState {
  invalidationGeneration: number;
  pending: Set<string>;
  scopes: Set<ScopeState>;
  timer?: ReturnType<typeof setTimeout>;
}

interface ResolvedFilesCacheConfig {
  cacheDir?: string;
  invalidationBatchMs: number;
  maxEntries: number;
  maxScopes: number;
  persist: boolean;
  ttlMs: number;
}

interface ResolvedFilesCacheScope {
  host: string;
  ttlMs: number;
  userKey: string;
  workspaceId?: string;
}

/** Configuration for the AppKit files-cache plugin. */
export interface FilesCachePluginConfig extends BasePluginConfig {
  /** Default entry TTL in milliseconds. Defaults to 60 seconds. */
  ttlMs?: number;
  /** Invalidation debounce window in milliseconds. Defaults to 25ms. */
  invalidationBatchMs?: number;
  /** Maximum entries retained in each user L1. Defaults to 1,000. */
  maxEntries?: number;
  /** Maximum active user scopes retained by the process. Defaults to 256. */
  maxScopes?: number;
  /** Persist opted-in reads to project disk cache. Defaults to development mode only. */
  persist?: boolean;
  /** Override the project cache directory, primarily for tests. */
  cacheDir?: string;
}

/** Identity for one authorization-safe filesystem cache scope. */
export interface FilesCacheScope {
  /** Databricks workspace host. */
  host: string;
  /** Attributed user identifier used to isolate values. */
  userKey: string;
  /** Optional workspace identifier included in shared invalidation scope. */
  workspaceId?: string;
  /** Optional per-scope entry TTL override in milliseconds. */
  ttlMs?: number;
}

/** Stable identity for a framework filesystem source retained within one user scope. */
export interface FilesCacheSourceIdentity {
  /** Actual mounted filesystem paths represented by the source. */
  paths: readonly string[];
  /** Workspace-instance key separating sources with different policies over the same paths. */
  key?: string;
}

/** Public exports from {@link FilesCachePlugin}. */
export interface FilesCacheExports {
  /** Resolve one user-isolated filesystem cache. */
  forScope(scope: FilesCacheScope): Promise<FileSystemCache>;
  /** Resolve one app-lifetime filesystem source for a user and its actual mounted paths. */
  forFileSystem<T extends object>(
    scope: FilesCacheScope,
    identity: FilesCacheSourceIdentity,
    load: () => T | Promise<T>,
  ): Promise<T>;
  /** Flush pending invalidation batches. */
  flush(): Promise<void>;
}

/** Process-local filesystem cache manager. */
export class FilesCacheManager {
  private readonly config: ResolvedFilesCacheConfig;
  private readonly groups = new Map<string, GroupState>();
  private readonly persistence?: ReturnType<typeof projectCache>;
  private readonly scopes: ReturnType<typeof createCache>;

  constructor(config: FilesCachePluginConfig = {}) {
    this.config = {
      ttlMs: positiveDuration(config.ttlMs, DEFAULT_TTL_MS, "ttlMs"),
      invalidationBatchMs: positiveDuration(
        config.invalidationBatchMs,
        DEFAULT_INVALIDATION_BATCH_MS,
        "invalidationBatchMs",
      ),
      maxEntries: positiveInteger(config.maxEntries, DEFAULT_MAX_ENTRIES, "maxEntries"),
      maxScopes: positiveInteger(config.maxScopes, DEFAULT_MAX_SCOPES, "maxScopes"),
      persist: config.persist ?? process.env.NODE_ENV === "development",
      ...(config.cacheDir === undefined ? {} : { cacheDir: config.cacheDir }),
    };
    this.scopes = createCache({ maxEntries: this.config.maxScopes, useClone: false });
    this.persistence = this.config.persist
      ? projectCache(FILES_CACHE_DISK_SCOPE, {
          ...(this.config.cacheDir === undefined ? {} : { cacheDir: this.config.cacheDir }),
          maxEntries: this.config.maxEntries * this.config.maxScopes,
          useClone: false,
        })
      : undefined;
  }

  /** Return one user-isolated cache within a host/workspace invalidation group. */
  async forScope(input: FilesCacheScope): Promise<FileSystemCache> {
    return (await this.resolveScopeState(input)).cache;
  }

  /** Retain one stable framework filesystem source for the scope and mounted paths. */
  async forFileSystem<T extends object>(
    input: FilesCacheScope,
    identity: FilesCacheSourceIdentity,
    load: () => T | Promise<T>,
  ): Promise<T> {
    const state = await this.resolveScopeState(input);
    const paths = identity.paths.map((path) => normalizeRoot(path));
    if (paths.length === 0) throw new TypeError("Filesystem source paths must not be empty");
    const sourceKey = toStableKey({ paths, key: identity.key });
    let source = state.sources.get(sourceKey);
    if (!source) {
      source = Promise.resolve(load());
      state.sources.set(sourceKey, source);
    }
    try {
      return (await source) as T;
    } catch (error) {
      if (state.sources.get(sourceKey) === source) state.sources.delete(sourceKey);
      throw error;
    }
  }

  private async resolveScopeState(input: FilesCacheScope): Promise<ScopeState> {
    const scope = resolveScope(input, this.config.ttlMs);
    const scopeKey = toStableKey({
      host: scope.host,
      userKey: scope.userKey,
      workspaceId: scope.workspaceId,
    });
    let state = await this.scopes.get<ScopeState>(scopeKey);
    if (!state) {
      if ([...cacheKeys(this.scopes)].length >= this.config.maxScopes) {
        const oldestKey = cacheKeys(this.scopes).next().value;
        if (oldestKey) {
          const oldest = await this.scopes.get<ScopeState>(oldestKey);
          if (oldest) {
            oldest.group.scopes.delete(oldest);
            await this.closeScope(oldest);
          }
          await this.scopes.delete(oldestKey);
        }
      }
      const group = this.group(scope);
      state = this.createScope(scope, group);
      group.scopes.add(state);
      await this.scopes.set(scopeKey, state);
    }
    state.entries.touch();
    return state;
  }

  /** Flush every pending invalidation batch. */
  async flush(): Promise<void> {
    await Promise.all([...this.groups.values()].map((group) => this.flushInvalidations(group)));
    if (this.persistence) await flushCache(this.persistence);
  }

  /** Flush state and release all process-local entries and timers. */
  async close(): Promise<void> {
    for (const group of this.groups.values()) {
      if (group.timer) clearTimeout(group.timer);
      group.timer = undefined;
    }
    await this.flush();
    for (const key of cacheKeys(this.scopes)) {
      const state = await this.scopes.get<ScopeState>(key);
      if (state) await this.closeScope(state);
    }
    await closeCache(this.scopes);
    if (this.persistence) await closeCache(this.persistence);
    this.groups.clear();
  }

  private group(scope: ResolvedFilesCacheScope): GroupState {
    const key = toStableKey({
      host: scope.host,
      workspaceId: scope.workspaceId,
    });
    const existing = this.groups.get(key);
    if (existing) return existing;
    const group: GroupState = {
      invalidationGeneration: 0,
      pending: new Set(),
      scopes: new Set(),
    };
    this.groups.set(key, group);
    return group;
  }

  private createScope(scope: ResolvedFilesCacheScope, group: GroupState): ScopeState {
    const state = {} as ScopeState;
    state.scope = scope;
    state.group = group;
    state.entries = createLoadingCache({ maxEntries: this.config.maxEntries, useClone: false });
    state.sources = new Map();
    state.cache = {
      read: <T extends CacheValue>(
        cacheKey: string,
        load: () => T | Promise<T>,
        options?: FileSystemCacheReadOptions,
      ) => this.read(state, cacheKey, load, options),
      invalidate: (cacheKey: string) => this.queueInvalidation(state, cacheKey),
      keys: () => this.keys(state),
    };
    return state;
  }

  private async read<T extends CacheValue>(
    state: ScopeState,
    key: string,
    load: () => T | Promise<T>,
    options?: FileSystemCacheReadOptions,
  ): Promise<T> {
    const ttlMs = options?.ttlMs ?? state.scope.ttlMs;
    if (state.group.pending.has(key)) {
      await this.flushInvalidations(state.group);
    }
    const usePersistence = options?.persist === true && this.persistence !== undefined;
    const hasMemoryValue = await state.entries.has(key);
    let restored: { value: T; stale: boolean } | undefined;
    if (usePersistence && !hasMemoryValue) {
      restored = await this.readPersisted<T>(state.scope, key);
    }
    let returnRestored = restored !== undefined;
    const loadValue = async (): Promise<T> => {
      if (returnRestored) {
        returnRestored = false;
        return restored!.value;
      }
      const generation = state.group.invalidationGeneration;
      const value = await load();
      if (usePersistence && state.group.invalidationGeneration === generation) {
        await this.writePersisted(state.scope, key, value, ttlMs);
      }
      return value;
    };
    const value = (await state.entries.getOrSet(key, loadValue, {
      ttl: usePersistence ? 0 : ttlMs,
      ...(usePersistence
        ? {
            refreshAfterWrite: options?.refreshAfterWriteMs ?? ttlMs,
            activeWindow: options?.activeWindowMs ?? ttlMs,
          }
        : options?.refreshAfterWriteMs === undefined
          ? {}
          : { refreshAfterWrite: options.refreshAfterWriteMs }),
      ...(!usePersistence && options?.activeWindowMs !== undefined
        ? { activeWindow: options.activeWindowMs }
        : {}),
    })) as T;
    if (restored?.stale) {
      void state.entries.refresh().catch((error) => {
        logger.warn("development filesystem cache refresh failed", {
          error: toError(error),
        });
      });
    }
    return value;
  }

  private async closeScope(state: ScopeState): Promise<void> {
    await state.entries.close();
  }

  private async readPersisted<T extends CacheValue>(
    scope: ResolvedFilesCacheScope,
    key: string,
  ): Promise<{ value: T; stale: boolean } | undefined> {
    if (!this.persistence) return undefined;
    const diskKey = persistentKey(scope, key);
    try {
      const stored = await this.persistence.get(diskKey);
      if (stored === undefined) return undefined;
      const parsed = PersistedFilesCacheEnvelopeSchema.safeParse(stored);
      if (!parsed.success) {
        await deleteCachedValue(this.persistence, diskKey);
        return undefined;
      }
      return {
        value: decodePersistedValue(parsed.data.value) as T,
        stale: parsed.data.expiresAt <= Date.now(),
      };
    } catch (error) {
      logger.warn("development filesystem cache read failed", {
        key: diskKey,
        error: toError(error),
      });
      return undefined;
    }
  }

  private async writePersisted(
    scope: ResolvedFilesCacheScope,
    key: string,
    value: CacheValue,
    ttlMs: number,
  ): Promise<void> {
    if (!this.persistence) return;
    const diskKey = persistentKey(scope, key);
    try {
      const envelope = PersistedFilesCacheEnvelopeSchema.parse({
        version: FILES_CACHE_DISK_VERSION,
        expiresAt: Date.now() + ttlMs,
        value: encodePersistedValue(value),
      });
      await this.persistence.set(diskKey, envelope, { ttl: 0 });
    } catch (error) {
      logger.warn("development filesystem cache write failed", {
        key: diskKey,
        error: toError(error),
      });
    }
  }

  private *keys(state: ScopeState): Iterable<string> {
    for (const key of state.entries.keys()) {
      if (!state.group.pending.has(key)) yield key;
    }
  }

  private queueInvalidation(state: ScopeState, key: string): void {
    state.group.invalidationGeneration += 1;
    state.group.pending.add(key);
    if (state.group.timer) return;
    state.group.timer = setTimeout(() => {
      state.group.timer = undefined;
      void this.flushInvalidations(state.group).catch((error) => {
        logger.warn("filesystem cache invalidation batch failed", {
          error: toError(error),
        });
      });
    }, this.config.invalidationBatchMs);
    state.group.timer.unref?.();
  }

  private async flushInvalidations(group: GroupState): Promise<void> {
    if (group.timer) clearTimeout(group.timer);
    group.timer = undefined;
    if (group.pending.size === 0) return;
    const keys = [...group.pending];
    group.pending.clear();
    for (const state of group.scopes) {
      await Promise.all(
        keys.map(async (key) => {
          await state.entries.invalidate(key);
          if (this.persistence) {
            await deleteCachedValue(this.persistence, persistentKey(state.scope, key));
          }
        }),
      );
    }
  }
}

/** AppKit plugin that owns process-local filesystem caches. */
export class FilesCachePlugin extends Plugin<FilesCachePluginConfig> {
  static manifest = {
    name: "files-cache",
    displayName: "Files Cache",
    description: "Provides bounded user-scoped filesystem caches with development persistence.",
    stability: "beta",
    resources: { required: [], optional: [] },
  } satisfies PluginManifest<"files-cache">;

  private manager?: FilesCacheManager;

  override async setup(): Promise<void> {
    this.manager = new FilesCacheManager(this.config);
    this.context?.onLifecycle("shutdown", () => this.manager?.close());
  }

  override exports(): FilesCacheExports {
    return {
      forScope: (scope) => this.requireManager().forScope(scope),
      forFileSystem: (scope, identity, load) =>
        this.requireManager().forFileSystem(scope, identity, load),
      flush: () => this.requireManager().flush(),
    };
  }

  private requireManager(): FilesCacheManager {
    if (!this.manager) throw new Error("Files cache plugin has not completed setup");
    return this.manager;
  }
}

/** AppKit registration factory for {@link FilesCachePlugin}. */
export const filesCache = toPlugin(FilesCachePlugin);

function resolveScope(input: FilesCacheScope, defaultTtlMs: number): ResolvedFilesCacheScope {
  const host = input.host.trim().replace(/\/+$/, "");
  const userKey = input.userKey.trim();
  const workspaceId = input.workspaceId?.trim() || undefined;
  if (!host) throw new TypeError("Files cache scope host must not be blank");
  if (!userKey) throw new TypeError("Files cache scope userKey must not be blank");
  return {
    host,
    userKey,
    ...(workspaceId ? { workspaceId } : {}),
    ttlMs: positiveDuration(input.ttlMs, defaultTtlMs, "scope.ttlMs"),
  };
}

function persistentKey(scope: ResolvedFilesCacheScope, key: string): string {
  return createHash("sha256")
    .update(
      toStableKey({
        host: scope.host,
        userKey: scope.userKey,
        workspaceId: scope.workspaceId,
        key,
      }),
    )
    .digest("hex");
}

function encodePersistedValue(value: CacheValue): z.input<typeof persistedFilesCacheValueSchema> {
  if (typeof value === "boolean") return { type: "boolean", value };
  if (typeof value === "string") return { type: "string", value };
  if (value instanceof Uint8Array) {
    return { type: "bytes", value: Buffer.from(value).toString("base64") };
  }
  if (Array.isArray(value)) {
    return { type: "entries", value: value.map(encodeFileEntry) };
  }
  return {
    type: "stat",
    value: {
      ...encodeFileEntry(value),
      path: value.path,
      ...(value.createdAt ? { createdAt: value.createdAt.toISOString() } : {}),
      ...(value.modifiedAt ? { modifiedAt: value.modifiedAt.toISOString() } : {}),
      ...(value.accessedAt ? { accessedAt: value.accessedAt.toISOString() } : {}),
      ...(value.mimeType === undefined ? {} : { mimeType: value.mimeType }),
    },
  };
}

function encodeFileEntry(entry: FileEntry): z.input<typeof persistedFileEntrySchema> {
  return {
    name: entry.name,
    type: entry.type,
    ...(entry.size === undefined ? {} : { size: entry.size }),
    ...(entry.metadata === undefined ? {} : { metadata: entry.metadata }),
  };
}

function decodePersistedValue(value: z.output<typeof persistedFilesCacheValueSchema>): CacheValue {
  if (value.type === "boolean" || value.type === "string") return value.value;
  if (value.type === "bytes") return Uint8Array.from(Buffer.from(value.value, "base64"));
  if (value.type === "entries") return value.value.map(decodeFileEntry);
  return {
    ...decodeFileEntry(value.value),
    path: value.value.path,
    ...(value.value.createdAt ? { createdAt: new Date(value.value.createdAt) } : {}),
    ...(value.value.modifiedAt ? { modifiedAt: new Date(value.value.modifiedAt) } : {}),
    ...(value.value.accessedAt ? { accessedAt: new Date(value.value.accessedAt) } : {}),
    ...(value.value.mimeType === undefined ? {} : { mimeType: value.value.mimeType }),
  } satisfies FileStat;
}

function decodeFileEntry(value: z.output<typeof persistedFileEntrySchema>): FileEntry {
  return {
    name: value.name,
    type: value.type,
    ...(value.size === undefined ? {} : { size: value.size }),
    ...(value.metadata === undefined ? {} : { metadata: value.metadata }),
  };
}

function positiveDuration(value: number | undefined, fallback: number, name: string): number {
  const resolved = value ?? fallback;
  if (!Number.isFinite(resolved) || resolved <= 0) {
    throw new RangeError(`${name} must be a finite positive number`);
  }
  return resolved;
}

function positiveInteger(value: number | undefined, fallback: number, name: string): number {
  return Math.floor(positiveDuration(value, fallback, name));
}
