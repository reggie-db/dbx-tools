import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { connect } from "node:net";
import { describe, it } from "node:test";

import { startPathProxy } from "../src/path-proxy.ts";

function listen(server: ReturnType<typeof createServer>): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") return reject(new Error("missing port"));
      resolve(address.port);
    });
  });
}

describe("FRP path proxy", () => {
  it("redirects the bare prefix so relative browser assets stay scoped", async () => {
    const upstream = createServer((_request, response) => response.end("upstream"));
    const appPort = await listen(upstream);
    const proxy = await startPathProxy(appPort, "/demo1");
    try {
      const response = await fetch(`http://127.0.0.1:${proxy.port}/demo1`, { redirect: "manual" });
      assert.equal(response.status, 308);
      assert.equal(response.headers.get("location"), "/demo1/");
    } finally {
      await proxy.close();
      await new Promise<void>((resolve, reject) =>
        upstream.close((error) => (error ? reject(error) : resolve())),
      );
    }
  });

  it("strips the registered prefix and preserves query strings", async () => {
    const upstream = createServer((request, response) => response.end(request.url));
    const appPort = await listen(upstream);
    const proxy = await startPathProxy(appPort, "/demo1");
    try {
      const response = await fetch(`http://127.0.0.1:${proxy.port}/demo1/api/videos?q=one`);
      assert.equal(await response.text(), "/api/videos?q=one");
    } finally {
      await proxy.close();
      await new Promise<void>((resolve, reject) =>
        upstream.close((error) => (error ? reject(error) : resolve())),
      );
    }
  });

  it("returns 502 while the upstream is offline and recovers on the same port", async () => {
    const upstream = createServer((request, response) => response.end(request.url));
    const appPort = await listen(upstream);
    await new Promise<void>((resolve) => upstream.close(() => resolve()));
    const proxy = await startPathProxy(appPort, "/demo1");
    try {
      const offline = await fetch(`http://127.0.0.1:${proxy.port}/demo1/api`);
      assert.equal(offline.status, 502);
      assert.equal(await offline.text(), "upstream unavailable");
      await new Promise<void>((resolve) => upstream.listen(appPort, "127.0.0.1", resolve));
      const recovered = await fetch(`http://127.0.0.1:${proxy.port}/demo1/api`);
      assert.equal(recovered.status, 200);
      assert.equal(await recovered.text(), "/api");
    } finally {
      await proxy.close();
      await new Promise<void>((resolve) => upstream.close(() => resolve()));
    }
  });

  it("closes failed WebSocket upgrades without taking down the proxy", async () => {
    const upstream = createServer();
    const appPort = await listen(upstream);
    await new Promise<void>((resolve) => upstream.close(() => resolve()));
    const proxy = await startPathProxy(appPort, "/demo1");
    const socket = connect(proxy.port, "127.0.0.1");
    try {
      socket.write(
        "GET /demo1/ws HTTP/1.1\r\nHost: localhost\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n",
      );
      await once(socket, "close");
      const response = await fetch(`http://127.0.0.1:${proxy.port}/demo1/api`);
      assert.equal(response.status, 502);
      await response.text();
    } finally {
      socket.destroy();
      await proxy.close();
    }
  });

  it("closes active WebSocket connections and supports repeated shutdown", async () => {
    const upstream = createServer();
    upstream.on("upgrade", (_request, socket) => {
      socket.on("end", () => socket.end());
      socket.write(
        "HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n",
      );
    });
    const appPort = await listen(upstream);
    const proxy = await startPathProxy(appPort, "/demo1");
    const socket = connect(proxy.port, "127.0.0.1");
    try {
      socket.write(
        "GET /demo1/ws HTTP/1.1\r\nHost: localhost\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n",
      );
      const [handshake] = await once(socket, "data");
      assert.match(String(handshake), /101 Switching Protocols/);
      const closed = once(socket, "close");
      await Promise.all([proxy.close(), proxy.close(), closed]);
    } finally {
      socket.destroy();
      await proxy.close();
      await new Promise<void>((resolve) => upstream.close(() => resolve()));
    }
  });
});
