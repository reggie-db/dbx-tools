---
id: TASK-136
title: Verify Continue and user isolation on the deployed demo
status: In Progress
assignee:
  - '@opencode'
created_date: '2026-12-29T03:34:47Z'
updated_date: '2026-12-29T07:53:16Z'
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
- [x] #1 Whether the forwarded token has an `exp` claim, and its lifetime, is recorded without logging the token
- [ ] #2 A run paused near expiry shows Continue and finishes after the same user continues it
- [ ] #3 A second signed-in user cannot see or continue the first user runs, threads or brands
- [x] #4 A paused run resumes after the app restarts, or the limitation is documented
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Use the deployed app and diagnostic metadata to record expiry, check Continue and restart behavior, and coordinate an independent sign-in to verify isolation.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Criterion 1: Dino Workbench, a Databricks App in the same workspace, forwarded a JWT with exp and iat. Lifetime 3,600 seconds, 3,599 then 3,597 seconds remaining on two requests. Only the claims were printed, never the token. Measured on that app, not on the demo.
Criterion 4: credential-pause.test.ts continues plain and durable runs, paused before a model step or a tool, on a new Mastra instance over the same storage with JSON-restored snapshots. Another user gets 404 and the tool runs once. This is an automated restart, not a restart of the deployed app.
Still open: criterion 2 needs a live run near expiry. Criterion 3 needs a second real signed-in user (user chose to keep it pending).
<!-- SECTION:NOTES:END -->
