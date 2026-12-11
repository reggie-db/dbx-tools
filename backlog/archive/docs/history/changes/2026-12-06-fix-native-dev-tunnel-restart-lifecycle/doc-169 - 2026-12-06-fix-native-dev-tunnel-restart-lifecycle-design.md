---
id: doc-169
title: 2026-12-06-fix-native-dev-tunnel-restart-lifecycle - design
type: other
created_date: '2026-12-11T22:45:06Z'
updated_date: '2026-12-11T22:58:46Z'
---
> Imported supporting material for [TASK-12](../../../../tasks/task-12%20-%202026-12-06-fix-native-dev-tunnel-restart-lifecycle.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Design

## Context

See `proposal.md` for motivation and `specs/development-tunnel-lifecycle/spec.md` for the behavior contract. This is owner-side planning, not an instruction to restart the affected consumer.

### Observed and inspected evidence

- On December 5, 2026, the Lakespan API used `bun --no-orphans --watch --env-file=../../../.env src/server.ts`. PID 85509 remained the backend process across source updates. A prior Portr child, PID 90565, was reported still active after a reload; after its manual termination the remote service continued reporting the subdomain in use. At this audit's read-only snapshot it was defunct under PID 85509, which was listening on `127.0.0.1:8686`. These observations identify a lifecycle/recovery failure, not its complete remote cause.
- Installed `@dbx-tools/*` 0.11.24 matches the current owner paths inspected here. `projen/src/appkit-workspace.ts:93` and `:157` generate `bun --watch server/server.ts`. The consumer adds `--no-orphans`, but an in-place reload is not ordinary process exit or parent death.
- Bun 1.4.4's `src/jsc/PosixSignalHandle.rs:191-203` emits watch-kill-signal handlers synchronously and documents that its caller proceeds directly into reload without yielding. `src/jsc/hot_reloader.rs:569-579` describes reload by `execve`; its grace thread bounds a stuck JS handler, not arbitrary JavaScript promise completion. These are version-specific primary-source findings, not a claim about every Bun release.
- `packages/js/node/tunnel/src/supervisor.ts:66-78` stops retries on a parent signal, while its `exit` listener starts `void terminateChild()`. `processOutcome` resolves immediately on abort at `:139-141`. Actual child termination remains asynchronous through `@dbx-tools/core`. The `exit` callback cannot guarantee completion of that work, and an `execve` reload need not run process-exit cleanup at all.
- `packages/js/node/core/src/exec.ts:311-335` starts asynchronous process-tree shutdown from signal listeners. With another signal listener present, it does not re-raise the signal or take over exiting. That is appropriate composability but is not an await barrier for an in-place watcher.
- Installed native AppKit 0.106.0's `dist/core/lifecycle-manager.js:63-65` handles SIGTERM/SIGINT by starting asynchronous shutdown. Plugin shutdown precedes the `shutdown` event at `:121-125`; the lifecycle-event phase is bounded at two seconds. `packages/js/node/tunnel/src/interceptor.ts:169-186` registers tunnel cleanup on that event and handles late-resolving initializers, so normal awaited shutdown already has part of the correct policy.
- `projen/tasks/dev-watch.ts:396-409` already awaits the core process-tree shutdown before replacing a child. Its final-stop outer deadline at `:604-609` is only two seconds, although its child cleanup allows two seconds for graceful termination plus two seconds for forced termination. This deadline mismatch is a separate owner gap to exercise.
- Existing `packages/js/node/tunnel/test/supervisor.test.ts` uses fake children and manually emits process signals; `projen/test/dev-watch-loop.test.ts` runs a backend fixture without an authenticated native tunnel. Neither proves cleanup across a real Bun file-change reload.
- `packages/js/node/tunnel/src/portr.ts:194-201` treats any response without the generic Portr error header as healthy; `src/interceptor.ts:188` logs a tunnel as bound after starting a supervisor, not after proving remote registration. Those checks do not by themselves prove routing to the current backend.

### Boundary of the conclusion

The owner has a demonstrated unsafe assumption: asynchronous signal/exit cleanup is treated as sufficient for a generated in-place watcher. That is consistent with the observed surviving child. It does not establish whether the remaining remote conflict was a stale lease, server-side cleanup delay, another active owner, or a separate Portr defect. No evidence attributes it to `localhost`, IPv4/IPv6, credentials, or the application identity policy.

## Goals / Non-Goals

**Goals:** Use one native owner for restart ordering; complete or report bounded process cleanup; recover the configured registration; verify public routing and unchanged authentication after source edits.

**Non-Goals:** A custom consumer watcher, shell cleanup hook, copied native lifecycle, persistent external tunnel daemon, changed hostname allocation, unrelated transport retries, production deployment, zero downtime during backend restart, or authentication/OBO redesign.

## Decisions

### 1. Use the existing external development supervisor as the reload barrier

Configure generated watch-enabled development tasks so one `@dbx-tools/projen` supervisor owns a backend command that does not itself use `--watch`. Reuse the existing server-graph and frontend-HMR classification. Generated entry points must not recursively invoke themselves or create two restart owners. Preserve the explicit run-once path.

This permits the current native AppKit hooks and `@dbx-tools/core` termination API to finish before replacement starts. An in-process promise attached to Bun's synchronous watch-kill callback cannot provide that ordering. Increasing a sleep or adding a consumer signal listener is rejected. Direct raw Bun watch is not represented as reliable tunnel lifecycle support unless upstream offers a verified awaited reload barrier.

### 2. Keep shutdown and retry ownership in the existing packages

Audit the actual `stop()` path and reuse its memoized termination, cancellation, and late-initializer handling. Ensure the external owner's final-stop budget covers the child termination sequence instead of exiting during it. An `exit` callback may perform synchronous last-chance actions but must not promise asynchronous resource disposal. Do not introduce a second process-tree implementation.

The current core signal forwarder is not assumed broken merely because a watcher discards its promises. Change core only if the isolated reproduction proves its own documented shutdown contract fails independently of reload.

### 3. Separate launch, registration, and public routing states

Keep registration recovery in the existing Portr supervisor: await old local client termination, launch one new client, and retry transient hostname conflicts with the existing retry/backoff utilities. Do not steal a registration or kill processes outside the recorded lifetime. Track start/retry/registered-or-healthy/failure separately from the backend listener.

Verify routing to a fresh backend instance marker in integration coverage; an auth challenge can prove a protected edge route exists but cannot alone prove it reaches the current instance. Production runtime diagnostics should not publish test markers or leak session/transport credentials. Existing public probe semantics can remain a coarse liveness signal if readiness is explicitly labeled and separately verified.

A remote service cannot be forced to release a hostname by a client promise. Deterministic local termination plus explicit retry/recovery state is the supported guarantee; an unbounded third-party outage is reported, not hidden behind a fabricated success or arbitrary timeout increase.

### 4. Prove the native workflow before changing the consumer

Add deterministic owner tests for stop/initializer/race/deadline behavior and an isolated subprocess smoke test using a real source edit, the generated command, native AppKit startup/shutdown, and the native tunnel supervisor. A controlled offline registration fixture should hold and release a fake hostname independently of local process exit to reproduce delayed release without real credentials.

Run an opt-in live Portr smoke test with explicit test-hostname ownership, checking anonymous denial, valid-session behavior, current-backend routing, and public recovery after repeated backend edits. Test frontend-only edits separately and assert the active child is unchanged. Never run the live test against a teammate's or the currently serving user's hostname by default.

## Risks / Trade-offs

- Removing nested watch changes startup composition -> cover generated task argv, no recursive dev task, run-once behavior, and current browser-HMR/pause semantics.
- Backend reload necessarily interrupts local requests -> retain bounded restart notifications and distinguish this expected interval from a stuck registration.
- Third-party release delay outlives local cleanup -> expose retry state and prove eventual reacquisition in the controlled fixture; do not assert a remote timing guarantee from localhost health.
- Native AppKit's event-phase budget is shorter than some resource shutdown -> rely on the external process-tree owner to finish cleanup and report forced termination; do not patch native lifecycle internals.
- Authentication changes are concurrent in another proposal -> treat that change as an independent dependency only for the live identity fixture and preserve current gate behavior throughout.

## Migration Plan

1. Reproduce the in-place-watch child survival and missing await boundary in an isolated owner fixture, without modifying the running consumer.
2. Implement the single-supervisor generated workflow and focused lifecycle/recovery corrections after this plan is approved.
3. Validate deterministic lifecycle tests, generated commands, frontend classification, and the opt-in repeated-restart smoke.
4. Release through the normal owner process, then have consumers adopt the generated task/configuration through their owner definitions. Do not hand-edit generated tasks or installed packages.
5. If regressions appear, retain the supported run-once/no-watch development mode while correcting the owner; do not compensate with insecure gates or unowned process cleanup.
