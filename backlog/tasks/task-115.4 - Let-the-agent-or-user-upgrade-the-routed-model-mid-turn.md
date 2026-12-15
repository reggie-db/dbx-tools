---
id: TASK-115.4
title: Let the agent or user upgrade the routed model mid-turn
status: Backlog
assignee: []
created_date: '2026-12-15T17:49:42Z'
labels:
  - ai-decide
  - opencode
dependencies: []
references:
  - packages/js/node/opencode-ai-decide/src/plugin.ts
  - packages/js/node/opencode-ai-decide/src/routing.ts
parent_task_id: TASK-115
priority: medium
type: enhancement
ordinal: 58000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Routing happens once per user turn before any work starts. If the agent discovers the work is larger than the request suggested, it currently continues on the routed model. An upward-only escape hatch lets the agent or user correct an under-powered selection without restarting.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 An agent tool requests a model upgrade with a reason; the next model resolution in the turn selects from Advanced or Frontier candidates only, excluding the current model
- [ ] #2 A user command upgrades the current turn the same way
- [ ] #3 Upgrades happen at most once per turn, never select a lower group, and are recorded in the selection metadata with the reason
- [ ] #4 Partial-output and native retry safety rules are preserved, and tests cover agent and user upgrades and the once-per-turn limit
- [ ] #5 The opencode-ai-decide README documents the tool and command
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
