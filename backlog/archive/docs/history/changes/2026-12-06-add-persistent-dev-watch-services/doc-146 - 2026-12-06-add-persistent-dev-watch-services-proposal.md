---
id: doc-146
title: 2026-12-06-add-persistent-dev-watch-services - proposal
type: other
created_date: '2026-12-11T22:44:50Z'
updated_date: '2026-12-11T22:58:39Z'
---
> Imported supporting material for [TASK-10](../../../../tasks/task-10%20-%202026-12-06-add-persistent-dev-watch-services.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Proposal

## Why

`dev:watch` restarts the AppKit backend on server-file changes. Its shutdown budget and port-claim retries must accommodate backend process-tree cleanup. Some development processes, such as a local database, should live for the whole development session rather than for one backend instance. Tunnel management remains independent of the watcher: AppKit apps can use the in-process interceptor, while a standalone `dbx tunnel` can front a separately running app.

## What Changes

- Add an in-process `DevService` contract to `@dbx-tools/core`: a named service started once with the supervisor context (cwd, pinned backend port, abort signal) that resolves to a handle with optional environment exports and `stop()`. Add `commandDevService()` for plain command-backed services such as a database.
- Add a `--watch-service <module>[#export]` option (environment `DEV_WATCH_SERVICE`) to `dev:watch`, following the existing `--watch-include` pattern. The supervisor resolves each module from its working directory, starts the services before the first backend start, merges their exported environment into every backend start, keeps them across restarts, and stops them after the backend on exit.
- While any service is running, the supervisor pins the AppKit listen port: it waits for the previous backend's port instead of moving to another one. Port claim failures retry instead of leaving the supervisor idle.
- Align the final shutdown deadline with the backend's graceful plus forced termination budget, then stop services with their own bounded budget.
- Reuse core process-tree termination for repeated interrupts and shutdown deadlines, including detached descendants. Watcher parent loss enters the same shutdown path. Do not add a separate kill method to service handles or persist PIDs for next-start cleanup.

## Capabilities

### New Capabilities

- `development-persistent-services`: Generic supervisor-owned development services that outlive backend restarts.

### Modified Capabilities

None.

## Impact

- Owner areas: `packages/js/node/core/src/dev-service.ts`, `projen/tasks/dev-watch.ts`, `projen/src/dev-watch*.ts`, their tests, the projen README, and `AGENTS.md`'s demo paragraph.
