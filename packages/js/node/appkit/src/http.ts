/**
 * Node HTTP adapters shared by AppKit route packages.
 *
 * @module
 */

import type { IncomingHttpHeaders } from "node:http";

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
