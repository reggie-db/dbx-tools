---
id: TASK-125
title: Prevent OpenCode Frontier history replay failures on Unified Responses
status: In Progress
assignee:
  - '@codex'
created_date: '2026-12-22T15:13:04Z'
updated_date: '2026-12-22T15:21:24Z'
labels:
  - opencode
dependencies: []
references:
  - packages/js/node/opencode-model-provider/src/transport.ts
priority: high
type: bug
ordinal: 74000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Frontier users hit HTTP 400 after a tool call or on resuming history: the upstream rejects invalid function names or a conversation-bound thinking block.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Reproduce the failing request shapes and handle both without modifying stored history or exposing reasoning.
- [x] #2 Keep valid tool calls, results, explicit model choices, authentication and new reasoning settings intact.
- [ ] #3 Cover transport and native replay with deterministic tests and verify live against the installed plugin.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Inspect recent failure metadata and provider wire behavior, reproduce with isolated tools, normalize only incompatible history, and verify before and after rollout.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Live isolated Opus 5.6 (FEVM, 99-character tool) and Fable 5.2 (E2, changed history) each returned 400 on the unmodified replay and 200 completed on the same replay through the provider fix. Native OpenCode Frontier ran a 93-character fixture once and completed with the result. No original tasks were rerun. Added transport and native request-hook coverage. 236 focused tests, source/test typechecks, ESLint and formatting passed. Installed release verification pending.
<!-- SECTION:NOTES:END -->
