---
id: TASK-90.10
title: Keep the CLI thin with an ownership guard and package rules
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-12T03:18:02Z'
updated_date: '2026-12-29T01:30:28Z'
labels:
  - cli
  - refactor
  - test
dependencies:
  - TASK-90.1
  - TASK-90.2
  - TASK-90.3
  - TASK-90.4
  - TASK-90.5
  - TASK-90.6
  - TASK-90.7
  - TASK-90.8
  - TASK-90.9
references:
  - packages/js/cli/dbx-tools/test/runtime-dependencies.test.ts
  - AGENTS.md
documentation:
  - >-
    backlog/docs/research/cli-launchers/doc-387 -
    CLI-launcher-ownership-audit.md
parent_task_id: TASK-90
priority: medium
type: refactor
ordinal: 32000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Without a guard the CLI will grow again, as it did after e1d2ddf2d. The CLI already declares dependencies it never imports (better-call, @dbx-tools/email, @dbx-tools/shared-email), and the feature/lean-cli-dependencies plan converts per-command dependencies to optional peers. Once the runtimes move, that plan peer lists shrink and must be recomputed rather than applied as written. The ownership rule also needs a home that agents read before editing the CLI.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A CLI-package AGENTS.md states the rule: owning packages define schemas and run functions, and the CLI owns Commander wiring, lazy imports, service definitions, the projen bootstrap, and the process boundary
- [x] #2 A test asserts that every launcher module imports its options schema from a package other than the CLI, or records the exception
- [x] #3 The optional-peer lists from the lean-cli-dependencies plan are recomputed against the slimmed CLI and recorded in that plan or its replacement Backlog task
- [x] #4 The root AGENTS.md ownership index and the cli README describe the new ownership, and bun run docs:link-check passes
- [x] #5 The decision on whether @dbx-tools/dev keeps its own Commander program is recorded in a decision record
- [x] #6 A test asserts that every hard dependency of @dbx-tools/cli is imported, every import is declared, every optional peer is imported by its command or is an optional peer of a package that command installs, and dependencies moved by the sibling tasks do not return
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add packages/js/cli/dbx-tools/AGENTS.md with the launcher rule and its recorded exceptions.
2. Extend runtime-dependencies.test.ts: every schema bound by a launcher comes from another package, and dependencies moved by TASK-90 cannot return.
3. Recompute the per-command package lists from FEATURE_PACKAGES and record them here.
4. Update the root AGENTS.md ownership index and the CLI README, then run the docs checks and the final help and service-executable comparison.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
December 23, 2026 backlog review: optional peers are now generated from FEATURE_PACKAGES (TASK-121). Apply criterion 4 to that table instead of the old lean-cli-dependencies plan.

Dependency criterion reworded: @dbx-tools/email is never imported by the CLI; it is listed so the tunnel can send sign-in codes, as an optional peer of @dbx-tools/tunnel. The existing test already enforces that rule.

Recomputed package lists (FEATURE_PACKAGES), replacing the lean-cli-dependencies lists: brand appkit-generator (was 7); tunnel tunnel + email (was 8); lakebase-proxy auth, cli-service, databricks, lakebase, postgres (was 6); model-gateway appkit-model-gateway, auth, auth-fetch, cli-service, databricks, shared-model-gateway (was 8); genie cli-service + genie-code (was 9). projen, opencode, dev, appkit, auth, auth-proxy and graphiti are unchanged. A walk of each command's installed dependency closure showed no absent peer except ones already optional before this work.

Exceptions recorded: update owns its options because it upgrades this package; dev forwards to the @dbx-tools/dev Commander program (decision-4, accepted).

Both new guards were seen to fail: once with a schema declared in the brand launcher, once with http-proxy-3 added to the manifest.

The full unit suite found two problems, both fixed. Root AGENTS.md went over its 24 KiB budget, so the detail moved to the CLI file. The shared-core usage scanner reported DatabricksProfileListSchema (added by TASK-90.1) as unused because its regex ran across an earlier import; the scanner is fixed with a regression test.

Final evidence: unit suite 2,854 + 95 bun tests and all vitest groups pass; compile, synthesis with no drift, frozen install, lockfile and version checks, docs:cli, docs:link-check (302 pages), docs:check-source, binding check. Help for 45 command and bin invocations matches the pre-TASK-90 baseline except the generated vitest task numbers listed by dbx projen --help. The four service bins compile with the service compiler and print help; the compiled Lakebase proxy starts and stops. Not run: installation of the published CLI into a clean prefix, which needs a release.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added packages/js/cli/dbx-tools/AGENTS.md with the launcher rule and exceptions, and guard tests that fail when a command binds a schema owned by the CLI or a moved dependency returns. The README maps each command to its owning package entrypoint. The CLI source and bins are 2,015 lines, down from the 6,239 measured in the audit.
<!-- SECTION:FINAL_SUMMARY:END -->
