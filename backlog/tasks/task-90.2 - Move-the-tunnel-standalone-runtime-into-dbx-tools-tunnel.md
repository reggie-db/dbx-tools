---
id: TASK-90.2
title: Move the tunnel standalone runtime into @dbx-tools/tunnel
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-12T03:17:20Z'
updated_date: '2026-12-29T01:08:55Z'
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
- [x] #1 The tunnel options schema, route store, gated proxy, route coordinator, gate boot, and run and status operations are owned by @dbx-tools/tunnel and exposed through a generated folder entrypoint
- [x] #2 The CLI tunnel command only declares subcommands, binds options with cli-args, and lazy-imports the tunnel entrypoint
- [x] #3 Token redaction for status output is produced by the owner, not by inline CLI code
- [x] #4 The investigation of whether path-proxy.ts and the gated proxy share a base is recorded, and shared code is reused or the distinct lifecycles are justified
- [x] #5 The CLI no longer declares http-proxy-3 or better-call, and the gate.ts comment that names the CLI proxy is corrected
- [x] #6 The existing tunnel option, store, proxy, app, route, and JWT route tests run with unchanged assertions in the owning package, or in the CLI when they drive the Commander program
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add @dbx-tools/tunnel/standalone: options and command schemas, route store, gated proxy, route coordinator, gate boot, and the run, http, status, register and serve operations (status redaction included).
2. Keep only subcommand declarations and cli-args binding in the CLI; shrink FEATURE_PACKAGES.tunnel.
3. Share the socket tracking and shutdown that path-proxy and the gated proxy duplicate.
4. Move owner tests with unchanged assertions; keep tests that drive the Commander program in the CLI. Compare help.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Test criterion reworded: cases that drive buildProgram() need Commander, so they stay in the CLI as tunnel-cli.test.ts and tunnel-cli.smoke.test.ts. Every other case moved to the tunnel package. Assertions are unchanged; the JWT route test spies on the owning modules instead of the package barrel.

Proxy investigation: path-proxy.ts and the gated proxy had the same socket tracking, listen and idempotent shutdown code. Both now use src/_proxy-lifecycle.ts. They stay separate proxies: one strips a path prefix on an ephemeral loopback port, the other applies the gate, rewrites forwarded headers and binds several hosts.

CommanderError was replaced by Error for the three user errors in the moved code so the tunnel package does not depend on Commander. The shared CLI error boundary prints the same "Error: <message>" and exits 1.

Evidence: synthesis, install, frozen install, lockfile and version checks, compile, 172 tests across 21 files (all tunnel package tests plus CLI guards), test-project typechecks, eslint, prettier, docs:cli with no reference changes, dbx tunnel --help matching the baseline. The package boundary smoke test now also loads the standalone entrypoint without AppKit. Live run from source: wrapped an app with --insecure on loopback, proxied a request, stopped on SIGTERM with the listener closed and no leftover child, passed a child exit code of 7 through, and returned exit 1 for the missing upstream, store and route errors.

Not tested live: a public Portr or FRP tunnel, a PostgreSQL route store, and email sign-in. A first live run read this checkout's .env and started downloading the Portr client; it was stopped before the download finished and the run was repeated in isolation.

pg and get-port stay in the CLI for lakebase-proxy and genie until TASK-90.3 and TASK-90.4.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Moved the standalone tunnel runtime to @dbx-tools/tunnel/standalone: options, route store, gate proxy, route coordinator, gate boot, and the run, status, register and serve operations. dbx tunnel is 134 lines of command declarations, down from 352 plus five runtime modules. The path proxy and gate proxy share one listen and shutdown helper. The CLI no longer declares http-proxy-3 or better-call.
<!-- SECTION:FINAL_SUMMARY:END -->
