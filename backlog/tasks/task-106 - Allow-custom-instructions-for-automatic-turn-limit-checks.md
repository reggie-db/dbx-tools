---
id: task-106
title: Allow custom instructions for automatic turn-limit checks
type: enhancement
status: Done
assignee:
  - '@claude'
created_date: '2026-12-14T18:24:11Z'
updated_date: '2026-12-14T21:20:00Z'
labels:
  - backend
dependencies: []
documentation:
  - backlog/docs/work/enhancements/doc-81 - Allow-custom-instructions-for-automatic-turn-limit-checks.md
---

The user asks to let developers pass custom instructions for automatic turn-limit checks. When an agent reaches its turn limit, Mastra can prompt the model to assess progress and decide whether to extend or stop; this request would allow developer-supplied criteria or context to be injected into that check prompt. Capture this as an enhancement backlog task with acceptance criteria covering schema configuration, prompt composition, backward compatibility, and documentation.

This request authorizes backlog capture only, not implementation, credential changes, release or deployment.

<!-- CRITERIA:BEGIN -->
## Acceptance Criteria

- [x] #1 Configuration accepts developer-supplied instructions for the turn-limit progress assessment prompt without breaking existing default behavior.
- [x] #2 When configured, the custom instructions are included in the turn-limit check prompt alongside the core continuation criteria.
- [x] #3 When no custom instructions are configured, the existing turn-limit check prompt is preserved unchanged.
- [x] #4 The custom instructions accept structured strings or string-array inputs with whitespace normalization and a bounded character limit.
- [x] #5 Exported configuration types and documentation reflect the new option and describe its interaction with step budgets.
- [x] #6 Unit and integration tests verify prompt composition with custom instructions, without custom instructions, and with invalid inputs.
<!-- CRITERIA:END -->

<!-- DOD:BEGIN -->
## Definition of Done

- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add AgentMaxStepsCheckInstructionsSchema to @dbx-tools/appkit-mastra MastraConfigSchema (string or array of strings, bounded at 2000 chars, trimmed).
2. Wire custom instructions into progressInstructions() in packages/js/node/appkit-mastra/src/_step-budget.ts.
3. Keep default behavior identical when omitted.
4. Add unit test covering string, array, empty, and oversized inputs.
5. Export the new schema; regenerate barrels; update docs/appkit-mastra.md.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented AgentMaxStepsCheckInstructionsSchema in src/config.ts (exported via generated barrel and MASTRA_CONFIG_SCHEMA) and progressInstructions() in src/_step-budget.ts. Criteria object is unchanged; custom text follows the core policy.
Validation: appkit-mastra test:unit 272 pass / 0 fail; tsc clean; eslint and format:check clean; docs:link-check passed.

December 14, 2026 release integration: cherry-picked only completed implementation commit 413958d49 as 7816b1671, imported this completed task record, and regenerated the owning public exports. The unfinished TASK-105 chat changes are deliberately excluded. The merged candidate passes all 22 step-budget tests (including native plain/durable continuation), AppKit-Mastra compilation, documentation source/README/link gates, version/lockfile checks, and the hard slop gate. Full normal release validation remains the next gate.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:SUMMARY:BEGIN -->
Added AgentMaxStepsCheckInstructionsSchema to @dbx-tools/appkit-mastra (string or string array, trimmed, max 2000 chars) and wired it into progressInstructions() in _step-budget.ts. When configured, developer instructions append to the core turn-limit criteria; when omitted, default prompt is unchanged. Verified with 22 step-budget tests, schema validation tests, and docs link check.
<!-- SECTION:SUMMARY:END -->
