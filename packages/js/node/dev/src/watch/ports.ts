/**
 * Port selection for supervised AppKit development servers.
 *
 * On macOS (and other BSD-derived stacks) a listener on a specific address such
 * as `127.0.0.1` and a wildcard listener on `0.0.0.0` or `::` can share one port
 * without `EADDRINUSE`; requests then reach whichever socket matches the address
 * most specifically. A probe of only the app's own host (what AppKit's dev port
 * scan does) can therefore report a port as free while another server holds it.
 * These helpers treat a port as free only when every listen family accepts it.
 *
 * @module
 */

import { createServer } from "node:net";

/** Addresses probed for a port; covers specific loopback plus both wildcards. */
const PROBE_HOSTS = ["127.0.0.1", "0.0.0.0", "::"] as const;
/** Errors meaning the address family is unavailable rather than the port in use. */
const UNAVAILABLE_ADDRESS_CODES = new Set(["EADDRNOTAVAIL", "EAFNOSUPPORT", "EINVAL"]);

async function bindable(port: number, host: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.once("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "EADDRINUSE" || error.code === "EACCES") resolve(false);
      else if (error.code && UNAVAILABLE_ADDRESS_CODES.has(error.code)) resolve(true);
      else reject(error);
    });
    server.listen({ port, host, exclusive: true }, () => server.close(() => resolve(true)));
  });
}

/** Whether `port` can be bound on loopback and on both wildcard addresses. */
export async function portFree(port: number): Promise<boolean> {
  for (const host of PROBE_HOSTS) {
    if (!(await bindable(port, host))) return false;
  }
  return true;
}

/**
 * First port in `[start, start + span)` that is free on every probed address and
 * not listed in `exclude`.
 *
 * @throws When no port in the range is free
 */
export async function freePort(
  start: number,
  span: number,
  exclude: ReadonlySet<number> = new Set(),
): Promise<number> {
  const end = Math.min(start + span, 65_536);
  for (let port = start; port < end; port++) {
    if (!exclude.has(port) && (await portFree(port))) return port;
  }
  throw new Error(`No free port between ${start} and ${end - 1}`);
}

/** Wait up to `timeoutMs` for `port` to become free; returns whether it did. */
export async function waitForPortFree(port: number, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (!(await portFree(port))) {
    if (Date.now() >= deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return true;
}
