/**
 * Dev-only Vite plugin that relays `dev:watch` state to the browser.
 *
 * The plugin is active only while Vite serves (`apply: "serve"`) under a
 * watcher that set {@link DEV_LOOP_STATE_DIR_ENV}. It then:
 * - injects a small status client into `index.html`,
 * - sends the watcher state on every HMR connection and whenever it changes,
 * - accepts browser apply requests on {@link DEV_LOOP_APPLY_ROUTE},
 * - binds the HMR websocket to the port the watcher reserved
 *   ({@link DEV_LOOP_HMR_PORT_ENV}) instead of Vite's shared default.
 *
 * Production builds and unsupervised dev servers are unchanged.
 *
 * @module
 */

import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import {
  DEV_LOOP_APPLY_FILE,
  DEV_LOOP_APPLY_ROUTE,
  DEV_LOOP_EVENT,
  DEV_LOOP_HMR_PORT_ENV,
  DEV_LOOP_REQUEST_EVENT,
  DEV_LOOP_STATE_DIR_ENV,
  DEV_LOOP_STATE_FILE,
  parseDevLoopState,
  type DevLoopState,
} from "./dev-loop.ts";

const CLIENT_ID = "virtual:dbx-tools/dev-loop-client";
const CLIENT_FILE = fileURLToPath(new URL("./_client.ts", import.meta.url));

/** Create the dev-loop status plugin for an AppKit client Vite config. */
export function devLoopPlugin(): Plugin {
  const stateDir = process.env[DEV_LOOP_STATE_DIR_ENV];
  const hmrPort = Number(process.env[DEV_LOOP_HMR_PORT_ENV]) || undefined;
  let stopWatching: (() => void) | undefined;

  const readState = (): DevLoopState | undefined => {
    if (!stateDir) return undefined;
    try {
      return parseDevLoopState(readFileSync(join(stateDir, DEV_LOOP_STATE_FILE), "utf8"));
    } catch {
      return undefined;
    }
  };

  return {
    name: "dbx-tools:dev-loop",
    apply: "serve",
    config() {
      return hmrPort ? { server: { strictPort: true, hmr: { port: hmrPort } } } : undefined;
    },
    configResolved(config) {
      // Serve the status client even when this package sits outside the app's
      // workspace root; appending keeps Vite's default allow list intact.
      if (stateDir) config.server.fs.allow.push(dirname(CLIENT_FILE));
    },
    resolveId(id) {
      return stateDir && id === CLIENT_ID ? CLIENT_FILE : undefined;
    },
    transformIndexHtml() {
      if (!stateDir) return undefined;
      return [
        { tag: "script", attrs: { type: "module", src: `/@id/${CLIENT_ID}` }, injectTo: "body" },
      ];
    },
    configureServer(server) {
      if (!stateDir) return;
      const stateFile = join(stateDir, DEV_LOOP_STATE_FILE);
      const watchedStateFile = join(realpathSync.native(stateDir), DEV_LOOP_STATE_FILE);
      let state = readState();
      const broadcast = (): void => {
        if (state) server.ws.send({ type: "custom", event: DEV_LOOP_EVENT, data: state });
      };
      const onChange = (path: string): void => {
        let changedPath: string;
        try {
          changedPath = realpathSync.native(path);
        } catch {
          return;
        }
        if (changedPath !== watchedStateFile) return;
        const next = readState();
        if (!next) return;
        state = next;
        broadcast();
      };
      server.watcher.add(stateFile);
      server.watcher.on("change", onChange);
      stopWatching = () => {
        server.watcher.off("change", onChange);
        void server.watcher.unwatch(stateFile);
      };
      server.ws.on("connection", broadcast);
      // The status client loads after the socket connects, so it asks explicitly.
      server.ws.on(DEV_LOOP_REQUEST_EVENT, (_data, client) => {
        if (state) client.send(DEV_LOOP_EVENT, state);
      });
      server.middlewares.use(DEV_LOOP_APPLY_ROUTE, (req, res) => {
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.end();
          return;
        }
        writeFileSync(join(stateDir, DEV_LOOP_APPLY_FILE), String(Date.now()));
        res.statusCode = 202;
        res.end();
      });
    },
    buildEnd() {
      stopWatching?.();
      stopWatching = undefined;
    },
  };
}
