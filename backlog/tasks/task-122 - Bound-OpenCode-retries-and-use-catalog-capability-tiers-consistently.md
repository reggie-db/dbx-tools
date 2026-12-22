---
id: TASK-122
title: Bound OpenCode retries and use catalog capability tiers consistently
status: Done
assignee:
  - '@codex'
created_date: '2026-12-17T18:44:57Z'
updated_date: '2026-12-22T04:46:28Z'
labels:
  - backend
  - performance
dependencies: []
references:
  - packages/js/node/opencode-ai-decide/src/plugin.ts
  - packages/js/node/opencode-ai-decide/src/upgrade.ts
  - packages/js/node/opencode-model-provider/src/plugin.ts
  - packages/js/node/model/src/ai-decide.ts
documentation:
  - >-
    backlog/docs/research/opencode-routing/doc-399 -
    OpenCode-routing-retries-and-capability-tiers.md
priority: high
type: enhancement
ordinal: 71000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
OpenCode can turn a request-specific tool schema rejection into a five-minute route outage for other sessions, or schedule an hour-long wait after exhausting routes. The step mode can reuse a completed decision, and a late response can publish after idle. Upgrades infer strength from overlapping group membership while the shared selector hard-codes two names. The aim is predictable failover and escalation without losing session affinity, inflating router calls or weakening explicit model choices. See the linked review for reproductions, sequencing and the catalog dependency. Preserve the distinct scopes of TASK-98, TASK-100 and TASK-114.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Controlled hook tests show that a tool-schema 400 can skip incompatible candidates for this request only; it cannot cool healthy routes for other sessions or synthesize a rate limit. Genuine auth, policy, abort and invalid-input failures remain visible.
- [x] #2 Selector profile failover and inference have explicit elapsed-time and attempt bounds. Short hints preserve affinity; eligible same-model profiles precede ranked alternatives. Exhaustion reports the next safe retry without an over-budget wait or an early upstream call. Never replay partial output or tools.
- [x] #3 Step mode reconsiders each new primary step but retains ranked choices for its retries. Session and turn reuse, adaptive semantics, compaction and auxiliary isolation are documented and tested. Idle, cancellation, a newer turn or disposal cannot commit a stale decision.
- [x] #4 Registration, selection, reuse, upgrades and retry agree on current compatible routes. Metadata-only differences cannot multiply a canonical choice or break equivalent profile fallback. Hard route constraints, manual pins, explicit selectors and applied capability floors hold across registry changes.
- [x] #5 Uncertainty, upgrade visibility, execution and persisted floors consume the same catalog comparison semantics. No hard-coded tier names, display ordering, stale speed, price or fallback-only memberships confer strength. Auto remains cross-tier and missing evidence stays unknown.
- [x] #6 A deterministic replay comparison covers menu truncation, profile overlap, sparse tiers and varied tasks. Record actual router calls, waits, outcomes and exclusion reasons without prompt or credential contents. Verify native hook behavior, package imports, affected tests, types and docs.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce the hook failures and isolate schema exclusions, elapsed budgets and pending decisions. 2. Consume the catalog comparison contract for eligibility, uncertainty and applied upgrades. 3. Validate profile equivalence, menu coverage, native hooks and deterministic replays, then update docs and record results.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Controlled native hook replays against doc-399: a top-level schema 400 now skips equivalent service/driver/transport copies for that step only. With no alternative, the original failure stops; the other session sends normally instead of getting a synthetic 429 during a 300,000 ms cooldown. An hour-long 429 hint now schedules zero retries instead of 3,600,000 ms and reports the safe retryAt. A second session gets a local no-send response until recovery. Two completed-step resolutions now call the selector twice instead of once. Late selection updates after idle went from one to zero; disposal, interrupt and turn changes also discard blocked results.

One retained decision covered three initial attempts (primary A, secondary A, primary B), delays 0/0/500 ms, then A after the pool wait. Two 2 s header-only hints with a 3 s budget scheduled only the first wait. Default limits: 10 s per selector decision across profiles, three inference retries in 30 s from first failure, 15 s per affinity hint. Tested disabled limits, elapsed exhaustion, partial output and tool boundaries, sticky turns, title and compaction, attachment and live registry constraints. Session remains the default; adaptive follows turn.

Catalog TASK-2 commit 652ed05: capability revision 1, not membership or presentation order, governs uncertainty and upgrades. One allowed cohort across profiles, no fallback-only promotion. The pinned 0.5.1 client reads the new feed. Empty stays empty; Nano alone and paired is unknown and Astra is level 2 in either order. Deterministic 32-model, three-effort replay with a one-model menu: four mock router calls, one model and three choices each. Planning Auto chose model-0 (5,741 bytes), Fast model-31 (5,305), Economy model-15 (5,310), task-reference Auto model-0 (5,729). This tests menu coverage under truncation, not answer quality.

Rollout: catalog v0.5.2 and dbx-tools v0.11.91 passed hosted publication. Native OpenCode initially returned no Databricks entries on a cold start: one Unity Gateway inventory took 12–14 seconds, and chat discovery also queried embedding endpoints. Follow-up patch skips embedding probes, overlaps the inventories, and uses the native provider reload for late arrivals. Two fresh server checks showed 201 Databricks entries and all five selectors within four seconds, then 213 including both profile-scoped GPT-6.3 Astra entries without restart. A standalone listing returned 201 rather than zero. Passed 234 focused tests, affected test-project type checks, binding verification, lint and formatting.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented and documented bounded recovery, attempt cancellation, capability-aware selection and safe upgrades. Passed 400 focused tests across 42 files plus 6 CLI import smoke tests, source/test TypeScript checks, ESLint, Prettier, generated binding verification, documentation source and README checks, and generated link validation (288 pages). Native plugin entry points loaded via Host.load; hooks ran with controlled host contexts, not a live inference session. No paid model calls, release, deployment or restart. Roll out the catalog feed and updated packages before expecting installed clients to use measured tiers. TASK-98, TASK-100 and TASK-114 remain separate.
<!-- SECTION:FINAL_SUMMARY:END -->
