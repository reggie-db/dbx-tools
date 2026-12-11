---
id: doc-178
title: 2026-12-06-split-appkit-dev-reload - upstream-issues
type: other
created_date: '2026-12-11T22:45:12Z'
updated_date: '2026-12-11T22:58:49Z'
---
> Imported supporting material for [TASK-13](../../../../tasks/task-13%20-%202026-12-06-split-appkit-dev-reload.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Upstream issues for `@databricks/appkit`

Filed for task 4.3 on 2026-12-04 against `databricks/appkit`. Versions: `@databricks/appkit` 0.106.0, Vite 7.1.14, Bun 1.4.4/1.4.5, macOS arm64.

## 1. Dev server shutdown can block on `vite.close()` during dependency discovery ([#769](https://github.com/databricks/appkit/issues/769))

The server plugin's `shutdown()` awaits `ViteDevServer.close()` (`dist/plugins/server/index.js:328-331`). When a shutdown arrives while Vite's dependency optimizer is still discovering (first page load, or re-optimization after a new import), `close()` does not resolve. Reproduction: middleware-mode Vite with `@vitejs/plugin-react`, one `transformRequest("/src/main.tsx")`, then `close()`; still pending after 15-50 s in every run, with the watcher off, chokidar, or FSEvents. With `optimizeDeps.noDiscovery` it resolves in 1 ms; after a full module crawl it resolves in 3-4 ms. Request: bound `close()` inside the per-plugin shutdown budget, or close the optimizer without awaiting an in-flight crawl.

## 2. Signal handlers are installed only after `onPluginsReady` and listen ([#770](https://github.com/databricks/appkit/issues/770))

`appkit.js:163` registers SIGTERM/SIGINT handling after plugin setup, `onPluginsReady`, and server start. A supervisor that restarts during boot gets the default signal action, so plugin cleanup never runs and child processes rely on process-tree kills. Request: register the lifecycle handler before plugin setup.

## 3. `setup:complete` hooks run serially across plugins ([#771](https://github.com/databricks/appkit/issues/771))

`plugin-context.js:222-223` awaits each hook in turn. Independent plugin hooks (for example a Postgres LISTEN in one plugin and index provisioning in another) cannot overlap, which lengthens time-to-listen. Request: an option or declared dependency order that allows independent hooks to run concurrently.

## 4. Serving type generation is awaited in Vite `buildStart` ([#772](https://github.com/databricks/appkit/issues/772))

`appKitServingTypesPlugin` fetches serving-endpoint OpenAPI data in `buildStart`, which middleware-mode Vite awaits before the HTTP listener opens. Request: generate in the background in dev (or from cache) and write when ready.

## 5. Dev port scan probes only the configured host ([#773](https://github.com/databricks/appkit/issues/773))

`resolveListenPort` passes the listen host to `get-port`, which then checks only that host. On macOS a wildcard listener and a `127.0.0.1` listener can share a port, so a dev server on `127.0.0.1` can start on a port another AppKit app (default host `0.0.0.0`) already serves. Reproduced: server on `0.0.0.0:18860`, `getPort({ host: "127.0.0.1", port: portNumbers(18860, 18869) })` returns 18860. Request: probe loopback and both wildcards before accepting a port.

## 6. Vite HMR always uses port 24678 ([#774](https://github.com/databricks/appkit/issues/774))

`ViteDevServer.setup()` sets no `server.hmr.port`, so every AppKit dev server opens its HMR websocket on Vite's default 24678. A second app logs `EADDRINUSE` and its browser connects to the first app's HMR server. Request: choose a free HMR port per server (or attach HMR to the app's HTTP server).

