---
id: TASK-115.1
title: Resolve AI Decide selections by aggregate model probability
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-15T17:49:41Z'
updated_date: '2026-12-15T18:09:57Z'
labels:
  - ai-decide
dependencies: []
references:
  - packages/js/node/model/src/ai-decide.ts
parent_task_id: TASK-115
priority: high
type: enhancement
ordinal: 55000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
AI Decide answers one choice per model-and-effort pair, and the selector uses the single top pair. A model offered at five efforts spreads its support across five labels, so a model with less total support but fewer efforts can win. In the TASK-2 decision Opus had 48% in total and GLM-5.3 Flash 31%, and GLM ran.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 When answer probabilities are present, the selected model is the one with the highest summed probability across its efforts, and the effort is the highest-probability effort within that model
- [x] #2 Ranked alternatives used for availability fallback follow the same model-first ordering, and same-model profile fallback from TASK-113 is unchanged
- [x] #3 When probabilities are absent, behavior is unchanged and uses the returned choice
- [x] #4 The observation records both the raw AI Decide choice and the resolved selection when they differ
- [x] #5 A deterministic regression test reproduces the TASK-2 distribution (Opus split across five efforts, GLM-5.3 Flash across three) and selects Opus
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Aggregate offered choice probabilities by canonical model, choose the strongest-supported model then effort/route; retain raw response and resolved selection in observations and cover TASK-2 plus fallback ordering.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Verified deterministic TASK-2 replay: Opus 48% over five efforts beats GLM 31% over three; all-route support aggregation, model-first alternatives, absent probabilities and raw/resolved observations covered. Model unit suite: 112 passing; shared-model suite: 26 passing; plugin unit suite: 50 passing, including same-model profile fallback. Affected source and tests typecheck; focused lint/format and current README checks passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Select by total canonical-model support, then the best-supported effort/route; keep alternatives in model-first order and retain the original service choice. TASK-2 replay selects Opus. Same-model profile fallback remains intact; missing probabilities retain the returned choice.
<!-- SECTION:FINAL_SUMMARY:END -->
