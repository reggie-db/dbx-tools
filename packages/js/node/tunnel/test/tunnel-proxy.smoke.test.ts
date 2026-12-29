import assert from "node:assert/strict";
import { createServer, request, type IncomingMessage, type IncomingHttpHeaders } from "node:http";
import { connect } from "node:net";
import { describe, it } from "node:test";
import { AUTH_GATE_SERVER_TIMING_NAME } from "@dbx-tools/shared-auth";
import getPort from "get-port";

import { gateApi } from "../src/auth.ts";
import { startPathProxy } from "../src/path-proxy.ts";
import { startProxy, type ProxyOptions } from "../src/standalone/gate-proxy.ts";

async function observedHeaders(
  options: Pick<ProxyOptions, "rewriteUpstreamHost" | "publicDomain"> = {},
  incomingHeaders: IncomingHttpHeaders = {},
  websocket = false,
): Promise<IncomingHttpHeaders> {
  let resolveHeaders: (headers: IncomingHttpHeaders) => void;
  const headers = new Promise<IncomingHttpHeaders>((resolve) => {
    resolveHeaders = resolve;
  });
  const upstream = createServer((incoming, response) => {
    resolveHeaders(incoming.headers);
    response.end("ok");
  });
  upstream.on("upgrade", (incoming, socket) => {
    resolveHeaders(incoming.headers);
    socket.end(
      "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n",
    );
  });
  await new Promise<void>((resolve) => upstream.listen(0, "127.0.0.1", resolve));
  const address = upstream.address();
  if (!address || typeof address === "string") throw new Error("Upstream did not bind");
  const publicPort = await getPort({ host: "127.0.0.1" });
  const stopProxy = await startProxy({
    publicPort,
    appPort: address.port,
    bindHosts: ["127.0.0.1"],
    ...options,
  });
  try {
    await new Promise<void>((resolve, reject) => {
      const outgoing = request(
        {
          host: "127.0.0.1",
          port: publicPort,
          path: "/",
          headers: {
            host: "demo.apps.dbx.tools",
            origin: "https://demo.apps.dbx.tools",
            ...(websocket ? { upgrade: "websocket", connection: "Upgrade" } : {}),
            ...incomingHeaders,
          },
        },
        (response) => {
          response.resume();
          response.on("end", resolve);
        },
      );
      outgoing.on("upgrade", (_response, socket) => {
        socket.destroy();
        resolve();
      });
      outgoing.on("error", reject);
      outgoing.end();
    });
    return await headers;
  } finally {
    await stopProxy();
    await new Promise<void>((resolve) => upstream.close(() => resolve()));
  }
}

