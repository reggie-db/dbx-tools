---
id: doc-137
title: 2026-12-03-migrate-model-catalog-0-3-0 - tasks
type: other
created_date: '2026-12-11T22:44:43Z'
updated_date: '2026-12-11T22:58:37Z'
---
> Imported supporting material for [TASK-8](../../../../tasks/task-8%20-%202026-12-03-migrate-model-catalog-0-3-0.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Tasks

## 1. Dependency and fixtures

- [x] 1.1 Upgrade the Projen-owned `@dbx-tools/dbx-model-catalog` dependency to `^0.3.0`, synthesize generated workspace files, refresh `bun.lock`, and verify `bun run version:check` plus `bun run bun-lockfile -- --check` pass
- [x] 1.2 Add small schema-v16 catalog fixtures and client-backed test helpers for matched, sparse unpublished, and unmapped workspace endpoints, and verify catalog parsing tests pass offline

## 2. Model ownership migration

- [x] 2.1 Replace snapshot and session metadata access with `createModelCatalogClient` plus explicit resolved-record inputs, and verify model metadata, pricing, limits, and reasoning tests pass
- [x] 2.2 Remove dbx-tools-owned workspace endpoint transport, normalization, joining, and cache policy in favor of effective-catalog adaptation while retaining optional embedding probes, and verify model discovery and ranking tests cover matched, sparse, unmapped, stale, and failed refresh behavior
- [x] 2.3 Update the public model package exports and README for the asynchronous catalog lifecycle and removed duplicate APIs, and verify generated API/source documentation checks pass

## 3. Consumer alignment

- [x] 3.1 Update AppKit Mastra, model gateway, web search, and search consumers to own or receive catalog clients at asynchronous lifecycle boundaries, and verify their focused unit and integration tests pass
- [x] 3.2 Update shared model, model-gateway, and Mastra contract tests to use catalog-owned browser schemas and deterministic fixtures without snapshot imports, and verify the focused shared-package tests pass

## 4. Integration validation

- [x] 4.1 Run focused TypeScript compilation, model and consumer tests, generated-artifact checks, documentation checks, and `backlog/docs validate migrate-model-catalog-0-3-0 --strict`, resolving only failures caused by this migration
- [x] 4.2 Run the relevant repository build lanes and `bun run slop:review`, recording any unrelated failures without changing their owners

## Workflow follow-up

- Sync the completed delta spec to the main specification.
- Archive the change after implementation and validation are complete.
- Verify the archived OpenSpec state strictly.
