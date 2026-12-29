/**
 * Keep one long-running child process alive with bounded restart backoff,
 * optional readiness and liveness probes, and observable lifecycle state.
 *
 * Use this for sidecars that must outlive individual failures, such as tunnel
 * clients or a local gateway. Use {@link commandDevService} for a process that
 * should start once per development session without restarts.
 *
 * @module
 */
import { type Logger, boundedRetryDelay, poll, sleep, toError } from "@dbx-tools/shared-core";

import { type ChildProcessResult, onParentTerminationSignal } from "./exec.ts";

const STABLE_CONNECTION_MS = 60_000;
/** How long to wait after a child start before the first liveness probe. */
const DEFAULT_HEALTH_CHECK_GRACE_MS = 45_000;
/** Interval between liveness probes while a child is running. */
const DEFAULT_HEALTH_CHECK_INTERVAL_MS = 30_000;
/** Consecutive failed probes required before killing a still-running child. */
const DEFAULT_HEALTH_CHECK_FAILURES = 2;
/** Maximum time a started child may take to pass its readiness probe. */
const DEFAULT_READY_TIMEOUT_MS = 60_000;
/** Interval between readiness probes. */
const DEFAULT_READY_INTERVAL_MS = 250;

/** Handle used to stop a supervised child and its restart loop. */
export interface ProcessSupervisor {
  /** Stop the restart loop and the active child. Safe to call more than once. */
  stop(): Promise<void>;
}

/** Handle returned by {@link superviseProcessForever}. */
export interface RestartableProcessSupervisor extends ProcessSupervisor {
  /** Stop the active child and start a new one immediately, resetting backoff. */
  restart(): Promise<void>;
}

/** Why one supervised child stopped. */
export interface ProcessSupervisorOutcome {
  code?: number | null;
  signal?: NodeJS.Signals | null;
  error?: unknown;
  /** Set when the supervisor killed the child after failed liveness probes. */
  unhealthy?: true;
  /** Set when the child did not pass its readiness probe in time. */
  unready?: true;
  /** Set when {@link ProcessSupervisor.restart} replaced the child. */
  restarted?: true;
}

/** Lifecycle phase reported through {@link ProcessSupervisorOptions.onStateChange}. */
export type ProcessSupervisorPhase = "starting" | "running" | "ready" | "retrying" | "stopped";

/** Lifecycle snapshot for one supervised child. */
export interface ProcessSupervisorState {
  readonly phase: ProcessSupervisorPhase;
  /** One-based launch count for this supervisor. */
  readonly attempt: number;
  readonly pid?: number;
  /** Epoch milliseconds when the current child started. */
  readonly startedAt?: number;
  /** Outcome of the previous child while retrying. */
  readonly outcome?: ProcessSupervisorOutcome;
  /** Delay before the next start while retrying. */
  readonly delayMs?: number;
}

/** Retry, readiness, liveness, and shutdown policy for one supervised child. */
export interface ProcessSupervisorOptions {
  name: string;
  logger: Logger;
  /**
   * Start the child. Must return the child synchronously; a
   * {@link ChildProcessResult} is itself a promise for process completion.
   */
  start: () => ChildProcessResult;
  /** Prepare each start, such as writing configuration. A rejection counts as a failed start. */
  prepare?: (signal: AbortSignal) => Promise<void>;
  retryDelaysMs?: readonly number[];
  /**
   * Readiness probe polled after each start until it returns `true`. The phase
   * moves from `running` to `ready`; a child that is not ready within
   * {@link readyTimeoutMs} is stopped and retried.
   */
  ready?: (signal: AbortSignal) => boolean | Promise<boolean>;
  readyTimeoutMs?: number;
  readyIntervalMs?: number;
  /**
   * Optional liveness probe. When it returns `false` while the child is still
   * running, the supervisor kills the child so the loop restarts it.
   */
  isHealthy?: () => boolean | Promise<boolean>;
  healthCheckGraceMs?: number;
  healthCheckIntervalMs?: number;
  healthCheckFailures?: number;
  /** Observe lifecycle changes. Listener errors are logged and ignored. */
  onStateChange?: (state: ProcessSupervisorState) => void;
}

