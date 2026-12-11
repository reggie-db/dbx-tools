---
id: TASK-13
title: 2026-12-06-split-appkit-dev-reload
status: Done
assignee: []
created_date: '2026-12-11T22:46:31Z'
updated_date: '2026-12-11T22:55:26Z'
labels: []
dependencies: []
documentation:
  - >-
    backlog/archive/docs/history/changes/2026-12-06-split-appkit-dev-reload/doc-173
    -
    Migration-source-metadata-openspec-changes-archive-2026-12-06-split-appkit-dev-reload.md
  - >-
    backlog/archive/docs/history/changes/2026-12-06-split-appkit-dev-reload/doc-174
    - 2026-12-06-split-appkit-dev-reload-design.md
  - >-
    backlog/archive/docs/history/changes/2026-12-06-split-appkit-dev-reload/doc-175
    - 2026-12-06-split-appkit-dev-reload-proposal.md
  - >-
    backlog/archive/docs/history/changes/2026-12-06-split-appkit-dev-reload/specs/appkit-dev-loop/doc-176
    - 2026-12-06-split-appkit-dev-reload-specs-appkit-dev-loop-spec.md
  - >-
    backlog/archive/docs/history/changes/2026-12-06-split-appkit-dev-reload/doc-177
    - 2026-12-06-split-appkit-dev-reload-tasks.md
  - >-
    backlog/archive/docs/history/changes/2026-12-06-split-appkit-dev-reload/doc-178
    - 2026-12-06-split-appkit-dev-reload-upstream-issues.md
type: enhancement
ordinal: 6000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Imported existing repository work. The source change was already archived. Done preserves that recorded disposition, including any documented deferred or waived acceptance.

Supporting documents retain the original scope, decisions, evidence, and dates. Acceptance criteria and check states were imported from the recorded checklist. Migration does not constitute a new implementation or verification run.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 1.1 Boot the real demo under `dev-watch`, trigger a restart after the browser has loaded, and record SIGTERM-to-exit time and whether SIGKILL fired; verify by attaching the log lines and timings to this change.
- [x] #2 1.2 Compare `optimizeDeps` settings (`noDiscovery` with explicit `include`, `holdUntilCrawlEnd: false`) for `vite.close()` duration and first-load time against the demo client; verify by recording both numbers per setting and picking one in design.md.
- [x] #3 2.1 Compute the server entry import graph in `@dbx-tools/projen` dev watch and restart only for changes in that set or under `server/`; verify with dev-watch tests covering client-only, UI-package, shared, and server edits.
- [x] #4 2.2 Recompute the graph after each restart; verify with a test that adds a new server import and then edits the newly imported file.
- [x] #5 2.3 Lower `DEV_RESTART_DEBOUNCE_MS` to 300 ms and keep the option; verify with a test that a save burst produces one restart.
- [x] #6 2.4 Ignore AppKit generated outputs (`shared/appkit-types/**`, `config/metric-views/metadata.generated.json`); `server/database/routes.gen.ts` stays watched because the server imports it and route changes need a restart; verify a boot of the demo schedules no restart from those writes.
- [x] #7 3.1 Add `--watch-pause` and a terminal toggle that hold restarts and list pending files; verify with dev-watch tests and manual terminal output.
- [x] #8 3.2 Add the dev-only notification endpoint and Vite custom HMR events for pending, restarting, and ready, plus a browser apply action; verify that a server edit while paused shows the pending notice and applying it restarts once.
- [x] #9 3.3 Add the dev-only client status indicator to the generated AppKit client wiring, placed so it does not cover application controls and absent from production builds; verify with a production build containing no indicator code and a manual check in the demo.
- [x] #10 3.4 Update AGENTS.md demo guidance and `scripts/run-demo.ts` forwarding for the paused mode; verify `bun run demo -- --watch-pause` starts in paused mode.
- [x] #11 4.1 Keep the default optimizer (per 1.2) and confirm the generated `client/vite.config.ts` sets no `optimizeDeps` override that blocks close; verify a restart after page load exits without SIGKILL and a restart during first load is gone within 4 s.
- [x] #12 4.2 Pass the plugin abort signal into `@dbx-tools/search` background provisioning and ingest; verify with a unit test that shutdown cancels an in-flight provision.
- [x] #13 4.3 File upstream AppKit issues with reproductions for the unbounded `vite.close()`, the late signal-handler install, serial `setup:complete` hooks, and awaited serving typegen; verify by linking the issues here. Filed: databricks/appkit#769 (vite.close), #770 (signal handlers), #771 (serial setup:complete), #772 (serving typegen), #773 (dev port scan), #774 (HMR port).
- [x] #14 5.1 Add an env-gated boot trace (`BOOT_TRACE` via configUtils) timing each awaited step in `createApp`, setup hooks, `onPluginsReady`, Vite setup, and listen; verify a demo boot prints the per-step table.
- [x] #15 5.2 Move demo document ingest after listen as background work keyed by a content hash; verify an unchanged restart issues no document writes and search reports not-ready until ingest finishes.
- [x] #16 5.3 Run independent work inside each owned `setup:complete` hook concurrently where dependencies allow (remote skills alongside observability in Mastra, LISTEN alongside history in the bus demo); AppKit runs the hooks themselves serially, so cross-plugin overlap is an upstream item (4.3); verify with the boot trace before and after.
- [x] #17 5.4 Re-measure restart time in the full demo for a server edit and a client edit; verify by recording results in design.md Evidence.
- [x] #18 6.1 Add all-address port checks (`127.0.0.1`, `0.0.0.0`, `::`) beside the watcher; verify with tests that a port held on any address is busy, including the wildcard-plus-loopback case.
- [x] #19 6.2 Reserve the AppKit listen port and Vite HMR port in `dev:watch` for AppKit commands, pass them to the child, and bind HMR to the reserved port in the dev-loop Vite plugin; verify with unit tests for reservation and plugin config.
- [x] #20 6.3 Reuse the previous ports on restart once released, otherwise move and log old and new ports; verify with a test that preferred ports are kept after release.
- [x] #21 6.4 Boot the demo while another server holds `0.0.0.0:8000` and confirm it listens elsewhere and HMR stays on its own port; verify with listener output and the watcher log.
<!-- AC:END -->
