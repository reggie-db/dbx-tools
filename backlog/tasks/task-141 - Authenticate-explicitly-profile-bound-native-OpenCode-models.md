---
id: TASK-141
title: Authenticate explicitly profile-bound native OpenCode models
status: In Progress
assignee:
  - codex
created_date: '2026-12-29T05:05:25Z'
updated_date: '2026-12-29T05:11:24Z'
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
- [ ] #1 An explicit native profile binds eligible retained Databricks model aliases to live profile-owned authentication and the Responses transport
- [ ] #2 Custom transports remain unchanged without opt-in, and unknown profiles or unavailable native services fail without identity fallback
- [ ] #3 Regression tests and package documentation cover native aliases, profile isolation, refresh, and request authentication
- [ ] #4 Direct unscoped Sonnet and Auto pass live inference checks in Paseo after activation
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add an explicit nativeProfile option in the provider owner and bind matching native service aliases without replacing their public IDs or mode bodies. 2. Exercise model and HTTP hooks with regression coverage, including no-opt-in preservation and unavailable routes. 3. Activate a content-addressed owner snapshot in global OpenCode, verify direct Sonnet and Auto, and record downstream restart evidence.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented explicit nativeProfile binding with no profile fallback, per-request refreshed auth, Responses transport, preserved native IDs/mode bodies, and fail-closed unavailable aliases. Validation: all 27 provider tests and 76 adjacent AI Decide/launcher tests pass; production and test TypeScript projects and scoped ESLint pass. Activating supported workspace plugin paths for live checks; no package release is being performed.
<!-- SECTION:NOTES:END -->
