---
updated_date: '2027-01-02T18:48:02Z'
id: decision-4
title: Keep the current development and release entrypoints
date: '2026-12-28T23:53:31Z'
status: accepted
---
## Context

<!-- SECTION:CONTEXT:BEGIN -->
TASK-79 and doc-61 asked whether native Projen and Bun could replace the existing commands. The watcher moved to @dbx-tools/dev in 885a36814. On v0.11.102 the watch-loop and watch-shutdown smoke suites passed 15 tests, including backend restart, linked edits, UI exclusion, persistent services and shutdown during a restart. The dev command delegates UI HMR to Vite and supports running without the watcher.
<!-- SECTION:CONTEXT:END -->

## Decision

<!-- SECTION:DECISION:BEGIN -->
Keep the @dbx-tools/dev Commander program as the owner of direct and forwarded command syntax. Projen invokes it; dbx forwards to it. Keep dependency-aware test:focused and test:changed. Keep the existing diagnostics implementations available in @dbx-tools/projen with repository-specific task registration in projenrc/tasks.ts. Retain the current release task for lockstep versioning, annotated tags, per-release package selection, release notes, optional demo deployment, publication verification and the Actions watcher.

Amended 2027-01-02 by TASK-162: local npm/devpi publication was removed. Public npm and PyPI, published by the tag-triggered workflow, are the only release targets.

Amended 2027-01-02 by TASK-163: GitHub release assets copy the published registry files after every selected publisher succeeds. Recovery and backfill use `release:assets` with the original build artifacts or registry downloads, verified against registry digests, because rebuilding can change the bytes. Published assets are never replaced or deleted.
<!-- SECTION:DECISION:END -->

## Consequences

<!-- SECTION:CONSEQUENCES:BEGIN -->
No command or publication behavior changes. This is a capability comparison, not a claim of native parity. The existing release completed all eight jobs in run 52409767308. TASK-109 owns performance measurements and build/upload ordering.
<!-- SECTION:CONSEQUENCES:END -->

## Alternatives

<!-- SECTION:ALTERNATIVES:BEGIN -->
With Projen 0.105.14, synthesized disposable javascript.NodeProject fixtures with releaseToNpm and publisher.publishToPyPi produced release, release_github, release_npm and release_pypi jobs for ReleaseTrigger.continuous(). ReleaseTrigger.tagged() produced a local release task ending in publish:git and no release.yml. Neither fixture generated the repository’s two ordered Python publications, exact archive recovery or local publication workflow. Native Bun watch alone does not supervise linked services across restarts.
<!-- SECTION:ALTERNATIVES:END -->

