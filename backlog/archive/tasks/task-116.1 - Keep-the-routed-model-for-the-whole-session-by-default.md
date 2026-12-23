---
id: TASK-116.1
title: Keep the routed model for the whole session by default
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-15T19:01:23Z'
updated_date: '2026-12-15T19:35:57Z'
labels:
  - ai-decide
  - opencode
dependencies: []
parent_task_id: TASK-116
priority: high
type: enhancement
ordinal: 61000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Per-turn routing reruns AI Decide for every Paseo notification and orchestration message, which wastes routing calls and breaks prompt caches.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 routingMode defaults to session; turn, step and adaptive remain explicitly selectable through the owning Zod schema
- [x] #2 In session mode, AI Decide runs on the first primary resolution and again only after availability exhaustion, an upgrade, or a selector change
- [x] #3 A Paseo notification or follow-up user message in the same session reuses the selected model, effort and profile without an AI Decide call
- [x] #4 Tests cover multiple user turns, compaction, selector changes and explicit turn mode
- [x] #5 The opencode-ai-decide README states the new default and how to restore per-turn routing
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Change the owning routing-mode schema default to session. Keep session affinity through notifications, follow-up turns and compaction; test that selector changes and explicit per-turn mode still reconsider. Preserve same-model profile fallback and document the new default.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Routing mode default is now session in the owning schema. Verified: three consecutive Paseo-style notification turns reuse the model with exactly one AI Decide call and one selection record; explicit turn mode still reroutes; a changed selector reroutes once and then stays; compaction keeps the retained turn identity. Plugin suite 55 pass, model suite 113 pass, test typecheck and focused lint/format clean. README documents the default and how to restore per-turn routing.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Auto and group selectors now retain their selected model, reasoning effort, and profile across session turns by default. Explicit turn and step modes remain available. Deterministic tests cover notification turns, selector changes, and compaction; focused plugin and model suites and typechecks pass.
<!-- SECTION:FINAL_SUMMARY:END -->
