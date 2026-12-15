---
id: TASK-115.3
title: Prefer the stronger candidate on narrow or split AI Decide decisions
status: Backlog
assignee: []
created_date: '2026-12-15T17:49:42Z'
labels:
  - ai-decide
dependencies: []
references:
  - packages/js/node/model/src/ai-decide.ts
parent_task_id: TASK-115
priority: medium
type: enhancement
ordinal: 57000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
When AI Decide is uncertain between a capable and a much cheaper model, the cheaper choice risks an under-powered turn that costs more to recover than the price difference. A 48% to 31% split should not resolve to the weaker model.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When the top two models by aggregate probability are within a configurable margin, or confidence is below a configurable threshold, the candidate with the stronger catalog capability membership (Frontier, then Advanced) is selected
- [ ] #2 The margin and threshold are configured through the owning Zod schemas with defaults and env metadata, and can disable the rule
- [ ] #3 Group-specific selectors only choose among members of their group
- [ ] #4 The observation records when the rule changed the selection, and tests cover margin, low-confidence and disabled cases
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
