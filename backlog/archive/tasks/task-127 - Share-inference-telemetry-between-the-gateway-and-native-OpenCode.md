---
id: TASK-127
title: Share inference telemetry between the gateway and native OpenCode
status: Done
assignee:
  - '@codex'
created_date: '2026-12-23T13:12:23Z'
updated_date: '2026-12-23T18:06:12Z'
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
- [x] #2 Record real direct requests, retries, model and profile changes, selector failover and token usage independently of gateway availability.
- [x] #3 Verify both producers against the Ops collector including failure handling and privacy.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Move model telemetry to the model packages. Reuse it at the native provider HTTP hooks and track selector retries separately. Add a private local collector and source-aware metrics in Ops; test against an isolated native run.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Moved v4 schemas and client protocols to shared-model, the bounded subscriber publisher and consumption-driven response observer to model. Gateway SSE format is unchanged. 373 focused tests passed with 50 observer and gateway lifecycle tests rerun after test fixture type fixes. Frozen install, lockfile policy, version check and Python binding checks passed.

Native plugin publishes v4 inference and separate selector attempts. Real OpenCode tool turn through the Lakebrain companion into isolated Ops: injected router connection reset and inference 429; Opus switched to Sonnet, 1 tool invocation, 3 completed requests including title, 4 attempts, 1 inference retry, 1 router retry, 1 swap, 55,670 tokens, 0 rejected/dropped. Fixed reader cleanup after terminal Responses frames. Live gateway SSE matched the 16-token response. 482 focused tests passed; affected TypeScript, ESLint, Prettier, synthesis, Python bindings and version checks passed.

December 23, 2026 backlog review: published in v0.11.96 (workflow 51380577006 succeeded). The releasing agent reported matching token counts in Ops from both installed producers: OpenCode 42,522 and Model Gateway 16.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The gateway and direct OpenCode provider share model-owned telemetry. Tested both sources with the Ops collector. These changes are in source; package publication and plugin rollout are separate.

Published in 0.11.96. Event version 5 followed in 0.11.97 (TASK-129); the channel names are tracked in TASK-128.
<!-- SECTION:FINAL_SUMMARY:END -->
