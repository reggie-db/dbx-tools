---
id: TASK-98
title: >-
  Refresh OpenCode models from configured profiles and preserve dynamic
  selectors
status: In Progress
assignee:
  - '@codex'
created_date: '2026-12-12T11:33:40Z'
updated_date: '2026-12-14T17:20:46Z'
labels:
  - opencode
dependencies: []
priority: high
type: bug
ordinal: 39000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The two-profile dbx code listing contains only FEVM-prefixed concrete models and splits AI Decide selectors alphabetically. Latest user corrections: do not strip existing models; add dynamically discovered profile models; check that hard-coded/configured models are preferred on conflicts. AI Decide must read candidates dynamically from the resulting active native registry.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Discovery preserves existing native/configured Databricks models, adds eligible models from every supplied profile, and preserves hard-coded/configured entries on identical public IDs.
- [ ] #2 AI Decide reads eligible candidates dynamically from the active OpenCode registry, including additions, removals, and profile-scoped duplicates.
- [ ] #3 All five selectors are registered together first without renaming public IDs; native CLI or UI ordering constraints are verified and reported.
- [ ] #4 Deterministic regressions and the real two-profile model listing are validated; changes are committed and pushed without releasing.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Preserve auth ownership: do not elevate ambient host/token to explicit plugin auth overrides; retain explicit plugin overrides.
2. Add profile-discovered definitions without overwriting existing native public IDs; preserve native config overlays and transport for retained models.
3. Keep selector candidate lookup dynamic and add deterministic tests for registry changes, disabled models, profile-scoped duplicates, and precedence.
4. Verify native configuration precedence and real two-profile listing; document native lexical CLI ordering rather than patching it. Validate focused source/test compiles and docs, then commit/push without release.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
User superseded the earlier strip requirement before implementation: retain existing models and merge discovered models with discovered entries winning public-ID conflicts. No config removal was implemented. Direct per-profile probes found 38 E2 and 29 FEVM eligible models; native two-profile CLI currently lists only 29 FEVM models plus selectors.

Latest correction supersedes the earlier discovered-wins request: check and preserve hard-coded/configured priority. Root cause of missing E2 is verified: plugin configUtils elevates root dotenv DATABRICKS_HOST (FEVM) to an explicit auth host for the E2 profile; E2 then discovers zero endpoints. The auth owner correctly ignores ambient credentials for explicit profiles when they are not promoted to explicit options. Native models CLI in installed 2.4.5 unconditionally sorts full provider/id strings lexicographically, ignoring registration order.

December 14, 2026 release/host follow-up: 0.11.66 is released and installed globally. Final native Paseo discovery through dbx opencode with the two explicit MODEL-GATEWAY profiles lists 155 models, including 38 E2-scoped and 29 FEVM-scoped entries, retained native/configured entries and Auto, Prophet, Elite, Jackal and Grunt selectors. Evidence: /private/tmp/dbx-opencode-paseo-final-models.json. Both an E2-scoped model and Auto complete real native inference; global Auto also succeeds. The command is now dbx opencode (TASK-101). This records current operational evidence only; the remaining task criteria and historical implementation/test closeout have not been independently reconciled here, so status and acceptance checks are unchanged.
<!-- SECTION:NOTES:END -->
