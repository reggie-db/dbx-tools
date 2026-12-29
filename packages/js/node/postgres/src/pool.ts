/** Connection-loss handling for pools this application creates. */

import type { Pool } from "pg";

/**
 * Keep a dropped connection from ending the process. The pool already discards
 * the failed client and connects again on the next checkout, but Node exits when
 * nothing listens for the error, whether the client was idle or checked out.
 *
 * Call this once on each `new Pool(...)`. Libraries such as `@mastra/pg` add
 * their own listeners only to pools they create, not to a pool passed to them.
 */
export function handlePoolDisconnects<TPool extends Pick<Pool, "on">>(
  pool: TPool,
  onDisconnect: (error: Error) => void,
): TPool {
  pool.on("connect", (client) => {
    client.on("error", onDisconnect);
  });
  // An idle client reports the same error through the pool after its own listener ran.
  pool.on("error", () => undefined);
  return pool;
}