/** Supervise and restart a long-running child process until explicitly stopped. */
export function superviseProcessForever(
  options: ProcessSupervisorOptions,
): RestartableProcessSupervisor {
  const controller = new AbortController();
  let child: ChildProcessResult | undefined;
  let stopping: Promise<void> | undefined;
  let restartRequested = false;
  let wakeRetry: (() => void) | undefined;
  let attempt = 0;

  const report = (state: Omit<ProcessSupervisorState, "attempt">) => {
    try {
      options.onStateChange?.({ ...state, attempt });
    } catch (error) {
      options.logger.warn(`${options.name} state listener failed`, { error: toError(error) });
    }
  };

  const terminateChild = (): Promise<void> => {
    const stoppingChild = child;
    if (!stoppingChild) return Promise.resolve();
    stopping ??= stoppingChild.shutdown().catch((error) => {
      options.logger.error(`${options.name} did not stop`, {
        error: toError(error),
      });
    });
    return stopping;
  };

  const abortRestartLoop = () => {
    if (!controller.signal.aborted) controller.abort();
  };

  let finished: Promise<void> = Promise.resolve();
  const stop = async () => {
    abortRestartLoop();
    await terminateChild();
    await finished;
    stopParentSignal();
    process.off("exit", onProcessExit);
  };
  const restart = async () => {
    if (controller.signal.aborted) return;
    restartRequested = true;
    wakeRetry?.();
    await terminateChild();
  };
  const onProcessExit = () => {
    // The exit event cannot wait for asynchronous tree discovery.
    if (child && child.exitCode === null && child.signalCode === null) child.kill();
  };
  process.once("exit", onProcessExit);
  const stopParentSignal = onParentTerminationSignal(() => {
    abortRestartLoop();
  });

  const run = async () => {
    let failures = 0;
    while (!controller.signal.aborted) {
      attempt += 1;
      const startedAt = Date.now();
      let outcome: ProcessSupervisorOutcome;
      report({ phase: "starting" });
      try {
        await options.prepare?.(controller.signal);
        if (controller.signal.aborted) break;
        child = options.start();
        // Restarts follow the child's events; its promise also rejects when it cannot start, and
        // an unobserved rejection ends a Node supervisor.
        void Promise.resolve(child).catch((error: unknown) =>
          options.logger.warn(`${options.name} process failed`, { error: toError(error) }),
        );
        stopping = undefined;
        report({ phase: "running", pid: child.pid, startedAt });
        // A restart requested while preparing applies to the child just started.
        if (restartRequested) void terminateChild();
        outcome = await processOutcome(child, controller.signal, options, terminateChild, () =>
          report({ phase: "ready", pid: child?.pid, startedAt }),
        );
      } catch (error) {
        outcome = { error: toError(error) };
      }
      child = undefined;
      if (controller.signal.aborted) break;
      if (restartRequested) {
        restartRequested = false;
        failures = 0;
        options.logger.info(`${options.name} restarting on request`);
        report({ phase: "retrying", outcome: { ...outcome, restarted: true }, delayMs: 0 });
        continue;
      }
      if (Date.now() - startedAt >= STABLE_CONNECTION_MS) failures = 0;
      const delayMs = boundedRetryDelay(failures++, options.retryDelaysMs);
      options.logger.warn(`${options.name} stopped; retrying`, { ...outcome, delayMs });
      report({ phase: "retrying", outcome, delayMs });
      const retryController = new AbortController();
      wakeRetry = () => retryController.abort();
      try {
        // A state listener may have requested restart or stop before wakeRetry existed.
        if (!restartRequested) {
          await sleep(delayMs, AbortSignal.any([controller.signal, retryController.signal]));
        }
      } catch {
        // Woken by restart() or stop(); the loop condition decides which.
      } finally {
        wakeRetry = undefined;
      }
      if (restartRequested) {
        restartRequested = false;
        failures = 0;
      }
    }
    report({ phase: "stopped" });
  };

  finished = run().catch((error) =>
    options.logger.error(`${options.name} supervisor failed`, {
      error: toError(error),
    }),
  );
  return {
    stop,
    restart,
  };
}

