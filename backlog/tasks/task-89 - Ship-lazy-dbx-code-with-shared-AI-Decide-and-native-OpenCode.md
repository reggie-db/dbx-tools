---
id: TASK-89
title: Ship lazy dbx code with shared AI Decide and native OpenCode
status: Done
assignee:
  - '@codex'
created_date: '2026-12-11T22:58:22Z'
updated_date: '2026-12-12T08:04:34Z'
labels:
  - backend
  - infrastructure
dependencies: []
references:
  - packages/js/node/model/src/selection.ts
  - packages/js/node/model/src/metadata.ts
  - packages/js/node/appkit-model-gateway/src/ai-decide.ts
  - packages/js/cli/dbx-tools/src/cli.ts
  - packages/js/cli/dbx-tools/src/genie-code/install.ts
  - packages/js/node/core/src/bin.ts
documentation:
  - >-
    backlog/docs/research/opencode-ai-decide/doc-385 -
    DBX-Code-and-shared-AI-Decide-current-handoff.md
  - >-
    backlog/decisions/decision-1 -
    Share-AI-Decide-routing-and-ship-a-lazy-native-OpenCode-capability.md
  - >-
    backlog/docs/research/opencode-ai-decide/doc-386 -
    OpenCode-AI-Decide-selector-modes-and-task-examples.md
priority: high
type: feature
ordinal: 17000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Users need Databricks intelligent model selection in a full native coding session, independently of Lakebrain/Paseo, without requiring the model gateway or rebuilding tools/history/compaction. Existing Lakebrain experiments already establish a working minimal direct REST and Unified Responses path; the complete research and prototype snapshots are linked so execution does not restart discovery.

Latest user direction: directly replace the gateway AI Decide implementation with the shared core; do not preserve legacy routing behavior behind a migration flag or run old and new routers in tandem. Leave new comparison/benchmark campaigns out of this work. Historical measurements and failures are supporting evidence, not delivery gates. Track remaining functionality and native safety regressions explicitly.

Ownership: model owns shared selection; code owns lazily acquired OpenCode runtime/config/plugin, consolidated dbx CLI owns command orchestration; Lakebrain only consumes the published capability for Paseo. No app launches, service restarts, releases or deployment are part of creating these records. All records remain unimplemented Backlog work.

The public OpenCode AI Decide selectors are Auto (AI Decide), Prophet (Maximum), Elite (Advanced), Jackal (Fast), and Grunt (Economy). The linked selector specification owns the exact requested display text, task examples and model/effort/route semantics; it supersedes prototype selector names.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Shared routing, managed code/OpenCode integration, native hardening and Lakebrain consumption have linked ownership and recorded validation through their dependent tasks.
- [x] #2 The code capability works independently of Lakebrain/Paseo and does not start or require model-gateway.
- [x] #3 The gateway uses the shared selector directly with obsolete AI Decide policy/implementation removed; no legacy-mode rollout or old-plus-new selection calls remain.
- [x] #4 New comparison campaigns are not acceptance or release gates, and no savings/quality-equivalence claims are inferred from the archived small-sample measurements.
- [x] #5 Installation/configuration, verified behavior, documented limitations and remaining user acceptance are accurately recorded without claiming the historical prototype is a released package.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Remove the saved Routerly provider from the user OpenCode configuration without exposing its credential.
2. Make @dbx-tools/code runtime-independent from OpenCode package installation by using the host plugin contract as plain objects and keeping OpenCode packages as optional type/build peers.
3. Install @dbx-tools/code with @dbx-tools/cli so dbx code injects an absolute local plugin path while continuing to acquire only the pinned OpenCode executable through Bun.
4. Set databricks/auto as the interactive default for dbx code while preserving explicit native model arguments and other OpenCode configuration.
5. Regenerate Projen-owned manifests, validate focused package and CLI behavior, publish the patch release, reinstall the global CLI, and verify dbx code lists and launches Databricks models.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Post-release validation found that dbx code injected @dbx-tools/code@0.11.60 correctly, but OpenCode attempted a second package installation. The corporate registry lacks exact transitive versions required by the OpenCode package graph, so the plugin failed to load and only the user's saved Routerly provider appeared. Removed the Routerly provider from ~/.config/opencode/opencode.json without printing its credential. The active correction installs @dbx-tools/code with @dbx-tools/cli, injects its absolute local path, removes OpenCode runtime imports from the published plugin, and defaults interactive launches to databricks/auto.

