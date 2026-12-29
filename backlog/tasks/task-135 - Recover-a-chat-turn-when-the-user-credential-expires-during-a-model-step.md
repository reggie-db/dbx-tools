---
id: TASK-135
title: Recover a chat turn when the user credential expires during a model step
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-29T03:34:47Z'
updated_date: '2026-12-29T05:08:46Z'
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
- [x] #1 A turn whose token cannot cover the next model step pauses with Continue instead of failing
- [x] #2 A 401 during a workspace file read or Code Mode program offers Continue when repeating it is safe
- [x] #3 The turn never continues as the service principal
- [x] #4 Fake-clock tests cover expiry before and during a model step
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Mastra can suspend only from a tool call. When a model step has under 30 seconds of credential left, or the endpoint rejects the credential, the wrapped model returns one call to the internal tool refresh_databricks_sign_in. That tool suspends with the existing reauth payload, so the chat route, ownership checks and Continue card are unchanged. The tool and its calls are removed from every model request. A second rejection directly after Continue fails rather than pausing again. Workspace reads (read, list, stat, grep, search) can repeat after a 401. A failed Code Mode program can repeat only if every tool it called is a workspace read or declares readOnlyHint true. Filesystem errors now keep the backend failure as their cause, because the mapping had hidden the 401. Tests in credential-pause.test.ts use a fake clock and real plain and durable agents for expiry and rejection. Limits: agents given their own model instance are not covered, a credential rejected after a model stream has started is not covered, and none of this has run against a real expired token.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Chat turns now pause with Continue when the user credential expires or is rejected at a model step, during a repeatable workspace read, or during a read-only Code Mode program. The continuing request must carry the same user credential; nothing falls back to the service principal. Unit, compile, appkit-mastra smoke and docs link checks pass.
<!-- SECTION:FINAL_SUMMARY:END -->
