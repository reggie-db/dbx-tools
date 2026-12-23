---
id: TASK-127
title: Share inference telemetry between the gateway and native OpenCode
status: In Progress
assignee:
  - '@codex'
created_date: '2026-12-23T13:12:23Z'
updated_date: '2026-12-23T13:26:04Z'
labels:
  - opencode
  - model-gateway
dependencies: []
ordinal: 76000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Let Ops record direct OpenCode calls without a gateway hop or exposing prompt, session or workspace data.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Share the strict operational event contract, bounded publisher and consumption-driven usage accounting without changing existing gateway SSE payloads.
- [ ] #2 Record real direct requests, retries, model and profile changes, selector failover and token usage independently of gateway availability.
- [ ] #3 Verify both producers against the Ops collector including failure handling and privacy.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Move model telemetry to the model packages. Reuse it at the native provider HTTP hooks and track selector retries separately. Add a private local collector and source-aware metrics in Ops; test against an isolated native run.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Moved v4 schemas and client protocols to shared-model, the bounded subscriber publisher and consumption-driven response observer to model. Gateway SSE format is unchanged. 373 focused tests passed with 50 observer and gateway lifecycle tests rerun after test fixture type fixes. Frozen install, lockfile policy, version check and Python binding checks passed.
<!-- SECTION:NOTES:END -->