Progress checkpoint 2026-12-12: focused compilation and tests pass for @dbx-tools/code and @dbx-tools/cli, including 17 code-package tests and 11 changed CLI tests. Projen synthesis moved OpenCode packages to development dependencies plus optional peers, made @dbx-tools/code a normal @dbx-tools/cli dependency, and configured the launcher to inject the installed plugin by absolute path. The saved Routerly provider remains removed from the user OpenCode configuration. Release workflow 48944661627 has published Node and Python packages and deployed documentation; publication verification is still running. Remaining work is formatting, package inspection and fresh-install validation, then a patch release and global runtime verification.

Validation checkpoint 2026-12-12: formatting, focused ESLint, TypeScript compilation, 27 OpenCode/CLI tests, 10 package-policy tests, frozen Bun install, lockfile policy, version check, source documentation checks, README checks, and generated Markdown link checks pass. Release-packed @dbx-tools/code JavaScript contains no runtime @opencode imports; the archive materializes OpenCode packages only as optional peers and @dbx-tools/cli materializes @dbx-tools/code at the same exact version. A live workspace launch loaded the plugin by absolute local path, listed 29 real Databricks models plus the five selectors with Routerly absent, and completed a databricks/auto request through databricks-gpt-6-luna with the expected response. A fully cold corporate-registry install remains blocked by unrelated missing negotiator ~0.6.5 and AWS SDK 3.1057.0 versions elsewhere in the broader published dependency graph; the successful user global install and live workspace path both use the existing configured Bun cache.

Progress checkpoint 2026-12-12: v0.11.61 release is running from the isolated clean clone at /private/tmp/dbx-tools-task89-release. The full validation suite is still in progress after the prior focused validation and live Databricks Auto request passed. The primary checkout remains unchanged except for another agent's untracked TASK-91 record, which is intentionally excluded from TASK-89 commits. The global Backlog skill is also being updated so active task records and supporting Backlog documents or decisions for the same work are included in scoped implementation commits while unrelated agents' Backlog records remain untouched.

Release retry checkpoint 2026-12-12: the first v0.11.61 release attempt completed unit, integration, Python, formatting, documentation, and generated-source checks, then stopped before commit or publication because the repository-wide ESLint lane reported one import-order warning in packages/js/node/appkit-model-gateway/src/gateway.ts. Moved the AI SDK type-only import into the configured external import order. The release will be retried from a fresh clean clone after focused lint and formatting validation.

Release preflight checkpoint 2026-12-12: Projen now generates a release:preflight task that runs repository-wide ESLint, format:check, and the package README policy before release preparation changes generated versions. The full test validation remains after the version bump. The generated preflight passed, including the corrected gateway import order. This keeps synthesis focused on generation while moving source-quality failures ahead of release mutation.

Release retry checkpoint 2026-12-12: the generated source preflight passed before bumping to 0.11.61. Full validation then found one repository-policy test that still expected the README check to be attached directly to release. Updated the test to require release:preflight with eslint, format:check, and docs:check-readme-policy, while keeping the release command immediately after it. The focused policy test, ESLint, and formatting checks pass.

Final release evidence on December 12, 2026: v0.11.61 completed GitHub Actions workflow 48948927909, including public npm and PyPI verification and documentation deployment. The global installation contains @dbx-tools/cli@0.11.61 and @dbx-tools/code@0.11.61. Global model discovery listed the Databricks catalog and five selectors without Routerly, and databricks/auto selected databricks-gpt-6-luna and returned DBX_AUTO_OK. By explicit user direction, TASK-89.3 and TASK-89.4 were closed with their unchecked criteria retained as waived, unverified scope.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Shipped the shared catalog-backed AI Decide selector and lazy native dbx code integration in v0.11.61. The gateway and OpenCode plugin share one bounded selector, preserve original inference requests, expose the supported Databricks catalog plus Auto, Prophet, Elite, Jackal, and Grunt, delegate authentication to @dbx-tools/auth, and run independently of Lakebrain and model-gateway. The release workflow published Node and Python packages, deployed documentation, and verified public registry availability. The global installation listed Databricks models without Routerly, and a live databricks/auto request selected databricks-gpt-6-luna and returned DBX_AUTO_OK. The user explicitly closed the additional TASK-89.3 portability/observability matrix and TASK-89.4 Lakebrain/Paseo consumer wiring without implementation; their unchecked criteria remain recorded as waived scope.
<!-- SECTION:FINAL_SUMMARY:END -->
