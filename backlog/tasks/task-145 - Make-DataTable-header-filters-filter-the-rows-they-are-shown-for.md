---
id: TASK-145
title: Make DataTable header filters filter the rows they are shown for
status: Backlog
assignee: []
created_date: '2026-12-29T06:25:00Z'
labels:
  - frontend
dependencies: []
references:
  - packages/js/ui/appkit/src/table/react/data-table.tsx
priority: high
type: bug
ordinal: 12000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
`DataTable` offers `multi-select` and `number` header filters but sets no `filterFn` for them, so TanStack picks one from the column value type, which does not match the value the filter control writes.

Checked with `@dbx-tools/ui` 0.11.104 and the table-core it installs: on a string column a multi-select value of `["GA"]` matches GA rows, but `["GA","FL"]` matches nothing. On a numeric column the number input value `"10"` kept the row with 1 and dropped the rows with 12 and 40, because `inNumberRange` reads the string as a range. Both controls look as if they work, so users see wrong results with no error. racetrac-signal-lab works around it with a custom `filterFn` on every such column.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Selecting two or more values in a multi-select header filter shows rows matching any of them, without a caller filterFn
- [ ] #2 A number header filter has a documented meaning and returns matching rows without a caller filterFn
- [ ] #3 A caller filterFn still takes precedence
- [ ] #4 Tests cover both filter types through DataTable columns
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
