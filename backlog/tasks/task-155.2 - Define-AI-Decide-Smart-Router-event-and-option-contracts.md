---
id: TASK-155.2
title: Define AI Decide, Smart Router, event and option contracts
status: Done
assignee:
  - '@claude'
created_date: '2026-12-30T11:42:04Z'
updated_date: '2026-12-30T12:50:12Z'
labels: []
dependencies: []
parent_task_id: TASK-155
type: feature
ordinal: 24000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Browser-safe owners need the new virtual ids, decision record, upgrade tool contract, session routes, v6 routing events and a flat option surface before the runtime work.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 ai-decide-<objective> ids, helpers and headers replace AI_DECIDE_MODEL_ID and the objective header
- [x] #2 AiDecideObservationSchema carries decisionId, source, presented and alternatives
- [x] #3 MODEL_EVENT_VERSION 6 adds router.*, route.selected and route.moved (replacing chain.moved)
- [x] #4 Gateway options are flat schema fields with revised defaults; chain declarations parse through one Zod pipe
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Shared contracts: ai-decide-<tier> ids and helpers using the catalog tier vocabulary, extended AiDecideObservation (decisionId, source, alternatives, presented), upgrade tool contract, session/upgrade routes and client, MODEL_EVENT_VERSION 6 router/route events, and a flat option surface built from shared-core durationSchema/nonNegativeIntSchema with revised defaults. Verified by shared-model (57) and model (147) tests.
<!-- SECTION:FINAL_SUMMARY:END -->
