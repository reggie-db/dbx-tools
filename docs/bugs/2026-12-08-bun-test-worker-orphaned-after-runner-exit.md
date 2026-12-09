---
status: investigating
created: 2026-12-08
severity: medium
specs: []
decisions: []
---

# Bun test worker orphaned after runner exit

## Outcome

Open. A Bun test worker from `test:unit:bun` survived after its runner exited,
was reparented to PID 1, and consumed one CPU core for more than eight hours.
The worker was terminated manually. The exact test or Bun failure that left it
running has not been identified.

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
- `projen/src/workspace-validation.ts` owns `BUN_CORRECTNESS_ARGS`, currently
  `--isolate --timeout=0`.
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

Open questions:

1. Did Bun fail to apply its normal internal worker cleanup?
2. Did one test or fixture create a process state that prevented the worker
   from observing runner shutdown?
3. Did termination of an ancestor bypass cleanup that a normal run performs?
4. Does Bun's native `--no-orphans` cover isolated test workers in all relevant
   normal-exit and signal paths?

## Fix

Prefer Bun's native lifecycle owner before adding another process supervisor.

1. Add `--no-orphans` to `BUN_CORRECTNESS_ARGS` in
   `projen/src/workspace-validation.ts` so every generated Bun correctness run
   exits when its parent dies and asks Bun to terminate its descendants on
   exit.
2. Regenerate `.projen/tasks.json` through Projen. Do not edit the generated
   command directly.
3. Add a process-lifecycle smoke test that proves the generated runner does not
   leave a descendant after normal runner exit, `SIGINT`, or `SIGTERM`.
4. Preserve `--timeout=0`; lifecycle cleanup must not become an elapsed-time
   correctness assertion.
5. Preserve the parallel and serial file split, timing capture, sequential
   validation override, and original test exit status.

If the native flag does not cover an internal test worker, extend the existing
`@dbx-tools/core` process owner rather than adding an inline shell trap or a
second local subprocess helper. The fallback supervisor must:

- start the Bun runner in a dedicated process group;
- retain the process identity or group after the root runner exits;
- send `SIGTERM`, wait a bounded shutdown grace, then send `SIGKILL` to
  survivors;
- report surviving PIDs and commands;
- never use broad `pkill`, kill unrelated Bun processes, or recover from
  persisted PIDs from an earlier run.

## Verification

- A smoke fixture leaves a stubborn worker or grandchild behind when launched
  without the fix.
- The generated runner removes that descendant after normal root-runner exit.
- `SIGINT` and `SIGTERM` remove the complete task process tree.
- Parent-launcher exit causes the Bun task and its descendants to exit.
- The test command returns the original success or failure status only after
  lifecycle cleanup completes.
- No matching worker remains with PPID 1 after the smoke cases.
- `DBX_TOOLS_SEQUENTIAL_VALIDATION=1` retains the same cleanup behavior.
- Generated task tests assert `--no-orphans` is present in every Bun
  correctness command.
- Run the focused Projen task-generation tests and the new process-lifecycle
  smoke test.
- Run `bunx projen`, `bun run format:check`, and the project-doc lint.
