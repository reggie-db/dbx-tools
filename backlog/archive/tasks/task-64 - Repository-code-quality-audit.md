---
id: TASK-64
title: Repository code-quality audit
status: Done
assignee: []
created_date: '2026-12-11T22:46:55Z'
updated_date: '2026-12-11T22:55:49Z'
labels: []
dependencies: []
documentation:
  - >-
    backlog/archive/docs/history/documents/enhancements/doc-46 -
    Repository-code-quality-audit.md
type: enhancement
ordinal: 6000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Imported existing repository work. The source document was already archived. Done preserves its recorded historical disposition.

Supporting documents retain the original scope, decisions, evidence, and dates. Acceptance criteria and check states were imported from the recorded checklist. Migration does not constitute a new implementation or verification run.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Reuse `sleep()` in release and process shutdown polling.
- [x] #2 Reuse Projen's `toPosix()` in workspace test selection.
- [x] #3 Remove the unused public `sharedCorePackageDir()` export.
- [x] #4 Document newly exposed public declarations.
- [x] #5 Correct all current ESLint/Prettier findings.
- [x] #6 Exclude the vendored PostGraph driver from structural scans.
- [x] #7 Archive the resolved MLflow feedback defect.
- [x] #8 Align CLI reference generation with root package entrypoints.
- [x] #9 Isolate dotenv help-default tests from the caller's environment.
- [x] #10 Replace the Smart Router refresh timing assumption with an observable wait.
- [x] #11 Remove machine-local skill symlinks from version control.
<!-- AC:END -->
