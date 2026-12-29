---
id: TASK-147
title: Let chat result tables carry a title instead of a row count
status: Backlog
assignee: []
created_date: '2026-12-29T06:57:53Z'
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
- [ ] #1 A complete result does not show a standalone row count
- [ ] #2 A truncated result still says how many of the total rows are shown
- [ ] #3 A host can give the table a title that renders in the toolbar
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
