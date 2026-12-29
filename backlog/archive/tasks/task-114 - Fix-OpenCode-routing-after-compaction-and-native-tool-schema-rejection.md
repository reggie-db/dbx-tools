---
id: TASK-114
title: Fix OpenCode routing after compaction and native tool schema rejection
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-15T16:58:03Z'
updated_date: '2026-12-29T01:00:47Z'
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
- [x] #1 Native Databricks tool schemas with object unions are normalized at the actual outbound boundary and accepted by Claude.
- [x] #2 Compacted and resumed OpenCode contexts remain routable without treating system or tool output as a new user instruction.
- [x] #3 Focused regression tests cover native serialized requests and retained OpenCode session context; live installed-plugin probes succeed.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Inspect native 2.4.5 wire types, session context and failing live sessions. 2. Correct only the owning adapters and add boundary regression tests. 3. Validate affected packages, commit/push, install an immutable corrected capsule and verify live behavior.

Verify installed Claude union handling and resumed routing, and extend serialized and retained-context coverage.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
December 23, 2026 backlog review: 178cc85bd shipped in v0.11.82. The transport suite (5 passed) and messages, plugin and routing suites (73 passed before the later retry fix) cover schema normalization and retained context. Still needed: installed-plugin probes showing Claude accepts the union tool and a resumed compacted session routes without treating system or tool text as a user instruction. The compaction 429 fix in c2ddb2d7b covers a different failure.

Installed OpenCode 2.4.5 and plugins 0.11.101: Claude Sonnet 5.6 accepted normalized object input with nested anyOf, called union_probe and returned UNION_OK (two HTTP 200s). Export of ses_d40e4fbe6fferRFLw3BW5KAT9K confirmed compaction then Auto continued with cedar-7. Changed selector to advanced to force a fresh decision after compaction; session metadata turn msg_2bf4f3adc001YQ2LTraxtfW5km exactly matched the last user message following a system record. FEVM gateway Claude Sonnet 5.6 returned cedar-7. Boundary regressions extended in 76a4b39f7; routing/model rerun 274 passed, one skipped.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Verified the shipped tool normalization and retained-context fixes against installed plugins, including a new routing decision tied to the resumed user message.
<!-- SECTION:FINAL_SUMMARY:END -->