describe("tunnel proxy", () => {
  it("preserves Azure FRP path stripping and rewrites the final upstream Host", async () => {
    const upstream = createServer((incoming, response) => {
      response.setHeader("content-type", "application/json");
      response.end(
        JSON.stringify({
          path: incoming.url,
          host: incoming.headers.host,
          forwardedHost: incoming.headers["x-forwarded-host"],
          forwardedProto: incoming.headers["x-forwarded-proto"],
          forwardedPort: incoming.headers["x-forwarded-port"],
        }),
      );
    });
    await new Promise<void>((resolve) => upstream.listen(0, "127.0.0.1", resolve));
    const address = upstream.address();
    assert.ok(address && typeof address !== "string");
    const publicPort = await getPort({ host: "127.0.0.1" });
    const stop = await startProxy({
      publicPort,
      appPort: address.port,
      publicDomain: "azure.example.com",
      rewriteUpstreamHost: true,
      bindHosts: ["127.0.0.1"],
    });
    const pathProxy = await startPathProxy(publicPort, "/preview");
    try {
      const result = await new Promise<string>((resolve, reject) => {
        const outgoing = request(
          {
            host: "127.0.0.1",
            port: pathProxy.port,
            path: "/preview/api/data?q=one",
            headers: { host: "azure.example.com" },
          },
          (response) => {
            let body = "";
            response.setEncoding("utf8");
            response.on("data", (chunk) => (body += chunk));
            response.once("end", () => resolve(body));
          },
        );
        outgoing.once("error", reject);
        outgoing.end();
      });
      assert.deepEqual(JSON.parse(result), {
        path: "/api/data?q=one",
        host: `127.0.0.1:${address.port}`,
        forwardedHost: "azure.example.com",
        forwardedProto: "https",
        forwardedPort: "443",
      });
    } finally {
      await stop();
      await pathProxy.close();
      await new Promise<void>((resolve) => upstream.close(() => resolve()));
    }
  });

  it("keeps listening while its upstream is offline, starts, and restarts", async () => {
    const appPort = await getPort({ host: "127.0.0.1" });
    const publicPort = await getPort({ host: "127.0.0.1" });
    const stop = await startProxy({ publicPort, appPort, bindHosts: ["127.0.0.1"] });
    const url = `http://127.0.0.1:${publicPort}`;
    const upstream = createServer((_incoming, response) => response.end("online"));
    try {
      const offline = await fetch(url);
      assert.equal(offline.status, 502);
      await offline.text();
      await new Promise<void>((resolve) => upstream.listen(appPort, "127.0.0.1", resolve));
      assert.equal(await (await fetch(url)).text(), "online");
      const closed = new Promise<void>((resolve) => upstream.close(() => resolve()));
      upstream.closeAllConnections();
      await closed;
      const restarting = await fetch(url);
      assert.equal(restarting.status, 502);
      await restarting.text();
      await new Promise<void>((resolve) => upstream.listen(appPort, "127.0.0.1", resolve));
      assert.equal(await (await fetch(url)).text(), "online");
    } finally {
      await stop();
      await new Promise<void>((resolve) => upstream.close(() => resolve()));
    }
  });

  it("advertises Server-Timing only when a standalone auth gate is configured", async () => {
    const upstream = createServer((incoming, response) => {
      if (incoming.url === "/error") {
        response.writeHead(503);
        response.end("unavailable");
        return;
      }
      response.writeHead(200, { "server-timing": ["app;dur=1", "db;dur=2"] });
      response.end("ok");
    });
    await new Promise<void>((resolve) => upstream.listen(0, "127.0.0.1", resolve));
    const address = upstream.address();
    assert.ok(address && typeof address !== "string");
    const openPort = await getPort({ host: "127.0.0.1" });
    const gatedPort = await getPort({ host: "127.0.0.1" });
    const stopOpen = await startProxy({
      publicPort: openPort,
      appPort: address.port,
      bindHosts: ["127.0.0.1"],
    });
    const stopGated = await startProxy({
      publicPort: gatedPort,
      appPort: address.port,
      bindHosts: ["127.0.0.1"],
      gate: {
        ...gateApi(new Map()),
        session: async () => "user@example.com",
      },
    });
    try {
      const openResponse = await fetch(`http://127.0.0.1:${openPort}/`);
      assert.equal(openResponse.headers.get("server-timing"), "app;dur=1, db;dur=2");
      await openResponse.text();

      const gatedResponse = await fetch(`http://127.0.0.1:${gatedPort}/`);
      assert.equal(
        gatedResponse.headers.get("server-timing"),
        `app;dur=1, db;dur=2, ${AUTH_GATE_SERVER_TIMING_NAME}`,
      );
      assert.equal(await gatedResponse.text(), "ok");

      const failed = await fetch(`http://127.0.0.1:${gatedPort}/error`);
      assert.equal(failed.status, 503);
      assert.equal(failed.headers.get("server-timing"), AUTH_GATE_SERVER_TIMING_NAME);
      assert.equal(await failed.text(), "unavailable");
    } finally {
      await stopOpen();
      await stopGated();
      await new Promise<void>((resolve) => upstream.close(() => resolve()));
    }
  });

  it("closes active streaming connections and permits repeated shutdown", async () => {
    const upstream = createServer((_incoming, response) => {
      response.writeHead(200, { "content-type": "text/event-stream" });
      response.write("data: ready\n\n");
    });
    await new Promise<void>((resolve) => upstream.listen(0, "127.0.0.1", resolve));
    const address = upstream.address();
    assert.ok(address && typeof address !== "string");
    const publicPort = await getPort({ host: "127.0.0.1" });
    const stop = await startProxy({
      publicPort,
      appPort: address.port,
      bindHosts: ["127.0.0.1"],
      gate: { ...gateApi(new Map()), session: async () => "user@example.com" },
    });
    const outgoing = request(`http://127.0.0.1:${publicPort}`);
    outgoing.on("error", () => undefined);
    try {
      const incoming = await new Promise<IncomingMessage>((resolve) => {
        outgoing.once("response", resolve);
        outgoing.end();
      });
      incoming.on("error", () => undefined);
      assert.equal(incoming.headers["server-timing"], AUTH_GATE_SERVER_TIMING_NAME);
      const closed = new Promise<void>((resolve) => incoming.once("close", resolve));
      incoming.resume();
      await Promise.all([stop(), stop()]);
      await closed;
    } finally {
      outgoing.destroy();
      await stop();
      const closed = new Promise<void>((resolve) => upstream.close(() => resolve()));
      upstream.closeAllConnections();
      await closed;
    }
  });

  it("rewrites WebSocket hosts and closes upgraded sockets during shutdown", async () => {
    let observeUpgrade!: (request: IncomingMessage) => void;
    const upgraded = new Promise<IncomingMessage>((resolve) => {
      observeUpgrade = resolve;
    });
    const upstream = createServer();
    upstream.on("upgrade", (incoming, socket) => {
      socket.write(
        "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n",
      );
      socket.on("end", () => socket.end());
      observeUpgrade(incoming);
    });
    await new Promise<void>((resolve) => upstream.listen(0, "127.0.0.1", resolve));
    const address = upstream.address();
    assert.ok(address && typeof address !== "string");
    const publicPort = await getPort({ host: "127.0.0.1" });
    const stop = await startProxy({
      publicPort,
      appPort: address.port,
      bindHosts: ["127.0.0.1"],
      rewriteUpstreamHost: true,
    });
    const socket = connect(publicPort, "127.0.0.1");
    socket.on("error", () => undefined);
    socket.resume();
    try {
      socket.write(
        "GET /ws HTTP/1.1\r\nHost: demo.apps.dbx.tools\r\nOrigin: https://demo.apps.dbx.tools\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n",
      );
      const incoming = await upgraded;
      assert.equal(incoming.headers.host, `127.0.0.1:${address.port}`);
      assert.equal(incoming.headers.origin, `http://127.0.0.1:${address.port}`);
      assert.equal(incoming.headers["x-forwarded-host"], "demo.apps.dbx.tools");
      const closed = new Promise<void>((resolve) => socket.once("close", resolve));
      await stop();
      await closed;
    } finally {
      socket.destroy();
      await stop();
      await new Promise<void>((resolve) => upstream.close(() => resolve()));
    }
  });

  it("releases listeners after a partial bind failure", async () => {
    const publicPort = await getPort({ host: "127.0.0.1" });
    await assert.rejects(
      startProxy({ publicPort, appPort: 1, bindHosts: ["127.0.0.1", "127.0.0.1"] }),
      { code: "EADDRINUSE" },
    );
    const stop = await startProxy({ publicPort, appPort: 1, bindHosts: ["127.0.0.1"] });
    await stop();
  });

  it("rewrites the upstream Host when enabled while preserving public forwarded metadata", async () => {
    const headers = await observedHeaders({ rewriteUpstreamHost: true });
    assert.match(headers.host ?? "", /^127\.0\.0\.1:\d+$/);
    assert.match(headers.origin ?? "", /^http:\/\/127\.0\.0\.1:\d+$/);
    assert.equal(headers["x-forwarded-host"], "demo.apps.dbx.tools");
  });

  it("preserves foreign origins while rewriting same-origin tunnel requests", async () => {
    const headers = await observedHeaders(
      { rewriteUpstreamHost: true },
      { origin: "https://external.example.com" },
    );
    assert.equal(headers.origin, "https://external.example.com");
  });

  for (const websocket of [false, true]) {
    it(`preserves Host and Origin by default or when rewriting is explicitly disabled (${websocket ? "WebSocket" : "HTTP"})`, async () => {
      for (const options of [{}, { rewriteUpstreamHost: false }]) {
        const headers = await observedHeaders(options, {}, websocket);
        assert.equal(headers.host, "demo.apps.dbx.tools");
        assert.equal(headers.origin, "https://demo.apps.dbx.tools");
        assert.equal(headers["x-forwarded-host"], "demo.apps.dbx.tools");
      }
    });

    it(`forwards the trusted HTTPS origin after stripping spoofed metadata (${websocket ? "WebSocket" : "HTTP"})`, async () => {
      const headers = await observedHeaders(
        { publicDomain: "demo.apps.dbx.tools" },
        {
          "x-forwarded-host": "attacker.example",
          "x-forwarded-proto": "http,attacker",
          "x-forwarded-port": "1234",
          "x-forwarded-for": "203.0.113.99",
        },
        websocket,
      );
      assert.equal(headers.host, "demo.apps.dbx.tools");
      assert.equal(headers.origin, "https://demo.apps.dbx.tools");
      assert.equal(headers["x-forwarded-host"], headers.host);
      assert.equal(headers["x-forwarded-proto"], "https");
      assert.equal(headers["x-forwarded-port"], "443");
      assert.equal(headers["x-forwarded-for"], "127.0.0.1");
    });

    it(`supports opt-in loopback Host rewriting while forwarding public HTTPS metadata (${websocket ? "WebSocket" : "HTTP"})`, async () => {
      const headers = await observedHeaders(
        { publicDomain: "demo.apps.dbx.tools", rewriteUpstreamHost: true },
        {},
        websocket,
      );
      assert.match(headers.host ?? "", /^127\.0\.0\.1:\d+$/);
      assert.match(headers.origin ?? "", /^http:\/\/127\.0\.0\.1:\d+$/);
      assert.equal(headers["x-forwarded-host"], "demo.apps.dbx.tools");
      assert.equal(headers["x-forwarded-proto"], "https");
      assert.equal(headers["x-forwarded-port"], "443");
    });

    it(`selects only configured origins and preserves explicit schemes and ports (${websocket ? "WebSocket" : "HTTP"})`, async () => {
      const publicDomain = [
        "demo.apps.dbx.tools",
        "http://preview.example.com:8080",
        "https://secure.example.com:8443",
      ];
      for (const origin of publicDomain.slice(1)) {
        const expected = new URL(origin);
        const headers = await observedHeaders(
          { publicDomain },
          {
            host: expected.host.toUpperCase(),
            origin,
            "x-forwarded-proto": "attacker",
          },
          websocket,
        );
        assert.equal(headers.host, expected.host);
        assert.equal(headers.origin, origin);
        assert.equal(headers["x-forwarded-host"], expected.host);
        assert.equal(headers["x-forwarded-proto"], expected.protocol.slice(0, -1));
        assert.equal(headers["x-forwarded-port"], expected.port);
      }
      const spoofed = await observedHeaders(
        { publicDomain },
        { host: "attacker.example", "x-forwarded-proto": "attacker" },
        websocket,
      );
      assert.equal(spoofed.host, publicDomain[0]);
      assert.equal(spoofed["x-forwarded-host"], publicDomain[0]);
      assert.equal(spoofed["x-forwarded-proto"], "https");
      assert.equal(spoofed["x-forwarded-port"], "443");
    });
  }

  it("does not infer public HTTPS from caller metadata when no public route is known", async () => {
    const headers = await observedHeaders(
      {},
      {
        "x-forwarded-host": "attacker.example",
        "x-forwarded-proto": "https",
        "x-forwarded-port": "443",
        "x-forwarded-for": "203.0.113.99",
      },
    );
    assert.equal(headers["x-forwarded-host"], "demo.apps.dbx.tools");
    assert.equal(headers["x-forwarded-proto"], "http");
    assert.equal(headers["x-forwarded-port"], "80");
    assert.equal(headers["x-forwarded-for"], "127.0.0.1");
  });
});
