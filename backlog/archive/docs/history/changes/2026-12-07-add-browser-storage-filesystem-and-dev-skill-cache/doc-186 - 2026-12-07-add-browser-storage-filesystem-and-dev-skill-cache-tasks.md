---
id: doc-186
title: 2026-12-07-add-browser-storage-filesystem-and-dev-skill-cache - tasks
type: other
created_date: '2026-12-11T22:45:19Z'
updated_date: '2026-12-11T22:58:51Z'
---
> Imported supporting material for [TASK-14](../../../../tasks/task-14%20-%202026-12-07-add-browser-storage-filesystem-and-dev-skill-cache.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Tasks

## 1. Browser Filesystem Foundation

- [x] 1.1 Add the Zod-owned Web Storage entry format and `WebStorageFileSystem` implementation to `@dbx-tools/shared-fs`, including injected storage, namespace isolation, binary/text records, directories, timestamps, and DOM failure mapping; verify focused shared-fs tests cover round trips, empty directories, unrelated keys, cross-instance visibility, malformed records, quota failures, and SSR-compatible injection.
- [x] 1.2 Add the safe local/session/auto filesystem resolver and schema-driven browser JSON record migration helper to `@dbx-tools/ui/react`; `auto` must prefer local storage, fall back to session storage, and remain unavailable during SSR; verify focused UI tests cover selector fallback, missing storage, valid and invalid legacy values, failed migration writes, malformed files, deletion, and best-effort fallback.
- [x] 1.3 Update Projen-owned package dependencies for `shared-fs` and `ui`, document the new adapter and the direct-scalar boundary in their package READMEs, run the single owner-driven `bunx projen` synthesis, and verify generated manifests/barrels plus focused shared-fs and UI compiles/tests.

## 2. Structured Browser Persistence

- [x] 2.1 Migrate data-table snapshots to filesystem-backed async records with a hydration gate that does not overwrite restored uncontrolled state; verify data-table tests cover restore, persistence, corruption cleanup, legacy migration, unavailable storage, and no pre-hydration default write.
- [x] 2.2 Migrate Mastra active-run storage to async filesystem records and await it in send, cleanup, missing-thread, and recovery paths; verify active-run tests cover replacement, expiry, removal, migration, and background-run recovery without timing waits.
- [x] 2.3 Migrate Mastra browser transcripts and open-thread tabs to async filesystem records with per-key hydration gates; verify their focused tests cover bounded transcript writes, empty-file removal, tab reconciliation, malformed cleanup, migration, and no default overwrite before hydration.
- [x] 2.4 Migrate the demo Smart Router pane collection to a filesystem record while leaving viewer identity, selected model, thread id, sidebar state, panel size, and debug capture id on direct scalar storage; verify the pane helper tests and demo client compile pass.
- [x] 2.5 Make mobile/coarse-pointer thread tabs larger and reuse the existing tab context menu from a whole-tab long press while hiding the permanent dots and close buttons on mobile; preserve tap selection, horizontal scrolling, keyboard access, and desktop controls, and verify focused markup/style plus browser interaction coverage.

## 3. Development Skill Disk Cache

- [x] 3.1 Add an opt-in persistence hint to filesystem cache reads and implement the development-only `FilesCacheManager` disk level with hashed authorization-scoped keys and a Zod-owned codec for strings, booleans, bytes, directory entries, and dated stats; verify AppKit tests recreate the manager over a temporary cache and cover type restoration, source-loader avoidance, scope isolation, invalid envelopes, expiration, invalidation, production memory-only behavior, and persistence failure fallback.
- [x] 3.2 Mark only validated skill-path and skill-root filesystem reads persistent, preserving existing TTL, refresh, active-window, and mutation behavior; verify an AppKit-Mastra restart integration test resolves skill paths and file reads from disk without remote loader calls while allowing the Mastra search index to rebuild in process.
- [x] 3.3 Update AppKit and AppKit-Mastra package documentation to describe development-only skill disk persistence, its cache location/cleanup behavior, authorization isolation, freshness limits, and the non-persisted Mastra search index; verify documentation source and link checks pass for the changed READMEs.

## 4. Integration Validation

- [x] 4.1 Run the formatter on the changed feature files, verify their targeted formatting check, and run `bun run format:check`; report formatting failures outside this change without rewriting unrelated files.
- [x] 4.2 Run focused compiles for `@dbx-tools/shared-fs`, `@dbx-tools/ui`, `@dbx-tools/ui-mastra`, `@dbx-tools/appkit`, `@dbx-tools/appkit-mastra`, and the demo client; report any unrelated seeded-worktree failures without changing their files.
- [x] 4.3 Run the focused package test suites for the five affected packages plus the AppKit-Mastra restart integration test, and verify every new persistence scenario passes without elapsed-time correctness assertions.
- [x] 4.4 Run `bun run bun-lockfile -- --check`, `bun run version:check`, generated-artifact freshness checks relevant to the touched packages, and `backlog/docs validate add-browser-storage-filesystem-and-dev-skill-cache --strict`; verify only planned generated and lockfile changes remain.

Validation note: The feature's targeted formatting check passes after formatting the merged workspace test. On main, all 150 focused persistence and workspace tests and the six affected source typechecks pass. The repository-wide `bun run format:check` still reports formatting outside this browser-storage change, including the separately integrated presentation work, `packages/js/shared/email-template/src/template.tsx`, and `packages/js/ui/mastra/src/react/chat-feedback.ts`. That repository-wide gate is not claimed to pass; unrelated files remain unchanged.

## Workflow follow-up

- Reviewed and integrated into main with the current presentation plugin retained.
- Archived after focused implementation verification, with the repository-wide formatting limitation recorded above.
