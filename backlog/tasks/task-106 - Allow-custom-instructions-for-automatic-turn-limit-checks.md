---
id: TASK-106
title: Allow custom instructions for automatic turn-limit checks
status: Backlog
assignee: []
created_date: '2026-12-14T18:24:11Z'
labels:
  - backend
dependencies: []
references:
  - packages/js/node/appkit-mastra/src/config.ts
  - packages/js/node/appkit-mastra/src/_step-budget.ts
type: feature
ordinal: 46000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Automatic turn limiting uses AI Decide to assess continued progress. The user needs configurable customer-specific instructions appended to that assessment so legitimate long-running tool calls are understood in context rather than treated as lack of progress. This concerns the turn/step-budget continuation check, not model-routing instructions or rate-limit handling.

Existing configuration is owned by agentMaxStepsCheck and agentMaxStepsCheckInterval in @dbx-tools/appkit-mastra. Preserve the existing continuation safeguards and behavior when no custom instructions are supplied.

This request authorizes backlog capture only, not implementation, release or deployment.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Consumers can configure custom instructions for the automatic turn-limit AI Decide assessment through the owning public configuration.
- [ ] #2 Configured instructions are appended to the existing assessment context without replacing its core progress criteria or safety constraints.
- [ ] #3 AI Decide receives the configured context about expected long-running tool calls when deciding whether the turn may continue; the instructions do not unconditionally bypass the continuation decision.
- [ ] #4 Omitted or empty custom instructions preserve existing automatic-check behavior, and disabled checks retain the existing hard-limit behavior.
- [ ] #5 Deterministic tests verify instruction propagation and append semantics, long-running-tool context, unchanged defaults, and failure handling; public configuration documentation includes a long-running-tool example.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
