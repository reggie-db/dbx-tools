import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo, Socket } from "node:net";
import ProxyModule from "http-proxy-3";

function stripPathPrefix(request: IncomingMessage, prefix: string): void {
  if (prefix === "/") return;
  const url = request.url ?? "/";
  if (url === prefix) {
    request.url = "/";
  } else if (url.startsWith(`${prefix}/`) || url.startsWith(`${prefix}?`)) {
    request.url = url.slice(prefix.length) || "/";
  }
}

/** Start a loopback proxy that mounts an application beneath one path. */
export async function startPathProxy(
  appPort: number,
  path: string,
): Promise<{ port: number; close: () => Promise<void> }> {
  const proxy = ProxyModule.createProxyServer({
    target: `http://127.0.0.1:${appPort}`,
    ws: true,
    xfwd: true,
  });
  const sockets = new Set<Socket>();
  let stopping: Promise<void> | undefined;
  proxy.on("error", (_error, _request, response) => {
    if ("writeHead" in response) {
      if (!response.headersSent) response.writeHead(502);
      response.end("upstream unavailable");
    } else {
      response.destroy();
    }
  });
  proxy.on("open", (socket) => {
    if (stopping) {
      socket.destroy();
      return;
    }
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
  });
  const server = createServer((request, response) => {
    if (path !== "/" && request.url === path) {
      response.writeHead(308, { Location: `${path}/` });
      response.end();
      return;
    }
    stripPathPrefix(request, path);
    proxy.web(request, response);
  });
  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
  });
  server.on("upgrade", (request, socket, head) => {
    stripPathPrefix(request, path);
    proxy.ws(request, socket, head);
  });
  const close = (): Promise<void> => {
    stopping ??= (async () => {
      const closed = new Promise<void>((resolve) => server.close(() => resolve()));
      for (const socket of sockets) socket.destroy();
      await closed;
      proxy.close();
    })();
    return stopping;
  };
  try {
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => {
        server.off("error", reject);
        resolve();
      });
    });
  } catch (error) {
    await close();
    throw error;
  }
  const address = server.address() as AddressInfo;
  return {
    port: address.port,
    close,
  };
}
