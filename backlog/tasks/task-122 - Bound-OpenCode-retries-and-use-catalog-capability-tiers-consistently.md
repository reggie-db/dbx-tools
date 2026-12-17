---
id: TASK-122
title: Bound OpenCode retries and use catalog capability tiers consistently
status: Backlog
assignee: []
created_date: '2026-12-17T18:44:57Z'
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
- [ ] #1 Controlled hook tests show that a tool-schema 400 can skip incompatible candidates for this request only; it cannot cool healthy routes for other sessions or synthesize a rate limit. Genuine auth, policy, abort and invalid-input failures remain visible.
- [ ] #2 Selector profile failover and inference have explicit elapsed-time and attempt bounds. Short hints preserve affinity; eligible same-model profiles precede ranked alternatives. Exhaustion reports the next safe retry without an over-budget wait or an early upstream call. Never replay partial output or tools.
- [ ] #3 Step mode reconsiders each new primary step but retains ranked choices for its retries. Session and turn reuse, adaptive semantics, compaction and auxiliary isolation are documented and tested. Idle, cancellation, a newer turn or disposal cannot commit a stale decision.
- [ ] #4 Registration, selection, reuse, upgrades and retry agree on current compatible routes. Metadata-only differences cannot multiply a canonical choice or break equivalent profile fallback. Hard route constraints, manual pins, explicit selectors and applied capability floors hold across registry changes.
- [ ] #5 Uncertainty, upgrade visibility, execution and persisted floors consume the same catalog comparison semantics. No hard-coded tier names, display ordering, stale speed, price or fallback-only memberships confer strength. Auto remains cross-tier and missing evidence stays unknown.
- [ ] #6 A deterministic replay comparison covers menu truncation, profile overlap, sparse tiers and varied tasks. Record actual router calls, waits, outcomes and exclusion reasons without prompt or credential contents. Verify native hook behavior, package imports, affected tests, types and docs.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
