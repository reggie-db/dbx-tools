---
id: TASK-148
title: Fix presentation previews, demo appearance and chat status on mobile
status: In Progress
assignee:
  - '@opencode'
created_date: '2026-12-29T09:45:42Z'
updated_date: '2026-12-29T09:59:08Z'
labels: []
dependencies: []
type: bug
ordinal: 15000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Phone screenshots show empty ovals in the presentation list, no demo theme control, a static chat header and failed turns that look complete. Push main and deploy only the demo for review; hold publication.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Deck picker loads actual cover thumbnails with a useful fallback
- [ ] #2 Demo offers Light, Dark and System across mobile and desktop
- [ ] #3 Chat header tracks the selected conversation title
- [ ] #4 Terminal chat errors remain visible with retry, including after reopening the thread
- [ ] #5 Changes pushed to main and demo deployment verified for user validation
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Use native slide renders, existing UI and theme primitives, and the chat thread and run state. Test each behavior, then deploy and verify together.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Failed turns: Mastra already saves an error part on the failed response; the chat now reads it (live Sheetz threads carry error:429). Retry deletes the turn by saved ids, since a streamed response keeps a browser id. Rate limits now show a specific message. Theme menu sets AppKit's root light/dark class. Known gaps: the sign-in screen icon and the embedded slides editor do not follow the selector.
<!-- SECTION:NOTES:END -->
