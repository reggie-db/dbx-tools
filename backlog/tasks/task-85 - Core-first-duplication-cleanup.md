---
id: TASK-85
title: Core-first duplication cleanup
status: In Progress
assignee: []
created_date: '2026-12-11T22:47:02Z'
updated_date: '2026-12-14T22:04:48Z'
labels: []
dependencies: []
documentation:
  - backlog/docs/work/enhancements/doc-70 - Core-first-duplication-cleanup.md
type: enhancement
ordinal: 13000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Imported existing repository work. The source document was active.

Supporting documents retain the original scope, decisions, evidence, and dates. Acceptance criteria and check states were imported from the recorded checklist. Migration does not constitute a new implementation or verification run.
<!-- SECTION:DESCRIPTION:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Progress note: Priority 1 host containment checks unified under file.relativePathWithin in @dbx-tools/core. Additional core-first duplication cleanup across foundational packages and configs remains tracked in doc-70. Task remains In Progress.

Progress note: relativePathWithin verified and working across core, file, and path utilities with passing unit tests. Foundational adjacent package audits (json, object, async-utils) pass without issues.
<!-- SECTION:NOTES:END -->
