/**
 * Client URLs for CLI listeners. Belongs beside `formatListenAddress` in
 * `@dbx-tools/shared-core`; kept here until that owner adopts it.
 *
 * @module
 */

import { formatListenAddress, type ListenAddress } from "@dbx-tools/shared-core";

/**
 * HTTP URL a local client uses to reach `listen`. Wildcard binds map to their
 * loopback address and IPv6 hosts are bracketed; Unix listeners keep their
 * `unix://` form.
 */
export function listenClientUrl(listen: ListenAddress): string {
  if (listen.scheme !== "tcp") return formatListenAddress(listen);
  const host = listen.host === "0.0.0.0" ? "127.0.0.1" : listen.host === "::" ? "::1" : listen.host;
  return `http://${host.includes(":") ? `[${host}]` : host}:${listen.port}`;
}
