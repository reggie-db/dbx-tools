---
id: doc-228
title: 2026-12-11-avoid-detached-development-apis - tasks
type: other
created_date: '2026-12-11T22:45:49Z'
updated_date: '2026-12-11T22:59:03Z'
---
> Imported supporting material for [TASK-20](../../../../tasks/task-20%20-%202026-12-11-avoid-detached-development-apis.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Tasks

## 1. Watcher-owned backend

- [x] 1.1 Run the watched backend attached to the supervisor by default, preserving core's existing shutdown and signal policy; verify focused dev-watch signal and restart tests pass for Node and Bun commands.
- [x] 1.2 Add a launcher process-group termination test with a listening backend and an independently detached grandchild; verify no stale listener remains and normal restart still stops descendants before rebinding.

## 2. Command services

- [x] 2.1 Run ordinary `commandDevService()` children attached to the supervisor, while preserving the service stop hook and startup cancellation; verify the core service and dev-watch lifecycle tests pass.
- [x] 2.2 Add coverage for abrupt process-group termination with a command service and for normal backend-only restarts; verify the service stops on launcher loss but retains its PID across backend restarts.
- [x] 2.3 Document the attached default and the optional Bun `--no-orphans` guard for isolated parent death in `projen/README.md`; verify the documented usage and limitation against the actual CLI and a small local Bun fixture.

## 3. Integration

- [x] 3.1 Run focused typecheck, formatting, and the watcher/core lifecycle suites, then exercise a consuming `bun run dev` with Python and TypeScript edits plus normal and abrupt stop; verify both the API port and companion processes are released.
