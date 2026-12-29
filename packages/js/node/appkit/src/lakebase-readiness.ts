/**
 * Bounded Lakebase endpoint readiness for AppKit startup.
 *
 * An autoscaling endpoint that reports `current_state: IDLE` is documented as
 * connectable, but the first PostgreSQL connection has to wake the compute.
 * The native `lakebase()` plugin's pool gives that first connection only the
 * `@databricks/lakebase` default connect timeout (10s), so a wake-up that
 * takes longer fails AppKit startup with the generic
 * `Connection terminated due to connection timeout` before the HTTP server
 * binds.
 *
 * This module owns the readiness policy from doc-63: before AppKit boots, one
 * real PostgreSQL connection attempt is retried on a backoff until it
 * succeeds, a terminal endpoint state fails fast, or a hard startup budget
 * expires. Cancellation unwinds the wait and starts closing any partial probe
 * pool. Failure errors carry the endpoint resource path, host, last observed
 * `current_state` / `pending_state`, and the failed phase instead of surfacing
 * only the pool timeout.
 *
 * Dependencies are injected so the wait loop is deterministic under test; the
 * production defaults build a native one-shot probe pool and read endpoint
 * state through the Postgres SDK.
 *
 * @module
 */

import { createLakebasePool } from "@databricks/appkit";
import { PostgresClient } from "@databricks/sdk-postgres/v1";
import { configUtils } from "@dbx-tools/core";
import { createWorkspaceClient } from "@dbx-tools/databricks";
import { postgresConnectionOptions } from "@dbx-tools/postgres";
import { log, toError, toNumber } from "@dbx-tools/shared-core";

import { pollDelay, type LakebaseConnection } from "./lakebase-resolver.ts";

const logger = log.logger("lakebase-readiness");

/**
 * Hard startup budget for the readiness wait. Long enough to cover an
 * ordinary idle wake-up, short enough that a stuck endpoint fails startup
 * instead of hanging it. `DBX_TOOLS_APPKIT_LAKEBASE_READY_TIMEOUT_MS`
 * overrides this; `0` disables the wait entirely.
 */
const DEFAULT_READY_BUDGET_MS = 120_000;

/** Largest delay a JavaScript timer accepts. */
const MAX_TIMER_MS = 2_147_483_647;

/** Base delay between probe attempts; the shared poll backoff grows from here. */
const READY_POLL_BASE_MS = 2_000;

/**
 * Upper bound on one probe connection. The probe races the per-attempt
 * timeout and the caller's signal, and the native probe pool's own
 * `connectionTimeoutMillis` matches it, so a stalled handshake cannot hang
 * the budget.
 */
const PROBE_CONNECT_TIMEOUT_MS = 15_000;

/** Upper bound on one endpoint state lookup between probes. */
const STATE_LOOKUP_TIMEOUT_MS = 5_000;

/** Logical config key; configUtils adds the `DBX_TOOLS_` prefix. */
const READY_TIMEOUT_CONFIG_KEY = "APPKIT_LAKEBASE_READY_TIMEOUT_MS";

/** Endpoint `status.current_state` values that can never accept a connection. */
const TERMINAL_ENDPOINT_STATES = new Set(["ARCHIVED", "DELETING", "DELETED", "DISABLED"]);

/** Last observed Lakebase endpoint state, from the Lakebase REST API. */
export interface LakebaseEndpointState {
  /** Endpoint `status.current_state` (READY, IDLE, STARTING, ...). */
  currentState?: string;
  /** Endpoint `status.pending_state` (ACTIVE when a wake-up was requested). */
  pendingState?: string;
}

/** Injectable readiness dependencies. */
export interface LakebaseReadinessDependencies {
  /**
   * One real PostgreSQL connection attempt. Resolves once the handshake and a
   * trivial query complete; rejects when the attempt times out or fails. The
   * signal carries the per-attempt timeout and the caller's cancellation.
   */
  probe(signal: AbortSignal): Promise<void>;
  /**
   * Best-effort endpoint state lookup between attempts. Lookup failures are
   * logged and never fail the wait on their own.
   */
  endpointState?(signal?: AbortSignal): Promise<LakebaseEndpointState | undefined>;
  /**
   * Wait before the next attempt. Defaults to the shared poll backoff from
   * `./lakebase-resolver`.
   */
  delay?(attempt: number, signal?: AbortSignal): Promise<void>;
  /** Clock in milliseconds; defaults to `Date.now`. */
  now?(): number;
  /** Deadline signal factory; defaults to `AbortSignal.timeout`. */
  timeout?(ms: number): AbortSignal;
}

