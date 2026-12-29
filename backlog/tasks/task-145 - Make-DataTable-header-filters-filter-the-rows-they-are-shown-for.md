---
id: TASK-145
title: Make DataTable header filters filter the rows they are shown for
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-29T06:25:00Z'
updated_date: '2026-12-29T06:37:44Z'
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
- [x] #1 Selecting two or more values in a multi-select header filter shows rows matching any of them, without a caller filterFn
- [x] #2 A number header filter has a documented meaning and returns matching rows without a caller filterFn
- [x] #3 A caller filterFn still takes precedence
- [x] #4 Tests cover both filter types through DataTable columns
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Resolve a default filterFn for multi-select and number header filters from headerFilters or column meta, on leaf column definitions only when neither the column nor defaultColumn sets one.
2. Multi-select: match any selected option string against a scalar cell or any entry of an array cell. table-core 8.21.3 has no built-in for this: arrIncludesSome does substring matching on string cells and throws on numbers.
3. Number: keep rows whose value is at least the entered number. inNumberRange needs a pair and treats empty cells as 0.
4. Cover both through rendered DataTable columns, including caller filterFn precedence and clearing.
5. Document both meanings in the package README.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Local filter functions, because table-core 8.21.3 has no exact built-in: arrIncludesSome substring-matches string cells and throws on numbers; inNumberRange needs a pair and compares null as 0; equals and weakEquals take one value.
Column ids are now resolved the way table-core does (dots become underscores, string header as fallback), so nested accessor keys match headerFilters. This also puts those columns under the ids used for saved column order.
There are no other DataTable callers in this repository.
Validation: @dbx-tools/ui tests 123 pass; the three behavior tests fail against the previous source. compile, format:check, docs:check-source and docs:link-check pass. eslint reports nothing in packages/js/ui/appkit; the root eslint task stops at two existing import/no-duplicates errors in packages/js/node/appkit-tunnel/test/gate-middleware.test.ts.
Chromium check on a throwaway page: GA 10 of 40 rows, GA+FL 20, minimum 10 gives 27 with empty cells excluded, clearing restores 40.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
DataTable now gives multi-select and number header filters a matching filter function when the caller sets none. Multi-select keeps rows equal to any selected option, including any entry of an array cell. Number is an inclusive minimum that hides empty and non-numeric cells, and its default input label now reads Minimum. A filterFn on the column or defaultColumn replaces both. Covered by rendered DataTable tests and a Chromium check, and documented in the package README. No acceptance gates remain.
<!-- SECTION:FINAL_SUMMARY:END -->
