---
id: TASK-95
title: Split dbx code into native OpenCode plugin packages
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-12T10:26:45Z'
updated_date: '2026-12-12T11:22:03Z'
labels:
  - opencode
  - plugins
  - architecture
dependencies:
  - TASK-94
references:
  - packages/js/node/code
  - packages/js/cli/dbx-tools/src/code
  - projenrc/packages/node.ts
documentation:
  - decision-2
priority: high
type: refactor
ordinal: 37000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The released @dbx-tools/code package combines model-provider behavior, AI Decide routing, multi-profile fallback, and launcher concerns. This prevents independent plugin installation and makes future OpenCode plugins such as memory follow a monolithic package. Replace it in lockstep with two native @opencode/plugin packages and a narrow OpenCode installation/configuration package, while keeping dbx code as thin CLI wiring.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 @dbx-tools/opencode-model-provider is independently loadable through OpenCode plugins, reads and sorts Databricks models, authenticates direct Unified Responses calls, and contains no AI Decide selector behavior
- [x] #2 One configured profile exposes databricks/<model>; multiple profiles expose databricks/<dash-cased-profile>/<model>, with deterministic collision handling and tests
- [x] #3 @dbx-tools/opencode-ai-decide is independently loadable, consumes registered Databricks provider models and recent outcome/error timestamps, and exposes Auto, Prophet, Elite, Jackal, and Grunt through native OpenCode plugin hooks
- [x] #4 Neither OpenCode plugin imports @dbx-tools/appkit-model-gateway or requires a model-gateway runtime; reusable AI Decide primitives may remain in @dbx-tools/model
- [x] #5 @dbx-tools/opencode owns the OpenCode version, global installation/update, and idempotent global config upsert for both plugin packages without loading plugin runtime code during unrelated CLI commands
- [x] #6 @dbx-tools/code is removed without a compatibility shim, all in-repo callers and generated ownership policy are updated, and dbx code remains thin command wiring
- [x] #7 Focused package, CLI, published-plugin-import, config-upsert, multi-profile, model ordering, routing, and direct inference tests pass, with current documentation updated
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Inspect native OpenCode plugin/provider registration and configuration APIs plus the existing code package boundaries.
2. Add @dbx-tools/opencode-model-provider by moving direct discovery, sorting, profile-scoped provider registration, authentication, transport validation, and recent response observations out of @dbx-tools/code without appkit-model-gateway.
3. Add @dbx-tools/opencode-ai-decide by moving selector metadata, affinity, message projection, and shared AI Decide invocation into a separate native plugin that discovers provider models at resolution time.
4. Replace @dbx-tools/code with @dbx-tools/opencode, move the version/install/config-upsert runtime there, and reduce dbx code to lazy command wiring.
5. Update Projen ownership, package dependencies, generated exports, docs, and every in-repo caller; remove obsolete files and compatibility surfaces.
6. Run focused and repository policy validation, test the packaged plugin imports and an isolated config upsert, then checkpoint and push.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implementation checkpoint: added three Projen-owned packages. opencode-model-provider registers one Databricks provider, emits databricks/<model> for one profile and databricks/<profile-slug>/<model> for several, sorts by shared family policy, and owns auth/transport hooks. opencode-ai-decide prepends the five selectors through a later native provider transform, reads ctx.model.list at resolution, observes HTTP outcomes, and resolves selectors to profile-scoped native refs. opencode conditionally installs the supported global CLI and performs JSONC-preserving plugin config upserts. The old code package is removed and CLI runtime is a thin delegation. Focused package tests and compiles currently pass; full repository validation remains.

Final validation on December 12, 2026:
- Three package suites pass: opencode-model-provider 7 tests, opencode-ai-decide 8 tests, opencode 6 tests. CLI code suite 6 tests and workspace dependency policy 5 tests also pass (32 total).
- All three source package compiles, all three package test tsconfigs, and the affected CLI compile pass. Native API review found that model.list returns its serialized data contract, so routing derives that exact output type rather than casting to branded Model.Info or maintaining a second parser.
- Plugin import tests now use @opencode/plugin 2.4.5 Host.resolve and Host.load. Release-format archives were packed locally with the existing @dbx-tools/projen packNpmPackage/applyPublishConfig helpers; relative imports and concrete dependencies were verified. Both compiled plugin entrypoints load through the native host, and the compiled launcher imports successfully. No publication or deployment occurred.
- Persisted CodeAffinity now uses a strict Zod schema composed with the shared AiDecideObservationSchema and its reasoning-effort field. Tests cover invalid efforts, invalid decisions and unexpected keys. The provider keeps request bodies untouched while validating destination/model and applying the selected profile credentials.
- Restored the native free-model filter in the launcher; added failed-install and corporate-registry guards plus non-overwrite tests for invalid global config. Removed leftover provider-driver/auth constants from the AI Decide package.
- Focused ESLint passes for the three new packages and changed CLI files; root format:check, docs:check-source, docs:link-check (259 generated Markdown pages), version:check and bun-lockfile --check pass. Repository-wide slop:review passes in native hard mode with no failed or warned files.
- Kept the original dirty/untracked baseline separately at /private/tmp/task-95-resume-baseline.patch and /private/tmp/task-95-resume-untracked.txt. Unrelated Backlog edits, Python binding regeneration and tunnel generated output are excluded from this task checkpoint.
- No live Databricks inference was attempted; direct inference validation uses the authenticated request-boundary tests. Existing release/deployment hold remains in effect.

Final README policy preflight also passes (10 tests). Condensed the ownership index without changing its rules to keep AGENTS.md within its existing 24 KiB budget after adding OpenCode ownership. Total focused, policy and README checks: 42 passing tests. The native Backlog decision serializer leaves one blank EOF line in decision-2; git diff --check reports only that record-format warning.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Replaced @dbx-tools/code with independent native Databricks provider and AI Decide plugin packages plus a narrow OpenCode installation/configuration package. dbx code now delegates to the launcher. Profile-scoped models remain under databricks, generated ownership and current docs are updated, and no compatibility package remains. Verified 32 focused/policy tests, source and test types, CLI compilation, native discovery of compiled release-format archives, lint/format/docs/version/lockfile gates and repository-wide hard SLOP review. No live workspace inference, release or deployment was performed.
<!-- SECTION:FINAL_SUMMARY:END -->
