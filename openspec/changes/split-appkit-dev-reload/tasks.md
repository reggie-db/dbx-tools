# Tasks

## 1. Confirm shutdown behavior in the full demo

- [ ] 1.1 Boot the real demo under `dev-watch`, trigger a restart after the browser has loaded, and record SIGTERM-to-exit time and whether SIGKILL fired; verify by attaching the log lines and timings to this change.
- [ ] 1.2 Compare `optimizeDeps` settings (`noDiscovery` with explicit `include`, `holdUntilCrawlEnd: false`) for `vite.close()` duration and first-load time against the demo client; verify by recording both numbers per setting and picking one in design.md.

## 2. Server-graph watch classification

- [ ] 2.1 Compute the server entry import graph in `@dbx-tools/projen` dev watch and restart only for changes in that set or under `server/`; verify with dev-watch tests covering client-only, UI-package, shared, and server edits.
- [ ] 2.2 Recompute the graph after each restart; verify with a test that adds a new server import and then edits the newly imported file.
- [ ] 2.3 Lower `DEV_RESTART_DEBOUNCE_MS` to 300 ms and keep the option; verify with a test that a save burst produces one restart.
- [ ] 2.4 Ignore AppKit generated outputs (`shared/appkit-types/**`, `server/database/routes.gen.ts`); verify a boot of the demo schedules no restart from those writes.

## 3. Paused mode and browser status

- [ ] 3.1 Add `--watch-pause` and a terminal toggle that hold restarts and list pending files; verify with dev-watch tests and manual terminal output.
- [ ] 3.2 Add the dev-only notification endpoint and Vite custom HMR events for pending, restarting, and ready, plus a browser apply action; verify that a server edit while paused shows the pending notice and applying it restarts once.
- [ ] 3.3 Add the dev-only client status indicator to the generated AppKit client wiring, placed so it does not cover application controls and absent from production builds; verify with a production build containing no indicator code and a manual check in the demo.
- [ ] 3.4 Update AGENTS.md demo guidance and `scripts/run-demo.ts` forwarding for the paused mode; verify `bun run demo -- --watch-pause` starts in paused mode.

## 4. Bounded shutdown

- [ ] 4.1 Apply the optimizer setting chosen in 1.2 through the generated `client/vite.config.ts`; verify a restart during first load exits without SIGKILL.
- [ ] 4.2 Pass the plugin abort signal into `@dbx-tools/search` background provisioning and ingest; verify with a unit test that shutdown cancels an in-flight provision.
- [ ] 4.3 File upstream AppKit issues with reproductions for the unbounded `vite.close()`, the late signal-handler install, serial `setup:complete` hooks, and awaited serving typegen; verify by linking the issues here.

## 5. Startup critical path

- [ ] 5.1 Add an env-gated boot trace (`BOOT_TRACE` via configUtils) timing each awaited step in `createApp`, setup hooks, `onPluginsReady`, Vite setup, and listen; verify a demo boot prints the per-step table.
- [ ] 5.2 Move demo document ingest after listen as background work keyed by a content hash; verify an unchanged restart issues no document writes and search reports not-ready until ingest finishes.
- [ ] 5.3 Run independent work inside the owned `setup:complete` hooks concurrently where dependencies allow (remote skills alongside agent build, bus LISTEN alongside search provision); verify with the boot trace before and after.
- [ ] 5.4 Re-measure restart time in the full demo for a server edit and a client edit; verify by recording results in design.md Evidence.

## Workflow follow-up

- Revisit overlapped restarts with an external Vite host if AppKit adds external-Vite or websocket-upgrade support.
