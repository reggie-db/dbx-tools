---
id: TASK-105
title: Correct chat reasoning disclosure and model/profile labels
status: In Progress
assignee:
  - '@claude'
created_date: '2026-12-14T18:23:43Z'
updated_date: '2026-12-15T02:05:18Z'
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

AC #4 diagnosis (hypothesis pending live confirmation; no credential values): the development workspace-indicator route calls workspaceIndicatorLabel() without request-scoped scopedSelf(req). The helper reads only DATABRICKS_CONFIG_PROFILE and secret-free profile summaries, then gets servingHost from the ambient AppKit ServiceContext client. matchProfile selects by serving origin/workspace ID; the configured profile is only a fallback/tie-break, and a same-workspace guard rejects a fallback whose host/workspace does not match. The configured profile label therefore will not appear when ServiceContext is not initialized or getHost() is unavailable and no selected profile is usable, when the serving host is not a credentialed/classifiable Databricks host, when profiles do not include matching host/workspace metadata, or when request-scoped OBO chat serves from a different host/profile than the ambient AppKit client. In those cases the helper returns the Accounts API workspace name, or null if unavailable; it never switches credentials. Live validation must use the profile and credential actually serving the chat, compare the serving host to the selected profile metadata, and record only nonsecret profile/workspace labels.

Deterministic follow-up coverage added: UI now asserts rendered routed selected-model labels for AI Decide and Smart Router and omits the label for direct selection; AppKit workspace-indicator tests now assert the nonsecret workspace-name fallback when no profile label is configured. Reasoning transition coverage from the implementation commit already verifies reasoning-end/tool/text retention, newer-block collapse, turn-completion collapse, explicit disclosure overrides, and closed-parent behavior. Validation in task-105-followup worktree: bun install; bun run --filter @dbx-tools/ui-mastra test:unit (300 passed, 0 failed); bun run --filter @dbx-tools/appkit-mastra test:unit (273 node tests passed, 0 failed, plus 7 Vitest tests passed); targeted assistant-activity and workspace-indicator files both passed; Prettier checks passed. Commit bdd081efc pushed as origin/task-105-followup. Live chat and AC #4 serving-profile confirmation remain outstanding.

Live validation update: AI Decide produced the routed label , confirming the expected selected-model disclosure for an AI Decide turn. Direct-model, reasoning-transition, and serving-profile token-label observations are still needed for complete live validation.

Correction to live validation note: the observed routed label text was Auto selected GPT-5.6 Luna (high), confirming the expected selected-model disclosure for an AI Decide turn. The earlier note omitted the label text because shell quoting interpreted punctuation; no credential data was involved.
<!-- SECTION:NOTES:END -->
