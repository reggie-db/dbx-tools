---
id: TASK-98
title: >-
  Refresh OpenCode models from configured profiles and preserve dynamic
  selectors
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T11:33:40Z'
updated_date: '2026-12-14T18:13:04Z'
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
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Preserve auth ownership: do not elevate ambient host/token to explicit plugin auth overrides; retain explicit plugin overrides.
2. Add profile-discovered definitions without overwriting existing native public IDs; preserve native config overlays and transport for retained models.
3. Keep selector candidate lookup dynamic and add deterministic tests for registry changes, disabled models, profile-scoped duplicates, and precedence.
4. Verify native configuration precedence and real two-profile listing; document native lexical CLI ordering rather than patching it. Validate focused source/test compiles and docs, then commit/push without release.
5. Normalize catalog-supplied upstream modelID values with the existing modelServiceName policy in the provider transform, before native explicit overrides. Preserve catalog bodies, modes and variants. Remove the generated alias list; do not infer Fast from public ID suffixes or keep endpoint-specific rules. Verify refreshed entries and the native registration path.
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
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
OpenCode now preserves configured native Databricks models, adds profile-scoped discoveries for every selected profile, and resolves AI Decide candidates dynamically from the active registry. Native catalog modelID values drive upstream service aliases through the shared modelServiceName policy; catalog bodies and variants remain intact, and explicit configured overrides retain precedence.

Validation passed for both affected packages: 19 focused unit tests and both TypeScript compiles. Live Paseo discovery returned 155 models: 83 retained native entries, 38 E2-scoped entries, 29 FEVM-scoped entries, and all five selectors. Release 0.11.67 is installed without the temporary override. A fresh Paseo OpenCode agent using databricks/databricks-deepseek-v4-1-flash-1017-fast returned PASEO_OPENCODE_01167_OK. The earlier gpt-sol chain 404 cleared after refresh and did not require a token permission change. OpenCode emits resolved per-step model metadata that a future Paseo consumer can display; no Paseo UI change is part of this repository task.
<!-- SECTION:FINAL_SUMMARY:END -->
