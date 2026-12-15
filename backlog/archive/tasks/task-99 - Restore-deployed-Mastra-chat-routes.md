---
id: TASK-99
title: Restore deployed Mastra chat routes
status: Done
assignee:
  - '@codex'
created_date: '2026-12-13T22:08:35Z'
updated_date: '2026-12-13T23:49:40Z'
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
- [x] #1 Published and vendored @dbx-tools/appkit-mastra installations include the server adapter required to mount chat and memory routes
- [x] #2 Package policy tests distinguish the required Express adapter from optional feature runtimes
- [x] #3 The deployed demo accepts a support chat request without returning Cannot POST or a route-level 404
- [x] #4 Live deployment logs show Mastra setup completes without a missing @mastra/express error
- [x] #5 Generated GitHub release workflows do not wait for public registry propagation after successful publication
- [x] #6 An explicit local task can verify exact npm and PyPI release artifacts against public registries
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Remove the public-registry propagation verifier job and all dependency wiring from generated GitHub release workflows.
2. Expose the existing exact-artifact verifier as a local release:verify-publications task that accepts explicit version and artifact directories.
3. Update release tests and Projen guidance to make registry verification opt-in and local.
4. Synthesize once, run focused workflow and verifier tests, then finalize, commit, and push main.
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

Final release and deployment evidence (2026-12-13): v0.11.64 was committed as 14dd49ee472638decf5984e3b330188925eef44e and GitHub Actions run 49177659463 completed the validation, npm publication, PyPI publication, documentation, and demo deployment stages. npm accepted all artifacts with provenance; @dbx-tools/fs, @dbx-tools/opencode-model-provider, and @dbx-tools/path exceeded the former 20-minute public-registry visibility deadline. The shared registry-propagation wait is now 30 minutes and the generated verification job deadline is 35 minutes. Deployment 01f1f74b690310458fd5294c8230547d reached RUNNING/ACTIVE on v0.11.64. Fresh authenticated verification returned HTTP 200 for memory routes and POST /api/mastra/chat/support, which rendered the exact response release-route-v0.11.64-ok with no page errors. Focused timeout validation passed: release and publication verification tests 16/16, format:check, synthesis freshness, and git diff --check.

Scope correction from the user: public-registry propagation must not consume GitHub Actions runtime. The exact-artifact verifier remains useful only as an explicit local command.

Final release-workflow correction (2026-12-13): removed the verify-publications job from generated GitHub Actions workflows, including checkout, dependency installation, artifact downloads, and registry polling. Added the generated local release:verify-publications task, which forwards explicit version and npm/PyPI artifact directories to the existing exact-artifact verifier. Updated Projen release guidance to state that GitHub stops after successful publication and that public propagation verification is opt-in locally. Validation passed: 22 focused release, Python-workspace, and publication-verifier tests; @dbx-tools/projen TypeScript compile; generated task help; format:check; docs:link-check across 263 generated Markdown pages; and git diff --check.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Restored deployed Mastra chat and memory routes by making @mastra/express a required runtime dependency of @dbx-tools/appkit-mastra and covering isolated packaged installs. Replaced the stalled uv setup action, released and deployed v0.11.64, and verified authenticated memory and support-chat routes live. GitHub Actions now stops after successful publication instead of waiting for registry propagation; exact npm and PyPI artifact verification remains available through the explicit local release:verify-publications task.
<!-- SECTION:FINAL_SUMMARY:END -->
