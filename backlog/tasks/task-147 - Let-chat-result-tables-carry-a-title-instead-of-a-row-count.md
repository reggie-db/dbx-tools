---
id: TASK-147
title: Let chat result tables carry a title instead of a row count
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-29T06:57:53Z'
updated_date: '2026-12-29T07:35:12Z'
labels:
  - frontend
dependencies: []
references:
  - packages/js/ui/mastra/src/react/data-grid.tsx
priority: medium
type: enhancement
ordinal: 14000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The table that `ChatView` renders for a statement result always opens with its own row count ("6 rows"), directly under the heading the answer already gave it. Hosts cannot turn the count off or put the title in that bar, so each result shows a heading followed by a line that only counts rows. racetrac-signal-lab hides the count with a DOM observer, keeping the truncated form.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A complete result does not show a standalone row count
- [x] #2 A truncated result still says how many of the total rows are shown
- [x] #3 A host can give the table a title that renders in the toolbar
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reuse DataGrid’s toolbar and omit complete counts while retaining truncation and empty-preview feedback. 2. Pass a statement-ID title resolver from ChatView and MastraChat to the existing data slot. 3. Verify complete, truncated and titled results, controls and narrow layouts; update the React guide.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
DataGrid omits the complete row count, keeps 'Showing N of M rows' when truncated and 'No rows' when empty. ChatView and MastraChat take resultTitle({ statementId, data }). Verified with DataGrid and ChatView DOM tests (321 ui-mastra unit tests, smoke tests including the packed npm consumer), compile, ESLint, format and docs checks. Not checked visually in a browser; that is part of the post-release demo check.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Chat result tables no longer print a row count for complete results, still report truncation, and accept a host title through resultTitle. Verified with DOM tests, not a browser.
<!-- SECTION:FINAL_SUMMARY:END -->
