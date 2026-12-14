/**
 * Node HTTP adapters shared by AppKit route packages.
 *
 * @module
 */

import type { IncomingHttpHeaders } from "node:http";
import { requestAccessToken, requestUserId } from "./identity.ts";

const FORWARDED_HOST_HEADER = "x-forwarded-host";

function firstHeaderValue(value: string | string[] | undefined): string | undefined {
  const first = (Array.isArray(value) ? value[0] : value)?.split(",", 1)[0]?.trim();
  return first || undefined;
}

function normalizedAuthority(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(`http://${value}`);
    if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
      return undefined;
    }
    return url.host.toLowerCase();
  } catch {
    return undefined;
  }
}

/** Convert Node request headers to the WHATWG Headers surface. */
export function requestHeaders(request: { readonly headers: IncomingHttpHeaders }): Headers {
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (Array.isArray(value)) {
      for (const item of value) headers.append(name, item);
    } else if (value !== undefined) {
      headers.set(name, value);
    }
  }
  return headers;
}

/**
 * Resolve the effective request authority for an origin check.
 *
 * Databricks Apps ingress owns the complete OBO identity pair and
 * `x-forwarded-host`, so forwarded authority is trusted only when both
 * `x-forwarded-access-token` and `x-forwarded-user` are present. Tunnel ingress
 * strips caller-supplied forwarding metadata and rewrites `Host`, so it uses the
 * direct authority fallback. Incomplete or unauthenticated forwarding metadata
 * never overrides `Host`.
 */
export function requestAuthority(request: {
  readonly headers: IncomingHttpHeaders;
}): string | undefined {
  const headers = request.headers;
  const identityRequest = {
    header: (name: string) => firstHeaderValue(headers[name]),
  };
  const hasForwardedIdentity =
    requestAccessToken(identityRequest) !== undefined &&
    requestUserId(identityRequest) !== undefined;
  const forwarded = hasForwardedIdentity
    ? firstHeaderValue(headers[FORWARDED_HOST_HEADER])
    : undefined;
  return normalizedAuthority(forwarded ?? firstHeaderValue(headers.host));
}
