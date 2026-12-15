---
id: TASK-111
title: Prevent horizontal touch-panning of the common DataTable
status: Backlog
assignee: []
created_date: '2026-12-15T05:10:13Z'
labels:
  - frontend
dependencies: []
type: bug
ordinal: 50000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
On mobile, a user can swipe the reusable `DataTable` sideways and move the header and rows together within the table container. The existing layout and column widths are acceptable, but the table should remain anchored at its initial horizontal position like a fixed viewport. Vertical touch scrolling must continue to work normally.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Horizontal and diagonal touch gestures do not shift the table header or rows sideways from their initial position.
- [ ] #2 Touch scrolling inside the table continues to move rows vertically.
- [ ] #3 The header and body remain horizontally aligned and anchored to the container during all mobile touch interactions.
- [ ] #4 The table’s current dimensions, column widths, truncation, and surrounding layout remain unchanged.
- [ ] #5 Column sorting, filtering, resizing, visibility, and explicit header reordering remain functional.
- [ ] #6 Existing mouse and trackpad behavior on desktop remains unchanged.
- [ ] #7 Mobile browser validation covers repeated horizontal swipes, diagonal swipes, and vertical scrolling on a wide table.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
