/**
 * Standalone auth-proxy server.
 *
 * HTTP requests run through the same handler that {@link createDatabricksFetchHandler}
 * returns. WebSocket upgrades are relayed by `http-proxy-3` with headers that
 * come from the same credential policy, so both paths treat a request alike.
 *
 * @module
 */

import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo, Socket } from "node:net";
import { log, toError } from "@dbx-tools/shared-core";
import { getRequest, setResponse } from "better-call/node";
import ProxyModule from "http-proxy-3";

import { decide } from "../decide.ts";
import { credentialedHeaders, upstreamRequestHeaders } from "../forward.ts";
import { createDatabricksFetchHandler } from "../handler.ts";
import { listenerAccess } from "../listener.ts";
import type { DatabricksFetchOptions } from "../options.ts";
import {
  type DatabricksFetchDependencies,
  type DatabricksFetchRuntime,
  createDatabricksFetchRuntime,
} from "../runtime.ts";

const logger = log.logger("auth:server");
const UPGRADE_HEADERS = ["connection", "upgrade"];

/** A running auth-proxy server. */
export interface AuthProxyServer {
  /** Base URL clients use, such as `http://127.0.0.1:8787`. */
  readonly url: string;
  /** The underlying Node server. */
  readonly server: Server;
  /** Stop accepting connections and close the proxy. */
  close(): Promise<void>;
}

/** Start listening with the configured routes and credentials. */
export async function startAuthProxyServer(
  options: DatabricksFetchOptions | DatabricksFetchRuntime = {},
  dependencies: DatabricksFetchDependencies = {},
): Promise<AuthProxyServer> {
  const runtime = createDatabricksFetchRuntime(options, dependencies);
  const { listen } = runtime.options;
  if (listen.scheme !== "tcp") {
    throw new Error("The auth proxy listens on TCP addresses only.");
  }
  const handler = createDatabricksFetchHandler(runtime);
  const admitted = listenerAccess({
    allowLoopback: runtime.options.allowLoopback,
    bearerToken: runtime.options.bearerToken,
  });
  const proxy = ProxyModule.createProxyServer({ ws: true, xfwd: false });
  proxy.on("error", (error, _request, target) => {
    logger.warn("auth-proxy WebSocket relay failed", { error: toError(error) });
    if ("destroy" in target) target.destroy();
  });

  const server = createServer((request, response) => {
    const controller = new AbortController();
    response.on("close", () => {
      if (!response.writableFinished) controller.abort();
    });
    void (async () => {
      try {
        const inbound = getRequest({
          request,
          base: `http://${request.headers.host ?? "localhost"}`,
        });
        const web = new Request(inbound, { signal: controller.signal });
        await setResponse(
          response,
          await handler(web, { remoteAddress: request.socket.remoteAddress }),
        );
      } catch (error) {
        if (controller.signal.aborted) return;
        logger.warn("auth-proxy request failed", { error: toError(error) });
        if (!response.headersSent) response.writeHead(502, { "content-type": "text/plain" });
        response.end("Auth-proxy request failed.\n");
      }
    })();
  });

  // closeAllConnections() skips upgraded sockets, so close() destroys them itself.
  const upgraded = new Set<Socket>();
  server.on("upgrade", (request: IncomingMessage, socket: Socket, head: Buffer) => {
    upgraded.add(socket);
    socket.once("close", () => upgraded.delete(socket));
    // Node removes its own error listener on upgrade, before credentials are resolved.
    socket.on("error", (error) => logger.debug("upgrade socket failed", { error }));
    void (async () => {
      try {
        if (
          !admitted({
            remoteAddress: request.socket.remoteAddress,
            authorization: request.headers.authorization,
          })
        ) {
          return reject(socket, 401, "Unauthorized");
        }
        const inboundUrl = new URL(
          request.url ?? "/",
          `http://${request.headers.host ?? "localhost"}`,
        );
        const decision = decide(inboundUrl, runtime.decide);
        if (decision.action === "reject") return reject(socket, decision.status, decision.reason);
        const inbound = nodeHeaders(request);
        if (runtime.options.bearerToken) inbound.delete("authorization");
        const headers = decision.credentialed
          ? await credentialedHeaders(decision, inbound, runtime.forward)
          : stripped(inbound, decision.strip);
        for (const name of UPGRADE_HEADERS) {
          const value = inbound.get(name);
          if (value) headers.set(name, value);
        }
        logger.debug("relaying WebSocket upgrade", {
          target: `${decision.target.origin}${decision.target.pathname}`,
          credentialed: decision.credentialed,
          headers: [...headers.keys()],
        });
        request.headers = Object.fromEntries(headers.entries());
        request.url = `${decision.target.pathname}${decision.target.search}`;
        proxy.ws(request, socket, head, {
          target: decision.target.origin,
          changeOrigin: true,
          secure: true,
        });
      } catch (error) {
        logger.warn("auth-proxy upgrade failed", { error: toError(error) });
        reject(socket, 502, "Bad Gateway");
      }
    })();
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(listen.port, listen.host, () => {
      server.off("error", reject);
      resolve();
    });
  });
  const address = server.address() as AddressInfo;
  const host = address.family === "IPv6" ? `[${address.address}]` : address.address;
  return {
    url: `http://${host}:${address.port}`,
    server,
    close: () =>
      new Promise<void>((resolve) => {
        proxy.close();
        server.closeAllConnections();
        for (const socket of upgraded) socket.destroy();
        server.close(() => resolve());
      }),
  };
}

function nodeHeaders(request: IncomingMessage): Headers {
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (Array.isArray(value)) for (const item of value) headers.append(name, item);
    else if (value !== undefined) headers.set(name, value);
  }
  return headers;
}

function stripped(inbound: Headers, strip: readonly string[]): Headers {
  const headers = upstreamRequestHeaders(inbound);
  for (const name of strip) headers.delete(name);
  return headers;
}

function reject(socket: Socket, status: number, reason: string): void {
  const message = reason.replace(/[\r\n]+/g, " ");
  socket.end(`HTTP/1.1 ${status} ${message}\r\nconnection: close\r\ncontent-length: 0\r\n\r\n`);
}
