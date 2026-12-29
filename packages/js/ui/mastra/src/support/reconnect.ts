import { boundedRetryDelay, sleep } from "@dbx-tools/shared-core";

/** Waits between attempts. The first is immediate; a proxy may still be closing the old connection. */
const RECONNECT_DELAYS_MS = [0, 1_000, 2_000, 5_000, 10_000];

/** A connection that lasted this long worked, so its loss starts a new series of attempts. */
const STABLE_CONNECTION_MS = 30_000;

/** Options for {@link followWithReconnect}. */
export interface ReconnectOptions {
  /** Stops waiting and retrying. */
  signal: AbortSignal;
  /** True for a lost connection, false for an answer that a retry would repeat. */
  isDisconnect: (error: unknown) => boolean;
  /** Waits before each attempt; its length is the number of attempts in a row. */
  delaysMs?: readonly number[];
  /** Clock override for tests. */
  now?: () => number;
}

/**
 * Follow a background run until it ends, opening a new connection whenever one is lost.
 * Proxies cap how long one response may last (10 minutes on Databricks Apps), so a long
 * run outlives several connections. Mastra's client reconnects thread subscriptions by
 * itself, but leaves it to the caller for one run's `observe` stream.
 */
export async function followWithReconnect(
  follow: () => Promise<void>,
  { signal, isDisconnect, delaysMs = RECONNECT_DELAYS_MS, now = Date.now }: ReconnectOptions,
): Promise<void> {
  for (let attempt = 0; ;) {
    await sleep(boundedRetryDelay(attempt, delaysMs), signal);
    const connectedAt = now();
    try {
      return await follow();
    } catch (error) {
      if (signal.aborted || !isDisconnect(error)) throw error;
      attempt = now() - connectedAt >= STABLE_CONNECTION_MS ? 0 : attempt + 1;
      if (attempt >= delaysMs.length) throw error;
    }
  }
}
