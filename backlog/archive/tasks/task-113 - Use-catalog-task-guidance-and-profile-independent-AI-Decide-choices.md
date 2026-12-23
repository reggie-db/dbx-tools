---
id: TASK-113
title: Use catalog task guidance and profile-independent AI Decide choices
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-15T15:47:46Z'
updated_date: '2026-12-15T16:32:05Z'
labels:
  - ai-decide
  - opencode
dependencies: []
priority: high
type: enhancement
ordinal: 52000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Auto currently omits catalog group use cases and treats profile-scoped copies as separate choices. Open-ended work can be underspecified to the router, and availability retries make another decision instead of trying compatible profiles then ranked alternatives.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Auto and group selectors receive eligible catalog-owned definitions and use cases within the 32 KiB request budget
- [x] #2 Canonical model and effort choices are independent of compatible profile copies; same-model healthy profiles precede probability-ranked model fallback
- [x] #3 Cooldown, affinity, native retry, partial-output safety and missing-probability behavior are covered by deterministic tests
- [x] #4 Gateway callers, docs, generated files, focused tests and affected source/test builds are updated and validated
- [x] #5 Prompted selection preserves the current sufficient model and effort and uses the same healthy profile for cache affinity; harder tasks and availability may override it
- [x] #6 Temporary exhaustion waits through bounded native retries until earliest route recovery and distinguishes empty eligible inventories from cooling routes
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Upgrade catalog through Projen and extend shared selector definitions and budget compaction. 2. Retain per-choice ranked model/effort alternatives, deduplicate equivalent OpenCode profile copies and resolve healthy profiles using existing native retries and activity tracking. 3. Forward definitions through AppKit and update docs. 4. Validate tests/types/builds and policy, record any registry blocker, then commit and push scoped changes.

5. User follow-up: strengthen model/effort/profile cache affinity and recover temporary full cooldown exhaustion through native retry delays, without sleeping or bypassing cooldowns in hooks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Catalog dependency is now ^0.5.0 through Projen. Installed resolution initially showed only 0.4.0; user directed proceeding as if 0.5.0 is available. Validation used the sibling v0.5.0 source at e92468b48a52c751a25f67ea38a77b8c4e0d14b1 via ignored .tmp preload and TypeScript path mapping.

Focused suites: 157 pass across model package tasks, OpenCode AI Decide, and AppKit gateway AI Decide tests. Source typecheck against 0.5.0 passed. ESLint, Prettier, source docs, generated link check, README policy, version check, lockfile check, whitespace check, and repository hard slop review passed.

OpenCode now sends canonical service identities, combines equivalent profile activity, preserves current model/effort and healthy profile affinity, and performs one bounded native cooldown wait with a local 429 and Retry-After before surfacing exhaustion. WebSocket-only cooling reports retry timing instead of using the HTTP suppression path.

Post-checkpoint review found routing edge cases; reopening to fix failed-route ordering, overlapping profile variants, compatibility identity, fresh-registry validation, and cooldown decision reuse before final closeout.

Post-checkpoint review fixes verified:
- Failed routes stay excluded for the attempt until an explicit cooldown wait.
- Same-model profiles with compatible selected effort and configuration are tried before other models.
- Native compatibility settings are included in configuration identity.
- Fresh-registry replacement profiles, variant changes on affinity reuse, and native-only reasoning efforts are validated.
- Group selectors retain all eligible catalog definitions while restricting offered models.
- Single-model cooldown recovery reuses the retained decision.
- 164 focused tests and catalog 0.5.0 typecheck pass.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
AI Decide now receives catalog group use cases and canonical model choices. Compatible profile copies stay available for failover, ranked alternatives are retained, and full cooldown exhaustion waits once for the earliest recovery instead of failing immediately. Current model, effort, and healthy profile affinity are preserved for prompt-cache reuse, and review edge cases around failed-route ordering, overlapping profile variants, compatibility settings, fresh-registry replacements, and retained cooldown decisions are resolved. Validated with 164 focused tests and source typecheck against catalog 0.5.0; no live paid smoke was run.
<!-- SECTION:FINAL_SUMMARY:END -->
