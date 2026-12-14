---
id: TASK-98
title: >-
  Refresh OpenCode models from configured profiles and preserve dynamic
  selectors
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T11:33:40Z'
updated_date: '2026-12-14T19:10:21Z'
labels:
  - opencode
dependencies: []
priority: high
type: bug
ordinal: 39000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The two-profile dbx code listing contains only FEVM-prefixed concrete models and splits AI Decide selectors alphabetically. Latest user corrections: do not strip existing models; add dynamically discovered profile models; check that hard-coded/configured models are preferred on conflicts. AI Decide must read candidates dynamically from the resulting active native registry.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Discovery preserves existing native/configured Databricks models, adds eligible models from every supplied profile, and preserves hard-coded/configured entries on identical public IDs.
- [x] #2 AI Decide reads eligible candidates dynamically from the active OpenCode registry, including additions, removals, and profile-scoped duplicates.
- [x] #3 All five selectors are registered together first without renaming public IDs; native CLI or UI ordering constraints are verified and reported.
- [x] #4 Deterministic regressions and the real two-profile model listing are validated; changes are committed and pushed without releasing.
- [x] #5 AI Decide defaults to one model decision per user turn and publishes a durable structured native OpenCode session metadata event that clients can read without creating another assistant step.
- [x] #6 All five selector display names use the normalized AI Decide - Auto, Prophet, Elite, Jackal, and Grunt format without changing public model IDs.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Preserve configured/native Databricks entries and merge every explicitly configured profile without promoting ambient workspace credentials.
2. Publish the model-provider plugin's live catalog-derived coding eligibility for the current OpenCode location and restrict AI Decide candidates to that set without model or endpoint allowlists.
3. Keep fixed-model selection unchanged and route selectors once per user turn by default, while preserving explicit session and step modes.
4. Publish each new selection through native durable OpenCode session metadata with readable text and structured selector, turn, model, variant, and routing observation data. Do not create synthetic messages or client-specific integration.
5. Normalize all five selector display names to AI Decide - Auto, Prophet, Elite, Jackal, and Grunt while retaining public IDs.
6. Validate focused packages, the global plugin setup from the repository and another directory, multi-turn response counts, durable metadata, formatting, lint, docs links, and lockfile integrity; commit and push without releasing.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
User superseded the earlier strip requirement before implementation: retain existing models and merge discovered models with discovered entries winning public-ID conflicts. No config removal was implemented. Direct per-profile probes found 38 E2 and 29 FEVM eligible models; native two-profile CLI currently lists only 29 FEVM models plus selectors.

Latest correction supersedes the earlier discovered-wins request: check and preserve hard-coded/configured priority. Root cause of missing E2 is verified: plugin configUtils elevates root dotenv DATABRICKS_HOST (FEVM) to an explicit auth host for the E2 profile; E2 then discovers zero endpoints. The auth owner correctly ignores ambient credentials for explicit profiles when they are not promoted to explicit options. Native models CLI in installed 2.4.5 unconditionally sorts full provider/id strings lexicographically, ignoring registration order.

December 14, 2026 release/host follow-up: 0.11.66 is released and installed globally. Final native Paseo discovery through dbx opencode with the two explicit MODEL-GATEWAY profiles lists 155 models, including 38 E2-scoped and 29 FEVM-scoped entries, retained native/configured entries and Auto, Prophet, Elite, Jackal and Grunt selectors. Evidence: /private/tmp/dbx-opencode-paseo-final-models.json. Both an E2-scoped model and Auto complete real native inference; global Auto also succeeds. The command is now dbx opencode (TASK-101). This records current operational evidence only; the remaining task criteria and historical implementation/test closeout have not been independently reconciled here, so status and acceptance checks are unchanged.

December 14, 2026 live Paseo regression: Auto selected `databricks/databricks-deepseek-v4-1-flash-1017-fast#low`; Databricks rejected the request because that direct fast service alias also carried `service_tier: priority`. A direct matrix confirmed `system.ai.deepseek-v4-1-flash-1017-fast` succeeds without `service_tier`, while the same alias fails with it; the base alias accepts priority. This is a retained configured/native-model normalization issue, not discovered-profile auth.

December 14, 2026 catalog-driven Fast correction (unreleased): the native OpenCode catalog supplies the upstream `modelID` and optional request body. The provider transform now normalizes that upstream identity through the existing `@dbx-tools/model` `modelServiceName` policy before explicit OpenCode overrides; it does not infer a Fast alias from the public ID or keep an endpoint allowlist. It retains catalog body and reasoning variants. In a native registration probe, 83 active catalog entries retained their request bodies; six non-chat/disabled entries were not registered; explicit custom overrides still won. Focused OpenCode tests: 28 passed; provider source/test typecheck, package compile, targeted ESLint/Prettier, and docs link check passed. The affected DeepSeek Fast model completed a real archived prompt using the bare global `opencode` and the Paseo-configured `dbx opencode` launcher after a local package archive was installed globally as a temporary dependency override (no release). Evidence: /private/tmp/opencode-catalog-verify/global-fast-turn.jsonl and dbx-fast-final.jsonl. A separate Auto prompt selected Kimi Fast and returned gateway `INTERNAL_ERROR: Could not route request` repeatedly; it was interrupted. An earlier Auto probe selected `system.ai.gpt-6-2-sol` and received 404. These are distinct from the original priority-tier 400 and are not represented as a successful Auto or live Paseo chat verification. Existing Paseo-owned OpenCode server processes predate the local package install; no daemon restart or live session replacement was performed.

