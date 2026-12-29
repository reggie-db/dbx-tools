---
id: TASK-90.8
title: Move auth-proxy config layering and run loop into @dbx-tools/auth-fetch
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-12T03:18:02Z'
updated_date: '2026-12-29T00:59:10Z'
labels:
  - cli
  - refactor
  - auth-proxy
dependencies:
  - TASK-90.1
references:
  - packages/js/cli/dbx-tools/src/auth-proxy/cli.ts
  - packages/js/node/auth-fetch/src/options.ts
  - packages/js/node/auth-fetch/src/token.ts
  - packages/js/node/auth-fetch/src/server
documentation:
  - >-
    backlog/docs/research/cli-launchers/doc-387 -
    CLI-launcher-ownership-audit.md
parent_task_id: TASK-90
priority: medium
type: refactor
ordinal: 30000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
auth-proxy is the closest launcher to the target shape: AuthProxyCliOptionsSchema is in @dbx-tools/auth-fetch and the server is in @dbx-tools/auth-fetch/server. About 220 lines remain in the CLI: authProxyOptions (read and validate the JSON config file, then layer explicit flags and exact environment values over it), runAuthProxy (verify upstreams, start the server, print the route table, wait for signals), and the route description helpers. The layering policy depends on knowing which values the user supplied, which is a cli-args concern (TASK-90.1).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Config file reading and validation, layering of explicit values over file values, and runAuthProxy with its route printing are owned by @dbx-tools/auth-fetch/server
- [x] #2 The CLI auth-proxy command only binds options, passes the explicit values to the owner, and defines the service
- [x] #3 Invalid JSON, a non-object config file, and invalid merged options still fail with the current messages
- [x] #4 The existing auth-proxy CLI tests run with unchanged assertions in the owning package or the CLI
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add tests for the invalid JSON and non-object config errors before moving anything.
2. Move config-file reading, value layering and runAuthProxy with its route table into auth-fetch/server.
3. Keep option binding, explicit-value selection and the service definition in the CLI.
4. Keep CLI tests unchanged, typecheck, compare help.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Added the two config error tests; all 9 auth-proxy CLI tests passed against the old CLI implementation before the move.

Evidence (Dec 28, 2026): resolveAuthProxyOptions and runAuthProxy with route printing are in auth-fetch/src/server/proxy-run.ts, exported from @dbx-tools/auth-fetch/server. The CLI picks the explicit values with explicitArgs(cli, env), calls the owner and defines the service.

The two config error tests were added and run against the old implementation first. All auth-proxy CLI tests, including them and the merged-options schema path test, pass unchanged after the move.

Passed: synthesis, install, frozen install, lockfile and version checks, compile, 61 focused tests, test-project typechecks, eslint, prettier, docs:cli with no reference changes, and dbx auth-proxy --help matching the baseline. The route table printing was moved as is and was not exercised by a live proxy run.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Moved auth-proxy config-file layering and the foreground run loop to @dbx-tools/auth-fetch/server. dbx auth-proxy now binds options, passes explicit values to the owner and defines the service.
<!-- SECTION:FINAL_SUMMARY:END -->
