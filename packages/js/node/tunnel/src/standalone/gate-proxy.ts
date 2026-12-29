/**
 * The reverse proxy that makes the wrapper path possible.
 *
 * The wrapper claims the PUBLIC port and the wrapped app runs as a child process
 * on a private loopback port, so - unlike the in-process plugin - there is no
 * middleware chain to insert the gate into. This proxy is that insertion point: it
 * answers the login routes itself, applies the gate to everything else, and
 * forwards what survives to the child.
 *
 * The gating DECISION is not reimplemented here. `gate.gateRequest` makes it - the same function the Express middleware calls -
 * and this module only differs in how the outcome is written: a proxied request
 * instead of `next()`, a `writeHead` instead of `res.json`. That is deliberate:
 * two independent implementations of "which requests are gated and which headers
 * are stripped" is the one way this package could become a security bug.
 *
 * @module
 */

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { Socket } from "node:net";
import { AUTH_GATE_SERVER_TIMING_NAME, isAuthPath } from "@dbx-tools/shared-auth";
import { log, toError } from "@dbx-tools/shared-core";
import ProxyModule, { type ServerOptions } from "http-proxy-3";

import { proxyLifecycle } from "../_proxy-lifecycle.ts";
import { type AuthGateApi, authOrigin } from "../auth.ts";
import {
  type GateAction,
  type GateOptions,
  gateRequest,
  loginReturnTo,
  requestReturnTo,
  sendWebResponse,
  unauthorizedBody,
  wantsHostedLogin,
  wantsLoginPage,
  webRequest,
} from "../gate.ts";
import { toHeaderPolicy } from "../headers.ts";
import { loginPageHtml } from "../login-page.ts";
import type { TunnelRoute } from "./route-store.ts";

const logger = log.logger("tunnel:proxy");

/** Listener, upstream application, and optional authentication settings for the wrapper proxy. */
export interface ProxyOptions
  extends
    Omit<GateOptions, "publicDomain" | "gate">,
    Partial<Pick<GateOptions, "gate">>,
    Pick<TunnelRoute, "appPort" | "rewriteUpstreamHost"> {
  /** The port this proxy listens on - the port portr and the platform route to. */
  publicPort: number;
  /** Trusted public domains/origins for forwarded metadata, not for bypassing this listener's gate. */
  publicDomain?: GateOptions["publicDomain"];
  /**
   * Addresses to listen on. Defaults to a single `0.0.0.0` (every interface),
   * the portr/platform case. Pass specific interface IPs to expose the gate on
   * only those - e.g. an overlay/LAN address while loopback reaches the upstream
   * directly and ungated.
   */
  bindHosts?: readonly string[];
}

function sendJson(
  response: ServerResponse,
  status: number,
  body: unknown,
  setCookie?: string,
): void {
  response.writeHead(status, {
    "content-type": "application/json",
    ...(setCookie ? { "set-cookie": setCookie } : {}),
  });
  response.end(JSON.stringify(body));
}

/**
 * Hand every Better Auth and compatibility route to the shared gate runtime.
 */
async function handleAuthRoute(
  request: IncomingMessage,
  response: ServerResponse,
  path: string,
  gate: AuthGateApi,
  brandName: string,
  passkeyNamePrefix?: string,
): Promise<boolean> {
  if (!isAuthPath(path)) return false;
  if (wantsHostedLogin(request)) {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(
      loginPageHtml({
        brandName,
        passkeyNamePrefix,
        returnTo: loginReturnTo(request),
      }),
    );
    return true;
  }
  const result = await gate.handler(webRequest(request));
  await sendWebResponse(response, result);
  return true;
}

/**
 * Start the proxy and resolve once it is listening.
 *
 * `publicDomain` is intentionally NOT passed to `gateRequest`: on this path every
 * request arrived on the public port, so it IS tunnel traffic by construction -
 * whereas the in-process gate shares a port with the platform front door and has
 * to tell them apart by `Host`. Passing the request's own host keeps the shared
 * decision function's contract satisfied without weakening it.
 */
