---
id: TASK-8
title: 2026-12-03-migrate-model-catalog-0-3-0
status: Done
assignee: []
created_date: '2026-12-11T22:46:28Z'
updated_date: '2026-12-11T22:55:24Z'
labels: []
dependencies: []
documentation:
  - >-
    backlog/archive/docs/history/changes/2026-12-03-migrate-model-catalog-0-3-0/doc-133
    -
    Migration-source-metadata-openspec-changes-archive-2026-12-03-migrate-model-catalog-0-3-0.md
  - >-
    backlog/archive/docs/history/changes/2026-12-03-migrate-model-catalog-0-3-0/doc-134
    - 2026-12-03-migrate-model-catalog-0-3-0-design.md
  - >-
    backlog/archive/docs/history/changes/2026-12-03-migrate-model-catalog-0-3-0/doc-135
    - 2026-12-03-migrate-model-catalog-0-3-0-proposal.md
  - >-
    backlog/archive/docs/history/changes/2026-12-03-migrate-model-catalog-0-3-0/specs/workspace-model-catalog/doc-136
    -
    2026-12-03-migrate-model-catalog-0-3-0-specs-workspace-model-catalog-spec.md
  - >-
    backlog/archive/docs/history/changes/2026-12-03-migrate-model-catalog-0-3-0/doc-137
    - 2026-12-03-migrate-model-catalog-0-3-0-tasks.md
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
- [x] #1 1.1 Upgrade the Projen-owned `@dbx-tools/dbx-model-catalog` dependency to `^0.3.0`, synthesize generated workspace files, refresh `bun.lock`, and verify `bun run version:check` plus `bun run bun-lockfile -- --check` pass
- [x] #2 1.2 Add small schema-v16 catalog fixtures and client-backed test helpers for matched, sparse unpublished, and unmapped workspace endpoints, and verify catalog parsing tests pass offline
- [x] #3 2.1 Replace snapshot and session metadata access with `createModelCatalogClient` plus explicit resolved-record inputs, and verify model metadata, pricing, limits, and reasoning tests pass
- [x] #4 2.2 Remove dbx-tools-owned workspace endpoint transport, normalization, joining, and cache policy in favor of effective-catalog adaptation while retaining optional embedding probes, and verify model discovery and ranking tests cover matched, sparse, unmapped, stale, and failed refresh behavior
- [x] #5 2.3 Update the public model package exports and README for the asynchronous catalog lifecycle and removed duplicate APIs, and verify generated API/source documentation checks pass
- [x] #6 3.1 Update AppKit Mastra, model gateway, web search, and search consumers to own or receive catalog clients at asynchronous lifecycle boundaries, and verify their focused unit and integration tests pass
- [x] #7 3.2 Update shared model, model-gateway, and Mastra contract tests to use catalog-owned browser schemas and deterministic fixtures without snapshot imports, and verify the focused shared-package tests pass
- [x] #8 4.1 Run focused TypeScript compilation, model and consumer tests, generated-artifact checks, documentation checks, and `backlog/docs validate migrate-model-catalog-0-3-0 --strict`, resolving only failures caused by this migration
- [x] #9 4.2 Run the relevant repository build lanes and `bun run slop:review`, recording any unrelated failures without changing their owners
<!-- AC:END -->
