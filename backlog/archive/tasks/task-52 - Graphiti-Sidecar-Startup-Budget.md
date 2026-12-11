---
id: TASK-52
title: Graphiti Sidecar Startup Budget
status: Done
assignee: []
created_date: '2026-12-11T22:46:49Z'
updated_date: '2026-12-11T22:55:44Z'
labels: []
dependencies: []
documentation:
  - >-
    backlog/archive/docs/history/documents/enhancements/doc-34 -
    Graphiti-Sidecar-Startup-Budget.md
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
- [x] #1 Added `startupTimeoutMs` with a 180-second default and `DBX_TOOLS_GRAPHITI_STARTUP_TIMEOUT_MS` environment binding.
- [x] #2 Updated AppKit readiness supervision to use the resolved budget.
- [x] #3 Regenerated Python Node bindings twice with an idempotent second run.
- [x] #4 Added default, environment, invalid-value, and plugin-budget tests.
- [x] #5 Preserved AppKit base fields while strictly validating Graphiti-owned option overrides.
- [x] #6 Passed focused JavaScript builds, Python tests, documentation checks, and workspace version checks.
- [x] #7 Validated against the development Lakebase: the sidecar became ready after the former 60-second cutoff and the application remained healthy.
- [x] #8 Closed deployed-app validation without execution at the user's request; the local Lakebase timing and focused supervision tests are the retained acceptance evidence.
<!-- AC:END -->
