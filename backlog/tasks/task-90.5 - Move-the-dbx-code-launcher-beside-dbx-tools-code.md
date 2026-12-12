---
id: TASK-90.5
title: Move the dbx code launcher beside @dbx-tools/code
status: Backlog
assignee: []
created_date: '2026-12-12T03:17:39Z'
updated_date: '2026-12-12T03:18:14Z'
labels:
  - cli
  - refactor
  - code
dependencies:
  - TASK-89.2
references:
  - packages/js/cli/dbx-tools/src/code/options.ts
  - packages/js/cli/dbx-tools/src/code/config.ts
  - packages/js/cli/dbx-tools/src/code/runtime.ts
  - packages/js/cli/dbx-tools/src/code/version.ts
  - packages/js/node/code/src/config.ts
  - packages/js/node/code/src/version.ts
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
OPENCODE_VERSION is defined twice (cli/src/code/version.ts and node/code/src/version.ts), so a pin change can leave the launcher and plugin on different versions. CodeCliOptionsSchema re-derives profile and configFile from shared-core while @dbx-tools/code owns CodeConfigSchema with the same fields. codeEnvironment (inline OPENCODE_CONFIG_CONTENT merge, using jsonc-parser) and runCode (bun x launch, registry check, plugin reference) must agree with the plugin and so belong beside it. TASK-89.2 is actively building dbx code and the working tree still has uncommitted code files, so do not edit them in parallel. TASK-89.2 AC 4 already requires CLI options from the current owning schemas and cli-args, and AC 1 and 2 require that OpenCode stays out of the ordinary CLI dependency graph, so the launcher entry must not load the plugin or any @opencode package.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The OpenCode version pin has one definition
- [ ] #2 The inline config merge and runtime launch live in a lightweight @dbx-tools/code entrypoint that does not import @opencode packages, and importing it does not load the plugin
- [ ] #3 The CLI code command contains only command wiring and a lazy import, and the CLI no longer declares jsonc-parser
- [ ] #4 Top-level dbx help and unrelated commands still do not acquire or load OpenCode
- [ ] #5 The code CLI options schema is derived from or owned by @dbx-tools/code rather than from shared-core, and the work does not start until TASK-89.2 lands or is folded into it
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
