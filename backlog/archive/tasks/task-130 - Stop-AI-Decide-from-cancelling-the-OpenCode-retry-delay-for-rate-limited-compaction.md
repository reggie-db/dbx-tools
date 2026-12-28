---
id: TASK-130
title: >-
  Stop AI Decide from cancelling the OpenCode retry delay for rate-limited
  compaction
status: Done
assignee: []
created_date: '2026-12-23T18:10:15Z'
updated_date: '2026-12-28T19:03:23Z'
labels:
  - backend
dependencies: []
references:
  - packages/js/node/opencode-ai-decide/src/plugin.ts
priority: high
type: bug
ordinal: 78000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
OpenCode 2.4.5 calls the plugin retry hook for compaction failures as well as primary ones, and the event carries no request kind. The AI Decide hook treated a rate-limited compaction as a primary failure and returned an immediate failover. Compaction keeps one model, so the retries hit the same limit, used up maxRetries, and ended the turn about 2 seconds after a 429 that asked for 60 seconds. Seen in session ses_d5c4395acffe8119oXGHf7bp3A on December 23, 2026 with installed plugin 0.11.95.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A rate-limited compaction keeps the retry delay OpenCode chose, before and after primary dispatch
- [x] #2 A primary request still fails over, with its retry budget untouched
- [x] #3 A live session on the released plugin recovers from a rate-limited compaction
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Fixed in c2ddb2d7b: the http.response hook records the request kind of each failure and the retry hook leaves non-primary failures alone. Two new tests fail on the old plugin and pass now; the package suite has 87 passing and 1 skipped. No live session has run the fixed plugin. The Opus failure that caused the switch and the individual compaction retries are inferred, not recorded.

Released in v0.11.98 on December 23, 2026 (workflow 51403925359 succeeded). Next step for criterion 3: update the installed plugin, restart the OpenCode server, and confirm a session waits and continues after a rate-limited compaction.

Dec 28: OpenCode 2.4.5 loaded the installed 0.11.101 plugins through the global configuration change. In a separate live Auto session a temporary project hook returned one controlled HTTP 429 with Retry-After: 4 for the first manual compaction request. The retry decision kept 4000 ms; the next compaction started 4006 ms after the 429 and returned 200. The session API reported compaction completed with a 592-character summary. The next primary turn returned 200 and recalled the requested word. The package README documents native retry timing.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
AI Decide preserves OpenCode’s retry delay for compaction while keeping primary failover. Package tests passed (87 passed, 1 skipped). A live session on the released plugin recovered after a controlled rate limit and retained context.
<!-- SECTION:FINAL_SUMMARY:END -->