function processOutcome(
  child: ChildProcessResult,
  signal: AbortSignal,
  options: ProcessSupervisorOptions,
  terminateChild: () => Promise<void>,
  onReady: () => void,
): Promise<ProcessSupervisorOutcome> {
  return new Promise((resolve) => {
    let settled = false;
    let healthTimer: ReturnType<typeof setTimeout> | undefined;
    let consecutiveFailures = 0;
    const readiness = new AbortController();

    const finish = (outcome: ProcessSupervisorOutcome) => {
      if (settled) return;
      settled = true;
      readiness.abort();
      if (healthTimer) clearTimeout(healthTimer);
      void child.off("exit", onExit);
      void child.off("error", onError);
      signal.removeEventListener("abort", onAbort);
      resolve(outcome);
    };
    const onExit = (code: number | null, exitSignal: NodeJS.Signals | null) =>
      finish({ code, signal: exitSignal });
    const onError = (error: Error) => {
      finishAfterShutdown({ error });
    };
    const onAbort = () => {
      void terminateChild().then(() => finish({ signal: "SIGTERM" }));
    };

    const scheduleHealthCheck = (delayMs: number) => {
      if (!options.isHealthy || settled || signal.aborted) return;
      healthTimer = setTimeout(() => {
        void runHealthCheck();
      }, delayMs);
      healthTimer.unref?.();
    };

    const runHealthCheck = async () => {
      if (!options.isHealthy || settled || signal.aborted) return;
      let healthy = true;
      try {
        healthy = await options.isHealthy();
      } catch (error) {
        // A single probe error stays below the failure threshold, while repeated
        // timeouts still recover a child that is alive but no longer connected.
        options.logger.debug(`${options.name} health probe errored`, {
          error: toError(error),
        });
        healthy = false;
      }
      if (settled || signal.aborted) return;
      if (healthy) {
        consecutiveFailures = 0;
      } else {
        consecutiveFailures += 1;
        const threshold = options.healthCheckFailures ?? DEFAULT_HEALTH_CHECK_FAILURES;
        options.logger.warn(`${options.name} endpoint unhealthy`, {
          consecutiveFailures,
          threshold,
        });
        if (consecutiveFailures >= threshold) {
          options.logger.warn(`${options.name} restarting after failed liveness probes`);
          finishAfterShutdown({ unhealthy: true, signal: "SIGTERM" });
          return;
        }
      }
      scheduleHealthCheck(options.healthCheckIntervalMs ?? DEFAULT_HEALTH_CHECK_INTERVAL_MS);
    };

    const awaitReady = async () => {
      const probe = options.ready;
      if (!probe) return;
      try {
        // A starting child commonly refuses connections; a probe error means "not yet".
        const probeReady = async (probeSignal: AbortSignal) => {
          try {
            return await probe(probeSignal);
          } catch {
            return false;
          }
        };
        for await (const ready of poll((context) => probeReady(context.signal), {
          intervalMs: options.readyIntervalMs ?? DEFAULT_READY_INTERVAL_MS,
          timeoutMs: options.readyTimeoutMs ?? DEFAULT_READY_TIMEOUT_MS,
          signal: readiness.signal,
          predicate: (value) => !value,
        })) {
          if (ready) break;
        }
      } catch (error) {
        if (settled || readiness.signal.aborted) return;
        options.logger.warn(`${options.name} did not become ready`, { error: toError(error) });
        finishAfterShutdown({ unready: true, error: toError(error) });
        return;
      }
      if (!settled) onReady();
    };

    const finishAfterShutdown = (outcome: ProcessSupervisorOutcome) => {
      void child.shutdown().then(
        () => finish(outcome),
        (error) => {
          options.logger.error(`${options.name} did not stop`, {
            error: toError(error),
          });
          finish(outcome);
        },
      );
    };

    void child.once("exit", onExit);
    void child.once("error", onError);
    signal.addEventListener("abort", onAbort, { once: true });
    scheduleHealthCheck(options.healthCheckGraceMs ?? DEFAULT_HEALTH_CHECK_GRACE_MS);
    void awaitReady();
  });
}