/** Bounds for the readiness wait. */
export interface LakebaseReadinessOptions {
  /** Hard startup budget in milliseconds; must be positive. */
  budgetMs?: number;
  /** Upper bound on one probe attempt in milliseconds; must be positive. */
  probeTimeoutMs?: number;
}

/**
 * Failure to make a Lakebase endpoint accept a PostgreSQL connection within
 * the readiness budget, or a terminal endpoint state observed while waiting.
 * The message names the endpoint, host, last observed states, and the failed
 * phase so the generic pool timeout is never the only signal.
 */
export class LakebaseReadinessError extends Error {
  /** Canonical endpoint resource path, when known. */
  readonly endpoint?: string;
  /** PostgreSQL endpoint hostname. */
  readonly host?: string;
  /** Last observed endpoint `current_state`. */
  readonly currentState?: string;
  /** Last observed endpoint `pending_state`. */
  readonly pendingState?: string;
  /** Probe attempts made before failing. */
  readonly attempts: number;
  /** Human-readable phase the connection failed in. */
  readonly phase: string;

  constructor(options: {
    message: string;
    endpoint?: string;
    host?: string;
    currentState?: string;
    pendingState?: string;
    attempts: number;
    phase: string;
  }) {
    super(options.message);
    this.name = "LakebaseReadinessError";
    this.endpoint = options.endpoint;
    this.host = options.host;
    this.currentState = options.currentState;
    this.pendingState = options.pendingState;
    this.attempts = options.attempts;
    this.phase = options.phase;
  }
}

/**
 * Resolve the readiness budget from `DBX_TOOLS_APPKIT_LAKEBASE_READY_TIMEOUT_MS`
 * (env or dotenv), falling back to {@link DEFAULT_READY_BUDGET_MS}. `0`
 * disables the wait; any other non-numeric or negative value is a
 * configuration error.
 */
export function lakebaseReadyBudgetMs(): number {
  const raw = configUtils.text(READY_TIMEOUT_CONFIG_KEY, { sources: ["env", "dotenv"] });
  if (raw === undefined || raw.trim() === "") return DEFAULT_READY_BUDGET_MS;
  const parsed = toNumber(raw);
  if (parsed === undefined || !Number.isFinite(parsed) || parsed < 0) {
    throw new Error(
      `${READY_TIMEOUT_CONFIG_KEY} must be a non-negative number of milliseconds; received ${raw}`,
    );
  }
  return parsed;
}

/**
 * Wait until the endpoint accepts a PostgreSQL connection, or fail with a
 * state-carrying error.
 *
 * Each attempt opens one real connection, and only a completed handshake and
 * query prove the compute woke. Between attempts the endpoint state is
 * refreshed for diagnostics and terminal states fail fast.
 *
 * `signal` cancels the wait, the inter-attempt delays, and the in-flight probe
 * or state lookup. The caller's own abort reason propagates unchanged. Neither
 * cancellation nor the budget waits for a dependency that ignores its signal.
 */
