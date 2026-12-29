import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import ProxyModule from "http-proxy-3";

import { proxyLifecycle } from "./_proxy-lifecycle.ts";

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
  proxy.on("error", (_error, _request, response) => {
    if ("writeHead" in response) {
      if (!response.headersSent) response.writeHead(502);
      response.end("upstream unavailable");
    } else {
      response.destroy();
    }
  });
  const lifecycle = proxyLifecycle(proxy);
  const server = createServer((request, response) => {
    if (path !== "/" && request.url === path) {
      response.writeHead(308, { Location: `${path}/` });
      response.end();
      return;
    }
    stripPathPrefix(request, path);
    proxy.web(request, response);
  });
  server.on("upgrade", (request, socket, head) => {
    stripPathPrefix(request, path);
    proxy.ws(request, socket, head);
  });
  try {
    await lifecycle.listen(server, 0, "127.0.0.1");
  } catch (error) {
    await lifecycle.stop();
    throw error;
  }
  const address = server.address() as AddressInfo;
  return {
    port: address.port,
    close: () => lifecycle.stop(),
  };
}
