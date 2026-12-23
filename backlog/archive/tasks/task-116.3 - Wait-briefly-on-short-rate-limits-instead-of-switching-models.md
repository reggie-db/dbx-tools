---
id: TASK-116.3
title: Wait briefly on short rate limits instead of switching models
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-15T19:01:23Z'
updated_date: '2026-12-15T19:35:57Z'
labels:
  - ai-decide
  - opencode
dependencies: []
parent_task_id: TASK-116
priority: medium
type: enhancement
ordinal: 63000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Any availability failure cools the model for five minutes and fails over to another profile or model, losing the prompt cache even when the upstream asks for a retry within seconds.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 When a rate-limit or availability error supplies a retry hint at or below a configurable wait budget, the next attempt retries the same model and profile after that delay
- [x] #2 Longer or missing hints keep the existing cooldown and same-model profile failover behavior
- [x] #3 The wait budget is configured through the owning Zod schema with a default and environment metadata, and zero disables waiting
- [x] #4 Partial-output and native retry limits are unchanged, and tests cover short, long and missing hints
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Resolve a bounded retryWaitMs through the plugin schema. Apply short native retry hints via an explicit replacement on the existing activity tracker, retry the same route at most twice per turn, and retain native partial-output guards and long/missing-hint fallback. Exercise failures with controlled clocks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Added retryWaitMs (default 15000ms, DATABRICKS_ROUTING_RETRY_WAIT_MS, zero disables) and an explicit replace option on the shared activity tracker so a short hint shortens rather than extends a cooldown. Verified with a fake clock: a 2s hint retries the same model and profile and resumes on it; a 60s hint falls over; existing Retry-After failover coverage pins retryWaitMs to 0. Same-route waits are bounded to two per turn.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Short upstream retry hints retry the same model and profile at most twice per turn, subject to a configurable 15-second default budget. Longer or missing hints retain existing fallback behavior; zero disables the short wait. Fake-clock tests and the model activity tracker tests pass.
<!-- SECTION:FINAL_SUMMARY:END -->
