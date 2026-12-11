---
id: doc-224
title: 2026-12-11-avoid-detached-development-apis - design
type: other
created_date: '2026-12-11T22:45:46Z'
updated_date: '2026-12-11T22:59:02Z'
---
> Imported supporting material for [TASK-20](../../../../tasks/task-20%20-%202026-12-11-avoid-detached-development-apis.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Design

## Context

`@dbx-tools/core` defaults a child with `forwardTerminationSignals: false` to `detached: true` on POSIX. `dev:watch` uses that mode for its backend so it can handle signals itself; `commandDevService()` also creates a separate process group. Core's snapshot-based `shutdown()` reliably stops normal trees, but a watcher killed with `SIGKILL` cannot call it. The existing lifecycle tests exercise graceful signals, repeated interrupts, detached grandchildren, and parent loss, not uncatchable watcher death followed by a process-group kill. See the proposal and spec deltas.

## Goals / Non-Goals

**Goals:**

- A development launcher owns one process group for the watcher, API, and ordinary command services; ordinary shutdown still uses core's descendant-aware stop.
- A backend written in Python, Node, or Bun follows the same default lifecycle.
- A Bun child may add `--no-orphans` where it helps with isolated direct-parent death, but that flag does not define the cross-runtime contract.

**Non-Goals:**

- Change generic `spawn()` default detachment, production daemon/service behavior, or explicitly detached external resources.
- Promise cleanup after an isolated `SIGKILL` of the watcher without group termination or a child-side parent-death guard.
- Persist process IDs for next-start killing.

## Decisions

1. Pass `detached: false` explicitly for the backend spawn and for the plain-command dev-service spawn. This keeps the policy at the development supervisor boundary and leaves `@dbx-tools/core` reusable by callers that need independent process groups. Avoid changing core's global default or using `process.kill(-pid)` as a new process-manager implementation.
2. Keep existing `shutdown()` and repeated-interrupt paths. Core still discovers detached grandchildren, signals in descendant-first order, and escalates after its deadlines. An attached root is not a reason to remove those safeguards.
3. Test the actual launcher/worker topology with a backend and a command service that listen or write PID state. Cover graceful stop, restart, launcher loss, group termination, and independently detached grandchildren. Assert no stale listener, not merely that the root child exited. Avoid elapsed-time assertions; wait for observable PID/port state.
4. Document Bun's `--no-orphans` as an optional additional guard, not an automatic wrapper around arbitrary commands. A local Bun 1.4.4 probe showed a detached Bun child with that flag exit after only its parent was killed. It cannot be injected into Python/Node argv, does not make `SIGKILL` catchable, and does not replace the process-group contract. Keep the CLI runtime-agnostic.

## Risks / Trade-offs

- [Terminal sends Ctrl-C to the shared process group] → The watcher and children may receive it together. Verify bounded shutdown and idempotence; core's process snapshot remains responsible for descendants not in that group.
- [A child creates its own session or daemon-owned resource] → Group termination cannot reach it; core's live tree cleanup handles normal exit, and independently owned resources require an explicit stop hook.
- [Only the watcher is force-killed, not its group] → It cannot run cleanup; recommend Bun's optional guard for Bun commands or an equivalent runtime-owned parent-loss behavior where required, rather than pretending the supervisor can handle an uncatchable signal.

## Migration Plan

Implement and validate the dbx-tools owner first, release it normally, then remove per-consumer workarounds after upgrading their pinned version. Consumers using an intentionally detached child retain an explicit opt-in. A rollback restores the previous watcher policy; no persisted state or data migration is involved.
