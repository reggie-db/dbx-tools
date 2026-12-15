---
id: TASK-111
title: Prevent horizontal touch-panning of the common DataTable
status: Done
assignee:
  - '@codex'
created_date: '2026-12-15T05:10:13Z'
updated_date: '2026-12-15T05:33:59Z'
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
- [x] #1 Horizontal and diagonal touch gestures do not shift the table header or rows sideways from their initial position.
- [x] #2 Touch scrolling inside the table continues to move rows vertically.
- [x] #3 The header and body remain horizontally aligned and anchored to the container during all mobile touch interactions.
- [x] #4 The table’s current dimensions, column widths, truncation, and surrounding layout remain unchanged.
- [x] #5 Column sorting, filtering, resizing, visibility, and explicit header reordering remain functional.
- [x] #6 Existing mouse and trackpad behavior on desktop remains unchanged.
- [x] #7 Mobile browser validation covers repeated horizontal swipes, diagonal swipes, and vertical scrolling on a wide table.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add vertical-only touch-action policy to the shared DataTable viewport while preserving overflow and explicit column controls.
2. Add stylesheet regression coverage and document the touch behavior.
3. Run focused package tests, compile, formatting, and live mobile/desktop browser gesture validation.
4. Record evidence, finalize TASK-111, commit and push the feature branch, then merge and push main.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implementation and validation evidence (December 15, 2026):

- Added `touch-action: pan-y` to the shared viewport while retaining `overflow: auto`; the drag handle and resizer remain `touch-action: none`.
- `@dbx-tools/ui` package validation passed: 106 tests, TypeScript compile, targeted Prettier, `docs:check-source`, and hard `slop:review`.
- Playwriter Chromium mobile validation at 390x844 on a 1,430 px-wide table: three repeated horizontal swipes kept `scrollLeft=0`; a diagonal swipe kept `scrollLeft=0` while moving `scrollTop` to 474; a vertical swipe kept `scrollLeft=0` while moving `scrollTop` to 1,000. Header/body X-coordinate delta remained 0 after every gesture.
- Desktop validation at 900x700 preserved horizontal wheel behavior (`scrollLeft` moved from 0 to 320) with header/body X-coordinate delta 0.
- Table controls remained functional: descending sort placed Record 120 first; filtering reduced 120 rows to 60; Notes visibility toggled off; mouse resize changed Name from 190 px to 240 px; keyboard and pointer reordering changed column order; touch reordering changed `[Name, Owner, Status]` to `[Owner, Name, Status]`; touch resize changed Owner from 190 px to 226 px. Browser console logs remained empty.
- The repository-wide `format:check` still reports seven unrelated pre-existing files outside this task: appkit-mastra agents/genie/mcp-client/request-context and genie test, appkit-model-gateway `_probe-cache.ts`, and shared-core `token.test.ts`. All changed source and documentation files pass targeted Prettier. No TASK-111 acceptance gate remains.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Anchored the reusable DataTable during ordinary touch gestures by allowing only vertical native touch panning on its scroll viewport. Desktop overflow and the explicit column drag/resize controls remain available. Added regression coverage and documented the behavior. Focused tests, compilation, documentation checks, code-quality review, and live mobile/desktop browser validation passed.
<!-- SECTION:FINAL_SUMMARY:END -->
