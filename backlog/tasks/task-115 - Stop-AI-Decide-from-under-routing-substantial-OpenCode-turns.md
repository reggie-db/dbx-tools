---
id: TASK-115
title: Stop AI Decide from under-routing substantial OpenCode turns
status: Backlog
assignee: []
created_date: '2026-12-15T17:49:14Z'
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
- [ ] #1 All subtasks are Done and the catalog dependency is ^0.5.1 through Projen
- [ ] #2 Replaying the recorded TASK-2 decision (Opus 48% aggregate across efforts, GLM-5.3 Flash 31%) resolves to an Advanced or Frontier model
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
