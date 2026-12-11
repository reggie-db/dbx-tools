---
id: doc-180
title: 2026-12-07-add-browser-storage-filesystem-and-dev-skill-cache - design
type: other
created_date: '2026-12-11T22:45:14Z'
updated_date: '2026-12-11T22:58:49Z'
---
> Imported supporting material for [TASK-14](../../../../tasks/task-14%20-%202026-12-07-add-browser-storage-filesystem-and-dev-skill-cache.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Design

## Context

See `proposal.md` for motivation and the three delta specs for required behavior.

`@dbx-tools/shared-fs` already owns the browser-safe `FileSystem` contract, rooted path handling, fallback operations, error normalization, caching decorator, and `MemoryFileSystem`. Browser UI code instead uses synchronous `getItem`/`setItem`/`removeItem` helpers from `@dbx-tools/ui/react`. The structured users are versioned data-table state, Mastra active runs, open tabs, transcripts, and demo comparison panes; scalar selections and layout preferences also use the same helper.

AppKit's `FilesCacheManager` retains authorization-scoped filesystem values in a `LoadingCache`. Workspace skill paths and skill-root `readFile`/`stat`/`readdir` calls already use that manager with bounded TTL and background refresh, but all values disappear on backend restart. `@dbx-tools/cache` already owns project-scoped disk persistence. A direct serialization probe confirmed that its JSON-backed level restores `Uint8Array` as a plain object and `Date` as a string, so filesystem values need an explicit codec.

The installed Mastra skill processor retains discovery and search state only in process memory and exposes no durable catalog or search-index storage hook. Persisting file reads can remove repeated remote ingestion I/O after a restart, but the process-local BM25 index still rebuilds from those cached values.

## Goals / Non-Goals

**Goals:**

- Add one browser-safe filesystem backend at the existing filesystem owner.
- Make structured browser records asynchronous, schema-validated filesystem files with guarded hydration and one-time legacy migration.
- Keep simple synchronous scalar preferences on the existing direct storage helper.
- Restore unexpired skill path and file-read values after local backend restarts through `@dbx-tools/cache`.
- Preserve current authorization isolation, TTL, scheduled refresh, invalidation, and shutdown behavior.

**Non-Goals:**

- Replace IndexedDB, the Origin Private File System, or server-side application storage.
- Persist Mastra processor instances, search indexes, filesystem clients, request contexts, or credentials.
- Turn browser persistence into a transactional database or cross-tab coordination protocol.
- Persist every AppKit filesystem cache entry; only reads explicitly marked as skill persistence candidates use disk.
- Change production cache persistence defaults.

## Decisions

### 1. Implement the adapter in `@dbx-tools/shared-fs`

Add `WebStorageFileSystem` beside `MemoryFileSystem`, built on `BaseFileSystem`. Its options accept an injected Web Storage-compatible object with `length`, `key`, `getItem`, `setItem`, and `removeItem`, plus `id`, `root`, `namespace`, and `readOnly`. Injection keeps SSR and tests independent of DOM globals and lets the same adapter target either `localStorage` or `sessionStorage`.

Each file or directory is one namespaced storage entry. The key contains a format version and encoded rooted path; the value is a Zod-validated record containing entry type, base64 bytes for files, and ISO timestamps. No central manifest is retained. Directory listing enumerates current namespaced keys, which makes completed writes from another instance visible without an in-memory synchronization layer and leaves unrelated browser keys untouched.

`setItem` writes a complete record once, so a rejected replacement leaves the prior file record intact. `BaseFileSystem` continues to own parent creation, recursive operations, append/copy/move fallbacks, and path containment. The adapter maps DOM security/quota failures and malformed records to `FileSystemError`.

Because the record crosses a storage boundary, `shared-fs` gains the existing catalog `zod` dependency and derives the persisted record type from the schema. The public `WebStorageLike` contract remains an in-process interface over the platform `Storage` methods.

**Alternatives considered:**

- ZenFS provides a Web Storage backend through `@zenfs/dom`, but also brings a broad Node-style virtual filesystem and mount/configuration system. It would add a second filesystem owner and still require adaptation to the dbx-tools contract: https://zenfs.dev/core/backends/
- LightningFS implements an IndexedDB-backed Node `fs` subset, not local/session Web Storage, so it does not meet the selected storage semantics: https://github.com/isomorphic-git/lightning-fs
- localForage is an asynchronous key/value abstraction that selects IndexedDB, WebSQL, or localStorage drivers. It does not provide directory or portable filesystem semantics and does not target session storage: https://github.com/localForage/localForage

None makes the required adapter substantially smaller than implementing the seven `BaseFileSystem` primitives, so this change adds no third-party runtime dependency.

### 2. Keep browser-global resolution in the UI package

`@dbx-tools/ui/react` keeps `browserStorage`, the direct scalar helpers, and `useStoredState`. The browser scope selector becomes `"local" | "session" | "auto"`. `auto` prefers local storage, falls back to session storage when local access is unavailable or denied, and returns `undefined` when neither browser storage exists, including SSR. It adds a `browserStorageFileSystem(kind)` resolver that safely obtains the selected browser storage and reuses a filesystem instance for the same storage object and selected scope. Structured records default to `auto`; direct scalar callers retain their existing explicit or local default unless they opt into `auto`. `@dbx-tools/ui` adds a workspace dependency on `shared-fs` through the Projen package specification.

This keeps `shared-fs` platform-neutral: it knows the Web Storage interface but does not choose `window.localStorage` or `window.sessionStorage` itself.

### 3. Centralize structured JSON files and legacy migration

Add an async browser-record helper in `@dbx-tools/ui/react` that accepts:

- the resolved browser filesystem,
- a stable file path,
- the owning Zod schema,
- an optional legacy storage key and direct storage object.

Read behavior is: read and validate the file; if it is missing, validate the legacy value; write the validated legacy value to the file; remove the legacy key only after the write succeeds. Malformed file or legacy data is removed and treated as absent. Write behavior serializes the schema-owned value and removes the file for an absent record when requested.

Feature schemas remain with their current owners. The helper does not introduce a generic persisted-state schema or move feature contracts into `shared-fs`.

### 4. Migrate structured call sites and gate hydration

Migrate these records:

- data-table snapshots,
- Mastra active-run registry,
- Mastra open-thread tabs,
- Mastra browser transcripts,
- demo Smart Router comparison panes.

Their support functions become async and use stable filesystem paths derived from the existing legacy key. React consumers hydrate in effects and must not persist defaults before hydration finishes. Data-table state applies the restored snapshot only to uncontrolled fields and gates its persistence effect. Chat recovery awaits active-run reads before deciding that a thread is missing or recovering a background run.

Keep direct storage for selected model, active thread id, sidebar open flag, assistant panel size, debug capture id, demo viewer id/name, documentation sidebar width, and the generic `useStoredState` hook. These are single scalars needed synchronously during initial render or module setup and have no multi-record lifecycle.

### 5. Add a development-only disk level inside `FilesCacheManager`

The files-cache plugin gains an explicit disk policy whose default is enabled only when `NODE_ENV` is `development`; tests and callers can override it and supply a cache directory. The manager creates one project-scoped `@dbx-tools/cache` disk cache and closes it with the existing lifecycle.

Extend `FileSystemCacheReadOptions` with a persistence hint. AppKit ignores it outside development. Workspace skill-root cache options and the validated skill-path read set the hint; unrelated filesystem reads remain memory-only.

For a persistent read:

1. The authorization scope and ordinary filesystem cache key are combined and hashed for the disk key so raw user identity and resolved paths are not used as disk keys.
2. The per-scope `LoadingCache` remains L1 and retains loaders, ordered refresh, active-window behavior, and current invalidation batching.
3. Its loader consults the project disk cache before the source. An unexpired hit is decoded and returned; a miss, expired value, or invalid envelope runs the source loader and writes a fresh envelope.
4. Exact invalidation removes both L1 and the matching L2 entry. Directory-wide invalidation continues to enumerate L1 keys; persisted values not admitted in the new process age out through the existing TTL and refresh policy.

The disk envelope is a Zod discriminated union owned by AppKit for boolean, string, bytes, directory-entry list, and file-stat values. Bytes use base64; date fields use ISO strings and are restored as `Date`. Unknown version or validation failure deletes the disk value and falls back to the source. Live filesystem adapters and clients remain in `ScopeState.sources` only.

### 6. Validate through owner-level and restart-level tests

- `shared-fs`: contract operations, binary/text round trips, empty directories, namespaces, cross-instance visibility, malformed records, quota/permission mapping, and injected-storage SSR use.
- `ui`: browser-record migration, failed migration retention, invalid cleanup, unavailable storage, and data-table hydration without default overwrite.
- `ui-mastra`: async transcript/tab/active-run behavior and legacy migration through each owning schema.
- demo: Smart Router pane restoration and persistence helper tests rather than browser timing tests.
- `appkit`: close one manager, construct another over the same temporary project cache, and prove skill-marked strings, bytes, directory entries, and dates restore without calling the loader. Also cover scope isolation, production memory-only behavior, invalid envelopes, expiration, invalidation, and persistence failure fallback.
- `appkit-mastra`: an integration test proves a restarted workspace resolves validated skill paths and skill file reads from the persisted files cache while Mastra is allowed to rebuild its process-local index.

### 7. Reuse the thread-tab context menu for mobile long press

`@dbx-tools/ui-mastra` already owns one complete thread-tab action menu through AppKit UI context and dropdown primitives. Keep the desktop overflow and close buttons unchanged. On coarse-pointer or narrow mobile layouts, hide those permanent buttons, increase each tab to a stable touch target, and make the whole tab the context-menu trigger. A long press opens the same close, side-close, and delete actions instead of introducing a second mobile action surface.

The normal tap still selects the conversation. Pointer movement used for horizontal tab scrolling cancels the platform long-press gesture through the existing context-menu primitive rather than a timing-based application test. Keyboard and desktop context-menu access remain available.

## Risks / Trade-offs

- [Async browser hydration can overwrite restored state with defaults] → Track a per-record hydration key and suppress persistence until that exact key has finished restoring.
- [Web Storage is synchronous and quota-limited] → Keep records bounded, preserve existing message limits, perform one `setItem` per record, and retain best-effort UI fallbacks.
- [Enumerating storage is O(total keys)] → Prefix-filter immediately and use the adapter only for small browser records, not large datasets.
- [Cross-tab writes can race] → Treat each file as last-write-wins, matching Web Storage today; do not claim multi-file transactions.
- [Development disk cache contains workspace skill content] → Enable only in development, use the user cache directory, hash disk keys, isolate authorization scopes, and never persist credentials or live clients.
- [Persisted values can delay freshness after restart] → Retain the existing hard TTL, refresh-after-write interval, active window, and mutation invalidation; malformed or expired entries fall back to source reads.
- [Rollback after legacy-key removal resets non-critical UI state] → Migrate only browser convenience state; server conversations and background runs remain authoritative, and rollback may recreate defaults without losing server data.
- [Mastra still rebuilds its search index] → State this limit explicitly and measure the intended improvement as avoided remote filesystem reads, not zero processor work.

## Migration Plan

1. Add and test the Web Storage filesystem plus UI resolver and browser-record helper without changing call sites.
2. Migrate each structured feature independently, including legacy-key tests and hydration gates; retain direct scalar helpers.
3. Replace mobile thread-tab action buttons with the existing long-press context menu and verify touch-sized responsive styling.
4. Add the development disk cache codec and persistence hint, then mark only skill paths and skill-root reads persistent.
5. Add restart-level tests before updating package READMEs and generated exports/dependencies.
6. Run one owner-driven Projen synthesis, focused package tests/compiles, docs checks for changed READMEs, then broader relevant validation.

Rollback removes the structured call-site migrations and development disk wiring. Browser filesystem entries and developer cache files are safe to leave behind or delete; old UI code will ignore them. Structured browser state already migrated away from legacy keys will return to defaults after rollback.
