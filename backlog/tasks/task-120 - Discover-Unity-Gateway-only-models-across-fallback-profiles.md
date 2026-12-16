---
id: TASK-120
title: Discover Unity Gateway-only models across fallback profiles
status: In Progress
assignee:
  - '@opencode'
created_date: '2026-12-16T21:51:05Z'
labels: []
dependencies: []
priority: high
type: bug
ordinal: 69000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
GPT-6.3 Astra is callable through both configured gateway profiles and appears in the published model catalog, but discovery reads only legacy Model Serving endpoints. The registry also ignores models unique to a healthy fallback profile.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Gateway-only GPT-6.3 Astra appears and invokes using the Unity Gateway model service with either configured profile
- [ ] #2 The advertised model union includes fallback-only models and requests select an eligible profile
- [ ] #3 Discovery refresh, isolation, outage behavior, and protocol routing have regression coverage and focused checks pass
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Reuse catalog metadata and shared cache lifecycle; include authenticated Unity Gateway inventory; merge profile inventories and route by membership; verify deterministic tests and live inference.
<!-- SECTION:PLAN:END -->
