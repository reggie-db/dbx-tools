---
id: TASK-90.1
title: Add shared launcher primitives and remove CLI-local duplicates
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-12T03:17:20Z'
updated_date: '2026-12-29T00:58:29Z'
labels:
  - cli
  - refactor
dependencies: []
references:
  - packages/js/cli/dbx-tools/src/_listen-url.ts
  - packages/js/cli/args/src/args.ts
  - packages/js/cli/service/src/cli.ts
  - packages/js/cli/dbx-tools/src/cli/program.ts
documentation:
  - >-
    backlog/docs/research/cli-launchers/doc-387 -
    CLI-launcher-ownership-audit.md
parent_task_id: TASK-90
priority: medium
type: refactor
ordinal: 23000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Several small pieces of launcher policy are repeated across the CLI, which makes every runtime move larger and invites drift. The forwarded-command list is written twice (buildProgram and buildDocumentationProgram, with different name mappings and order). Five bins repeat the same runCliMain wrapper. auth-proxy and model-gateway each filter CLI-only schema keys at runtime and layer explicit flag and environment values by hand. runAuthProxy and the lakebase proxy each hand-roll a SIGINT/SIGTERM wait although core has onParentTerminationSignal. listenClientUrl says it belongs in shared-core. Four service definitions repeat defineService plus databricksServiceAuth, and two different service command builders are in use. runCli is exported from four launchers and has no caller. The feature/lean-cli-dependencies branch also rewrites src/cli.ts (optional-peer loading) and moves service-auth into cli-service, so this work must land after it or be built on top of it to avoid a conflicting rewrite of the same lines.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 One command registry drives both buildProgram and buildDocumentationProgram, so adding a command is a single edit and help order is identical in both
- [x] #2 One bin helper replaces the repeated runCliMain and buildProgram wrapper in the dbx-auth-proxy, dbx-genie, dbx-graphiti, dbx-lakebase-proxy, and dbx-model-gateway bins
- [x] #3 cli-args exposes the user-supplied values (flags and exact environment names) separately from defaults, and a helper derives the runtime option subset from a CLI schema, replacing the CLI_ONLY filters in auth-proxy and model-gateway
- [x] #4 listenClientUrl is owned by shared-core with tests, and the CLI-local copy is removed
- [x] #5 Foreground launchers wait for shutdown through the existing core termination helper or one shared function, with no hand-rolled signal promise left in the CLI
- [x] #6 Service definitions use one cli-service pattern and one helper for the id, name, bin, arguments, auth preflight, and menu fields, and auth-proxy, model-gateway, lakebase-proxy, and graphiti all use it
- [x] #7 Dead runCli exports and the unused workspaceRoot export are removed from the CLI and its generated barrels, with every in-repo caller updated
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Reuse FORWARDED_COMMANDS, explicitArgs and buildServiceCommand, preserving both existing option placements. Share bin preparation, schema projection, listener URL formatting, service metadata and termination handling. Remove unused entrypoints, regenerate exports and compare help.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
6dde1322b: both programs enumerate FORWARDED_COMMANDS; five bins call runFeatureCli. cli-args owns explicitArgs and pickArgs, shared-core owns listenClientUrl, core waits for parent termination and cli-service defines all four Databricks services. Removed dead feature runCli/workspaceRoot exports and regenerated barrels. CLI help unchanged; core smoke 28 passed, gateway CLI smoke 6 passed. Live SIGINT and SIGTERM each exited 0 and released the port after async shutdown. Synthesis and compile passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Shared launcher primitives and service definitions replace duplicate CLI policy, preserving command help, option placement and clean shutdown.
<!-- SECTION:FINAL_SUMMARY:END -->
