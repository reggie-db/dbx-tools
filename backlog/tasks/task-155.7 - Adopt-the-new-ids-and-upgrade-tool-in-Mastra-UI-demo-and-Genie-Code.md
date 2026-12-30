---
id: TASK-155.7
title: Adopt the new ids and upgrade tool in Mastra, UI, demo and Genie Code
status: In Review
assignee:
  - '@claude'
created_date: '2026-12-30T11:42:08Z'
updated_date: '2026-12-30T12:50:13Z'
labels: []
dependencies: []
parent_task_id: TASK-155
type: feature
ordinal: 29000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Callers still use the single ai-decide id and objective header.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Mastra lists one endpoint per id, uses session affinity and offers request_model_upgrade
- [x] #2 The UI client and demo select ids and render the extended aiDecide record
- [ ] #3 dbx genie accepts ai-decide-* and smart-router models
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Genie Code passes smart-router and ai-decide-* ids through resolveCodexModel, but no test covers it (the function is private) and the live dbx genie run is still pending.
<!-- SECTION:NOTES:END -->
