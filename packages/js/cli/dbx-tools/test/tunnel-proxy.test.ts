import assert from "node:assert/strict";
import { createServer, request, type IncomingMessage, type IncomingHttpHeaders } from "node:http";
import { connect } from "node:net";
import { describe, it } from "node:test";
import { startPathProxy } from "@dbx-tools/tunnel";
import getPort from "get-port";

import { startProxy } from "../src/tunnel/proxy.ts";

type ObservedHeaders = Partial<Pick<IncomingHttpHeaders, "host" | "origin" | "x-forwarded-host">>;

async function observedHeaders(
  rewriteUpstreamHost?: boolean,
  origin = "https://demo.apps.dbx.tools",
): Promise<ObservedHeaders> {
  let resolveHeaders: (headers: ObservedHeaders) => void;
  const headers = new Promise<ObservedHeaders>((resolve) => {
    resolveHeaders = resolve;
  });
  const upstream = createServer((incoming, response) => {
    resolveHeaders(incoming.headers);
    response.end("ok");
  });
  await new Promise<void>((resolve) => upstream.listen(0, "127.0.0.1", resolve));
  const address = upstream.address();
  if (!address || typeof address === "string") throw new Error("Upstream did not bind");
  const publicPort = await getPort({ host: "127.0.0.1" });
  const stopProxy = await startProxy({
    publicPort,
    appPort: address.port,
    bindHosts: ["127.0.0.1"],
    rewriteUpstreamHost,
  });
  try {
    await new Promise<void>((resolve, reject) => {
      const outgoing = request(
        {
          host: "127.0.0.1",
          port: publicPort,
          path: "/",
          headers: { host: "demo.apps.dbx.tools", origin },
        },
        (response) => {
          response.resume();
          response.on("end", resolve);
        },
      );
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
        }),
      );
    });
    await new Promise<void>((resolve) => upstream.listen(0, "127.0.0.1", resolve));
    const address = upstream.address();
    assert.ok(address && typeof address !== "string");
    const publicPort = await getPort({ host: "127.0.0.1" });
    const stop = await startProxy({ publicPort, appPort: address.port, bindHosts: ["127.0.0.1"] });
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

  it("closes active streaming connections and permits repeated shutdown", async () => {
    const upstream = createServer((_incoming, response) => {
      response.writeHead(200, { "content-type": "text/event-stream" });
      response.write("data: ready\n\n");
    });
    await new Promise<void>((resolve) => upstream.listen(0, "127.0.0.1", resolve));
    const address = upstream.address();
    assert.ok(address && typeof address !== "string");
    const publicPort = await getPort({ host: "127.0.0.1" });
    const stop = await startProxy({ publicPort, appPort: address.port, bindHosts: ["127.0.0.1"] });
    const outgoing = request(`http://127.0.0.1:${publicPort}`);
    outgoing.on("error", () => undefined);
    try {
      const incoming = await new Promise<IncomingMessage>((resolve) => {
        outgoing.once("response", resolve);
        outgoing.end();
      });
      incoming.on("error", () => undefined);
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
    const stop = await startProxy({ publicPort, appPort: address.port, bindHosts: ["127.0.0.1"] });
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

  it("rewrites the upstream Host while preserving the public host as forwarded metadata", async () => {
    const headers = await observedHeaders();
    assert.match(headers.host ?? "", /^127\.0\.0\.1:\d+$/);
    assert.match(headers.origin ?? "", /^http:\/\/127\.0\.0\.1:\d+$/);
    assert.equal(headers["x-forwarded-host"], "demo.apps.dbx.tools");
  });

  it("preserves foreign origins while rewriting same-origin tunnel requests", async () => {
    const headers = await observedHeaders(undefined, "https://external.example.com");
    assert.equal(headers.origin, "https://external.example.com");
  });

  it("can preserve the public Host for upstreams that require it", async () => {
    const headers = await observedHeaders(false);
    assert.equal(headers.host, "demo.apps.dbx.tools");
    assert.equal(headers.origin, "https://demo.apps.dbx.tools");
    assert.equal(headers["x-forwarded-host"], "demo.apps.dbx.tools");
  });
});
