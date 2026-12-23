---
id: TASK-126
title: >-
  Recover OpenCode routing decisions after a socket reset without replaying
  tools
status: In Progress
assignee:
  - '@codex'
created_date: '2026-12-23T13:00:26Z'
updated_date: '2026-12-23T13:04:37Z'
labels:
  - opencode
dependencies: []
references:
  - packages/js/node/opencode-ai-decide/src/plugin.ts
priority: high
type: bug
ordinal: 75000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
On December 23 a Frontier session stopped between completed tool calls and the next model step. The native trace locates ECONNRESET in fetchWorkspace during invokeAiDecide, before inference. The router currently only rotates on selected HTTP and timeout failures.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Retry only the failed selector on a recognized network failure using the next configured profile, within the existing deadline.
- [x] #2 Preserve cancellation, validation errors, authentication failures, profile limits, and completed tool results.
- [ ] #3 Verify with a controlled socket reset after a tool call, then release, install, and test the packaged plugin.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Reproduce in an isolated archived session. Reuse the gateway network code classifier, test selector failover, validate and release the patch, then rerun the synthetic session with the installed plugins.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The 07:54:35 ET trace shows the Bun fetch reset at invokeAiDecide in SessionRunnerModel.resolve after six tool calls. The active 0.11.93 package failed an isolated archived Frontier step-mode test after one fixture tool and a real loopback reset. With the fix the second configured workspace answered the decision, the next inference received one existing tool result, and the session returned the marker with a normal stop. No original tasks were repeated. Reused the gateway network-code set in shared-core and tested direct and nested error codes, cancellation, auth and validation exclusions, exhaustion and tool history. 398 focused tests passed; ESLint, test typecheck, formatting and Python binding checks passed.
<!-- SECTION:NOTES:END -->
