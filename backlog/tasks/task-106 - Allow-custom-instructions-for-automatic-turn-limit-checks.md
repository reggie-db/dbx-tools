---
id: TASK-106
title: Allow custom instructions for automatic turn-limit checks
status: Done
assignee:
  - '@claude'
created_date: '2026-12-14T18:24:11Z'
updated_date: '2026-12-14T21:20:00Z'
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
- [x] #1 Consumers can configure custom instructions for the automatic turn-limit AI Decide assessment through the owning public configuration.
- [x] #2 Configured instructions are appended to the existing assessment context without replacing its core progress criteria or safety constraints.
- [x] #3 AI Decide receives the configured context about expected long-running tool calls when deciding whether the turn may continue; the instructions do not unconditionally bypass the continuation decision.
- [x] #4 Omitted or empty custom instructions preserve existing automatic-check behavior, and disabled checks retain the existing hard-limit behavior.
- [x] #5 Deterministic tests verify instruction propagation and append semantics, long-running-tool context, unchanged defaults, and failure handling; public configuration documentation includes a long-running-tool example.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add agentMaxStepsCheckInstructions (trimmed, max 4,000 chars, empty -> undefined) beside the existing step-check schemas.
2. Append it after the built-in ai_decide progress policy with framing that it cannot override the criteria.
3. Cover append semantics, defaults, disabled mode, size limit and non-bypass in step-budget tests.
4. Document with a long-running-tool example in docs/appkit-mastra.md.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented AgentMaxStepsCheckInstructionsSchema in src/config.ts (exported via generated barrel and MASTRA_CONFIG_SCHEMA) and progressInstructions() in src/_step-budget.ts. Criteria object is unchanged; custom text follows the core policy.
Validation: appkit-mastra test:unit 272 pass / 0 fail; tsc clean; eslint and format:check clean; docs:link-check passed.

December 14, 2026 release integration: cherry-picked only completed implementation commit 413958d49 as 7816b1671, imported this completed task record, and regenerated the owning public exports. The unfinished TASK-105 chat changes are deliberately excluded. The merged candidate passes all 22 step-budget tests (including native plain/durable continuation), AppKit-Mastra compilation, documentation source/README/link gates, version/lockfile checks, and the hard slop gate. Full normal release validation remains the next gate.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added agentMaxStepsCheckInstructions to @dbx-tools/appkit-mastra. Deployments can describe expected long-running tool work; the text is appended after the built-in ai_decide progress policy, cannot replace its continue/stop criteria, and does not force continuation (a stop decision still stops). Omitted or blank values keep the default policy; disabled checks keep the hard limit. Tests cover propagation, append order, trimming, defaults, the 4,000-character limit, disabled mode and non-bypass. Docs include a polling-tool example.
<!-- SECTION:FINAL_SUMMARY:END -->
