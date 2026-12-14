---
id: TASK-103
title: Use the root compile for release and deployment packing
status: Done
assignee:
  - '@codex'
created_date: '2026-12-14T16:13:29Z'
updated_date: '2026-12-14T16:24:55Z'
labels: []
dependencies: []
priority: high
type: performance
ordinal: 43000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Local release publication and AppKit workspace vendoring still fan out to every package's generated Projen prepack or compile task. A demo closure currently includes 45 packages, so one release or deploy starts dozens of Projen and TypeScript processes and Bun's live renderer emits a large repeated task display even though the root already owns a single workspace compile.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Workspace npm publication compiles through the root compile task instead of one filtered compile task per publishable package
- [x] #2 AppKit vendoring compiles generated Projen packages once through the root task while still running every selected package's native prepack script before packing
- [x] #3 A failed custom or generated prepack still stops vendoring before archives are written
- [x] #4 Focused generator, publication, and workspace-vendor tests cover the single-root-compile behavior
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Replace the workspace publisher's filtered package compile fan-out with the generated root compile task.
2. Mark generated Projen prepack tasks as reusable after a root compile, and have workspace vendoring run one root compile before invoking all native prepack scripts.
3. Add focused regression coverage for one compile, all prepack hooks, and failure-before-pack behavior.
4. Synthesize once, run focused checks, update the task, and push the checkpoint.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Replaced filtered per-package publication compiles with one root compile. AppKit vendoring now runs the root compile once, sets a generated-prepack reuse marker, executes every selected native prepack hook, and stops before packing on hook failure. Projen synthesis regenerated 50 compiled-package prepack tasks. Validation: 25 deterministic Projen tests passed; the Projen package compile passed; the focused workspace-vendor smoke suite passed 5/5 after isolating npm's cache inside the fixture; targeted ESLint and Prettier passed; version, lockfile, and diff checks passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Release publication and AppKit dependency vendoring now use the root compile owner instead of launching a Projen/TypeScript compile per package. Generated standalone prepack tasks still compile their package when run alone, but reuse the completed root compile during vendoring. Custom hooks still run and fail closed before archives are written. Focused deterministic, smoke, compile, formatting, lint, version, and lockfile checks passed.
<!-- SECTION:FINAL_SUMMARY:END -->
