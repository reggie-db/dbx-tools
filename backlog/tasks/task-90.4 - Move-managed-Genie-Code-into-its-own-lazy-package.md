---
id: TASK-90.4
title: Move managed Genie Code into its own lazy package
status: Backlog
assignee: []
created_date: '2026-12-12T03:17:39Z'
labels:
  - cli
  - refactor
  - genie
dependencies:
  - TASK-90.1
references:
  - packages/js/cli/dbx-tools/src/genie-code/install.ts
  - packages/js/cli/dbx-tools/src/genie-code/config.ts
  - packages/js/cli/dbx-tools/src/genie-code/contracts.ts
  - packages/js/cli/dbx-tools/src/genie-code/runner.ts
  - packages/js/cli/dbx-tools/src/genie-code/runtime.ts
  - packages/js/cli/dbx-tools/src/genie-code/options.ts
  - packages/js/cli/dbx-tools/bin/dbx-genie.ts
documentation:
  - >-
    backlog/docs/research/cli-launchers/doc-387 -
    CLI-launcher-ownership-audit.md
parent_task_id: TASK-90
priority: medium
type: refactor
ordinal: 26000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Managed Genie Code (about 770 lines) has no package owner. The CLI holds a pinned release installer with per-platform SHA-256 values, a profile-scoped TOML home and overlay writer, the config.toml wire contracts, a readiness runner, and a concurrently supervisor for the gateway and the runner. The runner protocol (GENIE_RUNNER_OPTIONS JSON in the environment, read by the separate dbx-genie bin) is internal to the feature but split between a bin and a CLI module. packages/js/node/genie is the Genie spaces chat driver, a different capability, and packages/js/shared/genie-code is an empty leftover directory. This keeps concurrently, smol-toml, and get-port declared in the CLI. The package name and location are an open decision in the audit.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The package name and location for Genie Code are decided and recorded, and the empty packages/js/shared/genie-code directory is removed or reused
- [ ] #2 The installer, home and overlay writer, wire contracts, runner, supervisor, and options schema are owned by that package, with serialized shapes remaining Zod schemas
- [ ] #3 The CLI genie command only declares options through cli-args and lazy-imports one run function, and the dbx-genie bin calls one package function for the child runner
- [ ] #4 The existing genie-code option, config, install, runtime, and CLI tests run in the owning package with unchanged assertions
- [ ] #5 The CLI no longer declares concurrently or smol-toml, and dbx genie still starts the gateway and runner and cleans up its overlay file on exit
- [ ] #6 The decision on sharing one binary acquisition approach with dbx code is recorded
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
