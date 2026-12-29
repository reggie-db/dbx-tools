import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { connect, type AddressInfo, type Socket } from "node:net";
import { it } from "node:test";

import { startAuthProxyServer } from "../src/server/proxy-server.ts";

it("closes while an upgraded WebSocket is still open", async () => {
  const upstreamSockets: Socket[] = [];
  const upstream = createServer();
  upstream.on("upgrade", (_request, socket: Socket) => {
    upstreamSockets.push(socket);
    socket.on("error", () => undefined);
    socket.write(
      "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n",
    );
  });
  upstream.listen(0, "127.0.0.1");
  await once(upstream, "listening");
  const proxy = await startAuthProxyServer({
    listen: "127.0.0.1:0",
    routes: [{ fallback: `http://127.0.0.1:${(upstream.address() as AddressInfo).port}` }],
  });
  const client = connect(Number(new URL(proxy.url).port), "127.0.0.1");
  client.on("error", () => undefined);
  try {
    client.write(
      "GET /ws HTTP/1.1\r\nHost: localhost\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n" +
        "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n",
    );
    const [data] = (await once(client, "data")) as [Buffer];
    assert.match(data.toString(), /^HTTP\/1\.1 101/);
    const disconnected = once(client, "close");
    await proxy.close();
    await disconnected;
  } finally {
    client.destroy();
    for (const socket of upstreamSockets) socket.destroy();
    upstream.close();
  }
});
