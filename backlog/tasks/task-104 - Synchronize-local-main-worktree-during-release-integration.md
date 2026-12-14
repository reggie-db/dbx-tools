---
id: TASK-104
title: Synchronize local main worktree during release integration
status: Done
assignee:
  - '@codex'
created_date: '2026-12-14T16:20:27Z'
updated_date: '2026-12-14T16:24:56Z'
labels: []
dependencies: []
priority: high
type: bug
ordinal: 44000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A release from a feature worktree can validate and atomically push a merge candidate to the source branch and origin/main while leaving a separate local main worktree stale or conflicted. That creates a misleading successful release state and forces a manual merge afterward.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A release from a feature branch fast-forwards a clean local main worktree to the validated candidate before pushing origin/main
- [x] #2 A dirty, conflicted, or diverged local main worktree stops release integration before either remote branch moves
- [x] #3 A conflict-free feature and origin/main divergence still advances the source branch and origin/main atomically
- [x] #4 Focused release smoke tests cover clean and unsafe separate-main-worktree cases
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Replace the boolean main-worktree check with path-aware discovery and safe preflight.
2. Fast-forward the local main checkout to the validated candidate before the atomic remote push.
3. Add smoke coverage for synchronized and dirty/conflicted main worktrees.
4. Document the release invariant and validate the focused release path.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Release integration now discovers the path of a separate main worktree, requires it to be clean and fast-forwardable, advances it to the validated candidate before the atomic source/main push, and advances it again to the final release commit before origin/main is pushed. Validation: the release-command smoke suite passed 21 tests, including clean separate-main synchronization, dirty and diverged refusal before remote movement, conflict-free divergent merge, conflict abort, and final release-commit synchronization. Targeted compile, ESLint, Prettier, version, lockfile, and diff checks passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
A release started from a feature worktree now keeps a clean local main checkout synchronized with the validated merge candidate and final release commit. Dirty, conflicted, or diverged main worktrees fail before remote refs move, while conflict-free source/main divergence still advances both remote refs atomically. The release documentation and smoke coverage were updated.
<!-- SECTION:FINAL_SUMMARY:END -->
