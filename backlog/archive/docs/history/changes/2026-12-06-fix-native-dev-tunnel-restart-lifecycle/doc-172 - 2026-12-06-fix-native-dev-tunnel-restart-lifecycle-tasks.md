---
id: doc-172
title: 2026-12-06-fix-native-dev-tunnel-restart-lifecycle - tasks
type: other
created_date: '2026-12-11T22:45:08Z'
updated_date: '2026-12-11T22:58:47Z'
---
> Imported supporting material for [TASK-12](../../../../tasks/task-12%20-%202026-12-06-fix-native-dev-tunnel-restart-lifecycle.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Tasks

## 1. Capture the native reload regression

- [ ] 1.1 Add an isolated Bun file-change fixture using the native AppKit server, owner tunnel supervisor, and a controlled offline registration service; verify it records backend/client lifetime identities and demonstrates the current in-place-watch cleanup boundary without real credentials or changes to a serving application.
- [ ] 1.2 Add deterministic supervisor/interceptor tests covering pending initialization at stop, repeated stop, cancellation during backoff, and late child start; verify no old-runtime client or retry survives completed cleanup.
- [ ] 1.3 Record the supported Bun/AppKit versions, synchronous watch-kill and asynchronous exit limitations, and the isolated reproduction command in the owning development documentation; verify the commands and paths against the fixture.

## 2. Establish one awaited restart owner

- [ ] 2.1 Update the reusable generated AppKit development command to use the existing `dev:watch` owner around a non-watch backend command; verify generator tests assert a single supervisor, no recursive task, and a usable run-once path.
- [ ] 2.2 Cover the generated command in `projen/test/dev-watch-loop.test.ts` with a backend sidecar that delays shutdown; verify the replacement starts only after the previous process tree exits and a save burst produces one replacement.
- [ ] 2.3 Align the outer watcher shutdown budget with the full core graceful/forced cleanup contract; verify controlled stubborn-child tests report forced termination and cannot exit the watcher while silently leaving owned live descendants.
- [ ] 2.4 Update `projen/README.md` and the owning generated-command documentation to describe the supported reload path and direct raw Bun-watch limitation; verify documented generated task argv and preserve frontend HMR and paused reload behavior.

## 3. Complete tunnel lifecycle and registration recovery

- [ ] 3.1 Correct only the remaining owner supervisor/interceptor cleanup gaps established by group 1, using public core termination and native AppKit hooks; verify stop is idempotent and all initializer/signal/backoff tests pass without depending on asynchronous `exit` work.
- [ ] 3.2 Extend existing Portr retry handling for a controlled remote hostname-release delay; verify the offline fixture observes one local client at a time, explicit pending/retry state, and eventual reacquisition of the same configured hostname without killing unowned processes.
- [ ] 3.3 Separate launch/listener state from verified registration/public-routing state; verify a persistent conflict or wrong-backend response cannot report the tunnel as publicly ready and diagnostics contain no token or session secrets.
- [ ] 3.4 Document shutdown deadlines, expected temporary restart interruption, registration recovery states, and persistent-conflict diagnosis in `packages/js/node/tunnel/README.md`; verify each documented state is exercised by a focused test.

## 4. Verify the complete reload workflow

- [ ] 4.1 Run the isolated generated-command smoke through repeated real backend file edits; verify old backend/client lifetime identities are gone, public routing reaches the new instance, stale-registration recovery requires no manual cleanup, and test cleanup releases its own fixture processes.
- [ ] 4.2 Exercise client-only edits and paused/backend-apply behavior against that workflow; verify the existing frontend HMR semantics do not replace the active tunnel or claim a false public-ready state.
- [ ] 4.3 Add and run an explicitly opted-in live Portr restart smoke using a separately authorized test hostname; verify real public recovery, anonymous protected-route denial, valid-session access to the replacement, and final registration/client cleanup. Report a blocked live prerequisite instead of marking this task complete without evidence.
- [ ] 4.4 Run focused Projen, core process-lifecycle, and tunnel test suites plus applicable generated-artifact/documentation checks; verify no authentication/OBO policy changes or consumer-local workaround is required and attach the validation results to this change.

## Workflow follow-up

- Review this plan before implementing it; these artifacts do not authorize a release, consumer restart, or change to a currently serving tunnel.
- After implementation and validation, release through the owner's normal process only when requested, then migrate consumer owner configuration and verify its local and public endpoints separately.
- Archive after the implementation and live verification requirements are satisfied; leave incomplete work open if native/runtime or remote-registration prerequisites remain unresolved.
