---
id: TASK-81
title: Bun test worker orphaned after runner exit
status: Done
assignee: []
created_date: '2026-12-11T22:47:01Z'
updated_date: '2026-12-23T18:06:16Z'
labels: []
dependencies: []
documentation:
  - >-
    backlog/archive/docs/work/bugs/doc-64 -
    Bun-test-worker-orphaned-after-runner-exit.md
type: bug
ordinal: 9000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Imported existing repository work. The source fix awaited verification or user acceptance.

Supporting documents retain the original scope, decisions, evidence, and dates. Acceptance criteria and check states were imported from the recorded checklist. Migration does not constitute a new implementation or verification run.
<!-- SECTION:DESCRIPTION:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Status check: Mitigated with Bun native --no-orphans guard across all generated correctness commands in projen; smoke tests verify worker cleanup under normal exit, signals, and runner loss. Broader cross-runtime / child-process supervisor behavior remains open in investigation doc-64. Task remains In Review.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Verified and finalized. Native Bun --no-orphans guard is generated on all Bun correctness commands via BUN_CORRECTNESS_ARGS in projen. projen/test/bun-test-lifecycle.smoke.test.ts passes all 15 tests verifying Bun worker and descendant cleanup across normal exits, failures, SIGINT, SIGTERM, and runner SIGKILL.
<!-- SECTION:FINAL_SUMMARY:END -->