export async function startProxy(options: ProxyOptions): Promise<() => Promise<void>> {
  const upstreamOrigin = `http://127.0.0.1:${options.appPort}`;
  const rewriteUpstreamHost = options.rewriteUpstreamHost === true;
  const publicDomains =
    typeof options.publicDomain === "string"
      ? [options.publicDomain]
      : (options.publicDomain ?? []);
  const publicOrigins = publicDomains.map((domain) => new URL(authOrigin(domain)));
  const proxy = ProxyModule.createProxyServer({
    target: upstreamOrigin,
    changeOrigin: rewriteUpstreamHost,
    ws: true,
    xfwd: true,
  });
  const headerPolicy = toHeaderPolicy(options.forwardHeaders);
  const gate = options.gate;
  const lifecycle = proxyLifecycle(proxy);
  const forwardingOptions = (request: IncomingMessage): ServerOptions => {
    // Keep rate limiting and authentication ahead of this boundary. Never let
    // client-supplied transport metadata survive, including in insecure mode.
    for (const name of [
      "x-forwarded-host",
      "x-forwarded-proto",
      "x-forwarded-port",
      "x-forwarded-for",
    ]) {
      delete request.headers[name];
    }
    const publicOrigin =
      publicOrigins.find((origin) => origin.host === request.headers.host?.toLowerCase()) ??
      publicOrigins[0];
    return {
      // Native per-request headers override xfwd's local-socket scheme/port.
      // With no known public origin, xfwd keeps reporting the local connection.
      headers: {
        "x-forwarded-host": publicOrigin?.host ?? request.headers.host ?? "",
        ...(publicOrigin
          ? {
              "x-forwarded-proto": publicOrigin.protocol.slice(0, -1),
              "x-forwarded-port":
                publicOrigin.port || (publicOrigin.protocol === "https:" ? "443" : "80"),
              ...(!rewriteUpstreamHost ? { host: publicOrigin.host } : {}),
            }
          : {}),
      },
    };
  };
  const rewriteSameOrigin = (
    outgoing: { setHeader(name: string, value: string): void },
    request: IncomingMessage,
  ): void => {
    if (!rewriteUpstreamHost) return;
    const origin = request.headers.origin;
    const host = request.headers.host;
    if (!origin || !host) return;
    try {
      if (new URL(origin).host.toLowerCase() === host.toLowerCase()) {
        outgoing.setHeader("origin", upstreamOrigin);
      }
    } catch {
      return;
    }
  };
  proxy.on("proxyReq", rewriteSameOrigin);
  proxy.on("proxyReqWs", rewriteSameOrigin);
  if (gate) {
    proxy.on("proxyRes", (proxyRes) => {
      const existing = proxyRes.headers["server-timing"];
      proxyRes.headers["server-timing"] = existing
        ? `${Array.isArray(existing) ? existing.join(", ") : existing}, ${AUTH_GATE_SERVER_TIMING_NAME}`
        : AUTH_GATE_SERVER_TIMING_NAME;
    });
  }
  proxy.on("error", (error, _request, response) => {
    logger.debug("upstream unavailable", { error: toError(error) });
    if ("writeHead" in response) {
      if (!response.headersSent) sendJson(response, 502, { error: "upstream unavailable" });
      else response.end();
    } else {
      response.destroy();
    }
  });

  const decide = (request: IncomingMessage): Promise<GateAction> =>
    gate
      ? gateRequest(request, {
          gate,
          publicDomain: (request.headers.host ?? "").split(":")[0] || "localhost",
          headerPolicy,
          gatePaths: options.gatePaths,
        })
      : Promise.resolve<GateAction>("pass");

  const onRequest = (request: IncomingMessage, response: ServerResponse): void => {
    void (async () => {
      const path = (request.url ?? "/").split("?")[0] ?? "/";
      const brandName = options.brandName ?? "this app";
      const passkeyNamePrefix = options.passkeyNamePrefix;
      if (
        gate &&
        (await handleAuthRoute(request, response, path, gate, brandName, passkeyNamePrefix))
      ) {
        return;
      }
      if ((await decide(request)) === "deny") {
        // A denied browser navigation gets the hosted login page; anything else
        // (an XHR, a /ws upgrade probe, a non-HTML fetch) gets the 401 JSON.
        if (gate && wantsLoginPage(request)) {
          const html = loginPageHtml({
            brandName,
            passkeyNamePrefix,
            returnTo: requestReturnTo(request),
          });
          response.writeHead(401, { "content-type": "text/html; charset=utf-8" });
          response.end(html);
        } else {
          sendJson(response, 401, unauthorizedBody(request));
        }
        return;
      }
      proxy.web(request, response, forwardingOptions(request));
    })().catch((error: unknown) => {
      logger.error("proxy request failed", { error: toError(error) });
      if (!response.headersSent) sendJson(response, 502, { error: "bad gateway" });
      else response.end();
    });
  };

  // A websocket upgrade cannot be answered with a 401 body, so a denied one is
  // destroyed - the client sees the handshake fail, which is what a browser's
  // WebSocket error handler expects.
  const onUpgrade = (request: IncomingMessage, socket: Socket, head: Buffer): void => {
    socket.destroySoon ??= () => socket.end();
    // Node removes its own error listener on upgrade; a reset during the gate decision would
    // otherwise be uncaught.
    socket.on("error", (error) => logger.debug("upgrade socket failed", { error }));
    const path = (request.url ?? "/").split("?", 1)[0] ?? "/";
    if (isAuthPath(path)) {
      socket.destroy();
      return;
    }
    void decide(request)
      .then((action) => {
        if (action === "deny") socket.destroy();
        else proxy.ws(request, socket, head, forwardingOptions(request));
      })
      .catch(() => socket.destroy());
  };

  // One net.Server binds one address, so listen each host on its own server that
  // shares the same handlers. Binding specific interface IPs (rather than the
  // default 0.0.0.0) is what lets the gate front an overlay/LAN address while
  // loopback reaches the upstream ungated.
  const hosts = options.bindHosts?.length ? options.bindHosts : ["0.0.0.0"];
  try {
    for (const host of hosts) {
      const server = createServer(onRequest);
      server.on("upgrade", onUpgrade);
      await lifecycle.listen(server, options.publicPort, host);
      logger.info("proxy listening", {
        host,
        publicPort: options.publicPort,
        appPort: options.appPort,
      });
    }
  } catch (error) {
    await lifecycle.stop();
    throw error;
  }
  return () => lifecycle.stop();
}
