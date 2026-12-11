---
id: doc-174
title: 2026-12-06-split-appkit-dev-reload - design
type: other
created_date: '2026-12-11T22:45:10Z'
updated_date: '2026-12-11T22:58:48Z'
---
> Imported supporting material for [TASK-13](../../../../tasks/task-13%20-%202026-12-06-split-appkit-dev-reload.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Design

## Context

Current pipeline (see proposal.md for motivation):

- `bun run demo` runs `scripts/run-demo.ts`, which spawns `projen/tasks/dev-watch.ts` with the demo server command. The watch set is the owner package plus its transitive workspace runtime dependencies (`workspaceDependencyDirectories`, `projen/src/packages.ts:372-391`): 44 directories for the demo, including `packages/demo/client`, `packages/js/ui/*`, and `packages/js/shared/*`. Every event schedules a restart after `DEV_RESTART_DEBOUNCE_MS = 15_000` (`projen/src/dev-watch.ts:8`). Restart is `shutdown({ terminateTimeout: 2000, killTimeout: 2000 })` on the child process tree, then a respawn.
- `@databricks/appkit` 0.106.0 mounts Vite in-process in middleware mode (`dist/plugins/server/vite-dev-server.js:41-71`). The HMR websocket has no `hmr.server`, so Vite opens a standalone server on port 24678. When the backend restarts, that socket drops and the Vite client calls `location.reload()` (`vite/dist/client/client.mjs:865-870`).
- The native AppKit template uses `tsx watch server/server.ts`, which watches only modules the server process loads. Client files never restart the backend there; this change brings the dbx-tools watcher to the same behavior while keeping its workspace-package awareness.
- AppKit rewrites `shared/appkit-types/analytics.d.ts` and `serving.d.ts` unconditionally on every boot (`type-generator/index.js:253-254`, `serving/generator.js:51-52`). Those files sit inside the watched `packages/demo` directory and are not ignored.

### Evidence

Measured in scratch clones under `/tmp/appkit-hmr-research/` with the unmodified `dev-watch.ts` driving a minimal AppKit-shaped app (Vite middleware, React client, shared workspace package). The mini app boots in about 20 ms, so restart figures are lower bounds for the real demo.

| Case | Result |
|---|---|
| Client edit, 15 s debounce | HMR update at 114 ms; backend killed at 17.0 s; HMR socket reconnect forces a full page reload at 17.3 s |
| Server edit, 15 s debounce | Backend ready at 17.2 s |
| Server edit, debounce 0 | Old backend down at 71 ms, new backend ready at 360 ms |
| `packages/js/ui/mastra/index.ts` edit, debounce 0 | Backend restart (socket close at 143 ms) for a client-only package |
| Client edit with `--watch-include` limited to server and shared dirs | HMR at 116 ms, no restart |
| Server import graph via `Bun.build({ metafile })` on the server entry | 24 files resolved in 16 ms, including workspace package sources |

Shutdown investigation:

- An apparent `@dbx-tools/core` `shutdown()` hang during the experiments was a harness error: the script awaited the `spawn()` handle, which is also a promise for child exit. Holding the handle without `await` (as `dev-watch.ts:271` does), `shutdown()` resolved in 215-227 ms. No change to `exec.ts` is needed.
- `ViteDevServer.close()` can block indefinitely while the dependency optimizer is mid-discovery. Reproduced with Vite 7.1.14 and `@vitejs/plugin-react`, middleware mode, demo client root, after one `transformRequest("/src/main.tsx")`: `close()` still pending after 50 s in 3 of 3 runs, with the watcher disabled, with chokidar, and with FSEvents. With `optimizeDeps: { noDiscovery: true, include: [] }`, `close()` resolved in 1 ms. The watcher is not the cause. AppKit's server plugin calls `vite.close()` in `shutdown()` (`dist/plugins/server/index.js:328-331`) with a 10 s per-plugin cap and 15 s total budget, so under `dev-watch`'s 2 s/2 s window an affected restart ends in SIGKILL. Not yet measured in the full demo; task 1.1 confirms it.

Startup critical path (static reading; live timing needs credentials):

- Serial before AppKit exists: brand load, Lakebase autoconfigure REST chain (`packages/js/node/appkit/src/lakebase-resolver.ts:259-330`), workspace client, cache storage (`packages/js/node/appkit/src/appkit.ts:329-380`).
- Plugin `setup()` calls run concurrently (`appkit.js:93,150`); `setup:complete` hooks run serially (`plugin-context.js:222-223`): bus LISTEN, search provision DDL, then Mastra build (remote skills, agents, observability, storage init).
- `onPluginsReady` awaits `search.addDocuments` of 15 documents as 15 sequential upserts (`packages/demo/server/server.ts:485-490`, `search/src/lakebase.ts:357-380`) before `server.start()`, so the port opens only after ingest.
- Vite `buildStart` awaits the serving-types OpenAPI fetch when it applies.
- Measured offline: warm cold-process import of the demo module graph 2.0-2.35 s (15.4 s on the first run after install); Vite config load plus first transform about 0.85 s.
- Already off the critical path: search vector `ensureOnSetup` (fire-and-forget, no abort, polls up to 20 minutes), tunnel, Graphiti sidecar (lazy on first memory use), model discovery (lazy).

### Port sharing

Reproduced with Bun 1.4.5 `node:http` on macOS: a listener on `::` or `0.0.0.0` and a listener on `127.0.0.1` bind the same port without `EADDRINUSE`; `127.0.0.1` requests reach the specific listener and `[::1]` requests reach the wildcard one. Two listeners on the same specific address, or on the same wildcard, fail as expected. AppKit's dev port scan (`resolveListenPort`, `dist/plugins/server/index.js:272-285`) calls `get-port` 7.2.0 with the configured host, and `get-port` checks only that host when one is given: with a server on `0.0.0.0:18860`, `getPort({ host: "127.0.0.1", port: portNumbers(18860, 18869) })` returned 18860. AppKit's default host is `0.0.0.0` and the demo's is `127.0.0.1` (`packages/demo/server/server.ts:342`), so an AppKit app on defaults and the demo can share 8000. Separately, every AppKit app's Vite opens its HMR websocket on the fixed port 24678; a second app logs `EADDRINUSE` and its browser connects to the first app's HMR server. On this machine an unrelated service already listens on `127.0.0.1:8001`, so a restart that finds 8000 still held moves to 8002.

### Live demo results after the change

Real demo from the scratch worktree, profile from the repository `.env`, `EMAIL_OUTBOX_MODE=1`, `DBX_TOOLS_BOOT_TRACE=1`, with a dummy server holding `0.0.0.0:8000` and an unrelated service on `127.0.0.1:8001`:

- Ports: the watcher reserved listen port 8002 and HMR port 24678; the backend listened on `127.0.0.1:8002` and never shared 8000. All three boots (initial, edit, revert) returned on 8002.
- Client edit (`client/src/App.tsx`): logged as a UI change, no restart, backend PID unchanged.
- Server edit (`server/bus-demo.ts`): restarting notice at 380 ms, HTTP down at 540 ms, old process gone at 748 ms (about 0.2 s after SIGTERM, no SIGKILL), new backend serving at 15.7 s. Before the change the same edit waited 15 s of debounce before any of this.
- Generated outputs: three boots produced exactly three starts; AppKit's type writes scheduled no restart.
- Boot trace (one boot): module import before the first step 2.9 s; Lakebase `autoConfigure` 2.4 s; cache storage 1.4 s; bus demo `setup:complete` 0.74 s (LISTEN and history overlapped); search Lakebase provision 1.4 s; Mastra `setup:complete` 0.53 s; listen 0.46 s; about 12.2 s from process start to listening, with roughly 1.8 s inside AppKit plugin setup and hooks not covered by the trace.

### Browser verification (Playwriter, Chromium)

Paused demo at `http://127.0.0.1:8000`:

- UI edit to `client/src/App.tsx`: Vite logged `hot updated`, the status line showed `UI updated: App.tsx, index.css`, no reload.
- Server edit while paused: `Backend changes pending (1 file)` with Apply and Dismiss; the accessible name lists the pending file. Placed bottom-right, where it sits over empty space in the chat layout; bottom-left covered the last thread in the sidebar.
- Apply: `Restarting backend...` 65 ms after the click, page reload after the socket dropped, `Backend restarted` 12.7 s after the click.
- Restart with the page loaded: old backend gone well inside the graceful deadline. Restart 0.7 s into a cold first load (Vite dependency cache deleted): old backend gone 977 ms after the request, no SIGKILL.
- Bus demo `setup:complete`: LISTEN (605 ms) and history (737 ms) overlapped into 740 ms, about 600 ms less than running them in sequence.

Fixes from this pass: the status client requests state after it loads (the connection-time push could arrive before its listener registered, so a pending change was missing after a reload); the watcher traces `client/vite.config.ts` and `client/vite.config.override.ts` as backend entries, because AppKit loads them at runtime and the dev-loop plugin lives in their import graph; the indicator moved to the bottom-right and gained a Dismiss control.

Playwriter's `page.goto()` sends `Sec-Fetch-Site: cross-site`, which AppKit's dev OBO middleware rejects with 403. Automation loads any same-origin URL first and then navigates with `location.href`; recorded in the `appkit-local-dev` agent skill.

## Goals / Non-Goals

**Goals:**
- Zero backend restarts for client-only edits; sub-second restart scheduling for server edits.
- An explicit, visible paused mode for demos.
- Restart shutdown that completes within the existing termination deadlines without forced kills.
- Earlier HTTP listen on every backend start.

**Non-Goals:**
- Keeping the HMR socket open across backend restarts. That requires Vite outside the backend process, which AppKit does not support (no external Vite option; `getServer()` is unavailable before start, so websocket proxying cannot be added from a plugin). See Decision 6.
- In-process module hot swap for the server (`bun --hot`): it re-runs plugin registration and would duplicate sidecars, pools, and LISTEN connections.
- Changing production startup or deployment behavior.

## Decisions

1. **Classify changes by the server module graph.** At startup and after each restart the watcher computes the server entry's import graph with Bun's bundler metafile (externals left unresolved) and restarts only when a changed path is in that set. Paths outside it are left to Vite.
   - Alternative: static `--watch-include` globs per app. Zero code and works today as an interim, but must be kept in sync with imports by hand and breaks when the server begins importing a shared module.
   - Alternative: package-level browser/server tagging in Projen. Coarser than the graph: a UI package that exports one server helper would restart on every edit.

2. **Lower the default quiet period to 300 ms.** The 15 s value covered save-all bursts, but measurements show a debounce near 0 already coalesces typical saves; 300 ms keeps that margin. The option stays configurable.

3. **Ignore dev-server output paths.** Add AppKit generated type output (`shared/appkit-types/**`) and `config/metric-views/metadata.generated.json` to the watcher's generated-path ignore list in `@dbx-tools/projen`. `server/database/routes.gen.ts` stays watched: the server imports it, AppKit rewrites it only when its content changes, and a route change needs a restart.

4. **Paused mode replaces `--watch-disable` for demos.** A new `--watch-pause` flag (and the `p` key to toggle) keeps the watcher and graph classification running but holds restarts. The watcher owns a per-process state directory, passes it to the child as `DBX_TOOLS_DEV_LOOP_STATE_DIR`, and rewrites `state.json` on every phase, pause, or pending change. A dev-only Vite plugin (`@dbx-tools/projen/vite-dev-loop`, registered by the generated `client/vite.config.ts`, `apply: "serve"`) watches that file, relays it with a Vite custom HMR event (`server.ws.send({ type: "custom", event })`), sends it on every HMR connection, injects a small status client, and turns browser Apply posts into an `apply` file the watcher treats like the restart key. `--watch-disable` keeps its one-shot meaning for scripted runs.
   - Owner: the plugin and its contract live in `@dbx-tools/projen` beside the watcher and the generated config, because generated AppKit apps do not depend on `@dbx-tools/appkit` and the projen root barrel is too heavy to load from a Vite config.
   - Alternative: a status HTTP endpoint in the watcher. Rejected because it adds a port and still needs a backend relay for the HMR channel.
   - Alternative: a separate status websocket from the watcher. Avoided because it adds a second port and duplicates Vite's channel.

5. **Keep Vite's default dependency optimizer; bound shutdown with the supervisor deadline.** Task 1.2 measured the alternatives against the demo client (Vite 7.1.14, React plugin, cold and warm cache):

   | `optimizeDeps` | `close()` after first transform | Modules on full first-load crawl |
   |---|---|---|
   | default | pending after 15 s (2/2) | 91-99 |
   | `noDiscovery` with React include | 1-2 ms | 4,205 |
   | `holdUntilCrawlEnd: false` | pending after 15 s (2/2) | not measured |

   After a full crawl the default setting closes in 3-4 ms, so the hang applies only while discovery is still in flight (a restart during first page load or during re-optimization after a new dependency). `noDiscovery` would turn every reload into thousands of unbundled module requests, so the generated config keeps the default and the watcher's existing termination deadline (SIGTERM, then SIGKILL after 2 s) remains the bound for that window. The app-side SIGTERM path does not await work beyond the deadline. AppKit-owned gaps (unbounded `vite.close()`, signal handler installed only after `onPluginsReady`, serial `setup:complete` hooks, awaited serving typegen in `buildStart`) are drafted as upstream issues with the reproductions above rather than patched locally, per repository policy on externally owned functionality.

6. **Defer overlapped restarts with an external Vite host.** Prototype results (public proxy, alternating backends): kill-and-respawn with Vite in the backend gave a 157 ms 503 window and a page reload; overlap removed the 503 window but still reloaded; only Vite in a long-lived front process kept the HMR socket open. Because AppKit cannot mount an external Vite and the front process would lose AppKit's Vite plugins (type generation, typecheck), this is recorded as a follow-up contingent on upstream support.

7. **Move ingest off the listener path.** `@dbx-tools/search` gains an `ingest` option; the demo passes its documents there instead of calling `addDocuments` in `onPluginsReady`. Ingest starts after the server is ready, keyed by a content hash of the document set; unchanged sets issue no writes. Search tools and plugin routes return a not-ready error (HTTP 503) until ingest finishes. Background provisioning and ingest take the plugin's abort signal so shutdown cancels them.
   - Known limits: the hash is stored in a local JSON file under `.tmp/search-ingest`, so containers with ephemeral disks re-ingest on every boot (a backend-owned ingest-state table is the follow-up); AppKit's own `/api/ai-search/:alias/query` route is not gated, which only matters for the native backend because the Lakebase path seeds before listen; the Databricks SDK endpoint waiter takes no signal, so it is raced against the abort signal and keeps polling until its own timeout.

8. **The watcher reserves ports before the backend starts.** For commands whose package depends on `@databricks/appkit`, `dev:watch` picks a listen port (from `DATABRICKS_APP_PORT` or 8000 upward) and an HMR port (from 24678 upward) that bind on `127.0.0.1`, `0.0.0.0`, and `::`, passes them as `DATABRICKS_APP_PORT` and `DBX_TOOLS_DEV_HMR_PORT`, and the dev-loop Vite plugin sets `server.hmr.port` from the latter. AppKit's own scan then starts at a port that is free everywhere. On restart the watcher waits up to 5 s for the previous ports to free up before reusing them, and logs a warning with old and new ports if it has to move.
   - Alternative: patch AppKit's `resolveListenPort` to probe every address. Rejected as a local patch of externally owned code; filed as an upstream draft instead.
   - Alternative: `get-port` without a host (it then checks every local interface). Rejected because `get-port` locks each returned port in-process for about 15 s, which defeats reusing the same port across a restart.

## Risks / Trade-offs

- [Graph misses a dynamic import or a file read at runtime by path] → Restart on any change inside `server/` regardless of graph membership; allow `--watch-include` to force paths into the restart set.
- [A shared module edit restarts while the browser already applied HMR] → Expected and correct; the browser indicator shows the restart so the reload is not surprising.
- [Optimizer settings change cold-start behavior in dev] → Measure first-load time before and after; keep the change dev-only.
- [Paused mode leaves backend and frontend out of sync] → The pending notice stays visible until applied, and lists the pending files.
- [Background ingest races a search request] → Search reports not-ready until ingest completes, per spec.

- [A port frees between the watcher's check and AppKit's bind, and another process takes it] → AppKit's own scan still moves upward; the watcher's next restart re-checks.

## Migration Plan

Watcher defaults change for every `@dbx-tools/projen` AppKit workspace on regeneration. Update AGENTS.md demo guidance from `-d` to the paused mode. Rollback is restoring the debounce option and passing `--watch-include` for the old behavior.

## Open Questions

- Exact restart latency in the full demo once the critical-path changes land; captured by the boot trace in task 5.1 and does not change the task breakdown.
