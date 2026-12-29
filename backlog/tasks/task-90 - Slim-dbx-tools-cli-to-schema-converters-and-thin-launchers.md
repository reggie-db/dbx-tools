---
id: TASK-90
title: Slim @dbx-tools/cli to schema converters and thin launchers
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-12T03:16:53Z'
updated_date: '2026-12-29T01:31:38Z'
labels:
  - cli
  - refactor
  - ownership
dependencies: []
references:
  - packages/js/cli/args/src/args.ts
  - e1d2ddf2d
  - packages/js/cli/dbx-tools/src/cli/program.ts
documentation:
  - >-
    backlog/docs/research/cli-launchers/doc-387 -
    CLI-launcher-ownership-audit.md
priority: medium
type: refactor
ordinal: 22000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The CLI was meant to load each feature lazily and bind options from the owning package schema through cli-args. Commit e1d2ddf2d folded six per-feature CLI packages into @dbx-tools/cli, and their runtimes came with them. About 4,960 of the CLI package's 6,239 source lines now sit in eleven launcher directories, and tunnel, genie, lakebase-proxy, and brand each exceed 700 lines of runtime. This parent tracks the move of each runtime into its capability owner, the shared launcher primitives that remove CLI-local duplication, and a guard that keeps the CLI thin. The audit document records measurements, findings, proposed owners, ordering, and open decisions.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Each feature runtime listed in the audit lives in its capability owner, and the CLI launcher for it contains only Commander wiring, cli-args binding, a lazy import, and service definition or process-boundary glue
- [x] #2 Every launcher option schema is owned by the package that runs the feature and is bound in the CLI with addArgs, parseArgs, or serializeArgs, with no schema re-declared or re-derived from an unrelated package
- [x] #3 The CLI package no longer declares dependencies that exist only for moved runtimes, and a test fails when a declared runtime dependency is unused or an import is undeclared
- [x] #4 Generated command help from bun run docs:cli is unchanged except for intentional description edits, and every dbx command still resolves with --help
- [x] #5 The ownership rule is documented in a package-scoped AGENTS.md beside the CLI and the open decisions in the audit are resolved or recorded as decisions
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Consolidate shared launcher logic, then move each runtime with its tests to its owner. Preserve existing help, lazy command installation and service arguments. Recompute FEATURE_PACKAGES and enforce ownership with tests. Verify generated entrypoints, docs, package boundaries, command help and compilation.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Progress update: TASK-90.5 (dbx code / opencode launcher ownership) is completed in @dbx-tools/opencode (TASK-101 renamed command to dbx opencode). Precursor lean-CLI dependencies branch (feature/lean-cli-dependencies) merged via commit af54ad87a, splitting CLI dependencies into optional peers and adding @dbx-tools/cli-full. Tasks 90.1-90.4 and 90.6-90.10 remain open on Backlog.

December 23, 2026 backlog review: TASK-121 removed @dbx-tools/cli-full and replaced it with first-use installation, so the cli-full note above is history. The runtimes have not moved: tunnel has 1,348 lines, brand 806, genie-code 773 and lakebase-proxy 709.

Verified all child records through b51b4a90a including the prior OpenCode move. CLI README now maps commands to owner entrypoints. Runtime and dependency policy tests enforce schema ownership and optional-peer boundaries. Reviewed generated reference diff: no option/command changes. Child 90.10 recorded 45 help comparisons, compiled service bins, synthesis, compile, install, binding, unit, docs and version checks. Independently reran CLI dependency and shared-core policy tests alongside release tests on integrated main (96 passed). No published CLI install until next release.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Moved the audited runtimes and schemas to their capability packages. CLI source and bins fell from 6,239 to 2,015 lines. Documented the dev and update exceptions, preserved help and service entrypoints, and added ownership guards.
<!-- SECTION:FINAL_SUMMARY:END -->
