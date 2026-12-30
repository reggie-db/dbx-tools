---
id: TASK-155.4
title: >-
  Own AI Decide selection, affinity, upgrades and decision records in
  AiDecideRouterService
status: Done
assignee:
  - '@claude'
created_date: '2026-12-30T11:42:06Z'
updated_date: '2026-12-30T12:50:13Z'
labels: []
dependencies: []
parent_task_id: TASK-155
type: feature
ordinal: 26000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Port the OpenCode routing policy into the shared gateway service used by the gateway and Mastra, with expiring caches built on @dbx-tools/cache.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Decision calls rotate profiles under one deadline and emit router events
- [x] #2 Session, turn and request affinity, upgrade floors and fail-open work as specified
- [x] #3 Decision records are owner-scoped, memory-only, TTL and size bounded and served by session routes
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
AiDecideRouterService owns selection with router-profile rotation, session/turn/request affinity, upward-only upgrades, fail-open and owner-scoped memory-only decision records on @dbx-tools/cache; routes serve decisions, sessions and upgrades. Verified by ai-decide, route-affinity and routes tests in the gateway suite.
<!-- SECTION:FINAL_SUMMARY:END -->
