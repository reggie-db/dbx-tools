---
id: TASK-150
title: Edit sections and combine slide decks in bulk
status: In Progress
assignee:
  - '@opencode'
created_date: '2026-12-29T17:23:54Z'
labels: []
dependencies: []
type: feature
ordinal: 17000
---

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Add ten slides as a named section while keeping existing content and order
- [ ] #2 Combine selected slides with their images through caller-scoped MCP without changing source decks
- [ ] #3 Builder and CLI use the released skills for edits and verify the changed slides
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Reuse native import and section operations, add bulk editing guidance and test the embedded server. Release dbx-slides, pin it and run the CLI on existing decks.
<!-- SECTION:PLAN:END -->
