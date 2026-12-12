---
id: TASK-90.8
title: Move auth-proxy config layering and run loop into @dbx-tools/auth-fetch
status: Backlog
assignee: []
created_date: '2026-12-12T03:18:02Z'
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
- [ ] #1 Config file reading and validation, layering of explicit values over file values, and runAuthProxy with its route printing are owned by @dbx-tools/auth-fetch/server
- [ ] #2 The CLI auth-proxy command only binds options, passes the explicit values to the owner, and defines the service
- [ ] #3 Invalid JSON, a non-object config file, and invalid merged options still fail with the current messages
- [ ] #4 The existing auth-proxy CLI tests run with unchanged assertions in the owning package or the CLI
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
