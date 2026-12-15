---
id: TASK-115.1
title: Resolve AI Decide selections by aggregate model probability
status: Backlog
assignee: []
created_date: '2026-12-15T17:49:41Z'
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
- [ ] #1 When answer probabilities are present, the selected model is the one with the highest summed probability across its efforts, and the effort is the highest-probability effort within that model
- [ ] #2 Ranked alternatives used for availability fallback follow the same model-first ordering, and same-model profile fallback from TASK-113 is unchanged
- [ ] #3 When probabilities are absent, behavior is unchanged and uses the returned choice
- [ ] #4 The observation records both the raw AI Decide choice and the resolved selection when they differ
- [ ] #5 A deterministic regression test reproduces the TASK-2 distribution (Opus split across five efforts, GLM-5.3 Flash across three) and selects Opus
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
