---
id: TASK-113
title: Use catalog task guidance and profile-independent AI Decide choices
status: In Progress
assignee:
  - '@opencode'
created_date: '2026-12-15T15:47:46Z'
updated_date: '2026-12-15T16:10:39Z'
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
- [ ] #1 Auto and group selectors receive eligible catalog-owned definitions and use cases within the 32 KiB request budget
- [ ] #2 Canonical model and effort choices are independent of compatible profile copies; same-model healthy profiles precede probability-ranked model fallback
- [ ] #3 Cooldown, affinity, native retry, partial-output safety and missing-probability behavior are covered by deterministic tests
- [ ] #4 Gateway callers, docs, generated files, focused tests and affected source/test builds are updated and validated
- [ ] #5 Prompted selection preserves the current sufficient model and effort and uses the same healthy profile for cache affinity; harder tasks and availability may override it
- [ ] #6 Temporary exhaustion waits through bounded native retries until earliest route recovery and distinguishes empty eligible inventories from cooling routes
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Upgrade catalog through Projen and extend shared selector definitions and budget compaction. 2. Retain per-choice ranked model/effort alternatives, deduplicate equivalent OpenCode profile copies and resolve healthy profiles using existing native retries and activity tracking. 3. Forward definitions through AppKit and update docs. 4. Validate tests/types/builds and policy, record any registry blocker, then commit and push scoped changes.

5. User follow-up: strengthen model/effort/profile cache affinity and recover temporary full cooldown exhaustion through native retry delays, without sleeping or bypassing cooldowns in hooks.
<!-- SECTION:PLAN:END -->
