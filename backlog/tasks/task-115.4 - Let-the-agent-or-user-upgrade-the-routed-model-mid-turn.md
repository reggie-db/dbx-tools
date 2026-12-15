---
id: TASK-115.4
title: Let the agent or user upgrade the routed model mid-turn
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-15T17:49:42Z'
updated_date: '2026-12-15T18:09:57Z'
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
- [x] #1 An agent tool requests a model upgrade with a reason; the next model resolution in the turn selects from Advanced or Frontier candidates only, excluding the current model
- [x] #2 A user command upgrades the current turn the same way
- [x] #3 Upgrades happen at most once per turn, never select a lower group, and are recorded in the selection metadata with the reason
- [x] #4 Partial-output and native retry safety rules are preserved, and tests cover agent and user upgrades and the once-per-turn limit
- [x] #5 The opencode-ai-decide README documents the tool and command
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Inspect native installed tool and command APIs. Persist a once-per-user-turn upgrade request with reason and source; filter subsequent model resolutions to Advanced/Frontier at or above the current capability and exclude the current canonical model. Preserve normal native retry and partial-output safeguards; exercise registration and execution boundaries.

Retain the user-turn identity through compaction using durable affinity; preserve clean boundary evidence at compaction resolution. Bind queued requests to the initiating attempt, and derive the applied capability floor from the fresh catalog snapshot used for resolution.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Verified request_model_upgrade and upgrade-model via the published plugin loaded by native Host.resolve/Host.load and registered through native typed tool/command transforms. Deterministic execution covers both origins across turn/step/session modes; duplicate/concurrent reservations; partial-output deferral; requesting-step completion; pre- and post-application compaction; persisted turn identity; queued requests cannot migrate to a new turn; fresh profile replacement promotes the correct Frontier floor; Frontier-only availability recovery. Plugin unit suite: 50 passing; source/test typecheck passes. No installed-service rollout or paid live inference was requested or performed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added an agent tool and user command for one upward-only upgrade per original user turn. A clean step boundary is required; upgrades exclude all copies of the old canonical model, retain their capability floor through retries/compaction, and persist the reason/source in selection records. README documents active-turn and deferred-application limits.
<!-- SECTION:FINAL_SUMMARY:END -->
