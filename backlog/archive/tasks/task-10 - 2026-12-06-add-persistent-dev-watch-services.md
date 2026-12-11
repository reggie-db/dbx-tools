---
id: TASK-10
title: 2026-12-06-add-persistent-dev-watch-services
status: Done
assignee: []
created_date: '2026-12-11T22:46:29Z'
updated_date: '2026-12-11T22:55:25Z'
labels: []
dependencies: []
documentation:
  - >-
    backlog/archive/docs/history/changes/2026-12-06-add-persistent-dev-watch-services/doc-144
    -
    Migration-source-metadata-openspec-changes-archive-2026-12-06-add-persistent-dev-watch-services.md
  - >-
    backlog/archive/docs/history/changes/2026-12-06-add-persistent-dev-watch-services/doc-145
    - 2026-12-06-add-persistent-dev-watch-services-design.md
  - >-
    backlog/archive/docs/history/changes/2026-12-06-add-persistent-dev-watch-services/doc-146
    - 2026-12-06-add-persistent-dev-watch-services-proposal.md
  - >-
    backlog/archive/docs/history/changes/2026-12-06-add-persistent-dev-watch-services/specs/development-persistent-services/doc-147
    -
    2026-12-06-add-persistent-dev-watch-services-specs-development-persistent-services-spec.md
  - >-
    backlog/archive/docs/history/changes/2026-12-06-add-persistent-dev-watch-services/doc-148
    - 2026-12-06-add-persistent-dev-watch-services-tasks.md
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
- [x] #1 1.1 Add `DevService`, `DevServiceContext`, `DevServiceHandle`, and `commandDevService()` to `packages/js/node/core/src/dev-service.ts` with unit tests for readiness, environment export, not-configured, and stop.
- [x] #2 2.1 Add `--watch-service` / `DEV_WATCH_SERVICE` to `DevWatchOptionsSchema` and a resolver for `<module>[#export]` with tests.
- [x] #3 2.2 Start services before the first backend start, merge their environment into every backend start, and stop them after the backend on exit.
- [x] #4 2.3 Pin the AppKit port while services run and retry port claims instead of idling.
- [x] #5 2.4 Align the final shutdown deadline with the backend termination budget and add a bounded service stop budget.
- [x] #6 2.5 Add a loop test proving a service survives backend restarts and is stopped on exit.
- [x] #7 3.1 Update `AGENTS.md` demo paragraph and `projen/README.md` dev:watch section.
- [x] #8 3.2 Regenerate barrels and CLI docs through their owners; run focused tests, lint, and typecheck.
- [x] #9 5.1 Reuse core process snapshots and termination for forced descendant cleanup; add a cancellable parent-exit observer without a service kill API or stale-PID registry.
- [x] #10 5.2 Route repeated interrupts, shutdown deadlines, and launcher loss through cleanup; retain in-flight backend stops and prevent backend startup after shutdown.
- [x] #11 5.3 Cancel command-service readiness safely and cover nested processes, repeated interrupts, pending startup/restart, parent loss, and normal service persistence with focused tests.
- [x] #12 5.4 Update shutdown limits in operational docs, regenerate exports, and run focused lint, format, typecheck, and documentation checks.
<!-- AC:END -->
