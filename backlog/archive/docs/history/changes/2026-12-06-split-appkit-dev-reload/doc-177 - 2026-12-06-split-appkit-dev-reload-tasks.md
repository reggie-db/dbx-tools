---
id: doc-177
title: 2026-12-06-split-appkit-dev-reload - tasks
type: other
created_date: '2026-12-11T22:45:12Z'
updated_date: '2026-12-11T22:58:49Z'
---
> Imported supporting material for [TASK-13](../../../../tasks/task-13%20-%202026-12-06-split-appkit-dev-reload.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Tasks

## 1. Confirm shutdown behavior in the full demo

- [x] 1.1 Boot the real demo under `dev-watch`, trigger a restart after the browser has loaded, and record SIGTERM-to-exit time and whether SIGKILL fired; verify by attaching the log lines and timings to this change.
- [x] 1.2 Compare `optimizeDeps` settings (`noDiscovery` with explicit `include`, `holdUntilCrawlEnd: false`) for `vite.close()` duration and first-load time against the demo client; verify by recording both numbers per setting and picking one in design.md.

## 2. Server-graph watch classification

- [x] 2.1 Compute the server entry import graph in `@dbx-tools/projen` dev watch and restart only for changes in that set or under `server/`; verify with dev-watch tests covering client-only, UI-package, shared, and server edits.
- [x] 2.2 Recompute the graph after each restart; verify with a test that adds a new server import and then edits the newly imported file.
- [x] 2.3 Lower `DEV_RESTART_DEBOUNCE_MS` to 300 ms and keep the option; verify with a test that a save burst produces one restart.
- [x] 2.4 Ignore AppKit generated outputs (`shared/appkit-types/**`, `config/metric-views/metadata.generated.json`); `server/database/routes.gen.ts` stays watched because the server imports it and route changes need a restart; verify a boot of the demo schedules no restart from those writes.

## 3. Paused mode and browser status

- [x] 3.1 Add `--watch-pause` and a terminal toggle that hold restarts and list pending files; verify with dev-watch tests and manual terminal output.
- [x] 3.2 Add the dev-only notification endpoint and Vite custom HMR events for pending, restarting, and ready, plus a browser apply action; verify that a server edit while paused shows the pending notice and applying it restarts once.
- [x] 3.3 Add the dev-only client status indicator to the generated AppKit client wiring, placed so it does not cover application controls and absent from production builds; verify with a production build containing no indicator code and a manual check in the demo.
- [x] 3.4 Update AGENTS.md demo guidance and `scripts/run-demo.ts` forwarding for the paused mode; verify `bun run demo -- --watch-pause` starts in paused mode.

## 4. Bounded shutdown

- [x] 4.1 Keep the default optimizer (per 1.2) and confirm the generated `client/vite.config.ts` sets no `optimizeDeps` override that blocks close; verify a restart after page load exits without SIGKILL and a restart during first load is gone within 4 s.
- [x] 4.2 Pass the plugin abort signal into `@dbx-tools/search` background provisioning and ingest; verify with a unit test that shutdown cancels an in-flight provision.
- [x] 4.3 File upstream AppKit issues with reproductions for the unbounded `vite.close()`, the late signal-handler install, serial `setup:complete` hooks, and awaited serving typegen; verify by linking the issues here. Filed: databricks/appkit#769 (vite.close), #770 (signal handlers), #771 (serial setup:complete), #772 (serving typegen), #773 (dev port scan), #774 (HMR port).

## 5. Startup critical path

- [x] 5.1 Add an env-gated boot trace (`BOOT_TRACE` via configUtils) timing each awaited step in `createApp`, setup hooks, `onPluginsReady`, Vite setup, and listen; verify a demo boot prints the per-step table.
- [x] 5.2 Move demo document ingest after listen as background work keyed by a content hash; verify an unchanged restart issues no document writes and search reports not-ready until ingest finishes.
- [x] 5.3 Run independent work inside each owned `setup:complete` hook concurrently where dependencies allow (remote skills alongside observability in Mastra, LISTEN alongside history in the bus demo); AppKit runs the hooks themselves serially, so cross-plugin overlap is an upstream item (4.3); verify with the boot trace before and after.
- [x] 5.4 Re-measure restart time in the full demo for a server edit and a client edit; verify by recording results in design.md Evidence.

## 6. Exclusive and stable development ports

- [x] 6.1 Add all-address port checks (`127.0.0.1`, `0.0.0.0`, `::`) beside the watcher; verify with tests that a port held on any address is busy, including the wildcard-plus-loopback case.
- [x] 6.2 Reserve the AppKit listen port and Vite HMR port in `dev:watch` for AppKit commands, pass them to the child, and bind HMR to the reserved port in the dev-loop Vite plugin; verify with unit tests for reservation and plugin config.
- [x] 6.3 Reuse the previous ports on restart once released, otherwise move and log old and new ports; verify with a test that preferred ports are kept after release.
- [x] 6.4 Boot the demo while another server holds `0.0.0.0:8000` and confirm it listens elsewhere and HMR stays on its own port; verify with listener output and the watcher log.

## Workflow follow-up

- Revisit overlapped restarts with an external Vite host if AppKit adds external-Vite or websocket-upgrade support.
