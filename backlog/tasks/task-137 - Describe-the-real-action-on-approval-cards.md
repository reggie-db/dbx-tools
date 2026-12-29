---
id: TASK-137
title: Describe the real action on approval cards
status: Backlog
assignee: []
created_date: '2026-12-29T03:34:47Z'
updated_date: '2026-12-29T03:55:34Z'
labels: []
dependencies: []
references:
  - packages/js/node/appkit-mastra/src/approval-summary.ts
priority: high
type: bug
ordinal: 4000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The card for `slides_deck_create` read "Save a version checkpoint for the specified deck?" on three separate runs on December 28, 2026. The model prompt uses that exact sentence as its example, and the model copies it. A user could approve something other than what the card says.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The card for creating a deck says that it creates a deck and names it
- [ ] #2 The prompt has no example sentence that can be copied as an answer
- [ ] #3 Tests cover create, delete and share requests
- [ ] #4 When the explanation is missing or fails, the card shows the tool name and arguments
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
December 28, 2026: removed the quoted "Save a version checkpoint" example from the summary prompt and covered that in approval-summary.test.ts. Creating a deck no longer asks for approval. Still open: live wording check, tests for delete and share requests, and the fallback when no explanation is available.
<!-- SECTION:NOTES:END -->
