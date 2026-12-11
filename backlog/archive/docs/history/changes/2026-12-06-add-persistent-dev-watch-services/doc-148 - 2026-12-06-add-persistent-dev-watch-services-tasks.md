---
id: doc-148
title: 2026-12-06-add-persistent-dev-watch-services - tasks
type: other
created_date: '2026-12-11T22:44:51Z'
updated_date: '2026-12-11T22:58:40Z'
---
> Imported supporting material for [TASK-10](../../../../tasks/task-10%20-%202026-12-06-add-persistent-dev-watch-services.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Tasks

## 1. Contract

- [x] 1.1 Add `DevService`, `DevServiceContext`, `DevServiceHandle`, and `commandDevService()` to `packages/js/node/core/src/dev-service.ts` with unit tests for readiness, environment export, not-configured, and stop.

## 2. Supervisor

- [x] 2.1 Add `--watch-service` / `DEV_WATCH_SERVICE` to `DevWatchOptionsSchema` and a resolver for `<module>[#export]` with tests.
- [x] 2.2 Start services before the first backend start, merge their environment into every backend start, and stop them after the backend on exit.
- [x] 2.3 Pin the AppKit port while services run and retry port claims instead of idling.
- [x] 2.4 Align the final shutdown deadline with the backend termination budget and add a bounded service stop budget.
- [x] 2.5 Add a loop test proving a service survives backend restarts and is stopped on exit.

## 3. Wiring and docs

- [x] 3.1 Update `AGENTS.md` demo paragraph and `projen/README.md` dev:watch section.
- [x] 3.2 Regenerate barrels and CLI docs through their owners; run focused tests, lint, and typecheck.

## 5. Shutdown review

- [x] 5.1 Reuse core process snapshots and termination for forced descendant cleanup; add a cancellable parent-exit observer without a service kill API or stale-PID registry.
- [x] 5.2 Route repeated interrupts, shutdown deadlines, and launcher loss through cleanup; retain in-flight backend stops and prevent backend startup after shutdown.
- [x] 5.3 Cancel command-service readiness safely and cover nested processes, repeated interrupts, pending startup/restart, parent loss, and normal service persistence with focused tests.
- [x] 5.4 Update shutdown limits in operational docs, regenerate exports, and run focused lint, format, typecheck, and documentation checks.
