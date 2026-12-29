---
id: TASK-109
title: Improve local release efficiency with measured builds and safe artifact reuse
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-14T21:00:49Z'
updated_date: '2026-12-29T01:31:54Z'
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
- [x] #1 Record reproducible phase timings and peak-memory comparisons for current compilation versus relevant prior/bounded alternatives, separating cold builds, warm unchanged retries, changed/deleted-source builds, packing, registry checks/uploads, and optional deploy vendoring; identify source/toolchain/cache inputs and do not infer speed from log order or worker counts.
- [x] #2 The selected build path demonstrates a measured benefit on an explicitly documented representative workload, avoids unnecessary compiler/process or private-demo/tooling work unless required, and retains the owning root/package lifecycle contracts without unbounded package fan-out.
- [x] #3 Any reused compiled output or archives are validated against the exact release/source, dependency/toolchain/options inputs and artifact identity; stale, missing, changed or deleted inputs invalidate reuse, and retries do not blindly trust version strings or target existence.
- [x] #4 Packing concurrency is either genuinely bounded and observable or retained as serial with a measured rationale and accurate reporting; concurrent/failing work cannot leak temporary manifest/file-mode edits, race output paths, or change archive contents.
- [x] #5 Every selected local ecosystem completes artifact construction and validation before the first local registry upload; an npm/Python build or check failure leaves registries untouched by that attempt, while upload failures clearly report partial publication and support recovery without a new release/tag.
- [x] #6 Existing npm dependency ordering, bounded asynchronous uploads, exact-content retry/staged-version handling, stale-output/import verification, required native prepack hooks, and sibling-process cleanup remain covered and are not weakened for speed.
- [x] #7 Focused deterministic tests use controlled promises/events for ordering, invalidation, failures and cleanup; real builds/process-overlap benchmarks belong only to explicit smoke validation, and validation evidence distinguishes tests actually run from static review.
- [x] #8 Update the affected Projen release documentation with measured results, effective concurrency boundaries, cache/artifact reuse conditions and retry behavior; reuse the existing build-only/output and archive-publisher owners rather than adding another release framework.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Benchmark b41707671 in a detached frozen-install worktree: root vs selected projects and bounded alternative; sample tree RSS and check changed/deleted output, pack, read-only checks, offline upload proxy and staging.
2. Apply measured compile scope through the generated root owner, keep fresh emission and verify outputs. Use isolated packing and measure effective concurrency.
3. Stage build-only npm/Python results per attempt and gate supervised upload on all validations. Preserve content checks, recovery and native vendoring.
4. Exercise deterministic failure paths and explicit smoke cases, typecheck and verify docs; record limits and scoped commit.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Baseline 2026-12-28: b41707671 (0.11.102), detached worktree, bun install --frozen-lockfile (isolated links/global store), M4 Pro 14 CPUs/48 GiB macOS, Bun 1.4.5, Node 25.9.0, TypeScript 5.9.3, uv 0.11.28. Python time.monotonic and ps -axo ppid=,pid=,rss= every ~150ms summing descendants and launchers, seconds/peak MiB (sampling can miss short processes or count shared pages twice). One pass/layout under normal concurrent load. Generated .projen/tasks.json compile via bun run compile (57); filter ordered projects with ./lib/ publishConfig (50) via bunx tsc --build; same list split alternating into two simultaneous invocations. No TS references in those projects. Cold remove all member lib and .tmp/tsbuildinfo, then unchanged native incremental (diagnostic only), unchanged release retry, add packages/js/shared/core/src/t109-probe.ts exporting const releaseProbe = 109, delete probe. Last three each remove selected lib and configured build info before compilation. Root 91.74/3286, 0.77/261, 66.20/3415, 66.08/3192, 67.82/3364. Selected 66.88/3280, 0.39/96, 66.57/3314, 66.85/3296, 67.07/3293. Two groups 42.00/5487, 0.38/224, 42.68/5150, 42.99/5619, 41.52/6018. All exited 0. SHA256 concatenated sorted paths and bytes of selected lib trees (config order) 7550b72b… in each clean state, a303b943… with probe, back to 7550b72b… after deletion.
Original build-only publish.ts 0.11.102 --skip-compile --output (two fresh directories) 15.76/179 and 15.55/180, 55 byte-identical tarballs. 55/55 publishedNpmRelease reads of localhost:4873 with content, four workers, 11.27/115. Offline publish-npm.ts --directory <output> --version 0.11.102 --dry-run 9.66/414. UV_OFFLINE=1 publish-python.ts 0.11.102 --output (2 wheels and 2 sdists, Twine) 1.38/149; uvx --from devpi-client devpi upload --index <local> --from-dir --dry-run <output> 0.39/74. withStagedWorkspaceManifests + vendorWorkspaceDependencies(packages/demo) after two-group compile (other roots cold) 36.77/3078 for 46 archives. No deployment. Actual upload latency unmeasured by request; dry runs cover client and scheduling overhead only.

