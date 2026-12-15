---
id: TASK-115.5
title: Decide whether primary coding turns default to at least Advanced
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-15T17:49:43Z'
updated_date: '2026-12-15T18:09:57Z'
labels:
  - ai-decide
  - opencode
dependencies: []
references:
  - >-
    backlog/decisions/decision-3 -
    Keep-task-aware-Auto-routing-and-recommend-Advanced-or-Frontier-for-planning.md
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
- [x] #1 The decision and its cost and quality evidence from the earlier subtasks are recorded as a Backlog decision
- [x] #2 If adopted, the floor is an opt-in or opt-out option on the AI Decide plugin schema, applies only to primary turns, and leaves auxiliary requests unchanged
- [x] #3 If adopted, tests cover primary and auxiliary requests and explicit requests that state bounded targets and completion criteria
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Record a Backlog decision using deterministic replay and shortlist evidence; do not claim unmeasured cost/quality improvement. Add explicit guidance to use Advanced or Frontier for planning, and decide whether an unconditional primary coding floor is justified.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Decision decision-3 preserves task-aware Auto without an unconditional primary coding floor. Planning explicitly recommends Advanced or Frontier. Evidence is deterministic selection correctness (including TASK-2 48/31 replay), not measured production cost or answer quality; the decision records these limits and revisit criteria.

AC2 and AC3 are conditional and not applicable: decision-3 does not adopt an unconditional primary coding floor. Existing explicit selectors still enforce group restrictions; auxiliary routing remains unchanged. Added and tested substantive-planning guidance favoring eligible Advanced/Frontier with sufficient reasoning effort. Decision records deterministic replay evidence and explicitly states that production cost and answer quality remain unmeasured.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Recorded accepted decision-3: retain task-aware Auto without a blanket coding floor. Planning should use Advanced or Frontier. No floor option or floor-specific routing tests are needed because the conditional feature was not adopted.
<!-- SECTION:FINAL_SUMMARY:END -->
