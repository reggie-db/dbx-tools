---
id: TASK-116
title: Keep Auto routing stable within OpenCode sessions
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-15T19:00:45Z'
updated_date: '2026-12-15T20:06:09Z'
labels:
  - ai-decide
  - opencode
dependencies: []
references:
  - packages/js/node/opencode-ai-decide/src/plugin.ts
  - packages/js/node/opencode-ai-decide/src/config.ts
priority: high
type: enhancement
ordinal: 60000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Paseo delivers subagent messages and "Agent … finished" notifications as OpenCode user messages, so per-turn routing reran AI Decide on each one and switched models, losing prompt caches (observed in ses_d85fd2288ffedamUG1SIM4eU5X: GPT-6 Sol, Claude Fable, Grok 4.7 and Sonnet across one working session). Rate-limit failover adds more cache-breaking switches, because any availability failure cools a model for five minutes. The agent-facing upgrade tool from TASK-115.4 should become the normal escalation path. Release 0.11.83 must wait until the pending dbx-slides changes are adopted as the final step.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 All subtasks are Done and the dbx-slides adoption is the last change before the 0.11.83 release
- [x] #2 Release 0.11.83 is published and the installed Paseo OpenCode runtime loads it
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Keep Auto/group selector affinity for the session by default and retain explicit turn/step modes. 2. Carry applied upgrade floors across turns; use the existing safe tool/command to escalate Economy/Fast to Advanced/Frontier, then Advanced to Frontier. 3. Bound same-profile retries for short upstream hints using the existing activity tracker and native retry hook. 4. Add dbx update through the CLI/configuration owners, preserving profiles and reloading active OpenCode servers safely. 5. Finish focused validation and commit/push without publishing. 6. Only after dbx-slides is ready: adopt its published contract/version as the final source change, run full validation, release 0.11.83 and update Paseo.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Session-sticky Auto routing, persistent upgrades, short same-model retry waits, dbx update, and the dbx-slides 0.1.2 adoption shipped in 0.11.83. A follow-up on main removed OpenCode references from dbx update output and docs.
<!-- SECTION:FINAL_SUMMARY:END -->
