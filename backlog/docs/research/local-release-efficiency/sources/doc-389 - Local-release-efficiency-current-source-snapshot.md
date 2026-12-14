---
id: doc-389
title: Local release efficiency - current source snapshot
type: other
created_date: '2026-12-14T21:00:26Z'
updated_date: '2026-12-14T21:00:45Z'
---
# Current source snapshot

- Source ID: src-checkout.
- Publisher: dbx-tools repository maintainers.
- Type: primary repository source snapshot, tests, and associated task records.
- Identity: commit `826dfc6c5fd52899865bc0a43d57a8562003916b`, tag `v0.11.69`.
- Published/accessed: 2026-12-14 / 2026-12-14.
- Independence group: dbx-tools repository; the tests and task records are not independent corroboration.
- Credibility 5/5: direct executable source. Recency 5/5: current inspected release. Relevance 5/5: exact local release owners.

## Evidence locations and findings

1. `projen/tasks/local-publish.ts`, `publishLocalRelease()` and `awaitLocalPublishers()`: starts npm and Python subprocesses before awaiting them together. A failure shuts down live siblings; cancellation does not roll back successful uploads.
2. `projen/tasks/publish.ts`, `clearCompiledPublishOutput()` and `main()`: by default deletes selected published `lib/` output and corresponding incremental build-info files, then runs one root compile. The `--skip-compile` branch checks target existence, not source freshness or artifact provenance.
3. `.projen/tasks.json`, root compile definition: 57 tsconfig roots, including demo, root tooling, and Projen. The log's 50 publishable compiled packages is not the total number of compiler roots. `projen/src/project-js.ts`, `WorkspaceValidationTasks`, owns generation.
4. `projenrc/release.ts`: `RELEASE_VALIDATION_TASKS = ["test"]`. The normal root test gate excludes compilation; there is no evidence that local publication simply repeats a TypeScript compile already performed by that gate.
5. `projen/tasks/publish.ts`, packing callback; `projen/src/npm-packaging.ts`, `packNpmPackage()`; `projen/src/_task-command.ts`; `packages/js/shared/core/src/async-utils.ts`, `mapConcurrent()`: the nominal four-worker packing callback has no asynchronous work and calls `spawnSync`. Pack subprocesses therefore do not overlap within this process. `async` syntax alone does not make blocking work concurrent.
6. `packNpmPackage()` temporarily changes package manifests and file modes, restoring them in `finally`. Any concurrency change must preserve restoration and isolate mutable package state; do not overlap independent release/deploy operations in the same checkout blindly.
7. `projen/tasks/publish-npm.ts`: uploads are genuinely asynchronous, default to four workers, and run in dependency/optional-dependency layers. Every layer completes before the next starts. `projen/src/npm-release.ts` owns archive identity, exact-match recovery, and staged-version conflict handling.
8. `projen/src/python-packaging.ts`: builds selected Python projects serially into temporary staging, checks all distributions with Twine, then uploads with devpi. Local ecosystems have no shared all-artifacts-valid barrier, so Python can publish while npm compilation is unfinished.
9. `projen/tasks/release.ts`: local publication follows the release commit/tag push; requested demo deployment follows local publication. npm archive recovery checks happen after compilation/packing, so a repeated version can still rebuild before skipping uploads.
10. `projen/src/workspace-vendor.ts`: requested AppKit vendoring can invoke another root compile, then all selected native prepack hooks; generated hooks reuse that compile. This additional pass may be incremental, but its cost was not measured.
11. `projen/src/release.ts`: remote npm/Python/docs jobs already build separate artifacts concurrently; npm packaging uses `--skip-compile` after an explicit build. Existing build-only/output and archive-publisher owners should be reused.
12. `projen/test/local-publish.test.ts`, `projen/test/publish-task.smoke.test.ts`, `projen/test/publish.test.ts`, `projen/test/workspace-vendor.smoke.test.ts`, and `projen/test/npm-release.smoke.test.ts` identify regression surfaces for cancellation, stale output, root compilation, hooks, and identity/recovery. Inspected only; not executed for this documentation task.

## Related work and documentation
TASK-102 removed duplicate broad validation; TASK-103 replaced package compile fan-out. Both are Done and should not be reopened or duplicated. `projen/README.md` describes the current local concurrency. Historical specification doc-271 has statements superseded by newer code and tasks; do not use it alone as the current contract.

## Limitations
Static control-flow evidence proves which operations can overlap, not comparative wall time or peak memory. No build, publish, release, deployment, or registry query was run. Actual compiler input duplication and required closure/hook semantics remain implementation-time questions.
