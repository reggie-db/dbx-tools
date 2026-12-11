---
id: doc-225
title: 2026-12-11-avoid-detached-development-apis - proposal
type: other
created_date: '2026-12-11T22:45:46Z'
updated_date: '2026-12-11T22:59:02Z'
---
> Imported supporting material for [TASK-20](../../../../tasks/task-20%20-%202026-12-11-avoid-detached-development-apis.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Proposal

## Why

The development watcher starts its API in a detached process group. Its normal shutdown handles descendants, but an abrupt watcher termination cannot run that cleanup and can leave a stale API bound to the development port. A consuming app should not need a second process manager or a local parent-death workaround to avoid that failure.

## What Changes

- Keep watched API processes attached to the supervisor's process group by default, while preserving bounded process-tree shutdown on normal restarts and exit.
- Preserve generic `@dbx-tools/core` spawn semantics for callers that deliberately request detachment; change the development watcher policy, not all subprocesses.
- Account for supervised companion commands, including persistent self-watching build services, during normal and abrupt shutdown.
- Evaluate Bun's `--no-orphans` as a Bun-specific fallback for parent death, without requiring it for Python, Node, or other runtimes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `development-persistent-services`: Clarify lifecycle containment when a watcher or its launcher is terminated abruptly.
- `appkit-dev-loop`: Require watched backends to avoid detached-process orphaning while retaining orderly restart semantics.

## Impact

- `projen/tasks/dev-watch.ts` and focused lifecycle tests; `@dbx-tools/core` process-tree termination remains the shutdown owner.
- Development task documentation and consumer tasks that currently compensate for detached APIs.
- No change to deployed AppKit runtime processes or generic `spawn()` callers.
