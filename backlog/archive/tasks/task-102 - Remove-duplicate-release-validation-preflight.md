---
id: TASK-102
title: Remove duplicate release validation preflight
status: Done
assignee:
  - '@codex'
created_date: '2026-12-14T15:30:13Z'
updated_date: '2026-12-14T15:49:45Z'
labels: []
dependencies: []
modified_files:
  - .projen/tasks.json
  - projen/README.md
  - projen/src/release.ts
  - projen/tasks/release.ts
  - projen/test/release-command.smoke.test.ts
  - projen/test/repository-policy.test.ts
  - projenrc/tasks.ts
priority: high
type: performance
ordinal: 42000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The repository-specific release preflight serially repeated most of the Projen-owned root test validation, so releases paid for nearly a full validation pass twice. The release transaction must retain the fast README policy gate, validate the exact merged candidate once before remote or version side effects, and preserve normal validation caches.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A normal release runs the configured deterministic validation task exactly once
- [x] #2 Release validation preserves normal task caches instead of forcing a cold lint pass
- [x] #3 The final merged candidate is validated before remote branch pushes, version bumps, release commits, tags, publication, or deployment
- [x] #4 A conflict-free divergent source branch is merged into the release branch with the release branch as first parent
- [x] #5 A merge conflict aborts, restores the source branch, and leaves remote refs unchanged
- [x] #6 The README policy check still runs before release side effects when full validation is disabled
- [x] #7 Release tests cover already-merged branches, divergent branches, merge conflicts, and validation ordering
- [x] #8 Projen documentation describes the single validation owner and parallel execution behavior
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Keep release:preflight limited to the unique README policy check.
2. Fetch and align the source branch, commit pending source changes locally, and build a main-first merge candidate for any conflict-free divergence.
3. Validate that exact candidate once before any remote push or release/version side effect.
4. Abort conflicts without moving remote refs; after validation, advance source and main together and continue the release.
5. Update smoke coverage and documentation, then run focused checks and one parallel root validation.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented a single release validation owner: release:preflight now runs only docs:check-readme-policy, while the configured Projen validation task runs once on the exact local candidate before remote or version side effects.

Release branch preparation now commits pending source changes locally, fast-forwards already-contained branches, creates a main-first merge commit for conflict-free divergence, validates that candidate, and atomically advances source and main. Conflicts abort and restore the source branch without moving remote refs. Normal validation caches are preserved instead of deleting .tmp/eslint before every release.

Evidence: 33 focused release tests passed; focused Prettier, no-cache ESLint, and Projen TypeScript passed; README policy and generated README checks passed; the normal parallel bun run test gate passed. The measured root gate was 213.81s with a forced cold ESLint cache and 76.20s after preserving the warm cache.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Removed the duplicate sequential release preflight, made Projen's parallel validation the single broad gate, preserved normal lint caches, and taught bun run release to merge conflict-free divergent branches into main safely. The merged candidate is validated before atomic branch pushes or release side effects; conflicts leave remote refs unchanged. Focused and root validation passed.
<!-- SECTION:FINAL_SUMMARY:END -->
