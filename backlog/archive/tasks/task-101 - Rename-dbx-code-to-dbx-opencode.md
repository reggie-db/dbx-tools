---
id: TASK-101
title: Rename dbx code to dbx opencode
status: Done
assignee:
  - '@codex'
created_date: '2026-12-14T13:57:51Z'
updated_date: '2026-12-14T14:02:16Z'
labels:
  - cli
  - opencode
dependencies:
  - TASK-90.5
references:
  - packages/js/cli/dbx-tools/src/cli.ts
  - packages/js/node/opencode/src/runtime.ts
type: refactor
ordinal: 41000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The user requested the explicit OpenCode command name after the launcher-ownership work in TASK-90.5. Replace the old command and its CLI-facing module names without keeping a compatibility alias; preserve launcher options, native argument forwarding, installation/configuration behavior and lazy loading.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 dbx opencode is the registered and documented command; dbx code is no longer registered or exported as a CLI subpath
- [x] #2 Options, forwarded native arguments, exit codes and lazy help/import behavior remain covered by passing focused tests
- [x] #3 Current docs and generated exports/help references use dbx opencode; historical release notes and completed work records remain intact
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Rename the CLI command, module/subpath, dependency type and displayed forwarded-argument label; keep the owning launcher runtime behavior unchanged.
2. Update runtime error text, current guides and README examples; regenerate exports, test task lists, CLI help and the package catalog through their owners.
3. Validate command registration/removal, native forwarding, lazy imports, types, lint/format/docs and the required quality gate, then commit and push.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented the explicit dbx opencode command without a code alias. Renamed the CLI module, public subpath/barrel and parser dependency type, plus the displayed native-argument label. The command still calls the existing runOpenCode owner and maps native arguments to its unchanged codeArgs input. Launcher options, CODE_STANDALONE binding, installation/configuration behavior and plugin boundaries remain unchanged.

Validation on December 14, 2026:
- 139 unit/policy tests pass for the CLI, OpenCode launcher and workspace dependency policy. Six fresh-process smoke tests pass for launcher/plugin-path imports, the renamed CLI subpath, rejection of the removed command, and root/opencode/auth help without loading launcher/plugin runtimes.
- OpenCode and CLI source build typechecks, OpenCode test typecheck, and scoped typechecks for all three changed CLI test files pass. Focused ESLint and root format:check pass. The unrelated full CLI-test-project errors previously recorded in TASK-90.5 remain outside this change.
- One native Projen synthesis regenerated package exports, barrels and test task lists; docs:cli regenerated core/full CLI references, and generate-agent-skill refreshed the package catalog. CLI-reference freshness, source docs, links across 263 pages, README policy (10 tests), version:check, lockfile policy and hard repository-wide slop:review pass. The actual Bun dbx script prints dbx opencode help successfully.
- Historical release notes and prior completed records are unchanged. Unrelated workspace-graph drift from focused-test discovery is excluded from the checkpoint. No release, deployment, global OpenCode install/config write or live Databricks call was performed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Renamed dbx code to dbx opencode, including command registration, CLI module/public entrypoint, generated help, current docs and runtime error text. Removed the old command/subpath without an alias and preserved launcher behavior. Verified 139 unit/policy tests, six import/help smoke tests, affected source/test types and lint/format/docs/version/lockfile/quality gates. No release or deployment.
<!-- SECTION:FINAL_SUMMARY:END -->
