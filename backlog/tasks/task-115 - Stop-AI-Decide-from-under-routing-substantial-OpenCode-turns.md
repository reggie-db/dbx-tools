---
id: TASK-115
title: Stop AI Decide from under-routing substantial OpenCode turns
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-15T17:49:14Z'
updated_date: '2026-12-15T18:20:45Z'
labels:
  - ai-decide
  - opencode
dependencies: []
references:
  - packages/js/node/model/src/ai-decide.ts
  - packages/js/node/opencode-ai-decide/src/plugin.ts
  - packages/js/node/opencode-ai-decide/src/messages.ts
  - https://github.com/reggie-db/dbx-model-catalog/releases/tag/v0.5.1
priority: high
type: enhancement
ordinal: 54000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A Paseo chat on 0.11.81 sent "take a crack at TASK-2 in backlog" through Auto. AI Decide gave Claude Opus 5.5 48% aggregate probability and GLM-5.3 Flash 31%, yet OpenCode ran GLM-5.3 Flash (catalog Economy only, intelligence 28; Opus is Frontier and Advanced, intelligence 59). The agent then found TASK-2 was a substantial enhancement spanning diverged branches. Three causes are visible: the selector takes AI Decide's single top model-and-effort choice, so a model offered at more efforts splits its support; the router saw only a task reference and not the task content; and a narrow or split decision was accepted without preferring the stronger candidate. Once a turn is routed there is also no way for the agent or user to move up when the work proves harder. Catalog 0.5.1 already tells routers that a bare task or issue reference is not bounded work; this task covers the dbx-tools routing side. Subtasks hold the deliverables.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 All subtasks are Done and the catalog dependency is ^0.5.1 through Projen
- [x] #2 Replaying the recorded TASK-2 decision (Opus 48% aggregate across efforts, GLM-5.3 Flash 31%) resolves to an Advanced or Frontier model
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Resolve model-first aggregate probabilities and add configurable uncertainty safeguards with TASK-2 replay coverage. 2. Extend the landed TASK-114 routing projection with bounded referenced Backlog data. 3. Add a native tool and command for a once-per-turn upward-only upgrade, preserving retry safety. 4. Recommend Advanced or Frontier for planning; record a coding-floor decision and bump the catalog through Projen to ^0.5.1. 5. Run focused tests, typechecks and generated-source/documentation checks, finalize subtasks with evidence, commit and push.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
All five subtasks are Done. Projen catalog owner, generated manifests and lockfile use ^0.5.1 / resolved 0.5.1. TASK-2 48/31 replay deterministically selects Advanced/Frontier Opus. Validation: model 112 tests, shared-model 26 tests, opencode-ai-decide 50 tests, downstream gateway 6 tests; source and test TypeScript checks for all three owners; focused ESLint/Prettier, version check, frozen install, lockfile URL policy, Python binding freshness, source-doc check and 280-page generated Markdown link check. Native Host-loaded plugin tool/command registration/execution is covered by deterministic tests; installed-service rollout and paid live inference were not performed. Generated exports and PythonMonkey bundle were refreshed from their owners.

Release validation found a missing explicit external dependency exception for the new opencode-ai-decide catalog test dependency and binding fingerprints stale after the final lockfile refresh. Correcting both. It also exposed unchanged main failures: eight formatting files, duplicate imports in appkit-mastra/genie.ts, error-logging assertions in appkit/lakebase-readiness.ts, and an ambient-profile-dependent opencode-cli assertion. Release stopped before version/tag/publication; no validation waiver applied.

Release-readiness corrections verified: workspace dependency policy suite 6/6 passes; regenerated PythonMonkey fingerprints now pass python-node-bindings:check. Implementation remains Done; publication is blocked separately on the unchanged full-validation failures listed above, pending user direction.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented aggregate model routing, local referenced-task scope, configurable uncertainty preference, and safe once-per-turn upward upgrades with compaction/retry protection. Catalog is ^0.5.1. Planning recommends Advanced or Frontier; decision-3 preserves task-aware Auto without a blanket coding floor. Focused validation passes; no release or deployment performed.
<!-- SECTION:FINAL_SUMMARY:END -->
