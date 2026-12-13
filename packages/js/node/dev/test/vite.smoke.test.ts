/** Coverage for the dev-only Vite plugin that relays watcher state to browsers. */
import assert from "node:assert/strict";
import { once } from "node:events";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { createServer, type ViteDevServer } from "vite";
import {
  DEV_LOOP_APPLY_FILE,
  DEV_LOOP_APPLY_ROUTE,
  DEV_LOOP_EVENT,
  DEV_LOOP_HMR_PORT_ENV,
  DEV_LOOP_STATE_DIR_ENV,
  DEV_LOOP_STATE_FILE,
  type DevLoopState,
} from "../src/watch/dev-loop.ts";
import { devLoopPlugin } from "../src/watch/vite.ts";

const HMR_PORT = 19_731;

/** Send one request through Vite's connect middleware stack, as AppKit does. */
async function request(
  vite: ViteDevServer,
  url: string,
  method: string,
): Promise<{ status: number; body: string }> {
  const server = createHttpServer((req, res) => {
    vite.middlewares(req, res, () => {
      res.statusCode = 404;
      res.end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const { port } = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${port}${url}`, { method });
    return { status: response.status, body: await response.text() };
  } finally {
    server.close();
  }
}

function writeState(dir: string, state: DevLoopState): void {
  writeFileSync(join(dir, DEV_LOOP_STATE_FILE), JSON.stringify(state));
}

describe("dev-loop Vite plugin", () => {
  it("stays inactive without a supervising watcher", () => {
    const previous = process.env[DEV_LOOP_STATE_DIR_ENV];
    delete process.env[DEV_LOOP_STATE_DIR_ENV];
    try {
      const plugin = devLoopPlugin();
      assert.equal(plugin.apply, "serve");
      const transform = plugin.transformIndexHtml as () => unknown;
      assert.equal(transform(), undefined);
    } finally {
      if (previous !== undefined) process.env[DEV_LOOP_STATE_DIR_ENV] = previous;
    }
  });

  it("binds HMR to the port the watcher reserved", () => {
    process.env[DEV_LOOP_HMR_PORT_ENV] = "24701";
    try {
      const config = devLoopPlugin().config as () => unknown;
      assert.deepEqual(config(), { server: { strictPort: true, hmr: { port: 24701 } } });
    } finally {
      delete process.env[DEV_LOOP_HMR_PORT_ENV];
    }
    const config = devLoopPlugin().config as () => unknown;
    assert.equal(config(), undefined);
  });

  it("injects the client, relays state over HMR, and records apply requests", async () => {
    const stateDir = mkdtempSync(join(tmpdir(), "dev-loop-state-"));
    const clientRoot = mkdtempSync(join(tmpdir(), "dev-loop-client-"));
    writeFileSync(join(clientRoot, "index.html"), "<html><body></body></html>");
    const initial: DevLoopState = { phase: "running", paused: true, pending: [], startedAt: 1 };
    writeState(stateDir, initial);
    process.env[DEV_LOOP_STATE_DIR_ENV] = stateDir;
    const vite = await createServer({
      configFile: false,
      root: clientRoot,
      logLevel: "silent",
      appType: "custom",
      plugins: [devLoopPlugin()],
      optimizeDeps: { noDiscovery: true, include: [] },
      server: { middlewareMode: true, hmr: { port: HMR_PORT } },
    });
    let socket: WebSocket | undefined;
    try {
      const html = await vite.transformIndexHtml("/", "<html><body></body></html>");
      assert.match(html, /\/@id\/virtual:dbx-tools\/dev-loop-client/);
      const client = await request(vite, "/@id/virtual:dbx-tools/dev-loop-client", "GET");
      assert.equal(client.status, 200, client.body.slice(0, 300));
      assert.ok(client.body.includes(DEV_LOOP_EVENT), "status client is served");

      const received: DevLoopState[] = [];
      const token = vite.config.webSocketToken;
      socket = new WebSocket(`ws://localhost:${HMR_PORT}/?token=${token}`, "vite-hmr");
      socket.addEventListener("message", (message) => {
        const payload = JSON.parse(String(message.data)) as { event?: string; data?: DevLoopState };
        if (payload.event === DEV_LOOP_EVENT && payload.data) received.push(payload.data);
      });
      const until = async (count: number): Promise<void> => {
        while (received.length < count) await once(socket!, "message");
      };
      await until(1);
      assert.deepEqual(received[0], initial, "state sent on connection");

      const pending: DevLoopState = {
        phase: "running",
        paused: true,
        pending: ["packages/app/server/server.ts"],
        startedAt: 1,
      };
      writeState(stateDir, pending);
      vite.watcher.emit("change", join(stateDir, DEV_LOOP_STATE_FILE));
      await until(2);
      assert.deepEqual(received.at(-1), pending, "state change relayed");

      const response = await request(vite, DEV_LOOP_APPLY_ROUTE, "POST");
      assert.equal(response.status, 202);
      assert.ok(existsSync(join(stateDir, DEV_LOOP_APPLY_FILE)));
      assert.ok(Number(readFileSync(join(stateDir, DEV_LOOP_APPLY_FILE), "utf8")) > 0);
    } finally {
      if (socket && socket.readyState !== WebSocket.CLOSED) {
        const closed = once(socket, "close");
        socket.close();
        await closed;
      }
      await vite.close();
      delete process.env[DEV_LOOP_STATE_DIR_ENV];
      rmSync(stateDir, { recursive: true, force: true });
      rmSync(clientRoot, { recursive: true, force: true });
    }
  });
});
