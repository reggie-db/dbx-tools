---
id: TASK-90.2
title: Move the tunnel standalone runtime into @dbx-tools/tunnel
status: Backlog
assignee: []
created_date: '2026-12-12T03:17:20Z'
labels:
  - cli
  - refactor
  - tunnel
dependencies: []
references:
  - packages/js/cli/dbx-tools/src/tunnel/cli.ts
  - packages/js/cli/dbx-tools/src/tunnel/options.ts
  - packages/js/cli/dbx-tools/src/tunnel/proxy.ts
  - packages/js/cli/dbx-tools/src/tunnel/store.ts
  - packages/js/cli/dbx-tools/src/tunnel/routes.ts
  - packages/js/cli/dbx-tools/src/tunnel/app.ts
  - packages/js/node/tunnel/src/path-proxy.ts
documentation:
  - >-
    backlog/docs/research/cli-launchers/doc-387 -
    CLI-launcher-ownership-audit.md
parent_task_id: TASK-90
priority: medium
type: refactor
ordinal: 24000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The tunnel launcher is the largest in the CLI at about 1,340 lines: the options schema, a route store over node:sqlite or PostgreSQL, a gated reverse proxy on http-proxy-3, the route coordinator, the standalone gate boot, and a 100-line run loop that spawns the upstream, allocates ports, supervises portr and frp, and cleans up. cli.ts status also redacts tokens inline. @dbx-tools/tunnel already owns the gate decision, portr, frp, supervision, and a second http-proxy-3 loopback proxy (path-proxy.ts), and its gate.ts comment already treats the CLI proxy as a sibling of its own middleware. Keeping the runtime in the CLI also keeps http-proxy-3, get-port, and better-call declared there, and better-call is never imported by the CLI.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The tunnel options schema, route store, gated proxy, route coordinator, gate boot, and run and status operations are owned by @dbx-tools/tunnel and exposed through a generated folder entrypoint
- [ ] #2 The CLI tunnel command only declares subcommands, binds options with cli-args, and lazy-imports the tunnel entrypoint
- [ ] #3 Token redaction for status output is produced by the owner, not by inline CLI code
- [ ] #4 The investigation of whether path-proxy.ts and the gated proxy share a base is recorded, and shared code is reused or the distinct lifecycles are justified
- [ ] #5 The existing tunnel option, store, proxy, app, route, and JWT route tests run in the owning package with unchanged assertions
- [ ] #6 The CLI no longer declares http-proxy-3 or better-call, and the gate.ts comment that names the CLI proxy is corrected
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
