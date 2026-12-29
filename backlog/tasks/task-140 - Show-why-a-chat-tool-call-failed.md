---
id: TASK-140
title: Show why a chat tool call failed
status: Backlog
assignee: []
created_date: '2026-12-29T03:55:34Z'
labels: []
dependencies: []
priority: medium
type: bug
ordinal: 7000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In the deployed demo turn 750f5d42 on December 28, 2026, four tool calls failed with only "The response could not be completed.": two slides_deck_update_slide calls, one slides_deck_render and one slides_deck_build. Production hides native error details, so neither the user nor the model learned what to fix. The render failure is the missing browser (TASK-139); the others are not diagnosed.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The cause of each of the three non-render failures is identified
- [ ] #2 A failed tool call tells the model something it can act on without exposing credentials or internal detail
- [ ] #3 The server log records the full error with the tool call id
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