Implementation evidence (2026-12-28, same worktree, machine and toolchain; seconds/peak MiB; load average 5-12 from other work):
- Prior layout, one filtered package compile per process: cold 34.97/12631, retry 37.33/12730, same lib digest 7550b72b. Rejected because processes and memory grow with the workspace.
- Compile and pack, alternating old/new: old 90.69/3449 and 93.46/3521; new 47.99/5412 and 52.06/4973; final code 51.07/5838. New path limited to one compiler 80.96/3112. 54 of 55 archives are byte-identical to the baseline; the other is @dbx-tools/projen, which contains this change.
- Pack and check only: 7.79, 7.50, 7.33 (173 MiB). Prototype with 1/2/4 workers: 5.91/4.78/4.76, so packing stays serial.
- Clean compile and pack, then demo vendoring, two runs: old 116.66+14.94 and 117.60+14.77; new 51.23+30.03 and 51.73+27.64. Vendoring alone is slower after the narrower compile; the total is lower.
- Practice publication of all 55 npm packages and 4 Python files through publishLocalRelease, against an in-memory npm registry and a recording devpi stand-in: SIGTERM during compilation made 0 uploads and left no compilers or staging files; a refused package stopped npm after 13 stored packages and named npm as possibly partial and Python as complete; the retry uploaded the other 42; another retry uploaded 0.

Decisions: archives and compiled output are never reused between attempts, so there is no cache key to validate. Local publication now requires a clean checkout at the tagged commit before building and again before uploading. --skip-compile is limited to the GitHub Actions archive job.

Validation run on the final code: projen unit tests plus the two root policy tests, 196 pass and 1 fail; all projen smoke tests, 172 pass and 0 fail; ESLint, Prettier, production TypeScript, docs:link-check and docs:check-readme-policy pass. Two failures also occur at b41707671 and are outside this task: shared-core usage reports options.DatabricksProfileListSchema as unused, and test TypeScript reports packed-consumer.smoke.test.ts(109,22).

Not run or measured: real registry uploads and their latency, a release, a deployment, the GitHub Actions release workflow, Linux, and hosts below the 12 GiB threshold (the single-compiler path was measured through DBX_TOOLS_SEQUENTIAL_VALIDATION=1). Repeating a Python upload against a non-volatile devpi index was not tested. Research docs 395 and 398 were left unchanged and still describe the state before this work.

Integrated verification at b51b4a90a: release, local-publish, publish, CLI dependency and shared-core usage checks all passed (96/96). The scanner failure from the isolated benchmark checkout was fixed and regression-tested in TASK-90.10.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Local release compile and pack dropped from 91-93 s to 48-52 s for 55 npm packages. Release builds now compile only the 50 published TypeScript projects in two compiler processes instead of all 57 roots in one, and pack from private copies. Peak memory rose from about 3.4 GiB to 5-6 GiB, so machines with less than 12 GiB use one compiler.

npm and Python archives must both build and pass checks before either registry receives an upload. A failed upload names what may be partially published, and projen/tasks/local-publish.ts retries the tagged release without another bump or tag. Every attempt rebuilds from clean output.

Local publication now stops if the checkout is not clean at the tagged commit. No real registry upload, release or deployment was run.
<!-- SECTION:FINAL_SUMMARY:END -->
