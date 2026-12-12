---
id: TASK-94
title: Give AI Decide recent model health and load
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-12T09:10:56Z'
updated_date: '2026-12-12T10:23:53Z'
labels:
  - ai-decide
  - routing
dependencies:
  - TASK-89.1
references:
  - packages/js/node/model/src/ai-decide.ts
  - packages/js/node/code/src/plugin.ts
  - packages/js/node/code/src/profiles.ts
priority: medium
type: enhancement
ordinal: 36000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
AI Decide currently compares static catalog quality, price, latency, and affinity but cannot see whether candidate models have recently been exercised or returned HTTP failures. In dbx code this can repeatedly select a recently rate-limited model even when close alternatives are healthy. Supply bounded rolling call and status counts so the shared selector can distribute close choices and avoid recent failures without inventing permanent model quality judgments.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The shared AI Decide request can include per-candidate counts for calls and HTTP failures within a documented rolling window, including counts by HTTP status such as 429
- [x] #2 AI Decide instructions treat recent load as a close-choice distribution signal and recent 429 or server failures as temporary health signals, while capability and correctness remain primary
- [x] #3 dbx code records completed model attempts, including profile-fallback attempts, and supplies current rolling observations to each new adaptive AI Decide selection without persisting unbounded history
- [x] #4 Focused tests cover expiry, successful and failed counts, HTTP status aggregation, profile-fallback attempts, and the bounded AI Decide request projection
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add an in-process rolling model-activity owner to @dbx-tools/model and expose a compact recent-activity snapshot on AI Decide candidates.
2. Add recent activity to candidate state and selection guidance without changing eligibility or static quality ordering.
3. Record HTTP responses in @dbx-tools/code, including every profile-fallback attempt, and pass snapshots into adaptive selections.
4. Add focused model and code tests, update current package documentation, and run affected package validation.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented AiDecideActivityTracker in @dbx-tools/model with bounded five-minute minute buckets, per-status counts, last failure and last 429 timestamps, and age fields. The shared selector adds this evidence to candidate state and tells AI Decide to distribute close choices, decay older failures, and preserve capability/correctness priority. @dbx-tools/code records native http.response outcomes and every profile fallback attempt, then supplies snapshots on the next adaptive decision. Validation passed: model 117 tests, code 27 tests, both package compiles, focused ESLint, format:check, docs source/link checks, version:check, git diff check, and slop:review. The first direct bunx eslint attempt lacked the repository Projen config; the supported bun run eslint path passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
AI Decide now receives five-minute process-local call, failure, HTTP-status, and failure-age evidence for each candidate. OpenCode counts native responses and every profile fallback attempt, including recovered 429s. Routing guidance uses recent activity only to distribute close sufficient choices and avoid temporary failures; old observations expire and permanent catalog quality remains unchanged. Model and Code package suites, compiles, formatting, docs checks, version policy, ESLint, and AI-SLOP review pass.
<!-- SECTION:FINAL_SUMMARY:END -->
