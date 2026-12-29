---
id: TASK-90.3
title: Move the Lakebase PostgreSQL proxy into @dbx-tools/lakebase
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-12T03:17:20Z'
updated_date: '2026-12-29T01:13:29Z'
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
- [x] #1 LakebaseProxy, its options schema, and its wire-protocol and cancellation helpers are owned by @dbx-tools/lakebase, with any generally reusable PostgreSQL packet helpers placed in @dbx-tools/postgres
- [x] #2 The CLI lakebase-proxy command contains only command wiring, the url subcommand, and the service definition
- [x] #3 The protocol, cancellation, proxy, and CLI tests run in the owning packages with unchanged assertions
- [x] #4 The CLI no longer declares pg, and the dbx-lakebase-proxy bin and service installation still resolve and start the proxy
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Remove the unused @dbx-tools/lakebase dependency from @dbx-tools/postgres so lakebase can use postgres without a cycle.
2. Move LakebaseProxy, its options, wire protocol and cancellation helpers to @dbx-tools/lakebase/proxy with pg and @dbx-tools/postgres as optional peers.
3. Keep command wiring, the url subcommand and the service definition in the CLI.
4. Move tests, then check the bin, help and a real client connection failure path.

Keep only postgres as the optional workspace peer. Move the pg-specific client connection and stream handoff to postgres so the CLI can drop pg. Lakebase still owns every packet helper, identity rewrite and cancellation.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Final run passed synthesis, normal/frozen install, lockfile/version checks, compile, CLI and owner test typechecks, ESLint, Prettier, docs:cli, baseline help and 73 focused tests including service install arguments with a test lifecycle. The source bin returned 3D000 to pg for invalid targets. The service compiler with embedded CLI metadata produced a working bin: help, loopback listen and SIGTERM exit 0. A local protocol fixture verified startup parameters, backend key, transaction state and duplex echo after handoff. No OS service installed or live upstream tested. Packet helpers have no other consumer.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Lakebase owns the loopback proxy and protocol in /proxy. Only the proxy needs the optional postgres peer, which owns the pg stream handoff. Removed pg from the CLI and the unused reverse dependency from postgres.
<!-- SECTION:FINAL_SUMMARY:END -->
