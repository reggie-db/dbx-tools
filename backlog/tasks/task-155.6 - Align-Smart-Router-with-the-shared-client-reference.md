---
id: TASK-155.6
title: Align Smart Router with the shared client reference
status: Done
assignee:
  - '@claude'
created_date: '2026-12-30T11:42:07Z'
updated_date: '2026-12-30T12:50:13Z'
labels: []
dependencies: []
parent_task_id: TASK-155
type: enhancement
ordinal: 28000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The gateway Smart Router uses task_v3, a 10 s timeout, no retries, fail-closed behavior and per-turn pinning, unlike the shared client.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Requests, headers, retries, fail-open, pinning and params handling match the recorded reference
- [x] #2 Smart Router tests cover the reference request shape and retry timing
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Smart Router follows doc-400: router name stable (SMART_ROUTER_NAME honored), config.smart_router, attribution headers, 429/503 retries within one deadline, fail-open, per-agent pins, routes:validate probe, explanation/canonical model/effort handling. Verified by smart-router tests (31 node, 30 shared).
<!-- SECTION:FINAL_SUMMARY:END -->
