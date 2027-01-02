---
id: TASK-162
title: Remove local registry publication from the release pipeline
status: Done
assignee:
  - '@codex'
created_date: '2027-01-02T05:25:39Z'
updated_date: '2027-01-02T05:32:56Z'
labels:
  - release
  - projen
dependencies: []
type: cleanup
ordinal: 36000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Releases also published to auto-detected loopback npm and devpi registries, which left two possible sources for a version and added options, detection and recovery code. The user decided that public npm is the source of truth, so releases publish only through the tag-triggered GitHub Actions workflow.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The release command has no local publication, local registry, local PyPI or Python root options, and --publish rejects local
- [x] #2 No source detects loopback npm or devpi registries for publication, and no task uploads to devpi
- [x] #3 GitHub Actions npm and Python archive builds and npm publication keep working
- [x] #4 README, generated CLI reference, specification and decision records describe remote-only publication
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Delete local-publish and python-registry tasks and their tests. 2. Remove release options, the local target, compile reuse and releasePythonRoot. 3. Make publish.ts and publish-python.ts archive builders only and pin npm publication to public npm. 4. Update tests and documentation, then synthesize. 5. Run focused tests, typecheck, lint and format checks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Evidence: bun run test and bun run compile exited 0. Release, release-options and publish tests: 40 pass. npm-release smoke: 18 pass with a sandbox-writable Bun cache. Archive builds produced 54 npm packages plus a wheel and sdist for both Python packages. docs:link-check and docs:check-readmes passed. A repository search outside backlog and release notes finds no local publication references. The generated release workflow is unchanged. Not exercised: a live upload or release workflow run. Archived and historical research records still describe the old behavior.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Removed local npm and devpi publication, registry detection, and the related release options and Projen settings. The archive tasks only build, and npm publication is pinned to public npm. The tag-triggered GitHub Actions workflow is the only publisher. Updated the README, CLI reference, specification and decision records.
<!-- SECTION:FINAL_SUMMARY:END -->
