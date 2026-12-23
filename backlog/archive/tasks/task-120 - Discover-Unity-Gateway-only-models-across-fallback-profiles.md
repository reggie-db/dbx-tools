---
id: TASK-120
title: Discover Unity Gateway-only models across fallback profiles
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-16T21:51:05Z'
updated_date: '2026-12-23T18:06:11Z'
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
- [x] #1 Gateway-only GPT-6.3 Astra appears and invokes using the Unity Gateway model service with either configured profile
- [x] #2 The advertised model union includes fallback-only models and requests select an eligible profile
- [x] #3 Discovery refresh, isolation, outage behavior, and protocol routing have regression coverage and focused checks pass
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Reuse catalog metadata and shared cache lifecycle; include authenticated Unity Gateway inventory; merge profile inventories and route by membership; verify deterministic tests and live inference.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Root cause: discovery read only GET /api/2.0/serving-endpoints, which omits Unity Gateway-only services (gpt-6-3-astra), and the registry ignored healthy fallback-profile inventories. Fixed with an authenticated, per-client cached /ai-gateway/mlflow/v1/models inventory (stale-on-error), merged profile union with per-model profile eligibility, and Unified Responses routing. Live check: databricks-gpt-6-3-astra listed (profiles 0,1) and invoked via Responses, Chat (stream), and Anthropic; fallback-only gpt-6-2-astra routed to the second profile. Focused suites 949+57 pass; tsc, eslint, prettier clean.

December 23, 2026 backlog review: 161e2f1b5 is on main. v0.11.85 failed to publish, so v0.11.86 is the first published release with it (workflow 50855871035 succeeded). Reran the inventory, registry, profile-fallback, router and gateway suites: 76 pass. The model and appkit-model-gateway READMEs describe gateway-only discovery and fallback routing.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Model discovery now includes Unity Gateway-only services and merges models from every configured profile, so a model found only on a fallback profile is listed and routed there. Live checks listed and invoked GPT-6.3 Astra. First published in 0.11.86.
<!-- SECTION:FINAL_SUMMARY:END -->
