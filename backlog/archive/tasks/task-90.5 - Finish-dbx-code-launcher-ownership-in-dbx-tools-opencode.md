---
id: TASK-90.5
title: Finish dbx code launcher ownership in @dbx-tools/opencode
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T03:17:39Z'
updated_date: '2026-12-13T23:50:37Z'
labels:
  - cli
  - refactor
  - code
dependencies:
  - TASK-89.2
references:
  - packages/js/cli/dbx-tools/src/code/cli.ts
  - packages/js/node/opencode/src/options/schema.ts
  - packages/js/node/opencode/src/config.ts
  - packages/js/node/opencode/src/runtime.ts
  - packages/js/node/opencode/src/version.ts
  - projenrc/catalog.ts
documentation:
  - >-
    backlog/docs/research/cli-launchers/doc-387 -
    CLI-launcher-ownership-audit.md
parent_task_id: TASK-90
priority: medium
type: refactor
ordinal: 27000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The original launcher move is largely implemented by completed TASK-95, which replaced @dbx-tools/code with @dbx-tools/opencode and independent provider/routing plugins. The current owner already holds the generated OpenCode version, JSONC config upsert, installation and launch. Finish the remaining CLI boundary: remove its redundant options schema and runtime forwarding module, bind the owning options directly, and keep launcher/plugin runtime imports lazy for help and unrelated commands. TASK-89.2 and TASK-95 are complete; no overlapping implementation remains.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The OpenCode version pin has one source definition, with runtime values generated from it
- [x] #2 The JSONC config upsert and runtime launch live in @dbx-tools/opencode; importing the launcher and resolving plugin references do not import @opencode modules or load either plugin runtime
- [x] #3 The CLI code command contains only command wiring and a lazy launch import, with no CLI-local runtime forwarding module or jsonc-parser dependency
- [x] #4 Top-level dbx help, dbx code help, and unrelated commands do not install, launch, or load the OpenCode launcher or plugin runtimes
- [x] #5 The CLI binds the options schema owned by @dbx-tools/opencode directly through a lightweight entrypoint; TASK-89.2 and its replacement TASK-95 have landed
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reconcile the task with completed TASK-95: @dbx-tools/opencode is the current launcher owner; @dbx-tools/code has been removed.
2. Expose the owning launcher options through a generated lightweight folder entrypoint, bind that schema directly, and replace the CLI runtime wrapper with a lazy import of runOpenCode.
3. Add deterministic schema and import-boundary coverage plus CLI help smoke coverage; preserve native argument forwarding and existing config/install behavior.
4. Regenerate owned exports, validate affected source/tests and documentation, record acceptance evidence, then commit and push the authorized branch.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Ownership review: reused OpenCodeOptionsSchema, runOpenCode, upsertOpenCodeConfig, and cli-args addArgs/parseArgs. Removed CodeCliOptionsSchema and runCode rather than keeping aliases. The schema remains strict with optional profile/configFile and standalone default true; profile items and configFile reuse shared Databricks text validation and environment metadata. New options-only entrypoint is generated from the owning source folder; no plugin or external-library API is changed.

Validation on December 13, 2026:
- 138 unit/policy tests pass across the full CLI unit selection, OpenCode launcher package, and workspace dependency-policy suite; 4 fresh-process smoke tests pass for package-root import/plugin-path resolution and root/code/auth help without launcher/plugin runtime loading.
- OpenCode and CLI source build typechecks pass. OpenCode test typecheck and changed CLI-test-only typecheck pass. The full CLI test tsconfig remains blocked by four pre-existing TS18046 errors in tunnel-jwt-routes.smoke.test.ts lines 115-119 (headers is unknown); no tunnel files were changed.
- Reviewed input/output behavior: strict schema, optional profile/configFile, native shared text trimming, standalone default true, explicit false, repeated profiles, environment bindings, argument forwarding, and exit-code propagation are covered. cli-args intentionally normalizes a blank profile flag to an absent option; the direct schema rejects blank profile items.
- One owner-driven bunx projen synthesis regenerated the options entrypoint/export map, removed obsolete CLI exports, and registered the new tests. docs:cli produced no help-reference diff. Focused ESLint, root format:check, docs:check-source, docs:link-check (263 pages), README policy (10 tests), version:check, bun-lockfile --check, and repository-wide hard slop:review pass.
- The canonical OpenCode pin remains projenrc/catalog.ts; projenrc/packages/node.ts generates the launcher version module from that value. Config/install/launch behavior stays in @dbx-tools/opencode, with no @opencode runtime import from its entrypoint.
- Initial checkout was clean. Discarded only unrelated workspace-graph refresh drift produced by focused-test discovery. No release, deployment, global OpenCode install, global config update, or live Databricks call was performed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Completed launcher ownership using the current @dbx-tools/opencode package. dbx code binds the owning options-only schema entrypoint and imports runOpenCode only when executing; redundant CLI schema/runtime modules are removed. Regenerated exports and test tasks, documented the embedding entrypoints, and verified 138 unit/policy tests, 4 import/help smoke tests, source and changed-test types, lint/format/docs/version/lockfile and hard quality gates. The unrelated full CLI test typecheck errors in the tunnel test remain unchanged. No release or deployment.
<!-- SECTION:FINAL_SUMMARY:END -->
