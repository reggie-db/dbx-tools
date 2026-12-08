/** Formatting concrete PostgreSQL configurations for external clients. */

import { isIP } from "node:net";
import { tcpPortSchema } from "@dbx-tools/shared-core";
import pg, { type PoolConfig } from "pg";

/** Concrete pg fields representable in a portable PostgreSQL connection URI. */
export type ConnectionUriConfig = Pick<
  PoolConfig,
  "host" | "port" | "database" | "user" | "ssl"
> & {
  /** Resolved password; this formatter never invokes credential providers. */
  password: string;
};

/**
 * Format a PostgreSQL URI with encoded credentials/database and explicit TLS.
 * Reject incomplete targets, Unix sockets, and TLS options that a portable URI
 * cannot preserve, including custom CAs, client keys, and verifier callbacks.
 */
export function connectionUri(config: ConnectionUriConfig): string {
  const { host, user, database, password, ssl } = config;
  const port = tcpPortSchema.safeParse(config.port);
  if (
    !host?.trim() ||
    !user?.trim() ||
    !database?.trim() ||
    typeof password !== "string" ||
    !password.trim() ||
    typeof config.port !== "number" ||
    !port.success ||
    (isIP(host) !== 6 && /[\s/%?#@\\:]/.test(host))
  ) {
    throw new Error(
      "A connection URI requires a concrete TCP host, port, user, database, and password.",
    );
  }
  if (
    ssl === undefined ||
    (typeof ssl !== "boolean" &&
      (ssl.rejectUnauthorized === false ||
        Object.keys(ssl).some((key) => key !== "rejectUnauthorized")))
  ) {
    throw new Error(
      "The PostgreSQL TLS configuration cannot be represented in a portable connection URI.",
    );
  }
  const url = new URL("postgresql://localhost");
  const hostname = isIP(host) === 6 ? `[${host}]` : host;
  url.hostname = hostname;
  if (url.hostname !== hostname) throw new Error("Invalid PostgreSQL connection hostname.");
  url.port = String(port.data);
  url.username = encodeURIComponent(user);
  url.password = encodeURIComponent(password);
  url.pathname = `/${encodeURIComponent(database)}`;
  url.searchParams.set("sslmode", ssl === false ? "disable" : "verify-full");
  // Use pg's own parser to reject names it cannot round-trip, rather than
  // returning a URI that its consumer would connect to as a different target.
  // Constructing a Client parses configuration but does not open a connection.
  const parsed = new pg.Client({ connectionString: url.href });
  if (
    parsed.host !== host ||
    parsed.port !== port.data ||
    parsed.database !== database ||
    parsed.user !== user ||
    parsed.password !== password
  ) {
    throw new Error("The PostgreSQL configuration cannot round-trip through a connection URI.");
  }
  return url.href;
}
