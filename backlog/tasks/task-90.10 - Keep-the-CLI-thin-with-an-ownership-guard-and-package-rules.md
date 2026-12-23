---
id: TASK-90.10
title: Keep the CLI thin with an ownership guard and package rules
status: Backlog
assignee: []
created_date: '2026-12-12T03:18:02Z'
updated_date: '2026-12-23T18:06:15Z'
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
- [ ] #1 A CLI-package AGENTS.md states the rule: owning packages define schemas and run functions, and the CLI owns Commander wiring, lazy imports, service definitions, the projen bootstrap, and the process boundary
- [ ] #2 A test asserts that every runtime dependency declared by @dbx-tools/cli is imported by it and every import is declared, and that the dependencies moved by the sibling tasks do not return
- [ ] #3 A test asserts that every launcher module imports its options schema from a package other than the CLI, or records the exception
- [ ] #4 The optional-peer lists from the lean-cli-dependencies plan are recomputed against the slimmed CLI and recorded in that plan or its replacement Backlog task
- [ ] #5 The root AGENTS.md ownership index and the cli README describe the new ownership, and bun run docs:link-check passes
- [ ] #6 The decision on whether @dbx-tools/dev keeps its own Commander program is recorded in a decision record
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
December 23, 2026 backlog review: optional peers are now generated from FEATURE_PACKAGES (TASK-121). Apply criterion 4 to that table instead of the old lean-cli-dependencies plan.
<!-- SECTION:NOTES:END -->
