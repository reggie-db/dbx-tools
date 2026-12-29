---
id: TASK-146
title: Support server-paged infinite scrolling in DataTable
status: Backlog
assignee: []
created_date: '2026-12-29T06:25:00Z'
labels:
  - frontend
dependencies: []
references:
  - packages/js/ui/appkit/src/table/react/data-table.tsx
priority: medium
type: enhancement
ordinal: 13000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
`DataTable` lazy mode only reveals rows the caller already holds. A table over a large server result has no way to ask for the next page, and its default summary reports the loaded row count as if it were the total.

racetrac-signal-lab pages a 600,000 row journal by capturing scroll events on a wrapper around the table, sets `lazy={false}` and `resetScrollOnStateChange={false}`, and blanks `summary`. The first two props must be known or the scroll position jumps back when a page arrives. Passing `summary={null}` does not hide the summary because null falls back to the row count.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A caller can supply more rows as the user nears the end without listening to DOM scroll events
- [ ] #2 Appending a page keeps the scroll position
- [ ] #3 The summary does not present a partial row count as a total, and a caller can hide it
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
