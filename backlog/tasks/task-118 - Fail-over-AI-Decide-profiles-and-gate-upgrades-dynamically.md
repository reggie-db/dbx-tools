---
id: TASK-118
title: Fail over AI Decide profiles and gate upgrades dynamically
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-16T06:16:15Z'
updated_date: '2026-12-16T06:27:54Z'
labels:
  - opencode
  - ai-decide
dependencies: []
ordinal: 67000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
AI Decide selection currently authenticates only with the first configured profile and a temporary HTTP 503 aborts model resolution. The upgrade tool remains visible even when the current model cannot move to a higher catalog group.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Transient selector failures retry other configured profiles without hiding non-retryable errors
- [x] #2 The upgrade tool is omitted from requests when no higher catalog group is available and supports newly added groups without a hardcoded top tier
- [x] #3 Focused tests cover profile failures, tool visibility and upgrades, and affected test TypeScript checks pass
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Retry AI Decide selection across configured authentication profiles only on transient failures. 2. Derive higher group eligibility from live catalog definitions and model membership and filter the upgrade tool per session request. 3. Fix affected test type errors and validate both features.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Verified with 65 passing tests in @dbx-tools/opencode-ai-decide plus test and source TypeScript checks across affected packages.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added profile failover for transient AI Decide router failures (408, 429, 5xx, TimeoutError) with lazy per-profile client initialization and sticky reuse of the working profile. Derived the capability ladder from live catalog definitions and cumulative model membership, gated request_model_upgrade through the session context hook so it is omitted at the top group, and fixed the stale ActivityStatus value in assistant-activity.test.ts.
<!-- SECTION:FINAL_SUMMARY:END -->
