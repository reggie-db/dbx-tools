/**
 * Framework-agnostic readers for HTTP requests, shared across AppKit
 * plugins: header and cookie extraction. Works uniformly across
 * Express, Node `IncomingMessage`, WHATWG `Request` / `Response` /
 * `Headers`, Hono, and any object that exposes a `headers` field of one
 * of those shapes. Dependency-free and browser-safe so it can run in
 * either a server or a client bundle.
 *
 * URL path matching lives on `net.urlBuilder` (`pathMatches`).
 *
 * @module
 */

import { forEachHeaderValue } from "./_headers.ts";

// ────────────────────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────────────────────

/**
 * Anything that contains HTTP headers. Accepts:
 *
 * - A WHATWG `Headers` instance (fetch / undici / Hono `c.req.raw.headers`).
 * - A header record (`Record<string, string | string[] | undefined>`),
 *   Node / Express style.
 * - Any object with a `headers` field of one of the above. This covers
 *   Express `req`, Node `IncomingMessage`, WHATWG `Request` / `Response`,
 *   Hono `c.req.raw`, and similar shapes.
 */
export type HeaderLike = Headers | HeaderRecord | { headers: Headers | HeaderRecord };

/**
 * Single header value as exposed by Node `IncomingMessage.headers` and
 * Express `req.headers` (string for most headers, array for repeated
 * headers such as `Set-Cookie`).
 */
type HeaderValueLike = string[] | string | undefined;

/** Header bag with case-insensitive keys (Node / Express style). */
type HeaderRecord = Record<string, HeaderValueLike>;

/**
 * Parses `Cookie` header values into a name-to-value map (URI-decoded).
 *
 * Accepts:
 *
 * - A raw `Cookie` string (`"a=1; b=2"`).
 * - An array of such strings (e.g. multiple `Cookie` headers).
 * - Any {@link HeaderLike}: a WHATWG `Headers` instance, a header
 *   record, or a request-like object with a `headers` field.
 *
 * First occurrence of each cookie name wins; later duplicates are ignored.
 *
 * @example
 * parseCookies("session=abc; theme=dark");
 * // { session: "abc", theme: "dark" }
 *
 * parseCookies(req);              // Express / Node
 * parseCookies(c.req.raw);        // Hono
 * parseCookies(request);          // fetch Request
 * parseCookies(request.headers);  // WHATWG Headers directly
 */
export function parseCookies(input: HeaderLike | HeaderValueLike | null): Record<string, string> {
  if (input == null) return {};
  const out: Record<string, string> = {};

  if (typeof input === "string") {
    parseCookieString(input, out);
    return out;
  }

  if (Array.isArray(input)) {
    for (const item of input) {
      if (typeof item === "string") parseCookieString(item, out);
    }
    return out;
  }

  forEachHeaderValue(input, "cookie", (value) => {
    parseCookieString(value, out);
  });
  return out;
}

/**
 * Build an `Error` describing a failed `fetch` response: status line,
 * the URL(s) involved (the requested `url` and the final `response.url`
 * after redirects, de-duplicated), and a truncated snapshot of the
 * response body. Reads the body defensively - a body that can't be read
 * is simply omitted. Call only on a non-`ok` response.
 */
export async function createFetchError(response: Response, url?: string): Promise<Error> {
  let body = "";
  try {
    body = (await response.text()).trim();
  } catch {
    // ignore
  }
  if (body.length > 1_000) {
    body = `${body.slice(0, 1_000)}…`;
  }
  const urlSummary = [...new Set([url, response.url].filter(Boolean))].join(" -> ");
  return new Error(
    [
      `Request failed.`,
      `${response.status} ${response.statusText}`,
      `${urlSummary}`,
      body && `Response:\n${body}`,
    ]
      .filter(Boolean)
      .join("\n"),
  );
}

/**
 * Parse a single `Cookie`-style header string (`"a=1; b=2"`) into
 * `out`. Names without a value are skipped; first occurrence wins so
 * later duplicates are ignored. Cookie values are URI-decoded.
 */
function parseCookieString(input: string, out: Record<string, string>): void {
  for (const part of input.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const name = part.slice(0, eq).trim();
    if (!name || name in out) continue;
    const raw = part.slice(eq + 1).trim();
    out[name] = decodeURIComponent(raw);
  }
}
