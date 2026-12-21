---
id: TASK-124
title: >-
  Extract Mastra Code Mode transport and budgeting into
  @dbx-tools/mastra-code-mode
status: Done
assignee: []
created_date: '2026-12-21T19:57:58Z'
updated_date: '2026-12-21T19:57:59Z'
labels:
  - mastra
  - code-mode
dependencies: []
type: enhancement
ordinal: 73000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
dbx-lakebrain's gateway plugin needs Mastra Code Mode outside AppKit. Transport resolution (isolated-vm, QuickJS, auto) and the instruction-budgeted tool selection lived privately in @dbx-tools/appkit-mastra. Moved both into a new package that appkit-mastra now uses.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 resolveCodeModeTransport and createBudgetedCodeMode are exported from @dbx-tools/mastra-code-mode
- [x] #2 appkit-mastra uses the package and keeps its public constants and ConfigurationError behavior
- [x] #3 Approval-gated and streaming tools stay direct-only
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
New @dbx-tools/mastra-code-mode with transport resolution, CodeModeTransportError and createBudgetedCodeMode (included/directOnly). appkit-mastra delegates to it; its exported budget constants are re-exported. 13 new tests; 132 appkit-mastra tests pass under bun (one vitest-owned file excluded).
<!-- SECTION:FINAL_SUMMARY:END -->
