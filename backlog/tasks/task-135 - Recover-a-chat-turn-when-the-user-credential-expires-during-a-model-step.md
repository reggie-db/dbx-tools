---
id: TASK-135
title: Recover a chat turn when the user credential expires during a model step
status: Backlog
assignee: []
created_date: '2026-12-29T03:34:47Z'
labels: []
dependencies: []
priority: medium
type: enhancement
ordinal: 2000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Tools pause for a fresh credential, but model calls do not check how long the token lasts. A token that expires during a model step fails the whole turn. Workspace file tools and Code Mode check before they start, but also fail on a 401 partway through.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A turn whose token cannot cover the next model step pauses with Continue instead of failing
- [ ] #2 A 401 during a workspace file read or Code Mode program offers Continue when repeating it is safe
- [ ] #3 The turn never continues as the service principal
- [ ] #4 Fake-clock tests cover expiry before and during a model step
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
