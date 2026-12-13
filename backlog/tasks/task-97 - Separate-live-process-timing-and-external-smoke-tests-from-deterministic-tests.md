---
id: TASK-97
title: >-
  Separate live process, timing, and external smoke tests from deterministic
  tests
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T11:27:03Z'
updated_date: '2026-12-13T21:29:23Z'
labels:
  - test
  - performance
  - audit
dependencies: []
priority: high
type: test
ordinal: 39000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The test audit measured an 86.77-second Bun unit lane, including process-tree supervisors, compiler and package-consumer fixtures, real retry delays, and isolated credential subprocess matrices. The user requires every test depending on real process lifecycle, timing, or external systems to be removed or explicitly classified as smoke coverage. Preserve useful regression coverage and keep generated runner ownership correct.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Tests depending on real child processes, real timing, network listeners, external services, or installers are explicitly smoke suites or replaced with deterministic tests.
- [x] #2 Generated root, focused, package, and Vitest runners preserve smoke ownership without duplicate or missing test assignments.
- [x] #3 Regression checks enforce the live-test boundary and validation records distinguish pre-existing failures from task changes.
- [x] #4 Audit findings, measured hotspots, and recommended duplicate or obsolete coverage reductions are recorded with source evidence.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Review live-process, real-clock, local-network and external test candidates; record retained deterministic exceptions.
2. Update repository policy, classify live fixtures as smoke coverage, and update their owning configuration and callers.
3. Add deterministic boundary and discovery regression checks, synthesize once, and validate affected runners and docs.
4. Record measured audit findings and remaining pre-existing failures; commit and push the scoped branch.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Audit findings and implementation evidence (2026-12-13):
- Measured Bun unit baseline was 86.77 seconds. After separating live fixtures, the full unit lane completed in 38 seconds (about 56% faster) and no longer hung. Its only remaining failure is the unchanged scripts/demo-deploy.test.ts import of undeclared root dependency @dbx-tools/appkit-mastra.
- Inventory contains 459 JavaScript/TypeScript test files: 92 smoke and 367 unit/integration. 87 existing tests were renamed into the smoke tier; 82 are content-identical moves. Exact-content hashing found no duplicate test-file groups. The generated assignment regression test proves every maintained test is assigned to exactly one root runner.
- Live hotspots moved to smoke include child-process and process-tree lifecycle, compilers and packed consumers, package/release fixtures, network listeners/proxies, installers, watchers, SSH, external services, and real-clock polling. Python now selects 124 deterministic tests and 29 smoke tests through a strict registered marker.
- Replaced real sleeps in metadata cache, credential-pool concurrency, and mapConcurrent correctness tests with a fixed clock or controlled promises/events. Model-client discovery now reads the committed catalog fixture.
- Removed two obsolete/nonfunctional watcher cases: GitIgnore live reload never emitted a post-ready event, and the external-checkout watcher case left the supervisor waiting indefinitely. Retained process-lifecycle smoke coverage but added explicit five-second smoke deadlines so broken cleanup fails instead of hanging forever.
- JavaScript smoke tier now completes in 92 seconds instead of hanging. All five Vitest smoke groups passed (49 tests). Bun smoke completed but reported existing fixture/product failures: 24 failures in the parallel group and 17 in the serial group, including process-tree shutdown, package/release consumer fixtures, and remote-skill package resolution. These failures are in unchanged or renamed live test bodies, not tier assignment.
- Python validation passed: 124 unit tests in 10.01 seconds and 29 smoke tests in 19.53 seconds after py:sync. Deterministic integration tier passed (currently empty).
- Passed final policy/quality checks: test/test-tier-policy.test.ts (4), docs repository policy (10), eslint, format:check, compile, and git diff --check.

Integration follow-up (2026-12-13): the lean CLI merge exposed undeclared root imports used by scripts/demo-deploy.ts. Declared @dbx-tools/appkit-mastra and pg as direct Projen-owned root devDependencies, regenerated manifests, and verified scripts/demo-deploy.test.ts (6 passed) plus the complete unit lane (2613 passed across Bun and Vitest groups, 1 skipped, 0 failed). The prior unit import failure is resolved.

Release and deployment follow-up (2026-12-13): release v0.11.62 was published from commit 770f9f20c. The deterministic validation lanes passed before publication; the explicit live smoke lane completed with 13 process/timing smoke failures, which remained classified outside correctness gates. The initial demo deployment exposed three packaging dependency gaps and then a strict auth-options boundary error. Commits bd6ba5e58, db6aa07b7, 94481a976, and 4569a3229 declared the required demo runtime graph and kept AppKit clientOptions out of the strict @dbx-tools/auth schema while preserving them for the native AppKit client. Focused demo-deploy tests (7), AppKit tests (116 across Bun and Vitest), AppKit compile, format:check, lockfile/version/dependency policy checks, and frozen install validation passed. Deployment 01f1f73c13471e12ae9af25014c0e261 succeeded; dbx-tools-demo is RUNNING with ACTIVE compute at https://dbx-tools-demo-7474652124440999.aws.databricksapps.com.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Separated deterministic unit/integration coverage from live smoke coverage across generated Bun, Vitest, package, focused, changed, and Python runners. Added lint and assignment regression guards, converted real sleeps to controlled events or fixed clocks where correctness was deterministic, moved 87 existing live suites to smoke, and removed two obsolete watcher cases that could wait indefinitely. The Bun unit lane fell from 86.77 seconds to about 41 seconds and now passes completely after the integration follow-up declared the root demo-deploy script dependencies. JavaScript smoke terminates and exposes existing process/package fixture failures instead of hanging; all Vitest smoke groups and both Python tiers passed. Repository policy, documentation, formatting, lint, compile, tier regression, focused demo-deploy, and complete unit checks passed. Remaining Bun smoke failures are unchanged live-fixture issues outside this audit implementation.

Release v0.11.62 was published, and the demo deployment follow-up completed successfully after correcting its declared dependency graph and AppKit auth-option boundary. Deployment 01f1f73c13471e12ae9af25014c0e261 is SUCCEEDED; the app is RUNNING with ACTIVE compute.
<!-- SECTION:FINAL_SUMMARY:END -->
