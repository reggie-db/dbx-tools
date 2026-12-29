---
id: TASK-144
title: Use slide skills, templates and brand images when chat builds a deck
status: Backlog
assignee: []
created_date: '2026-12-29T06:03:14Z'
labels: []
dependencies: []
priority: high
type: bug
ordinal: 11000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Asked in the deployed demo on December 29, 2026: "now craete a net new deck with some official sounding but made up slides using sheetz branding. max 7 slides". The result used the Sheetz colors but no images, none of the user templates, and plain text on flat red. The user described the result as poor. The title slide also carried an unrequested "Fictional executive brief ... Not an official Sheetz presentation" disclaimer, and "Fictional" is in the deck name. The cause is not yet known: whether the agent loads the native authoring skills, whether templates are visible to it, and whether brand artwork reaches the deck.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The trace of the reported run shows which skills, templates and brand assets were read, and the cause is recorded
- [ ] #2 The same request uses a suitable available template, or says that none is available
- [ ] #3 The deck contains the verified brand logo and relevant imagery, checked in rendered slides
- [ ] #4 Rendered slides are reviewed and layout problems fixed before the agent reports completion
- [ ] #5 No fictional or unofficial label is added unless the user asks for one
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
