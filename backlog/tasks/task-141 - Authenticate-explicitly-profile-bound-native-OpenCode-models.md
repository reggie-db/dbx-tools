---
id: TASK-141
title: Authenticate explicitly profile-bound native OpenCode models
status: Done
assignee:
  - codex
created_date: '2026-12-29T05:05:25Z'
updated_date: '2026-12-29T05:33:22Z'
labels: []
dependencies: []
ordinal: 8000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Retained native Databricks model entries bypass the provider request hooks and may use a family-native protocol against Unified Responses. Direct Sonnet returns 401 while profile-scoped inference works. Keep custom transports untouched unless a native profile is explicitly selected.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 An explicit native profile binds eligible retained Databricks model aliases to live profile-owned authentication and the Responses transport
- [x] #2 Custom transports remain unchanged without opt-in, and unknown profiles or unavailable native services fail without identity fallback
- [x] #3 Regression tests and package documentation cover native aliases, profile isolation, refresh, and request authentication
- [x] #4 Direct unscoped Sonnet and Auto pass live inference checks in Paseo after activation
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add explicit nativeProfile binding in the provider owner, preserving native IDs and modes without identity fallback. 2. Cover profile auth, discovery refresh, and startup prompt readiness with regression tests. 3. Activate the supported owning workspace plugin references in global OpenCode; do not publish a package release. 4. Restart OpenCode and desktop-managed Paseo with terminals retained; verify direct Sonnet, Auto, and cold locations without prewarming.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented explicit nativeProfile binding with no profile fallback, per-request refreshed auth, Responses transport, preserved native IDs/mode bodies, and fail-closed unavailable aliases. Validation: all 27 provider tests and 76 adjacent AI Decide/launcher tests pass; production and test TypeScript projects and scoped ESLint pass. Activating supported workspace plugin paths for live checks; no package release is being performed.

Live validation on December 29, 2026: direct unscoped Sonnet and Auto returned exact assistant markers before and after supported OpenCode/Paseo restarts. The deployed app test agent 34d7e2df-5c6d-41f9-b76f-2a657a7436b6 returned SONNET_PASEO_UI_OK, then selecting the Auto profile switched the composer and returned AUTO_PASEO_UI_OK via GLM 5.3 Flash. Initial cold requests exposed a separate provider.no-route race. The provider now gates early Databricks prompts until discovery, pending gateway inventories, and AI Decide registry publication complete; other providers are not blocked, setup/disposal errors propagate, and waiting is bounded. New cold directories invoked Sonnet and Auto without listing models or prewarming: both succeeded on the first prompt with COLD_SONNET_READY_OK and COLD_AUTO_READY_OK, no errors. Focused validation: 105 passing tests (29 provider and 76 adjacent), production/test TypeScript and scoped ESLint pass. Runtime uses supported local workspace plugin paths and explicit E2 nativeProfile; no package release or credential changes were committed. Workspace terminals were retained and interrupted agents were notified to resume.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Fixed native Sonnet authentication with an explicit profile-owned Responses binding and fixed the cold-start discovery race. Regression tests, source/test typechecks, lint, cold native inference, and deployed Paseo Sonnet/Auto checks pass. OpenCode and Paseo restarted successfully with terminals retained. Fixed source is activated through supported local workspace plugin references; package publication is not part of this change.
<!-- SECTION:FINAL_SUMMARY:END -->
