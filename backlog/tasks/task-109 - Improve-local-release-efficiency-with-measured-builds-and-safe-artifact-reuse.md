---
id: TASK-109
title: Improve local release efficiency with measured builds and safe artifact reuse
status: Backlog
assignee: []
created_date: '2026-12-14T21:00:49Z'
labels:
  - performance
  - infrastructure
dependencies: []
references:
  - TASK-102
  - TASK-103
  - projen/tasks/local-publish.ts
  - projen/tasks/publish.ts
  - projen/tasks/publish-npm.ts
  - projen/src/npm-packaging.ts
  - projen/src/python-packaging.ts
  - projen/src/workspace-vendor.ts
documentation:
  - >-
    backlog/docs/research/local-release-efficiency/doc-398 -
    Local-release-efficiency.md
  - >-
    backlog/docs/research/local-release-efficiency/doc-395 -
    Local-release-efficiency-synthesis.md
priority: medium
type: performance
ordinal: 48000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The v0.11.69 local-release log prompted a review of whether compilation/publication should be more parallel and whether previous implementations were better. The user requested a deferred item and a source/history investigation, not implementation or a release.

Verified at 826dfc6c5fd52899865bc0a43d57a8562003916b on December 14, 2026: npm and Python already run concurrently, and npm uploads already use four workers in dependency layers. Remaining candidates are deliberately cold published-package compilation, a 57-root compile including demo/tooling, packing that is nominally concurrent but uses blocking subprocesses, rebuilding before exact-version upload skips, and a possible additional root compile during requested demo vendoring. There is no shared all-ecosystems build/check barrier before local uploads.

The immediate predecessor compiled publishable packages through parallel filtered Bun tasks until 96fed916a on December 14. No comparable timing/memory data establishes which compiler layout is faster. Before the October 4 direct-tag rewrite in 23ee853a7, local publication could upload SHA/tag/version-verified prebuilt artifacts, but candidate builds were sequential and required more orchestration. The useful artifact-reuse principle does not justify restoring that entire system.

TASK-102 already removed duplicate broad validation; TASK-103 already replaced package compile fan-out. Current root test validation does not compile, so this task must not assume that the remaining compile duplicates that gate. Output and incremental-state cleanup protect stale/deleted-file correctness. The linked research contains current owners, historical transitions, counter-evidence and explicit measurement gaps. Keep this task deferred until selected; the future worker records its implementation plan after rechecking the checkout.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Record reproducible phase timings and peak-memory comparisons for current compilation versus relevant prior/bounded alternatives, separating cold builds, warm unchanged retries, changed/deleted-source builds, packing, registry checks/uploads, and optional deploy vendoring; identify source/toolchain/cache inputs and do not infer speed from log order or worker counts.
- [ ] #2 The selected build path demonstrates a measured benefit on an explicitly documented representative workload, avoids unnecessary compiler/process or private-demo/tooling work unless required, and retains the owning root/package lifecycle contracts without unbounded package fan-out.
- [ ] #3 Any reused compiled output or archives are validated against the exact release/source, dependency/toolchain/options inputs and artifact identity; stale, missing, changed or deleted inputs invalidate reuse, and retries do not blindly trust version strings or target existence.
- [ ] #4 Packing concurrency is either genuinely bounded and observable or retained as serial with a measured rationale and accurate reporting; concurrent/failing work cannot leak temporary manifest/file-mode edits, race output paths, or change archive contents.
- [ ] #5 Every selected local ecosystem completes artifact construction and validation before the first local registry upload; an npm/Python build or check failure leaves registries untouched by that attempt, while upload failures clearly report partial publication and support recovery without a new release/tag.
- [ ] #6 Existing npm dependency ordering, bounded asynchronous uploads, exact-content retry/staged-version handling, stale-output/import verification, required native prepack hooks, and sibling-process cleanup remain covered and are not weakened for speed.
- [ ] #7 Focused deterministic tests use controlled promises/events for ordering, invalidation, failures and cleanup; real builds/process-overlap benchmarks belong only to explicit smoke validation, and validation evidence distinguishes tests actually run from static review.
- [ ] #8 Update the affected Projen release documentation with measured results, effective concurrency boundaries, cache/artifact reuse conditions and retry behavior; reuse the existing build-only/output and archive-publisher owners rather than adding another release framework.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