export async function waitUntilLakebaseConnectable(
  context: {
    endpoint?: string;
    host?: string;
  },
  dependencies: LakebaseReadinessDependencies,
  options: LakebaseReadinessOptions = {},
  signal?: AbortSignal,
): Promise<void> {
  const now = dependencies.now ?? Date.now;
  const delay =
    dependencies.delay ??
    ((attempt: number, waitSignal?: AbortSignal) =>
      pollDelay(attempt, READY_POLL_BASE_MS, waitSignal));
  const budgetMs = options.budgetMs ?? DEFAULT_READY_BUDGET_MS;
  const probeTimeoutMs = options.probeTimeoutMs ?? PROBE_CONNECT_TIMEOUT_MS;
  if (!Number.isFinite(budgetMs) || budgetMs <= 0) {
    throw new Error(`Lakebase readiness budget must be positive; received ${budgetMs}`);
  }
  if (!Number.isFinite(probeTimeoutMs) || probeTimeoutMs <= 0) {
    throw new Error(`Lakebase probe timeout must be positive; received ${probeTimeoutMs}`);
  }
  const timeout = dependencies.timeout ?? ((ms: number) => AbortSignal.timeout(ms));
  const deadline = now() + budgetMs;
  const budget = timeout(Math.ceil(Math.min(budgetMs, MAX_TIMER_MS)));
  const waitSignal = signal ? AbortSignal.any([signal, budget]) : budget;
  let attempts = 0;
  let lastState: LakebaseEndpointState | undefined;
  let lastError: unknown;
  for (;;) {
    signal?.throwIfAborted();
    const remainingMs = deadline - now();
    if (budget.aborted || remainingMs <= 0) break;
    const attemptSignal = AbortSignal.any([
      waitSignal,
      timeout(Math.ceil(Math.min(probeTimeoutMs, MAX_TIMER_MS))),
    ]);
    attempts += 1;
    try {
      await abortable(dependencies.probe(attemptSignal), attemptSignal);
      attemptSignal.throwIfAborted();
      if (now() >= deadline) break;
      if (attempts > 1) {
        logger.info("Lakebase endpoint accepted a connection", { attempts });
      }
      return;
    } catch (error) {
      if (signal?.aborted) throw signal.reason;
      lastError = attemptSignal.aborted ? attemptSignal.reason : error;
    }
    const stateRemainingMs = deadline - now();
    if (budget.aborted || stateRemainingMs <= 0) break;
    const stateSignal = AbortSignal.any([waitSignal, timeout(STATE_LOOKUP_TIMEOUT_MS)]);
    lastState = await refreshState(dependencies, lastState, stateSignal);
    signal?.throwIfAborted();
    if (
      lastState?.currentState &&
      TERMINAL_ENDPOINT_STATES.has(lastState.currentState.toUpperCase())
    ) {
      throw readinessError("terminal", { budgetMs, attempts, context, state: lastState });
    }
    logger.debug("Lakebase endpoint is not connectable yet", {
      attempts,
      currentState: lastState?.currentState,
      pendingState: lastState?.pendingState,
      error: toError(lastError),
    });
    if (budget.aborted || now() >= deadline) break;
    try {
      await abortable(delay(attempts - 1, waitSignal), waitSignal);
    } catch (error) {
      signal?.throwIfAborted();
      if (!budget.aborted) throw error;
    }
  }
  signal?.throwIfAborted();
  throw readinessError("budget", { budgetMs, attempts, context, state: lastState });
}

/**
 * Build the production readiness dependencies: a one-shot native probe pool
 * against the resolved connection, and endpoint state through the Postgres
 * SDK. The probe starts closing its pool on every path, including cancellation.
 */
export function defaultLakebaseReadinessDependencies(
  resolved: LakebaseConnection,
  user: string | undefined,
  bundleProfile?: string,
): LakebaseReadinessDependencies {
  return {
    async probe(signal) {
      const workspaceClient = await abortable(
        createWorkspaceClient(bundleProfile ? { profile: bundleProfile } : {}),
        signal,
      );
      signal.throwIfAborted();
      const pool = createLakebasePool(
        postgresConnectionOptions({
          endpoint: resolved.endpoint,
          host: resolved.host,
          port: resolved.port,
          database: resolved.database,
          ...(user ? { user } : {}),
          workspaceClient,
          connectionTimeoutMillis: PROBE_CONNECT_TIMEOUT_MS,
          max: 1,
        }),
      );
      try {
        const connect = pool.connect();
        // A checkout can finish after the caller has stopped waiting for it.
        const client = await abortable(connect, signal).catch((error: unknown) => {
          if (signal.aborted) {
            void connect.then(
              (late) => late.release(true),
              () => undefined,
            );
          }
          throw error;
        });
        try {
          signal.throwIfAborted();
          await abortable(client.query("SELECT 1"), signal);
        } finally {
          client.release(signal.aborted);
        }
      } finally {
        // `end()` waits for in-flight connections, so it must not hold startup.
        void pool.end().catch(() => undefined);
      }
    },
    async endpointState(signal) {
      if (!resolved.endpoint) return undefined;
      const client = new PostgresClient({
        profileOptions: bundleProfile ? { profile: bundleProfile } : {},
      });
      const endpoint = await client.getEndpoint({ name: resolved.endpoint }, { signal });
      return {
        currentState: endpoint.status?.currentState,
        pendingState: endpoint.status?.pendingState,
      };
    },
  };
}

