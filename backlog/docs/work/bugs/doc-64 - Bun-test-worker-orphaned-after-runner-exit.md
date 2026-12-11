---
id: doc-64
title: Bun test worker orphaned after runner exit
type: other
created_date: '2026-12-11T22:43:49Z'
updated_date: '2026-12-11T22:47:50Z'
---
> Imported supporting material for [TASK-81](../../../tasks/task-81%20-%20Bun-test-worker-orphaned-after-runner-exit.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

---
status: fixed-unverified
created: 2026-12-08
severity: medium
specs: [projen/README.md]
decisions: []
---

# Bun test worker orphaned after runner exit

## Outcome

Mitigated with Bun's native `--no-orphans` guard on every generated Bun
correctness command. Controlled smoke tests verify Bun worker and Bun descendant
cleanup after normal completion, failure, signals, abrupt runner loss, and
launcher loss. The original CPU-spin trigger has not been reproduced, so the
investigation remains open.

The native guard is not a complete cross-runtime supervisor. A separate probe
found that a descendant which removes its inherited Bun guard can survive
`SIGINT` or `SIGTERM` shutdown. Closing that broader gap requires work in the
existing core process owner rather than another test-runner wrapper.

## Symptom

The generated parallel Bun unit task stopped producing output and its main test
runner later exited, but one isolated worker remained:

```text
bun.exe test --test-worker --isolate --timeout=0 --max-concurrency=20 --jsx-runtime=automatic
```

The worker had PPID 1 and remained at approximately 100% CPU. Because its
original parent had exited, ordinary child cleanup from the invoking shell no
longer applied.

This is a developer-machine resource leak. A single occurrence consumes one
core indefinitely and can be mistaken for a current test run.

## Reproduction

A deterministic reproduction is not yet available. The observed incident
started from:

```sh
set -o pipefail
bun run test:unit:bun > .tmp/presentation-refactor-test-unit-bun.log 2>&1
```

The generated task expands to a parallel isolated Bun run followed by the
serial-only files:

```sh
bun test --parallel --isolate --timeout=0 ...
bun test --isolate --timeout=0 ...
```

The parallel runner is the observed source of the orphan. The following cases
need separate reproduction attempts:

1. Let the complete parallel suite finish normally and inspect for surviving
   `--test-worker` processes.
2. Send `SIGTERM` and `SIGINT` to the task shell and runner while several test
   workers are active.
3. Terminate the launcher above the task shell and verify whether Bun's worker
   tree observes the parent exit.
4. Run a process-lifecycle smoke fixture whose test runner exits while a
   stubborn descendant remains.

## Evidence

- Incident date: December 8, 2026.
- Worker PID: `60771`.
- Worker start: `2026-12-08 14:12:11 -0500`.
- Worker working directory: the dbx-tools repository root.
- Worker executable: `node_modules/bun/bin/bun.exe`.
- Worker state after the runner exited: PPID 1, approximately 100% CPU.
- The main Bun test runner exited at approximately
  `2026-12-08 14:23:53 -0500`; the worker remained alive until it was manually
  terminated more than eight hours after its start.
- Recorded launch chain:

  ```text
  Codex app-server
  └─ zsh
     └─ bun run test:unit:bun
        └─ projen test:unit:bun
           └─ generated task shell
              └─ Bun parallel test runner
                 └─ Bun test worker 60771
  ```

- The captured log is
  `.tmp/presentation-refactor-test-unit-bun.log`. It stopped changing at
  `2026-12-08 14:12:32 -0500` and has no test-run completion summary.
- The last visible area includes `projen/test/dev-watch.test.ts`, but that does
  not establish which test or runtime path caused the worker to spin.
- `projen/src/project-js.ts` owns generation of `test:unit:bun`.
- `projen/src/workspace-validation.ts` owns `BUN_CORRECTNESS_ARGS`. At the time
  of the incident it contained only `--isolate --timeout=0`.
- The generated command is visible in `.projen/tasks.json`; that file is
  derived and is not the fix location.
- The pinned workspace Bun currently documents this native option:

  ```text
  --no-orphans  Exit when the parent process dies, and on exit kill every descendant.
  ```

- After PID `60771` was terminated, no other
  `bun.exe test --test-worker` process remained.

## Root cause

Not confirmed.

The confirmed failure mode is that the parallel Bun runner exited without
terminating one internal test worker. The worker then became a child of PID 1
and continued executing.

`--timeout=0` removes the per-test elapsed-time cutoff, so the orphan had no
runner deadline after losing its parent. This is intentional correctness-test
policy and is not by itself evidence of the defect. Correctness tests must not
gain arbitrary elapsed-time assertions to mask a process-lifecycle failure.

The current inline shell task records the runner's exit status but does not
establish or verify a post-run process-tree invariant. The existing
`@dbx-tools/core` process execution owner can terminate a live child tree on
signals or explicit shutdown. Its current shutdown path returns when the root
child has already exited, so it should not be assumed to clean a worker that
has already been reparented.

Remaining questions:

1. Did Bun fail to apply its normal internal worker cleanup?
2. Did one test or fixture create a process state that prevented the worker
   from observing runner shutdown?
3. Did termination of an ancestor bypass cleanup that a normal run performs?
4. Does the native guard prevent recurrence in the full suite when the original
   CPU-spin trigger occurs?

## Fix

### Implemented native mitigation

- `BUN_CORRECTNESS_ARGS` now contains
  `--no-orphans --isolate --timeout=0`. Package, parallel, serial, integration,
  focused, and changed Bun runs reuse this owner.
- Root and package task manifests are regenerated through Projen.
- Task-generation tests cover every emitted Bun correctness command, including
  both halves of the parallel/serial split and mixed Bun/Vitest packages.
- Dynamic runner tests capture the actual selected Bun arguments with sequential
  validation both enabled and disabled.
- `projen/test/bun-test-lifecycle.smoke.test.ts` exercises the native runner with
  a signal-resistant Bun descendant. It clears inherited guard configuration at
  the runner boundary, so the child runner's explicit flag enables protection.
  Bun then propagates that protection to its workers and descendants normally.
- Per-test deadlines remain disabled. The parallel/serial split, timing capture,
  sequential override, and existing task status aggregation are unchanged.

### Remaining broader lifecycle work

The same fixture was also probed with the descendant's inherited guard
explicitly removed. Normal exit, runner loss, and launcher loss cleaned it up,
but `SIGINT` and `SIGTERM` could leave that descendant running. Those probes were
cleaned up using only PIDs created by the fixture.

If cleanup of unguarded or non-Bun descendants is required, extend the existing
`@dbx-tools/core` process owner rather than adding an inline shell trap or a
second local subprocess helper. This is outside the native-flag mitigation. The
process owner would need to:

- start the Bun runner in a dedicated process group;
- retain the process identity or group after the root runner exits;
- send `SIGTERM`, wait a bounded shutdown grace, then send `SIGKILL` to
  survivors;
- report surviving PIDs and commands;
- never use broad `pkill`, kill unrelated Bun processes, or recover from
  persisted PIDs from an earlier run.

## Verification

The focused task-generation, test-selection, mixed-runner, and process-lifecycle
suites pass: 36 tests across four files. The lifecycle suite verifies:

- An unprotected runner leaves its Bun descendant alive; fixture cleanup removes
  it.
- Protected parallel, sequential (`--parallel=1`), and serial runners remove the
  recorded worker and descendant after success, failure, `SIGINT`, and `SIGTERM`.
- A protected parallel runner also cleans up after its launcher or the runner
  itself receives `SIGKILL`.
- Normal success and failure preserve native exit status.

This verifies controlled Bun process cleanup, not the cause of the original
eight-hour CPU spin or arbitrary cross-runtime descendant cleanup.

Focused source/test typechecking, ESLint, formatting, synthesis, generated-task
comparison, and documentation link checks pass. Project-doc lint reports only
pre-existing missing metadata in archived items; none are changed here.
