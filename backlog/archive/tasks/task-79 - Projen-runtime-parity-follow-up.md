---
id: TASK-79
title: Projen runtime parity follow-up
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-11T22:47:00Z'
updated_date: '2026-12-28T23:53:56Z'
labels: []
dependencies: []
documentation:
  - >-
    backlog/docs/work/backlog/enhancements/doc-61 -
    Projen-runtime-parity-follow-up.md
type: enhancement
ordinal: 7000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Imported existing repository work. The source document was deferred.

Supporting documents retain the original scope, decisions, evidence, and dates. Acceptance criteria and check states were imported from the recorded checklist. Migration does not constitute a new implementation or verification run.
<!-- SECTION:DESCRIPTION:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Compare the current watcher and release workflow against native capabilities using a disposable Projen fixture. Record which capabilities still need repository owners and retire superseded parity work.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Recorded decision-4. The watcher is owned by @dbx-tools/dev; its watch-loop and shutdown smoke suites passed 15 tests on v0.11.102. Disposable Projen 0.105.14 fixtures showed the native continuous workflow and local tagged task shapes. The decision retains current publication and local workflow capabilities. No runtime behavior changed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The follow-up is closed by decision-4. The current development, focused-test, diagnostic and release entrypoints stay because the inspected native paths did not cover their required workflows. TASK-109 retains release performance work.
<!-- SECTION:FINAL_SUMMARY:END -->
