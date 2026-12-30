---
id: TASK-155.5
title: Own virtual model ids and listing in one module
status: Done
assignee:
  - '@claude'
created_date: '2026-12-30T11:42:07Z'
updated_date: '2026-12-30T12:50:13Z'
labels: []
dependencies: []
parent_task_id: TASK-155
type: refactor
ordinal: 27000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Virtual model parsing and ModelTarget construction are scattered across gateway.ts and models.ts.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 virtual-models.ts parses and lists smart-router, ai-decide-<objective> and chains
- [x] #2 ai-decide-<tier> is listed only when the tier has an eligible member
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
virtual-models.ts owns parsing and listing of smart-router, ai-decide-<tier> and chains; tiers list only with eligible members and share endpoints with Mastra. Verified by models and gateway tests.
<!-- SECTION:FINAL_SUMMARY:END -->
