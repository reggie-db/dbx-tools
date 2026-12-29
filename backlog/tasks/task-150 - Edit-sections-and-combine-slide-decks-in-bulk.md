---
id: TASK-150
title: Edit sections and combine slide decks in bulk
status: In Progress
assignee:
  - '@opencode'
created_date: '2026-12-29T17:23:54Z'
updated_date: '2026-12-29T18:26:16Z'
labels: []
dependencies: []
type: feature
ordinal: 17000
---

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Add ten slides as a named section while keeping existing content and order
- [x] #2 Combine selected slides with their images through caller-scoped MCP without changing source decks
- [x] #3 Builder and CLI use the released skills for edits and verify the changed slides
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Reuse native import and section operations, add bulk editing guidance and test the embedded server. Release dbx-slides, pin it and run the CLI on existing decks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Released dbx-slides 0.1.8 (slide import, whole-deck and bulk-edit skills) and 0.1.9 (image id clashes kept apart, smaller render results). Live CLI runs: ten-slide section passed in 452s with 4.63M input tokens; combining two decks passed in 292s with 1.89M. Original slides kept content and order, only page numbers changed; both source decks unchanged. These final runs used the 0.1.9 source from a local server; the first runs used released 0.1.8. The first demo deploy had Code Mode off because the optional peer @mastra/quickjs was not installed; the demo now depends on it, and the startup log of deployment 01f203b51af61747a70f244deb55e7b3 shows it selected. Remaining gate: user tries a bulk edit on the demo. Known quality gaps: small text, empty lower areas and few photos in added sections; faint page numbers on red slides.
<!-- SECTION:NOTES:END -->
