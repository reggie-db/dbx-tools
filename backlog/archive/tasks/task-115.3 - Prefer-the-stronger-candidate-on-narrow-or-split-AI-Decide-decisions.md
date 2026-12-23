---
id: TASK-115.3
title: Prefer the stronger candidate on narrow or split AI Decide decisions
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-15T17:49:42Z'
updated_date: '2026-12-15T18:09:57Z'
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
- [x] #1 When the top two models by aggregate probability are within a configurable margin, or confidence is below a configurable threshold, the candidate with the stronger catalog capability membership (Frontier, then Advanced) is selected
- [x] #2 The margin and threshold are configured through the owning Zod schemas with defaults and env metadata, and can disable the rule
- [x] #3 Group-specific selectors only choose among members of their group
- [x] #4 The observation records when the rule changed the selection, and tests cover margin, low-confidence and disabled cases
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Compose configurable uncertainty thresholds from the owning selector Zod schema, compare top-two aggregate models using Frontier then Advanced membership, record interventions, and test disabling and group boundaries.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Verified margin, confidence, combined triggers, disabling both thresholds, same-capability behavior, out-of-group exclusion and schema/env configuration. Shared AiDecideUncertaintyPolicySchema owns probabilityMargin=0.1 and confidenceThreshold=0.6 plus env metadata; plugin composes the owner directly. Observations identify interventions. Model unit suite 112, shared-model 26, plugin 50 pass; source/test typechecks pass.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added configurable top-two aggregate-model uncertainty preference using Frontier then Advanced membership. Zero disables each trigger. Group restrictions remain hard and observations record interventions.
<!-- SECTION:FINAL_SUMMARY:END -->
