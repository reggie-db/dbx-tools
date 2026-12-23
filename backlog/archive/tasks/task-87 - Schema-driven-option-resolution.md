---
id: TASK-87
title: Schema-driven option resolution
status: Done
assignee: []
created_date: '2026-12-11T22:47:02Z'
updated_date: '2026-12-23T18:06:17Z'
labels: []
dependencies: []
documentation:
  - >-
    backlog/archive/docs/work/enhancements/doc-72 -
    Schema-driven-option-resolution.md
type: enhancement
ordinal: 15000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Imported existing repository work. The source document was active.

Supporting documents retain the original scope, decisions, evidence, and dates. Acceptance criteria and check states were imported from the recorded checklist. Migration does not constitute a new implementation or verification run.
<!-- SECTION:DESCRIPTION:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented in v0.11.54 via commit e9e63be06. Option defaults and layered configuration are unified under configUtils.resolveOpts in @dbx-tools/core and parseOpts in @dbx-tools/shared-core, with options schemas owning defaults and environment mapping across AppKit, tunnel, and CLI packages.
<!-- SECTION:FINAL_SUMMARY:END -->
