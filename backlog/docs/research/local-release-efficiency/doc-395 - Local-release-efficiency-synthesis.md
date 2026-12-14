---
id: doc-395
title: Local release efficiency - synthesis
type: other
created_date: '2026-12-14T21:00:38Z'
updated_date: '2026-12-14T21:00:48Z'
---
# Local release efficiency findings

Verified December 14, 2026 against `v0.11.69` at `826dfc6c5fd52899865bc0a43d57a8562003916b`. Status: settled for backlog scoping; performance choice remains unmeasured.

## Was the previous approach better?
The immediately previous approach used more parallel compiler processes, but no comparable timing or peak-memory evidence establishes whether it was faster. Today's root build reduces process startup while expanding the compiler inputs to 57 roots; both effects need measurement. See [historical transitions](sources/doc-390%20-%20Local-release-efficiency-historical-source-transitions.md) and [current source](sources/doc-389%20-%20Local-release-efficiency-current-source-snapshot.md).

The pre-October-4 flow had a useful build-once/publish-verified-archives capability. Its candidate builder ran npm and Python builds sequentially and carried extra manifest/draft-release orchestration. Reusing the artifact-identity principle is worth evaluating; restoring the entire old pipeline is not justified by this review.

## Current release shape
After validation, synchronization, versioning and commit/tag push, npm and Python local publishers already run concurrently. npm clears published output and build-info, invokes the root compiler, packs/checks all npm archives, then uploads in dependency layers with four asynchronous workers. Python builds its selected projects, checks the distributions and uploads independently. Requested demo deployment follows and may invoke another root compile through workspace vendoring.

## Highest-value follow-up questions
- Measure cold build, warm unchanged retry, changed/deleted source, packing, registry checks, uploads and optional demo-vendoring costs separately. Record peak memory when comparing compiler concurrency.
- Determine whether exact validated artifacts can be reused across local publication/retry and requested deployment without trusting target existence or stale version-only caches.
- Evaluate real bounded packing concurrency; the current nominal pool calls synchronous packing and cannot overlap its subprocesses. Preserve native ownership, temporary manifest/file-mode restoration, and exact archive verification.
- Evaluate publishable dependency closure versus the 57-root build and compare the former compiler fan-out safely. Do not assume TypeScript project references eliminate repeated work: the generated configs and source exports need implementation-time review.
- Preserve the npm all-pack-success barrier and consider an all-selected-ecosystems build/check barrier before the first local upload. This prevents known build failures causing avoidable partial publication; it does not make registries transactional or roll back a pushed tag.
- Keep existing upload concurrency and dependency ordering. Consider finer scheduling only if measurements identify layer barriers as material.

## Confidence, uncertainty, and boundaries
High confidence in the static concurrency and historical facts; unknown comparative elapsed-time and memory results. The saved output is qualitative only. No releases, compiles, tests, publications, deployments or registry queries were run for this investigation. All findings use a single project evidence family.

## Promotion
The follow-up task owns future performance improvements, benchmarks, regression tests and affected current documentation. No runtime behavior, ADR or specification was changed here. TASK-102 and TASK-103 remain completed prior work. Refresh this topic before implementation; do not treat this scoping review as an implementation plan.