/**
 * Wait for endpoint readiness with production defaults, then log the outcome.
 * Called from auto-configuration once the connection is resolved, before
 * grant provisioning or plugin initialization connects.
 */
export async function ensureLakebaseConnectable(
  resolved: LakebaseConnection,
  user: string | undefined,
  bundleProfile: string | undefined,
  signal?: AbortSignal,
): Promise<void> {
  const budgetMs = lakebaseReadyBudgetMs();
  if (budgetMs === 0) {
    logger.debug("Lakebase readiness wait disabled", { configKey: READY_TIMEOUT_CONFIG_KEY });
    return;
  }
  logger.info("waiting for Lakebase endpoint to accept connections", {
    endpoint: resolved.endpoint,
    host: resolved.host,
    budgetMs,
  });
  const started = Date.now();
  await waitUntilLakebaseConnectable(
    { endpoint: resolved.endpoint, host: resolved.host },
    defaultLakebaseReadinessDependencies(resolved, user, bundleProfile),
    { budgetMs },
    signal,
  );
  logger.info("Lakebase endpoint is connectable", {
    endpoint: resolved.endpoint,
    host: resolved.host,
    elapsedMs: Date.now() - started,
  });
}

function readinessError(
  kind: "budget" | "terminal",
  options: {
    budgetMs: number;
    attempts: number;
    context: { endpoint?: string; host?: string };
    state?: LakebaseEndpointState;
  },
): LakebaseReadinessError {
  const where =
    [options.context.endpoint, options.context.host].filter(Boolean).join(", ") ||
    "unknown Lakebase target";
  const state = [
    options.state?.currentState ? `current_state=${options.state.currentState}` : undefined,
    options.state?.pendingState ? `pending_state=${options.state.pendingState}` : undefined,
  ]
    .filter(Boolean)
    .join(", ");
  const phase = "PostgreSQL connection (handshake and SELECT 1 not confirmed)";
  const message =
    kind === "budget"
      ? `Lakebase endpoint did not accept a PostgreSQL connection within ${options.budgetMs}ms ` +
        `after ${options.attempts} attempt(s): ${where}` +
        (state ? ` (${state})` : "") +
        `. Failed phase: ${phase}. The endpoint may still be waking from IDLE, or credentials, ` +
        `the network, TLS or authentication may be failing. Check the endpoint in the Lakebase ` +
        `console, or raise DBX_TOOLS_APPKIT_LAKEBASE_READY_TIMEOUT_MS to wait longer.`
      : `Lakebase endpoint is not connectable: ${where}` +
        (state ? ` (${state})` : "") +
        `. Failed phase: ${phase}. The endpoint is in a terminal state; create or restore it and update ` +
        `LAKEBASE_ENDPOINT / PGHOST.`;
  return new LakebaseReadinessError({
    message,
    endpoint: options.context.endpoint,
    host: options.context.host,
    currentState: options.state?.currentState,
    pendingState: options.state?.pendingState,
    attempts: options.attempts,
    phase,
  });
}

function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) {
    void promise.catch(() => undefined);
    return Promise.reject(signal.reason);
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
}

async function refreshState(
  dependencies: LakebaseReadinessDependencies,
  previous: LakebaseEndpointState | undefined,
  signal: AbortSignal,
): Promise<LakebaseEndpointState | undefined> {
  if (!dependencies.endpointState) return previous;
  try {
    const state = await abortable(dependencies.endpointState(signal), signal);
    return state ?? previous;
  } catch (error) {
    logger.debug("Lakebase endpoint state lookup failed", {
      error: toError(error),
    });
    return previous;
  }
}
