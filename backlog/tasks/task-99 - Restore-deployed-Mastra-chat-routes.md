---
id: TASK-99
title: Restore deployed Mastra chat routes
status: In Progress
assignee:
  - '@codex'
created_date: '2026-12-13T22:08:35Z'
updated_date: '2026-12-13T23:13:45Z'
labels:
  - appkit
  - mastra
  - deployment
dependencies: []
priority: critical
type: bug
ordinal: 40000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The deployed demo starts and registers Mastra agents, but its setup:complete lifecycle fails because @dbx-tools/appkit-mastra cannot resolve @mastra/express from an isolated npm install. Direct plugin routes remain available while chat and memory endpoints return 404, so the app appears healthy until a user sends a message.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Published and vendored @dbx-tools/appkit-mastra installations include the server adapter required to mount chat and memory routes
- [ ] #2 Package policy tests distinguish the required Express adapter from optional feature runtimes
- [x] #3 The deployed demo accepts a support chat request without returning Cannot POST or a route-level 404
- [x] #4 Live deployment logs show Mastra setup completes without a missing @mastra/express error
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Move @mastra/express from optional peer ownership to the appkit-mastra runtime dependency list in Projen.
2. Update package policy coverage and add an isolated-package regression that verifies the runtime adapter is installed.
3. Synthesize once, refresh and verify the Bun lockfile, then run focused AppKit-Mastra and demo deploy checks.
4. Commit and push main, redeploy the demo, verify chat and memory routes live, and record deployment evidence.

5. Replace the hanging setup-uv action with an exact uv installation through the already-owned setup-python runtime, synthesize and test the generated workflows, then retry as the next release without repeating full validation.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Diagnosis from deployment 01f1f73c13471e12ae9af25014c0e261: setup:complete failed with ResolveMessage Cannot find package @mastra/express imported from @dbx-tools/appkit-mastra/lib/src/_server-adapter.js. Local workspace installation contains the package, masking that the generated manifest declares it only as an optional peer/dev dependency.

Moved @mastra/express into appkit-mastra catalogDeps so generated manifests and packed/vendored installs carry the required server adapter. Updated package policy coverage to distinguish it from optional feature runtimes and clarified the lazy root-module smoke test and server module documentation.

Validation before release: focused package and module-load tests passed (3 tests), appkit-mastra TypeScript compile passed, full appkit-mastra unit lane passed previously (266 Bun and 7 Vitest tests), prepack passed, demo deploy tests passed (7), test-tier policy passed (4), workspace dependency policy passed (5), format:check passed, frozen install passed, lockfile policy passed, version:check passed, and git diff --check passed.

First v0.11.63 release attempt stopped before commit, tag, publication, or deployment. The parallel full validation exposed one Ruff import-order issue in an existing Python smoke test and contention-sensitive failures in the live smoke lane. Ruff fixed the single blank-line/import-layout defect. A sequential smoke rerun progressed through the previously failing packed-consumer fixture and other process/external suites without reproducing those failures before the user interruption; the release retry will run the full validation sequentially.

Release retry evidence (2026-12-13): full sequential validation completed and stopped before tagging or deployment. The release gate found two Ruff formatting defects in existing Graphiti smoke tests, a stale generated dbx code CLI README section, and an outdated Vite smoke expectation that omitted the now-required strictPort setting. Formatted both Python files, regenerated the CLI README, and updated the smoke assertion. Focused Vite smoke passed (3 tests), Ruff check and format check passed for all Python sources, docs:check-readmes passed, format:check passed, and git diff --check passed. The isolated Bun smoke rerun otherwise completed 684 parallel tests plus 116 serial tests; its only failure was the now-corrected Vite expectation.

Live deployment evidence (2026-12-13): deployment 01f1f748791b1864becc8126a6619e38 is SUCCEEDED, app state RUNNING, compute ACTIVE. Startup logs show `INFO [mastra] ready` at 22:57:57 UTC with support/models agents and no missing `@mastra/express` error. Authenticated Playwriter verification loaded `/api/mastra/memory/threads` and the selected thread messages with HTTP 200, then POSTed `/api/mastra/chat/support`; the route returned HTTP 200 `text/event-stream` and rendered `release-route-ok`. The prior route-level 404/`Cannot POST` failure is not present.

Public release workflow attempts 1 and 2 both stalled in the setup-uv action before workspace validation. GitHub Actions reported operational, and the second fresh hosted runner reproduced the same stall. This release-mechanics blocker is being fixed in the Projen workflow owner before a no-validation retry, as allowed after the full local validation already passed.

Release workflow recovery fix: replaced the floating `astral-sh/setup-uv@v7` action with an exact `uv==0.11.28` installation through the setup-python interpreter already owned by each job. Updated setup-step deduplication so named command steps are preserved, regenerated workflows and exports once, and validated the exact pip command against the configured corporate registry. Focused verification passed: project-py smoke 6/6, release tests 13/13, Projen TypeScript compile, format:check, synthesis freshness, and git diff --check.
<!-- SECTION:NOTES:END -->