December 14, 2026 follow-up: user asked whether native model selection can eventually appear in Paseo. Installed OpenCode 2.4.5 publishes `session.model.selected` for session preference and durable `session.step.started` carrying `data.model` (providerID, id, variant) and assistantMessageID. Assistant messages retain the resolved model, as confirmed in the failed Auto probes. A future Paseo consumer should keep requested Auto separate from the actual per-step target; no custom event, model-name lookup table, or Paseo UI integration was added here. Repository `slop:review` also passed (1313 files analyzed).

December 14, 2026 released-runtime verification: the configured global Bun manifest has @dbx-tools/cli 0.11.67 and no temporary dbx-tools package override; the installed transitive @dbx-tools/opencode, @dbx-tools/opencode-model-provider and @dbx-tools/opencode-ai-decide packages all report 0.11.67. The desktop-managed Paseo provider remains configured with dbx opencode, E2 then FEVM, and reports Ready with 155 models, all five selectors, and databricks/databricks-deepseek-v4-1-flash-1017-fast. A newly created Paseo OpenCode agent bf316e4c-043f-4b98-b272-dfadc2dae09f selected that exact Fast model and returned PASEO_OPENCODE_01167_OK. This proves new Paseo sessions pick up the released packages without a daemon restart.

The gpt-sol 404 was transient stale runtime/catalog state: after refresh, both the virtual alias and concrete databricks-gpt-6-1-sol probes succeeded. No token permission change was required; a permission failure would need separate 401/403 evidence.

Model identity normalization remains catalog-driven: the provider derives the upstream service through modelServiceName from each native catalog modelID on every registry refresh, preserves the catalog request body, and applies explicit native overrides afterward. There is no DeepSeek/Fast endpoint allowlist or public-ID suffix inference. OpenCode 2.4.5 also exposes requested session selection through session.model.selected and the resolved per-step provider/model/variant through session.step.started and assistant message metadata. A future Paseo consumer can show requested Auto separately from the resolved target without a dbx-tools lookup table; that consumer integration is outside this repository change.

December 14, 2026 regression after closeout: a new Paseo databricks/auto session at 1:14 PM selected databricks/system.ai.gpt-6-2-sol#low. OpenCode persisted a 404 ENDPOINT_NOT_FOUND for that resolved model. The model is one of 83 retained native catalog entries but is absent from both live profile-scoped discovery sets, so restarting alone cannot make it eligible. Reopened the task to make AI Decide consume the model-provider plugin live-discovery set rather than every active native catalog entry.

December 14, 2026 scope extension: user requested per-turn routing by default, a native durable selection record readable by Paseo, and consistent `AI Decide - <Selector>` display names. Public IDs remain unchanged.

December 14, 2026 native metadata verification: removed the synthetic-message approach after live OpenCode proved that even a queued non-resuming synthetic message could start another assistant step. The final implementation calls native session.update, which emits durable session.metadata.updated data under dbx-tools.ai-decide.selection. A two-turn archived global OpenCode session produced exactly two user messages and two assistant messages; metadata updated to the latest user-turn ID and contained readable text, the resolved profile-scoped GPT-5.1 model, reasoning variant, and AI Decide observation. A separate plain opencode Auto run from /private/tmp also produced exactly one assistant response and the native selection metadata. The worktree and /private/tmp model listings were identical at 37 entries and included all five unchanged selector IDs. No Paseo-specific implementation or documentation was added; disabling Enhance Timeline only changes client-side presentation of native events.

December 14, 2026 apparent-stall diagnostic: the native Test conversation session completed successfully. AI Decide selected GPT-5.1 with high reasoning in 205 ms. OpenCode recorded the assistant step immediately, then waited 46.7 seconds for the first visible token; the full visible response streamed and completed about 0.21 seconds later. The session ended succeeded with no retry or error. This was model/reasoning time before visible output, not plugin routing, metadata publication, or lack of Unified Responses streaming.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
OpenCode now preserves configured/native Databricks models while adding profile-scoped discoveries, and AI Decide only routes to models the provider plugin confirmed from live catalog discovery. Eligibility is catalog-derived; there are no model or endpoint allowlists, and explicit configured entries retain precedence.

AI Decide routes once per user turn by default and publishes each new resolution through native durable OpenCode session metadata under `dbx-tools.ai-decide.selection`. The payload includes readable text, selector, user-turn ID, resolved provider/model/display name/variant, and the routing observation. It does not create a synthetic message or another assistant step. Selector display names are normalized to `AI Decide - Auto`, `Prophet`, `Elite`, `Jackal`, and `Grunt`; public IDs are unchanged.

Focused validation passed: 22 unit tests across the provider and selector packages, both package compiles, both test TypeScript projects, targeted ESLint and Prettier, docs link validation, lockfile validation, and a frozen Bun install. Plain global `opencode models` returned identical 37-model catalogs from the worktree and `/private/tmp`. A two-turn Auto session produced exactly two assistant responses and updated durable selection metadata to the second user turn; a separate Auto run from `/private/tmp` produced one response and the same metadata. The global OpenCode service was restarted for verification only. No release was run.

A final live TUI check confirmed that a turn which appeared stalled had already routed in 205 ms and was waiting on GPT-5.1 high reasoning. It produced its first visible token after 46.7 seconds and then completed normally. No additional code or runtime restart was required.
<!-- SECTION:FINAL_SUMMARY:END -->
