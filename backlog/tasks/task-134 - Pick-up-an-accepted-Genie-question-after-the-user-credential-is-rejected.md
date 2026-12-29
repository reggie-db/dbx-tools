---
id: TASK-134
title: Pick up an accepted Genie question after the user credential is rejected
status: Backlog
assignee: []
created_date: '2026-12-29T03:34:47Z'
labels: []
dependencies: []
documentation:
  - backlog/docs/work/enhancements/doc-71
priority: medium
type: enhancement
ordinal: 1000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Genie keeps working on a question after it accepts it. If Databricks then rejects the user token, `ask_genie` fails and the user has to ask again, even though the answer may exist. TASK-86 left this out to avoid asking the same question twice.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After a credential rejection that follows acceptance, Continue fetches the existing Genie message and does not submit the question again
- [ ] #2 Only the user who asked can continue the run
- [ ] #3 A deterministic test covers rejection before and after Genie accepts the question
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
