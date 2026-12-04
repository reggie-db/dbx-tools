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

3. **Ignore dev-server output paths.** Add AppKit generated type output (`shared/appkit-types/**`) and `server/database/routes.gen.ts` to the watcher's generated-path ignore list in `@dbx-tools/projen`, owned beside the existing ignore groups.

4. **Paused mode replaces `--watch-disable` for demos.** A new `--watch-pause` flag (and a terminal key to toggle) keeps the watcher and graph classification running but holds restarts. The watcher notifies the running backend through a dev-only local endpoint; the backend relays it to browsers with a Vite custom HMR event (`server.ws.send({ type: "custom", event })`), and the client listens with `import.meta.hot.on`. Applying from the browser posts back to the same endpoint. `--watch-disable` keeps its current one-shot meaning for scripted runs.
   - Alternative: a separate status websocket from the watcher. Avoided because it adds a second port and duplicates Vite's channel.

5. **Bound shutdown through public configuration, not patches.** The generated `client/vite.config.ts` sets dependency optimization so shutdown cannot block (pre-bundling a known `include` list with `noDiscovery` in dev, or `holdUntilCrawlEnd: false`, chosen by task 1.2 measurements). The app-side SIGTERM path does not await work beyond the deadline. AppKit-owned gaps (signal handler installed only after `onPluginsReady`, serial `setup:complete` hooks, awaited serving typegen in `buildStart`, unbounded `vite.close()`) are filed upstream with the reproductions above rather than patched locally, per repository policy on externally owned functionality.

6. **Defer overlapped restarts with an external Vite host.** Prototype results (public proxy, alternating backends): kill-and-respawn with Vite in the backend gave a 157 ms 503 window and a page reload; overlap removed the 503 window but still reloaded; only Vite in a long-lived front process kept the HMR socket open. Because AppKit cannot mount an external Vite and the front process would lose AppKit's Vite plugins (type generation, typecheck), this is recorded as a follow-up contingent on upstream support.

7. **Move ingest off the listener path.** Demo document ingest runs after listen as background work keyed by a content hash of the document set; unchanged sets issue no writes. `@dbx-tools/search` background provisioning accepts the plugin's abort signal so shutdown cancels it.

## Risks / Trade-offs

- [Graph misses a dynamic import or a file read at runtime by path] → Restart on any change inside `server/` regardless of graph membership; allow `--watch-include` to force paths into the restart set.
- [A shared module edit restarts while the browser already applied HMR] → Expected and correct; the browser indicator shows the restart so the reload is not surprising.
- [Optimizer settings change cold-start behavior in dev] → Measure first-load time before and after; keep the change dev-only.
- [Paused mode leaves backend and frontend out of sync] → The pending notice stays visible until applied, and lists the pending files.
- [Background ingest races a search request] → Search reports not-ready until ingest completes, per spec.

## Migration Plan

Watcher defaults change for every `@dbx-tools/projen` AppKit workspace on regeneration. Update AGENTS.md demo guidance from `-d` to the paused mode. Rollback is restoring the debounce option and passing `--watch-include` for the old behavior.

## Open Questions

- Exact restart latency in the full demo once the critical-path changes land; captured by the boot trace in task 5.1 and does not change the task breakdown.
