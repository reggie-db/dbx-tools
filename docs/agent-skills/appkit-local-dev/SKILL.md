---
name: appkit-local-dev
description: Run, open, reload, and browser-test a local Databricks AppKit app (including the dbx-tools demo) under the dbx-tools dev watcher. Use when starting an AppKit dev server, opening it in a browser or Playwriter, checking whether UI or backend changes are live, pausing backend reloads for a demo, or debugging local ports, HMR, or "Local OBO emulation" 403 responses.
---

# AppKit local development

## Open the app on 127.0.0.1

Always use `http://127.0.0.1:<port>`, never `localhost`.

- On macOS a wildcard listener (`0.0.0.0` or `::`) and a `127.0.0.1` listener can share one port. `localhost` may resolve to `::1` and reach a different server than `127.0.0.1` does.
- AppKit's dev OBO middleware answers 403 `Local OBO emulation only accepts same-origin loopback requests.` unless the request is same-origin loopback.
- AppKit listens on `DATABRICKS_APP_PORT`, or `8000` when the variable is unset. Vite HMR listens on `24678`.
- If either fixed port is already in use, the watcher exits. Stop the conflicting process or configure `DATABRICKS_APP_PORT`; the watcher does not scan for another port.

## Run under the dev watcher

- `bun run demo` (or the generated `dev:watch` task) restarts the backend only for files in the server's module graph, its `server/` directory, its Vite config, and non-module files. Client and UI-package edits go through Vite HMR with no restart; the watcher logs `UI change <file>; Vite applies it without a backend restart`.
- Backend restarts run 300 ms after the last backend save and come back on the same fixed ports. If either port is not released before the restart deadline, the watcher exits instead of moving the app or retrying indefinitely.
- For demos, start with `bun run demo -- --watch-pause` or press `p`: UI updates stay live, backend changes are listed in the terminal and in a bottom-right browser status line with an Apply button. `r` or Apply restarts once.
- Do not kill the backend to restart it; press `r`, use Apply, or save a backend file.
- `--watch-service <module>[#export]` (`DEV_WATCH_SERVICE`) starts generic `DevService` modules from `@dbx-tools/core` once and keeps them up across backend restarts. Do not use it to own AppKit tunnel clients.
- `--watch-include` globs replace the default workspace-package directories; `--watch-exclude` matches and AppKit-generated outputs are then dropped.
- Open the AppKit listen URL, not a separate client port.
- If native filesystem watching stalls on a local checkout, use Chokidar's supported `CHOKIDAR_USEPOLLING=1` setting for that local demo. Keep this host-specific setting in the ignored `.env`; do not add another watcher or change the shared default.

## Browser automation (Playwriter)

Playwriter's `page.goto()` sends `Sec-Fetch-Site: cross-site`, so the first document load gets the OBO 403. Load any URL on the same origin, then navigate from inside the page:

```js
await state.page.goto("http://127.0.0.1:8000/__bootstrap", { waitUntil: "domcontentloaded" });
await Promise.all([
  state.page.waitForNavigation({ waitUntil: "domcontentloaded" }),
  state.page.evaluate(() => {
    location.href = "/";
  }),
]);
```

The dev-loop status line is the fixed-position `[role=status]` element. Its text confirms UI updates (`UI updated: App.tsx`), pending backend changes, `Restarting backend...`, and `Backend restarted`.

## When two apps run at once

Each app needs a distinct `DATABRICKS_APP_PORT`. Vite HMR remains fixed at `24678`, so only one watcher using Vite HMR can run on the host at a time. If startup fails, inspect listeners with `lsof -nP -iTCP -sTCP:LISTEN`, stop the conflicting process, and restart the watcher.
