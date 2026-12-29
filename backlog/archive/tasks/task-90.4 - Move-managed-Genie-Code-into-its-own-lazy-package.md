---
id: TASK-90.4
title: Move managed Genie Code into its own lazy package
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-12T03:17:39Z'
updated_date: '2026-12-29T01:18:20Z'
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
- [x] #1 The package name and location for Genie Code are decided and recorded, and the empty packages/js/shared/genie-code directory is removed or reused
- [x] #2 The installer, home and overlay writer, wire contracts, runner, supervisor, and options schema are owned by that package, with serialized shapes remaining Zod schemas
- [x] #3 The CLI no longer declares concurrently or smol-toml, and dbx genie still starts the gateway and runner and cleans up its overlay file on exit
- [x] #4 The decision on sharing one binary acquisition approach with dbx code is recorded
- [x] #5 The CLI declares options and lazy-loads runGenieCode, passing both sibling executable paths; dbx-genie calls the owner child-runner function.
- [x] #6 Owner tests keep unchanged behavioral assertions; Commander tests stay with the CLI.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Move the installer, configuration, Zod contracts, runner, supervisor and runtime tests into packages/js/node/genie-code. Resolve both sibling bins from the CLI, preserve injected parser arguments and test process cleanup. Update the lazy table, package metadata and user docs.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Use @dbx-tools/genie-code, a Node-only feature distinct from the Genie Spaces driver. Keep core.ensure for pinned platform archives with multiple required files; OpenCode uses npm distributions and its own launch policy. Sharing an installer would hide these different integrity and layout requirements.

Acceptance wording reflects the package boundary: the owner cannot resolve sibling executables after it is installed separately.

Package name decided: @dbx-tools/genie-code (node), separate from the Genie Spaces driver; the empty packages/js/shared/genie-code build leftover was removed. Binary acquisition stays separate from dbx opencode: Genie Code is a pinned, checksummed multi-file platform archive installed with core.ensure, OpenCode is an npm distribution. runGenieCode now requires both bin paths because sibling bins resolve relative to the caller package; the overlay cleanup try block now also covers building the supervisor commands. Passed synthesis, install, frozen install, lockfile and version checks, compile, 84 focused tests including dependency boundary policies, owner and CLI test typechecks, eslint, prettier, docs:cli unchanged, docs:link-check, dbx genie and dbx-genie --help matching the baseline, README policy and agent-skill catalog. A local run used the real supervisor, the real dbx-genie runner and config writer with a fixture gateway and client: authenticated health check, forwarded arguments, overlay removed on exit. Not run: the real Genie Code binary download, a real model gateway or workspace.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Managed Genie Code now lives in the new @dbx-tools/genie-code package: installer, profile home and overlay writer, config contracts, runner, supervisor and options. dbx genie binds options and passes the two sibling executable paths; the CLI no longer declares concurrently or smol-toml.
<!-- SECTION:FINAL_SUMMARY:END -->
