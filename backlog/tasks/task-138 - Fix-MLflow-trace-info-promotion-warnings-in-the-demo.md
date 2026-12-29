---
id: TASK-138
title: Fix MLflow trace-info promotion warnings in the demo
status: Backlog
assignee: []
created_date: '2026-12-29T03:34:48Z'
labels: []
dependencies: []
references:
  - packages/js/node/appkit-mastra/src/mlflow.ts
priority: low
type: bug
ordinal: 5000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The local and deployed demo log "Databricks Apps MLflow trace-info promotion unavailable; verify experiment access and catalog.schema.prefix configuration." at startup and on requests. It was already there before 0.11.103. The cause has not been investigated.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The cause is identified and recorded
- [ ] #2 Promotion works in the deployed demo, or the warning appears once with the specific missing setting or permission
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
