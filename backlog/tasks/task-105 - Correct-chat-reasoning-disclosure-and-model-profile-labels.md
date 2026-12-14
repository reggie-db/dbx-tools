---
id: TASK-105
title: Correct chat reasoning disclosure and model/profile labels
status: In Progress
assignee:
  - '@claude'
created_date: '2026-12-14T18:23:43Z'
updated_date: '2026-12-14T21:53:26Z'
labels:
  - frontend
  - backend
dependencies: []
references:
  - packages/js/ui/mastra/AGENTS.md
type: enhancement
ordinal: 45000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The user reports three related chat presentation issues: reasoning collapses before the next reasoning block or turn completion; the selected-model label adds redundant information for explicitly chosen models; and chat is not using the configured token label for the profile in use. Capture these together as one focused chat follow-up. The token-label cause is unknown and must be diagnosed rather than assumed to be a rendering or credential-selection bug. Here, token label means the configured credential/profile label, not token-usage counts.

Related work: TASK-3 covers compact activity-stream acceptance; this task captures the newly requested behavior without changing that task. The current reasoning disclosure policy is documented in packages/js/ui/mastra/AGENTS.md; update its owning instructions when implementing the changed behavior.

This request authorizes backlog capture only, not implementation, credential changes, release or deployment.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With automatic reasoning disclosure enabled, the latest reasoning block remains expanded until a newer reasoning block begins or the assistant turn completes; reasoning-end events, tool activity and ordinary text alone do not collapse it.
- [ ] #2 A newer reasoning block or turn completion triggers the expected automatic collapse, while explicit user disclosure choices and closed parent activity groups remain respected.
- [ ] #3 The chat selected-model label is shown only when AI Decide or Smart Router is in use; explicitly selected direct models do not show that label.
- [ ] #4 The cause of the missing configured token label is identified and recorded using the profile and credential actually serving the chat, without exposing token values or silently switching identity.
- [ ] #5 Chat uses the configured token label for the active profile/credential when present, with an explicit nonsecret fallback when no label is configured.
- [ ] #6 Deterministic regression coverage verifies reasoning transitions, direct-model versus routed-model labels, and active-profile token-label selection; live chat validation records the completed behavior.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implementation landed in task-105-106-chat-reasoning-auto-turn-limit branch (commit 64f5ce861). Reasoning auto-disclosure keeps latest thought open until a newer thought begins or the turn completes; selected-model event in Activity is restricted to AI Decide / Smart Router; composer workspace token prioritizes configured Databricks profile matching the serving host. Unit tests pass (ui/mastra and appkit-mastra). Awaiting live chat validation (AC #6) and confirmation against the profile with the wrong label (AC #4) before merging to main and completing.
<!-- SECTION:NOTES:END -->
