---
id: TASK-116.2
title: Make model upgrades the escalation path for sticky sessions
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-15T19:01:23Z'
updated_date: '2026-12-15T19:35:57Z'
labels:
  - ai-decide
  - opencode
dependencies: []
parent_task_id: TASK-116
priority: high
type: enhancement
ordinal: 62000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
With sticky routing, a session that starts with a trivial request can remain on an inexpensive model. The agent needs an explicit, cheap way to move up when the work proves harder, and the move must last for later turns.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 request_model_upgrade guidance tells the agent when to escalate and that the upgrade persists for later turns of the session
- [x] #2 An applied upgrade remains in effect for later turns and failovers in session mode, while a later turn may request one further upgrade up to Frontier
- [x] #3 Automatic routing never moves a sticky session below its applied upgrade floor
- [x] #4 Upgrades keep the existing safe-boundary, compaction and partial-output protections
- [x] #5 Tests cover cross-turn persistence, a second upgrade to Frontier, and rejection once already at the strongest available group
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Reuse request_model_upgrade and upgrade-model. Preserve the applied upgrade in affinity across turns and as the fallback floor when a later upgrade remains pending. Escalate Advanced to Frontier; refuse additional upgrades from Frontier. Test cross-turn persistence and safe-boundary behavior.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Tool description now states sticky routing and that an applied upgrade persists. Verified: an Economy session upgraded to Advanced keeps that model on a later notification turn without another AI Decide call; a second request escalates Advanced to Frontier; a pending second request keeps the earlier floor until its safe boundary; Frontier requests are refused with an explicit message. Existing boundary, compaction and partial-output guards unchanged.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The native upgrade tool is the explicit escalation path for sticky sessions. Applied capability floors persist across turns and failover, Advanced escalates to Frontier, and existing clean-boundary protections remain. Plugin tests cover the progression, refusal at Frontier, and compaction.
<!-- SECTION:FINAL_SUMMARY:END -->
