---
id: TASK-155.3
title: Run every gateway strategy through one failover executor
status: Done
assignee:
  - '@claude'
created_date: '2026-12-30T11:42:05Z'
updated_date: '2026-12-30T12:50:12Z'
labels: []
dependencies: []
parent_task_id: TASK-155
type: refactor
ordinal: 25000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
gateway.ts duplicates execution across concrete models, chains and virtual routers, and cooldown defaults are repeated outside their schema owner.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 failover.ts executes ordered plans with same-model waits, profile fallback, candidate failover, replan, pool wait and budgets
- [x] #2 ProfileFallback is the only cooldown owner and always exists
- [x] #3 Executor tests cover every transition, exhaustion, incompatibility and abort
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
FailoverExecutor runs explicit, chain, AI Decide and Smart Router plans with same-model waits, profile fallback, candidate failover, one replan, one pool wait and retry/time budgets; ProfileFallback owns all cooldowns. Verified by failover.test.ts (11) and the gateway suite (206 pass).
<!-- SECTION:FINAL_SUMMARY:END -->
