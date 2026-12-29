---
id: TASK-80
title: AppKit startup times out against an idle Lakebase endpoint
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-11T22:47:00Z'
updated_date: '2026-12-29T00:59:17Z'
labels: []
dependencies: []
documentation:
  - >-
    backlog/docs/work/bugs/doc-63 -
    AppKit-startup-times-out-against-an-idle-Lakebase-endpoint.md
type: bug
ordinal: 8000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Imported existing repository work. The source document was active.

Supporting documents retain the original scope, decisions, evidence, and dates. Acceptance criteria and check states were imported from the recorded checklist. Migration does not constitute a new implementation or verification run.
<!-- SECTION:DESCRIPTION:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add src/lakebase-readiness.ts to @dbx-tools/appkit: a bounded, cancellable readiness wait that probes a real PostgreSQL connection (the only signal that an IDLE endpoint has woken) with per-attempt connect timeout, backoff reusing pollDelay, terminal-state fast-fail, and a hard budget (default 120s, DBX_TOOLS_APPKIT_LAKEBASE_READY_TIMEOUT_MS, 0 disables). Injected deps keep it deterministic for tests.

2. Wire the readiness wait into autoConfigure (after applyLakebaseEnv, before grant provisioning), only when a Lakebase connection with a host was resolved; lazy-import so auto-configure still loads without native AppKit.

3. On budget exhaustion throw an actionable error carrying endpoint resource path, host, last observed current_state/pending_state, the failed phase (PostgreSQL connection after successful TCP/TLS), and guidance; also fast-fail on terminal states (DELETING/DELETED/ARCHIVED/DISABLED).

4. Deterministic node:test coverage with fake probe/state/delay/clock: success-after-failures, budget exhaustion message content, terminal-state fast fail, cancellation, disabled budget.

5. Run focused tests for @dbx-tools/appkit and @dbx-tools/lakebase; append progress notes; commit scoped to appkit.

Close remaining cancellation, initialization, cleanup and diagnostic gaps with deterministic tests; check availability of a live idle endpoint.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Investigation confirmed the owning boundary: @dbx-tools/appkit auto-configures process.env before delegating to native @databricks/appkit createApp; native lakebase() setup creates its service-principal pool with @databricks/lakebase default connectionTimeoutMillis=10000 and awaits setup before HTTP listen. @dbx-tools/lakebase owns discovery and credential caching, but does not own native pool lifecycle or retain endpoint state for pool failures. The narrow fix therefore belongs in appkit, not an application-specific retry or lakebase discovery change.

Implemented bounded startup readiness in packages/js/node/appkit/src/lakebase-readiness.ts and invoked it after applyLakebaseEnv, before provisioning/native plugin setup. It probes a one-shot PostgreSQL connection with a 15s per-attempt bound, retries with shared cancellable backoff, enforces a 120s hard budget configurable by DBX_TOOLS_APPKIT_LAKEBASE_READY_TIMEOUT_MS (0 disables), refreshes endpoint state, fails terminal states quickly, and includes endpoint/host/current_state/pending_state/failed phase/actionable guidance. Partial probe pools are closed on cancellation. No application-specific retry was added.

Added deterministic fake-clock/fake-probe tests for recovery, budget diagnostics, terminal state, cancellation, and disable config. Focused appkit tests: 17 pass; appkit package unit: 104 pass plus Vitest 20 pass; appkit compile passes; lakebase client tests: 9 pass. Full repo compile remains blocked by unrelated concurrent appkit-mastra identityMode/genie errors. No live idle Lakebase endpoint was available, so wake-up timing and deployed native lifecycle remain for user verification.

December 23, 2026 backlog review: the readiness wait (524474f02) is on main and released since v0.11.79; its 5 tests pass. Next step: start an app against an endpoint that reports IDLE and record the time until HTTP is ready. Doc-63 also asks for an unhealthy-endpoint run and first-text timing.

Recovered from branch task-80-idle-lakebase-timeout (recorded December 14, 2026, before the December 23 review): Diagnosis: AppKit resolver (lakebase-resolver.ts) treats IDLE as connectable (CONNECTABLE_ENDPOINT_STATES includes IDLE). When an autoscaling Lakebase endpoint is IDLE, platform cold-start wake-up takes up to 40-60s on initial connection. AppKit's native pg-pool default connectionTimeoutMillis (approx 20s) terminates before the endpoint wake-up completes. Recommendation: AppKit lakebase setup or connection options should ensure connectionTimeoutMillis accommodates the autoscaling idle wake-up budget (e.g. 60_000ms), and document the idle transition behavior.

39990b6f0: the demo endpoint reported IDLE before startup and ACTIVE after the real PostgreSQL readiness probe succeeded at 6,056 ms. That launch then rejected an unrelated -d watcher option. A separate normal launch reached HTTP 200 in 31 s. Following startup, two say hello turns reached first text at 24,302 ms and 10,894 ms. Failure check: production pool against a loopback listener closing the handshake, with real demo endpoint state lookup, returned LakebaseReadinessError after two attempts (4,503 ms, 4,500 ms timer), current_state=ACTIVE and the PostgreSQL phase. This was controlled connection failure, not an outage of the managed endpoint. Focused cancellation, cleanup, deadline and diagnostic tests passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Bounded the PostgreSQL readiness wait, including stalled dependencies and cancellation. Verified real idle wake-up, server health, chat timing and an unavailable PostgreSQL connection with endpoint diagnostics.
<!-- SECTION:FINAL_SUMMARY:END -->
