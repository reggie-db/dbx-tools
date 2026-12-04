/**
 * A web-standard request handler for the auth proxy.
 *
 * Mount it in `Bun.serve`, an AppKit route, or a test. The inbound request URL
 * must carry the Host the client used, because subdomain routing reads it.
 *
 * @module
 */

import { decide } from "./decide.ts";
import { clientResponse, forwardRequest } from "./forward.ts";
import { listenerAccess } from "./listener.ts";
import type { DatabricksFetchOptions } from "./options.ts";
import {
  type DatabricksFetchDependencies,
  type DatabricksFetchRuntime,
  createDatabricksFetchRuntime,
} from "./runtime.ts";

/** Facts about the connection a request arrived on. */
export interface ConnectionInfo {
  /** Socket peer address, used for the loopback allowance. */
  readonly remoteAddress?: string | undefined;
}

/** A request handler that forwards with Databricks credentials. */
export type DatabricksFetchHandler = (
  request: Request,
  connection?: ConnectionInfo,
) => Promise<Response>;

/** Create the auth-proxy request handler. */
export function createDatabricksFetchHandler(
  options: DatabricksFetchOptions | DatabricksFetchRuntime = {},
  dependencies: DatabricksFetchDependencies = {},
): DatabricksFetchHandler {
  const {
    options: resolved,
    decide: context,
    forward,
  } = createDatabricksFetchRuntime(options, dependencies);
  const admitted = listenerAccess({
    allowLoopback: resolved.allowLoopback,
    bearerToken: resolved.bearerToken,
  });
  return async (request, connection = {}) => {
    // An embedding host that passes no peer address owns access control unless a token is set.
    const checked = resolved.bearerToken !== undefined || connection.remoteAddress !== undefined;
    if (
      checked &&
      !admitted({
        remoteAddress: connection.remoteAddress,
        authorization: request.headers.get("authorization"),
      })
    ) {
      return new Response("Invalid or missing auth-proxy bearer token.\n", {
        status: 401,
        headers: { "www-authenticate": "Bearer", "content-type": "text/plain; charset=utf-8" },
      });
    }
    const decision = decide(new URL(request.url), context);
    if (decision.action === "reject") {
      return new Response(`${decision.reason}\n`, {
        status: decision.status,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }
    const headers = new Headers(request.headers);
    if (resolved.bearerToken) headers.delete("authorization");
    const hasBody = request.body !== null && request.method !== "GET" && request.method !== "HEAD";
    try {
      const upstream = await forwardRequest(
        decision,
        {
          method: request.method,
          headers,
          signal: request.signal,
          ...(hasBody ? { body: request.body, duplex: "half" } : {}),
        } as RequestInit,
        forward,
      );
      return clientResponse(upstream, decision, resolved.hosts);
    } catch (error) {
      if (request.signal.aborted) throw error;
      return new Response("Auth-proxy upstream request failed.\n", {
        status: 502,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }
  };
}
