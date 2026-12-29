---
id: task-105
title: Correct chat reasoning disclosure and model/profile labels
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-14T18:23:43Z'
updated_date: '2026-12-29T01:00:47Z'
labels:
  - frontend
  - backend
dependencies: []
references:
  - packages/js/ui/mastra/AGENTS.md
type: enhancement
---

The user reports three related chat presentation issues: reasoning collapses before the next reasoning block or turn completion; the selected-model label adds redundant information for explicitly chosen models; and chat is not using the configured token label for the profile in use. Capture these together as one focused chat follow-up. The token-label cause is unknown and must be diagnosed rather than assumed to be a rendering or credential-selection bug. Here, token label means the configured credential/profile label, not token-usage counts.

Related work: TASK-3 covers compact activity-stream acceptance; this task captures the newly requested behavior without changing that task. The current reasoning disclosure policy is documented in packages/js/ui/mastra/AGENTS.md; update its owning instructions when implementing the changed behavior.

This request authorizes backlog capture only, not implementation, credential changes, release or deployment.

<!-- CRITERIA:BEGIN -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 #1 With automatic reasoning disclosure enabled, the latest reasoning block remains expanded until a newer reasoning block begins or the assistant turn completes; reasoning-end events, tool activity and ordinary text alone do not collapse it.
- [x] #2 #2 A newer reasoning block or turn completion triggers the expected automatic collapse, while explicit user disclosure choices and closed parent activity groups remain respected.
- [x] #3 #3 The chat selected-model label is shown only when AI Decide or Smart Router is in use; explicitly selected direct models do not show that label.
- [x] #4 #4 The cause of the missing configured token label is identified and recorded using the profile and credential actually serving the chat, without exposing token values or silently switching identity.
- [x] #5 #5 Chat uses the configured token label for the active profile/credential when present, with an explicit nonsecret fallback when no label is configured.
- [x] #6 #6 Deterministic regression coverage verifies reasoning transitions, direct-model versus routed-model labels, and active-profile token-label selection; live chat validation records the completed behavior.
<!-- CRITERIA:END -->

<!-- DOD:BEGIN -->
## Definition of Done

- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 #1 Acceptance criteria verified with recorded evidence.
- [x] #2 #2 Affected current documentation updated.
- [x] #3 #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reasoning: auto disclosure keeps the latest thought of a running turn open; newer thought or turn completion collapses it (assistant-activity, _thought-activity, Genie thoughts in tool-pill).
2. Model label: emit the Activity "Selected <model>" event only for ai-decide / smart-router route selections.
3. Token label: diagnose the composer workspace token; prefer the configured profile matched to the serving workspace host, fall back to the Accounts API workspace name, else hide.
4. Deterministic tests for each; update ui/mastra AGENTS.md and README.
5. Live chat validation of the completed batch.

Publish the development-only workspace indicator as a capability flag named for the registered route, avoiding the NODE_ENV key collision seen with native AppKit 0.106.0. Verify the actual boot payload and rendered label.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implementation landed in task-105-106-chat-reasoning-auto-turn-limit branch (commit 64f5ce861). Reasoning auto-disclosure keeps latest thought open until a newer thought begins or the turn completes; selected-model event in Activity is restricted to AI Decide / Smart Router; composer workspace token prioritizes configured Databricks profile matching the serving host. Unit tests pass (ui/mastra and appkit-mastra). Awaiting live chat validation (AC #6) and confirmation against the profile with the wrong label (AC #4) before merging to main and completing.

Token-label diagnosis: the "token label" is the development workspace token in the chat composer (GET workspaceIndicator in appkit-mastra plugin.ts). Two causes in the prior handler: (a) it preferred the Accounts API workspace_name over the configured profile name, so any profile with account_id/workspace_id and account read access showed the account workspace name instead of the configured label; (b) it re-resolved the profile from DATABRICKS_CONFIG_PROFILE independently of the client serving chat, so it could name a different profile than the one in use. AppKit 0.106 WorkspaceClient does not expose its profile, so the fix matches the serving client host to configured profiles through @dbx-tools/auth-fetch matchProfile (selected profile only breaks ties, never labels another workspace), then falls back to the nonsecret workspace name, else null. Local probe with the resolved profile FEVM-REGGIE-PIERCE-AWS: Accounts API name null, label = profile name. The user-observed profile was not reproduced in this session.

Deterministic follow-up coverage added: UI now asserts rendered routed selected-model labels for AI Decide and Smart Router and omits the label for direct selection; AppKit workspace-indicator tests now assert the nonsecret workspace-name fallback when no profile label is configured. Reasoning transition coverage from the implementation commit already verifies reasoning-end/tool/text retention, newer-block collapse, turn-completion collapse, explicit disclosure overrides, and closed-parent behavior. Validation in task-105-followup worktree: bun install; bun run --filter @dbx-tools/ui-mastra test:unit (300 passed, 0 failed); bun run --filter @dbx-tools/appkit-mastra test:unit (273 node tests passed, 0 failed, plus 7 Vitest tests passed); targeted assistant-activity and workspace-indicator files both passed; Prettier checks passed. Commit bdd081efc pushed as origin/task-105-followup. Live chat and AC #4 serving-profile confirmation remain outstanding.

Live validation update: observed routed label text was Auto selected GPT-5.6 Luna (high), confirming the expected selected-model disclosure for an AI Decide turn. Direct-model, reasoning-transition, and serving-profile token-label observations remain for complete live validation.

December 23, 2026: 64f5ce861 and bdd081efc merged and shipped in v0.11.79. The assistant-activity (26 passed) and workspace-indicator (5 passed) suites cover criteria 1, 2, 3 and 5. For criteria 4 and 6, verify reasoning transitions, direct-model display and the serving profile label in a live chat on the affected profile. The original checklist is preserved because rewriting it with Backlog 1.57.4 hides the Definition of Done.

Recovered from branch task-105-chat-reasoning-labels (recorded December 14, 2026, before the December 23 review): Merged and verified chat reasoning disclosure and workspace indicator improvements in task-105-chat-reasoning-labels branch. All 299 tests in @dbx-tools/ui-mastra and all 279 tests (272 Bun + 7 Vitest) in @dbx-tools/appkit-mastra pass cleanly.

5e9f4935a: reproduced the missing label on FEVM-REGGIE-PIERCE-AWS. The route returned the matching configured profile but native AppKit 0.106.0 redacted the development key because it equals NODE_ENV. Published the boolean under workspaceIndicator, default false, retaining production 404 and the user opt-out. Verified the boot payload and visible Development workspace: FEVM-REGGIE-PIERCE-AWS in Chromium. Direct Claude Sonnet 5.5 had no Selected event. Smart Router showed Selected GPT 6 Luna; the closed parent stayed closed until opened, Reasoned for 7s was expanded at 33.6s and collapsed on completion at 47.4s. Focused Bun 40 and Vitest 2 passed; Prettier and ESLint clean.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Fixed the development workspace flag lost in AppKit serialization. Verified profile display, direct and routed labels, and reasoning disclosure in live chat.
<!-- SECTION:FINAL_SUMMARY:END -->
