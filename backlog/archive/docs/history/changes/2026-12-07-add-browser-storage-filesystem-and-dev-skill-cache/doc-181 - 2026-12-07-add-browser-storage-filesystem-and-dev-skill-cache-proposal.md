---
id: doc-181
title: 2026-12-07-add-browser-storage-filesystem-and-dev-skill-cache - proposal
type: other
created_date: '2026-12-11T22:45:15Z'
updated_date: '2026-12-11T22:58:50Z'
---
> Imported supporting material for [TASK-14](../../../../tasks/task-14%20-%202026-12-07-add-browser-storage-filesystem-and-dev-skill-cache.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Proposal

## Why

Browser persistence is currently split across ad hoc key/value helpers even though `@dbx-tools/shared-fs` already owns the generic filesystem contract. Separately, AppKit development restarts discard workspace-skill file caches and repeat remote skill discovery work that can safely be restored from a local developer cache.

## What Changes

- Add a browser-safe `FileSystem` adapter backed by injected Web Storage, supporting explicit local, session, and local-first automatic selection without requiring a DOM global at construction time.
- Move versioned or structured browser-persisted records onto filesystem paths, while retaining direct Web Storage access for simple scalar preferences where filesystem semantics add more overhead than value.
- Preserve existing structured browser data through one-time validation and migration from its legacy storage key.
- Persist authorization-scoped workspace-skill cache values to the `@dbx-tools/cache` project disk cache during local development, with production remaining memory-only.
- Encode persisted filesystem cache values through an explicit validated serialization boundary so binary data and timestamps survive process restarts.
- Do not add a third-party browser filesystem dependency unless implementation proves it materially smaller than the repository-owned adapter; the researched libraries expose broader Node-style or IndexedDB-oriented ownership than this Web Storage backend needs.

## Capabilities

### New Capabilities

- `browser-storage-filesystem`: Portable filesystem behavior over injected local or session Web Storage, including isolation, binary content, directories, and normalized failures.
- `structured-browser-persistence`: Policy and migration behavior for filesystem-backed structured browser records while simple scalar preferences stay direct.
- `mobile-thread-tabs`: Larger touch-sized conversation tabs whose existing action menu opens from a long press instead of permanent close and overflow buttons on mobile.

### Modified Capabilities

- `appkit-dev-loop`: Local AppKit restarts restore development-only workspace-skill filesystem cache entries from project-scoped disk persistence without enabling that persistence in production.

## Impact

- Affects `@dbx-tools/shared-fs`, `@dbx-tools/ui`, `@dbx-tools/ui-mastra`, the demo client, `@dbx-tools/appkit`, and their generated Projen dependency declarations and barrels.
- Adds no required runtime service and no production persistence behavior.
- Reuses `@dbx-tools/cache` for local disk ownership; Mastra's in-process search index still rebuilds after restart because the installed processor exposes no durable catalog/index hook.
