---
id: TASK-146
title: Support server-paged infinite scrolling in DataTable
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-29T06:25:00Z'
updated_date: '2026-12-29T06:44:42Z'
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
- [x] #1 A caller can supply more rows as the user nears the end without listening to DOM scroll events
- [x] #2 Appending a page keeps the scroll position
- [x] #3 The summary does not present a partial row count as a total, and a caller can hide it
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add onLoadMore, hasMore, and totalRows to DataTable. onLoadMore may return a promise, so the table tracks the pending and failed state itself.
2. Reuse the existing sentinel and IntersectionObserver: reveal held rows first, then call onLoadMore. Allow one call at a time.
3. Reset the row window and scroll only when sorting, filters, or the initial count change, or when rows stop being an append of the previous rows.
4. Show a loading row, and a retry button after a rejected load.
5. Default summary: state loaded rows as loaded, with the total when known. summary={null} hides it. Set aria-rowcount to the total, or -1 when unknown.
6. Test through rendered columns with a controlled observer and promises, check in Chromium, and document in the README.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
API: onLoadMore (returns a promise), hasMore, totalRows. No new exports.
Paging reuses the existing sentinel and IntersectionObserver: held rows are revealed first, then one onLoadMore call runs at a time. A failed page, or a page that adds no visible rows, waits for the button, so an empty page or a restrictive filter cannot request the whole result. loading pauses paging.
The row window and scroll now reset only when sorting or filter values, initialRowCount, or non-appended rows change. Appends are detected by row object, or by id when getRowId is set; this also applies to callers that do not page.
summary={null} now hides the summary instead of showing the row count.
There are no other DataTable callers in this repository; none was found in the local racetrac-signal-lab checkout.
Validation: @dbx-tools/ui tests 132 pass. compile, format:check, docs:check-source and docs:link-check pass. eslint reports nothing in packages/js/ui/appkit; root findings are in other packages.
Chromium check on a throwaway page with 450 rows in pages of 100: one call per page, scrollTop 3552 before and 3551 after page 2 appended, a forced failure showed Retry and Enter retried it, and the summary went from 100 of 450 rows loaded to 450 rows.
Not verified: a screen reader, a touch device, and the racetrac-signal-lab app against this version.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
DataTable pages server results through onLoadMore, hasMore and totalRows. It calls for the next page from its existing scroll sentinel, guards against duplicate calls, offers Retry after a rejected load, and keeps the scroll position when rows are appended. The default summary reports rows as loaded while more exist, summary={null} hides it, and aria-rowcount reports the total or -1. Covered by rendered DataTable tests and a Chromium check, and documented in the package README. Screen reader, touch and racetrac-signal-lab checks were not run.
<!-- SECTION:FINAL_SUMMARY:END -->
