---
id: TASK-54
title: PostGraph Status Probe
status: Done
assignee: []
created_date: '2026-12-11T22:46:50Z'
updated_date: '2026-12-11T22:55:45Z'
labels: []
dependencies: []
documentation:
  - >-
    backlog/archive/docs/history/documents/enhancements/doc-36 -
    PostGraph-Status-Probe.md
type: enhancement
ordinal: 6000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Imported existing repository work. The source document was already archived. Done preserves its recorded historical disposition.

Supporting documents retain the original scope, decisions, evidence, and dates. Acceptance criteria and check states were imported from the recorded checklist. Migration does not constitute a new implementation or verification run.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Added a wrapper-owned runtime status function.
- [x] #2 Added the PostGraph-native `SELECT 1` probe and generic-driver fallback.
- [x] #3 Registered the wrapper only for the direct `/tools/get_status` route.
- [x] #4 Added ready and not-ready tests; all focused Graphiti Python tests pass.
- [x] #5 Validated against a development Lakebase with `status=ok` and provider `postgraph`.
- [x] #6 Closed deployed-app repetition without execution at the user's request; direct development Lakebase validation is the retained acceptance evidence.
<!-- AC:END -->
