---
id: TASK-161
title: 'Add @dbx-tools/model-local: ensure a local Ollama model is ready'
status: In Progress
assignee:
  - '@codex'
created_date: '2027-01-01T00:47:25Z'
updated_date: '2027-01-01T01:57:10Z'
labels: []
dependencies: []
ordinal: 36000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Using a local model (chat, embedding, or any other Ollama model) requires manual Ollama installation, weight downloads, server startup, and memory guesswork. Consumers need one call that reuses whatever already exists and installs only what is missing, gated by their own checks. Routing or auto policy stays with the consuming library.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 One call ensures a model is served and returns its native and OpenAI-compatible endpoints, reusing a running server, an installed ollama, or a downloaded model without downloading
- [x] #2 Consumers can gate downloads with their own sync or async checks built on the shared-core predicate module
- [x] #3 Concurrent callers cause one runtime install, one server start, and one model pull
- [x] #4 Idle servers started by this package stop; servers started elsewhere are never stopped
- [x] #5 dbx model-local exposes status, check, ensure, serve, and unload
- [x] #6 bin.ensure streams downloads with digest verification and unpacks .tar.zst
- [ ] #7 Focused tests, lint, format, typecheck, docs:check-source and version:check pass
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add predicate.createAsync and make the sync create reject promises (shared-core).
2. core: loqkit predicate pass-through, ensureLocked, streaming bin.ensure with .tar.zst and progress.
3. New packages/js/node/model-local: hardware, fit, Ollama runtime, server lifecycle, ensureLocalModel API.
4. dbx model-local CLI command and README.
5. Focused tests, real smoke on macOS, lint/format/typecheck/docs/version checks, commit and push.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Validation: 101 focused and smoke tests pass across 8 files; lint, typecheck:tests, compile of the four changed packages, version:check, lockfile check, frozen install, docs:check-source, docs:check-readmes and docs:link-check pass; bun run test unit lane 0 fail.
Smoke, macOS arm64 (M4 Pro, GPU): managed install, chat and embedding models, unload, idle stop, restart without download, CLI commands.
Smoke, Linux arm64 (Colima, CPU, 3 GiB VM): managed install from tar.zst, smollm2:135m chat, all-minilm embedding, unload, idle stop, restart without download. qwen3.5:0.8b was refused by fits (2.4 GiB needed, 2.0 GiB budget); loading it with checks removed was OOM-killed, so the refusal was correct.
Not tested: Windows, NVIDIA, AMD, a real Databricks App.
Format: format:check fails only on packages/js/node/model-runtime/test/router.test.ts, which this work does not change; the same file fails at base commit e79ace266. All changed files pass Prettier.

AC 7 and DoD 1 stay open: repository-wide format:check also fails on origin/main for router.test.ts. Linux CPU estimate kept as full offload plus host memory: the --gpu-layers=0 figure (1.7 GiB) was below the resident memory at the OOM kill (2.1 GiB).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added @dbx-tools/model-local (ensure, inspect, status, unload over a check-lock-check install of Ollama and models), the dbx model-local CLI, predicate.createAsync in shared-core, and ensureLocked plus streaming tar.zst downloads in core. Server leases are per process. Windows, NVIDIA and AMD are untested. AC 7 stays open only for the pre-existing format failure in model-runtime/test/router.test.ts.
<!-- SECTION:FINAL_SUMMARY:END -->
