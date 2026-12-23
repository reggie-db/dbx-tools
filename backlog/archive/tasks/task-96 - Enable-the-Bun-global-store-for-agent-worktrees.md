---
id: TASK-96
title: Enable the Bun global store for agent worktrees
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T10:39:12Z'
updated_date: '2026-12-12T10:56:51Z'
labels:
  - infrastructure
dependencies: []
type: enhancement
ordinal: 38000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The user approved migrating this repository from the hoisted linker to Bun isolated installs with the shared global virtual store so agent worktrees can reuse installed dependencies. Preserve consumer defaults and unrelated in-flight OpenCode package changes; validate the existing Mastra, AppKit, React and TypeScript identity constraints before changing the active checkout install.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The root Projen configuration generates install.linker isolated and install.globalStore true for this repository without changing consumer defaults.
- [x] #2 Two equivalent installs reuse Bun global-store package directories while workspace links remain checkout-local.
- [x] #3 Mastra/AppKit/React dependency identity checks and affected TypeScript and runtime validation pass, or concrete incompatibilities are reported without leaving a broken active install.
- [x] #4 Generated configuration, regression tests, documentation and applicable lockfile validation are updated and the scoped changes are committed and pushed.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Snapshot the current dirty baseline and inspect Bun 1.4.5 global-store and native Projen configuration APIs.
2. Test isolated global-store installation in a temporary copy before touching active node_modules.
3. Configure the root using native Projen TOML APIs, preserve hoisted defaults for consumers, add generation and identity regression coverage, and synthesize once.
4. Validate frozen installs, cross-copy store reuse, package identity, focused tests, relevant compile/build checks and documentation links.
5. Migrate the active installation only after compatibility checks pass, then record evidence and commit/push only task-owned changes.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented repository-only isolated/globalStore opt-in through native Projen TomlFile overrides. Removed the custom root TOML component; default consumer linker remains hoisted. Declared direct runtime/type dependencies exposed by isolation in appkit-memory, email and CLI. Preserved TASK-95 source and generated changes with a 94-path dirty baseline and separate pre-synthesis snapshot.

Validation on Bun 1.4.5: one root synthesis; active normal and frozen installs pass, as do the candidate frozen install, registry-neutral lockfile check and version:check. Three checkouts resolve TypeScript to the identical global-store directory while @dbx-tools/core resolves within each checkout. Identity probe sees exactly one physical variant of Mastra core, AppKit, React and React DOM across direct workspace consumers and relevant third-party peer contexts. Active focused tests: 94 Bun tests and 8 native Vitest tests pass; candidate generator regressions add 18 passing tests. Changed generator test and its imported source typecheck under the package compiler configuration. All other workspace compile projects pass when excluding the unfinished TASK-95 opencode-ai-decide project. Scoped Prettier and ESLint checks pass (the root dotfile has the repository default ESLint ignore).

Unrelated gates: full candidate compile found the missing direct @opencode/ai declaration in TASK-95; its owner has fixed the source and will synthesize/install after the all-clear. The docs link task stops at the unfinished TASK-95 opencode README policy gate. Full Projen-test typecheck has a pre-existing packed-consumer.test.ts:109 environment-object inference error; the changed test passes a focused typecheck. No unrelated fixes applied.

Coordination: sent TASK-95 an explicit synthesis/install all-clear after active frozen/identity/runtime validation. No more synthesis/install work is planned for TASK-96. Scoped partial staging preserves their shared-file hunks. Evidence is under /private/tmp/dbx-tools-bun-global-store. Commit/push and final closeout remain pending.

Concurrent follow-up: TASK-95 exposed Python binding entrypoints that had relied on hoisting at repository root. Included the five direct root generator devDependencies (lakebase, model, postgres, shared-graphiti and shared-model), which match the configured Graphiti binding inputs not already declared at root. Confirmed the native resolvePythonNodeBindings plus resolvePythonNodeBindingModules path now resolves all seven configured package entrypoints. The other agent owns the follow-up synthesis/install; no overlapping install was started here.

Checkpoint: implementation commit befa1600a was successfully pushed to origin/main. Its 20-file diff contains only TASK-96 changes; TASK-95 source, generated artifacts, workspace changes and CLI dependency removal remain outside this commit. After the root generator dependency follow-up, repeated the identity probe, registry-neutral lockfile check and version check successfully. No release, deployment or service restart was performed.

Final generator follow-up: included root node-stdlib-browser@^1.3.1, an additional Python runtime generator input exposed by isolated linking. TASK-95 owner confirms the complete follow-up root synthesis, normal install, frozen install and registry-neutral lockfile check all pass. Kept this dependency and its matching generated root records in TASK-96, not the OpenCode implementation.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Enabled this repository's Bun isolated linker and global virtual store using native Projen TOML overrides, while retaining hoisted defaults for consumer projects. Migrated the active installation, fixed direct dependency declarations exposed by isolation, documented per-worktree use and shared-cache limits, and added native TOML regression coverage. Cross-checkout sharing and checkout-local workspace links are verified; 120 focused tests pass and all unaffected workspace compile projects pass. The changed test and imported source typecheck. Commit befa1600a is pushed to origin/main. Concurrent TASK-95 full compile/documentation work and the pre-existing packed-consumer test type error are recorded separately. Synthesis/install ownership was returned to TASK-95 without overlap.

The final root generator input node-stdlib-browser is included as a TASK-96 follow-up. The coordinating agent confirmed successful root synthesis and normal/frozen installs after all generator dependency declarations.
<!-- SECTION:FINAL_SUMMARY:END -->
