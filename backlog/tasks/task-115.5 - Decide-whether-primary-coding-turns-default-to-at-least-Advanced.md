---
id: TASK-115.5
title: Decide whether primary coding turns default to at least Advanced
status: Backlog
assignee: []
created_date: '2026-12-15T17:49:43Z'
labels:
  - ai-decide
  - opencode
dependencies: []
parent_task_id: TASK-115
priority: low
type: enhancement
ordinal: 59000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Primary OpenCode turns with tools usually involve investigation and multi-step verification, while titles, summaries and subagents are often bounded. A capability floor for primary turns would trade some cost for fewer under-powered turns. This is a product decision; the earlier subtasks may make it unnecessary.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The decision and its cost and quality evidence from the earlier subtasks are recorded as a Backlog decision
- [ ] #2 If adopted, the floor is an opt-in or opt-out option on the AI Decide plugin schema, applies only to primary turns, and leaves auxiliary requests unchanged
- [ ] #3 If adopted, tests cover primary and auxiliary requests and explicit requests that state bounded targets and completion criteria
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
