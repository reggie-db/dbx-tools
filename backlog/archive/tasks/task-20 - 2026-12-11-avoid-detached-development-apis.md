---
id: TASK-20
title: 2026-12-11-avoid-detached-development-apis
status: Done
assignee: []
created_date: '2026-12-11T22:46:35Z'
updated_date: '2026-12-11T22:55:30Z'
labels: []
dependencies: []
documentation:
  - >-
    backlog/archive/docs/history/changes/2026-12-11-avoid-detached-development-apis/doc-223
    -
    Migration-source-metadata-openspec-changes-archive-2026-12-11-avoid-detached-development-apis.md
  - >-
    backlog/archive/docs/history/changes/2026-12-11-avoid-detached-development-apis/doc-224
    - 2026-12-11-avoid-detached-development-apis-design.md
  - >-
    backlog/archive/docs/history/changes/2026-12-11-avoid-detached-development-apis/doc-225
    - 2026-12-11-avoid-detached-development-apis-proposal.md
  - >-
    backlog/archive/docs/history/changes/2026-12-11-avoid-detached-development-apis/specs/appkit-dev-loop/doc-226
    - 2026-12-11-avoid-detached-development-apis-specs-appkit-dev-loop-spec.md
  - >-
    backlog/archive/docs/history/changes/2026-12-11-avoid-detached-development-apis/specs/development-persistent-services/doc-227
    -
    2026-12-11-avoid-detached-development-apis-specs-development-persistent-services-spec.md
  - >-
    backlog/archive/docs/history/changes/2026-12-11-avoid-detached-development-apis/doc-228
    - 2026-12-11-avoid-detached-development-apis-tasks.md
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
- [x] #1 1.1 Run the watched backend attached to the supervisor by default, preserving core's existing shutdown and signal policy; verify focused dev-watch signal and restart tests pass for Node and Bun commands.
- [x] #2 1.2 Add a launcher process-group termination test with a listening backend and an independently detached grandchild; verify no stale listener remains and normal restart still stops descendants before rebinding.
- [x] #3 2.1 Run ordinary `commandDevService()` children attached to the supervisor, while preserving the service stop hook and startup cancellation; verify the core service and dev-watch lifecycle tests pass.
- [x] #4 2.2 Add coverage for abrupt process-group termination with a command service and for normal backend-only restarts; verify the service stops on launcher loss but retains its PID across backend restarts.
- [x] #5 2.3 Document the attached default and the optional Bun `--no-orphans` guard for isolated parent death in `projen/README.md`; verify the documented usage and limitation against the actual CLI and a small local Bun fixture.
- [x] #6 3.1 Run focused typecheck, formatting, and the watcher/core lifecycle suites, then exercise a consuming `bun run dev` with Python and TypeScript edits plus normal and abrupt stop; verify both the API port and companion processes are released.
<!-- AC:END -->
