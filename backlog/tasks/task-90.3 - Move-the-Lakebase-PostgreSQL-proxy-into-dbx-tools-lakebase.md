---
id: TASK-90.3
title: Move the Lakebase PostgreSQL proxy into @dbx-tools/lakebase
status: Backlog
assignee: []
created_date: '2026-12-12T03:17:20Z'
labels:
  - cli
  - refactor
  - lakebase
dependencies: []
references:
  - packages/js/cli/dbx-tools/src/lakebase-proxy/proxy.ts
  - packages/js/cli/dbx-tools/src/lakebase-proxy/protocol.ts
  - packages/js/cli/dbx-tools/src/lakebase-proxy/cancellation.ts
  - packages/js/cli/dbx-tools/src/lakebase-proxy/options.ts
  - packages/js/node/lakebase/src/client.ts
  - packages/js/node/postgres/src/connection.ts
documentation:
  - >-
    backlog/docs/research/cli-launchers/doc-387 -
    CLI-launcher-ownership-audit.md
parent_task_id: TASK-90
priority: medium
type: refactor
ordinal: 25000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
LakebaseProxy, the PostgreSQL startup and cancel packet parser, and the cancellation registry (about 560 lines plus the options schema) are a wire proxy with no CLI concern. It started as its own package (09472fb76) and was folded into the CLI by e1d2ddf2d. It depends on @dbx-tools/lakebase and @dbx-tools/postgres, and the CLI declares pg only for it. Its listener, timeout, and profile options are defined in the CLI.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 LakebaseProxy, its options schema, and its wire-protocol and cancellation helpers are owned by @dbx-tools/lakebase, with any generally reusable PostgreSQL packet helpers placed in @dbx-tools/postgres
- [ ] #2 The CLI lakebase-proxy command contains only command wiring, the url subcommand, and the service definition
- [ ] #3 The protocol, cancellation, proxy, and CLI tests run in the owning packages with unchanged assertions
- [ ] #4 The CLI no longer declares pg, and the dbx-lakebase-proxy bin and service installation still resolve and start the proxy
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
