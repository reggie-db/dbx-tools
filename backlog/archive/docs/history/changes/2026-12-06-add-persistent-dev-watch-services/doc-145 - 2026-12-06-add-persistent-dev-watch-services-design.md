---
id: doc-145
title: 2026-12-06-add-persistent-dev-watch-services - design
type: other
created_date: '2026-12-11T22:44:49Z'
updated_date: '2026-12-11T22:58:39Z'
---
> Imported supporting material for [TASK-10](../../../../tasks/task-10%20-%202026-12-06-add-persistent-dev-watch-services.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Design

## Context

See `proposal.md`. Evidence gathered on December 5, 2026, from this branch:

- `bun run demo` runs `scripts/run-demo.ts`, which spawns `projen/tasks/dev-watch.ts`, which spawns `bun --cwd packages/demo server/server.ts` detached with no nested `--watch`.
- `dev-watch.ts` stops the backend with `shutdown({ terminateTimeout: 2000, killTimeout: 2000 })` but races final shutdown against a 2-second sleep before `process.exit`.
- `claimPorts()` moves the backend to another port when the previous one does not free within 5 seconds, and on failure sets the phase to `exited` with no retry.

## Goals / Non-Goals

**Goals:** Make long-lived development processes pluggable and remove shutdown and port-claim stuck states.

**Non-Goals:** Tunnel lifecycle ownership; persistent services across `dev:watch` restarts (no pidfile reattachment); changing raw `bun --watch` behavior of the generated `dev` task; zero-downtime backend restarts.

## Decisions

### 1. Contract lives in `@dbx-tools/core` as plain interfaces

`DevService`, `DevServiceContext`, and `DevServiceHandle` are in-process behavioral contracts, so they are TypeScript interfaces without Zod. `@dbx-tools/projen` already depends on core. `start()` resolves when the service is ready for the backend, or to `undefined` when the service is not configured, so a service can be listed unconditionally.

`commandDevService()` covers command-backed services: it spawns one process tree with the core `spawn`, polls an optional readiness predicate, exports fixed environment, and stops through the core process-tree shutdown. It does not restart a crashed process; that is reported.

### 2. Services are selected with a `dev:watch` option

`--watch-service` is a repeatable string option with environment `DEV_WATCH_SERVICE`, declared in `DevWatchOptionsSchema` like `--watch-include`. Each value is `<module>[#<export>]`; the export defaults to `default` and may be one service or an array. Modules resolve from the supervisor's working directory with Bun's resolver, so package specifiers resolve against the consuming workspace rather than the installed projen package. `--watch-disable` runs the command once without services.

### 3. Supervisor lifecycle

1. Claim AppKit ports (when the command is an AppKit app).
2. Start services sequentially with the claimed app port and an abort signal. A failing service is logged and skipped; its environment is not exported, so the backend falls back to in-process behavior.
3. Start the backend with service environment merged after `process.env` and before the supervisor's own port and state variables.
4. On restart, stop and start only the backend. With any service running, the app port is pinned: claiming waits for the same port and retries with a logged warning instead of moving or idling.
5. On exit, stop the backend within the full graceful plus forced budget, then stop services in reverse start order within their own budget. A service whose start completes after shutdown begins is stopped immediately.

### 4. Shutdown review

Keep one process-tree implementation in core. A second interrupt or a shutdown
deadline stops service restart loops and asks core to force-stop the supervisor's
current descendants, including detached processes. In-progress core shutdowns
are escalated using their retained process identities, so reparented grandchildren
are not lost when a backend exits during cleanup. Service handles keep their
existing `stop()` contract; they do not gain a parallel `kill()` API. A shutdown
that overlaps a backend restart awaits the already-running backend stop.

Core also provides a cancellable parent-exit observer. If the demo launcher dies,
the watcher follows its ordinary shutdown path. Startup and port-claim work must
not start a backend after shutdown begins. Aborted command-service startup must
stop its process, including when a readiness predicate is still pending.

A stale-PID registry is excluded. It adds persisted process identities and
cross-session cleanup policy without cleaning anything at the time of a crash.
`SIGKILL` delivered directly to the watcher cannot run JavaScript cleanup; an
independent guardian or OS service manager would be needed for that guarantee.
Resources outside the OS process tree, such as a Docker daemon's containers,
remain the service's responsibility and require a working `stop()` hook.

## Risks / Trade-offs

- A pinned port that another process holds indefinitely blocks the backend; the supervisor logs the port and keeps retrying, and the user can stop it.
- Module specifiers are code execution by configuration; they come only from the developer's own args or environment, the same trust boundary as the supervised command.
