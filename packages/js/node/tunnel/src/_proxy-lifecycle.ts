/**
 * Listen and shutdown handling shared by the loopback path proxy and the
 * standalone gate proxy.
 *
 * @module
 */

import type { Server } from "node:http";
import type { Socket } from "node:net";

/** The part of an `http-proxy-3` server this lifecycle needs. */
interface UpstreamProxy {
  on(event: "open", listener: (socket: Socket) => void): unknown;
  close(): void;
}

/**
 * Track the client and upstream sockets of `proxy` and every server passed to
 * `listen`, so `stop` can close them all once. Upstream sockets opened while
 * stopping are destroyed.
 */
export function proxyLifecycle(proxy: UpstreamProxy) {
  const sockets = new Set<Socket>();
  const servers: Server[] = [];
  let stopping: Promise<void> | undefined;
  const track = (socket: Socket): void => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
  };
  proxy.on("open", (socket) => {
    if (stopping) socket.destroy();
    else track(socket);
  });
  return {
    async listen(server: Server, port: number, host: string): Promise<void> {
      server.on("connection", track);
      servers.push(server);
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, host, () => {
          server.off("error", reject);
          resolve();
        });
      });
    },
    stop(): Promise<void> {
      stopping ??= (async () => {
        const closed = servers.map(
          (server) => new Promise<void>((resolve) => server.close(() => resolve())),
        );
        for (const socket of sockets) socket.destroy();
        await Promise.all(closed);
        proxy.close();
      })();
      return stopping;
    },
  };
}
