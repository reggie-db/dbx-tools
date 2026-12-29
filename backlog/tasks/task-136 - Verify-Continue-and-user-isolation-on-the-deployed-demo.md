---
id: TASK-136
title: Verify Continue and user isolation on the deployed demo
status: Backlog
assignee: []
created_date: '2026-12-29T03:34:47Z'
labels: []
dependencies: []
priority: medium
type: task
ordinal: 3000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-86 shipped in 0.11.103 with deterministic tests only for these cases. They need a deployed app, real forwarded tokens and a second person.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Whether the forwarded token has an `exp` claim, and its lifetime, is recorded without logging the token
- [ ] #2 A run paused near expiry shows Continue and finishes after the same user continues it
- [ ] #3 A second signed-in user cannot see or continue the first user runs, threads or brands
- [ ] #4 A paused run resumes after the app restarts, or the limitation is documented
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
