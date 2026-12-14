---
id: TASK-107
title: Publish Vite peer ranges independently of development aliases
status: Done
assignee:
  - '@codex'
created_date: '2026-12-14T19:28:29Z'
updated_date: '2026-12-14T20:03:37Z'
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
- [x] #1 Packages that expose optional Vite peers publish a supported semver range rather than an npm alias, while workspace development keeps its selected Vite implementation
- [x] #2 Regression tests cover synthesized peer metadata and development resolution, and existing Vite plugin tests pass
- [x] #3 A released package installs on the Databricks dev app without peer-validation bypasses
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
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

Released v0.11.68 at 165ce6262; GitHub workflow 49375449801 completed successfully, including npm/PyPI publication and docs. The corporate registry serves the new package and its corrected peer metadata. RaceTrac dev commit 2d2fed3 passes 58 frontend and 164 Python tests, both types, KPI check, staged build, strict dev/main bundle validation and local HTTP smoke. Initial cloud attempts at 19:48 and 19:50 UTC fail ETARGET for newly published appkit-mastra 0.11.68 (published at 19:46 UTC), before peer resolution. Investigating propagation; cloud acceptance remains open.

Cloud acceptance passed on December 14, 2026. RaceTrac dev commit 2d2fed3 deployed v0.11.68 through its standard wrapper without peer-validation bypasses. Deployment 01f1f7f861a51143b4913a18557e4dcd is SUCCEEDED, app RUNNING, compute ACTIVE. Deployed manifest, server, client index and wheel match the staged artifacts. Root, version, KPI metadata, static data and portfolio routes all returned HTTP 200; 853 stores and no portfolio data_errors. Evidence: /tmp/rtsi-dev-0.11.68-evidence.json in the consumer task session. Registry propagation resolved on the requested retry.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Released v0.11.68 with standard Vite 7/8 optional peer ranges and independent development resolution. Generator regression coverage, native Vite tests, full native release validation and GitHub publication succeeded. The actual Databricks dev installation and live dashboard checks now pass without dependency-validation bypasses. All acceptance criteria are verified.
<!-- SECTION:FINAL_SUMMARY:END -->
