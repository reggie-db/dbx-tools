---
id: TASK-107
title: Publish Vite peer ranges independently of development aliases
status: In Progress
assignee:
  - '@codex'
created_date: '2026-12-14T19:28:29Z'
updated_date: '2026-12-14T19:38:27Z'
labels: []
dependencies: []
priority: high
type: bug
ordinal: 47000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Databricks Apps npm rejects the appkit optional Vite peer because its catalog resolves to the npm:rolldown-vite alias, while native AppKit and Vitest select standard Vite 8. Local Bun and npm package-lock-only validation did not expose the cloud installation failure. User authorized an upstream fix and release before retrying the consumer rollout.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Packages that expose optional Vite peers publish a supported semver range rather than an npm alias, while workspace development keeps its selected Vite implementation
- [ ] #2 Regression tests cover synthesized peer metadata and development resolution, and existing Vite plugin tests pass
- [ ] #3 A released package installs on the Databricks dev app without peer-validation bypasses
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Separate supported Vite peer compatibility from the workspace build-tool alias using existing package declarations.
2. Add synthesized-manifest coverage and verify plugin behavior with supported Vite implementations.
3. Synthesize, install, validate, commit and release through the native transaction.
4. Verify corporate registry artifacts and the consumer dev deployment before closeout.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented separate Vite 7/8 semantic peers for appkit, appkit-tunnel and dev while retaining catalog-selected development Vite. Three focused generator tests and eight native AppKit Vite tests pass; a separate standard Vite 8.4.1 smoke resolves appkit logging/build, dev-loop and tunnel hooks. Frozen install, lockfile policy and version checks pass. Full native release validation and cloud deployment remain pending.

Release preflight exposed an inherited nonboolean DEBUG environment value in CLI tests; the complete CLI suite passes with DEBUG unset. Moved peer-policy coverage to the root workspace policy test to respect package import boundaries. Native Python binding regeneration refreshed fingerprints after manifest changes; runtime JS changes are source-location comments only. No validation gates were removed or weakened.
<!-- SECTION:NOTES:END -->
