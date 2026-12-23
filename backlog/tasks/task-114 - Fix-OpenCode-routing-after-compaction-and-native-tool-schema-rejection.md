---
id: TASK-114
title: Fix OpenCode routing after compaction and native tool schema rejection
status: In Review
assignee:
  - '@opencode'
created_date: '2026-12-15T16:58:03Z'
updated_date: '2026-12-23T18:08:36Z'
labels:
  - opencode
dependencies: []
references:
  - packages/js/node/opencode-model-provider/src/transport.ts
  - packages/js/node/opencode-ai-decide/src/messages.ts
priority: high
type: bug
ordinal: 53000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Live Paseo chats on 0.11.81 fail with tools.34.custom.input_schema rejecting top-level unions and with AI Decide input contains no routable user request. Runtime logs confirm the new immutable plugins loaded before the errors. Investigate the actual native request and retained session context, then fix the owning adapters and verify installed runtime behavior.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Native Databricks tool schemas with object unions are normalized at the actual outbound boundary and accepted by Claude.
- [ ] #2 Compacted and resumed OpenCode contexts remain routable without treating system or tool output as a new user instruction.
- [ ] #3 Focused regression tests cover native serialized requests and retained OpenCode session context; live installed-plugin probes succeed.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Inspect native 2.4.5 wire types, session context and failing live sessions. 2. Correct only the owning adapters and add boundary regression tests. 3. Validate affected packages, commit/push, install an immutable corrected capsule and verify live behavior.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
December 23, 2026 backlog review: 178cc85bd shipped in v0.11.82. The transport suite (5 passed) and messages, plugin and routing suites (73 passed before the later retry fix) cover schema normalization and retained context. Still needed: installed-plugin probes showing Claude accepts the union tool and a resumed compacted session routes without treating system or tool text as a user instruction. The compaction 429 fix in c2ddb2d7b covers a different failure.
<!-- SECTION:NOTES:END -->
