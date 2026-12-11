---
id: TASK-14
title: 2026-12-07-add-browser-storage-filesystem-and-dev-skill-cache
status: Done
assignee: []
created_date: '2026-12-11T22:46:32Z'
updated_date: '2026-12-11T22:55:27Z'
labels: []
dependencies: []
documentation:
  - >-
    backlog/archive/docs/history/changes/2026-12-07-add-browser-storage-filesystem-and-dev-skill-cache/doc-179
    -
    Migration-source-metadata-openspec-changes-archive-2026-12-07-add-browser-storage-filesystem-and-dev-skill-cache.md
  - >-
    backlog/archive/docs/history/changes/2026-12-07-add-browser-storage-filesystem-and-dev-skill-cache/doc-180
    - 2026-12-07-add-browser-storage-filesystem-and-dev-skill-cache-design.md
  - >-
    backlog/archive/docs/history/changes/2026-12-07-add-browser-storage-filesystem-and-dev-skill-cache/doc-181
    - 2026-12-07-add-browser-storage-filesystem-and-dev-skill-cache-proposal.md
  - >-
    backlog/archive/docs/history/changes/2026-12-07-add-browser-storage-filesystem-and-dev-skill-cache/specs/appkit-dev-loop/doc-182
    -
    2026-12-07-add-browser-storage-filesystem-and-dev-skill-cache-specs-appkit-dev-loop-spec.md
  - >-
    backlog/archive/docs/history/changes/2026-12-07-add-browser-storage-filesystem-and-dev-skill-cache/specs/browser-storage-filesystem/doc-183
    -
    2026-12-07-add-browser-storage-filesystem-and-dev-skill-cache-specs-browser-storage-filesystem-spec.md
  - >-
    backlog/archive/docs/history/changes/2026-12-07-add-browser-storage-filesystem-and-dev-skill-cache/specs/mobile-thread-tabs/doc-184
    -
    2026-12-07-add-browser-storage-filesystem-and-dev-skill-cache-specs-mobile-thread-tabs-spec.md
  - >-
    backlog/archive/docs/history/changes/2026-12-07-add-browser-storage-filesystem-and-dev-skill-cache/specs/structured-browser-persistence/doc-185
    -
    2026-12-07-add-browser-storage-filesystem-and-dev-skill-cache-specs-structured-browser-persistence-spec.md
  - >-
    backlog/archive/docs/history/changes/2026-12-07-add-browser-storage-filesystem-and-dev-skill-cache/doc-186
    - 2026-12-07-add-browser-storage-filesystem-and-dev-skill-cache-tasks.md
type: enhancement
ordinal: 6000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Imported existing repository work. The source change was already archived. Done preserves that recorded disposition, including any documented deferred or waived acceptance.

Supporting documents retain the original scope, decisions, evidence, and dates. Acceptance criteria and check states were imported from the recorded checklist. Migration does not constitute a new implementation or verification run.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 1.1 Add the Zod-owned Web Storage entry format and `WebStorageFileSystem` implementation to `@dbx-tools/shared-fs`, including injected storage, namespace isolation, binary/text records, directories, timestamps, and DOM failure mapping; verify focused shared-fs tests cover round trips, empty directories, unrelated keys, cross-instance visibility, malformed records, quota failures, and SSR-compatible injection.
- [x] #2 1.2 Add the safe local/session/auto filesystem resolver and schema-driven browser JSON record migration helper to `@dbx-tools/ui/react`; `auto` must prefer local storage, fall back to session storage, and remain unavailable during SSR; verify focused UI tests cover selector fallback, missing storage, valid and invalid legacy values, failed migration writes, malformed files, deletion, and best-effort fallback.
- [x] #3 1.3 Update Projen-owned package dependencies for `shared-fs` and `ui`, document the new adapter and the direct-scalar boundary in their package READMEs, run the single owner-driven `bunx projen` synthesis, and verify generated manifests/barrels plus focused shared-fs and UI compiles/tests.
- [x] #4 2.1 Migrate data-table snapshots to filesystem-backed async records with a hydration gate that does not overwrite restored uncontrolled state; verify data-table tests cover restore, persistence, corruption cleanup, legacy migration, unavailable storage, and no pre-hydration default write.
- [x] #5 2.2 Migrate Mastra active-run storage to async filesystem records and await it in send, cleanup, missing-thread, and recovery paths; verify active-run tests cover replacement, expiry, removal, migration, and background-run recovery without timing waits.
- [x] #6 2.3 Migrate Mastra browser transcripts and open-thread tabs to async filesystem records with per-key hydration gates; verify their focused tests cover bounded transcript writes, empty-file removal, tab reconciliation, malformed cleanup, migration, and no default overwrite before hydration.
- [x] #7 2.4 Migrate the demo Smart Router pane collection to a filesystem record while leaving viewer identity, selected model, thread id, sidebar state, panel size, and debug capture id on direct scalar storage; verify the pane helper tests and demo client compile pass.
- [x] #8 2.5 Make mobile/coarse-pointer thread tabs larger and reuse the existing tab context menu from a whole-tab long press while hiding the permanent dots and close buttons on mobile; preserve tap selection, horizontal scrolling, keyboard access, and desktop controls, and verify focused markup/style plus browser interaction coverage.
- [x] #9 3.1 Add an opt-in persistence hint to filesystem cache reads and implement the development-only `FilesCacheManager` disk level with hashed authorization-scoped keys and a Zod-owned codec for strings, booleans, bytes, directory entries, and dated stats; verify AppKit tests recreate the manager over a temporary cache and cover type restoration, source-loader avoidance, scope isolation, invalid envelopes, expiration, invalidation, production memory-only behavior, and persistence failure fallback.
- [x] #10 3.2 Mark only validated skill-path and skill-root filesystem reads persistent, preserving existing TTL, refresh, active-window, and mutation behavior; verify an AppKit-Mastra restart integration test resolves skill paths and file reads from disk without remote loader calls while allowing the Mastra search index to rebuild in process.
- [x] #11 3.3 Update AppKit and AppKit-Mastra package documentation to describe development-only skill disk persistence, its cache location/cleanup behavior, authorization isolation, freshness limits, and the non-persisted Mastra search index; verify documentation source and link checks pass for the changed READMEs.
- [x] #12 4.1 Run the formatter on the changed feature files, verify their targeted formatting check, and run `bun run format:check`; report formatting failures outside this change without rewriting unrelated files.
- [x] #13 4.2 Run focused compiles for `@dbx-tools/shared-fs`, `@dbx-tools/ui`, `@dbx-tools/ui-mastra`, `@dbx-tools/appkit`, `@dbx-tools/appkit-mastra`, and the demo client; report any unrelated seeded-worktree failures without changing their files.
- [x] #14 4.3 Run the focused package test suites for the five affected packages plus the AppKit-Mastra restart integration test, and verify every new persistence scenario passes without elapsed-time correctness assertions.
- [x] #15 4.4 Run `bun run bun-lockfile -- --check`, `bun run version:check`, generated-artifact freshness checks relevant to the touched packages, and `backlog/docs validate add-browser-storage-filesystem-and-dev-skill-cache --strict`; verify only planned generated and lockfile changes remain.
<!-- AC:END -->
